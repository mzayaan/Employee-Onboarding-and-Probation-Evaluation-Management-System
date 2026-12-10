'use strict';
// =============================================================================
// src/controllers/confirmationLetterController.js
// Employee-facing employment confirmation letter. Separate from the internal evaluation report
// (/api/reports, HR_ADMIN only), which this controller never touches.
//
//   HR_ADMIN : eligibility, preview, explicit issue, list issued letters, download any issued letter.
//   NEW_EMPLOYEE : list and download ONLY their own issued letters (checked on every request).
//   SYSTEM_ADMIN : company letter details (legal name, address, authorised signatory).
//   Every other role is refused by authorize(); no PDF is ever served from a public URL or stored file.
//
// FR-15, FR-16, FR-18 | NFR-02, NFR-03, NFR-08 | Objectives 1 and 3
// =============================================================================

const { CompanyLetterSetting, ConfirmationLetter } = require('../models');
const { createAuditLog } = require('../utils/auditLogger');
const { createNotification } = require('../services/notificationService');
const { renderConfirmationLetter, unsupportedCharacters } = require('../utils/confirmationLetterPdf');
const svc = require('../services/confirmationLetterService');

// G06 convention: req.ip honours the app's trust-proxy setting; a raw X-Forwarded-For header is never used.
const getIp = (req) => req.ip || req.socket?.remoteAddress || 'unknown';

const fail = (res, err, tag) => {
  if (err instanceof svc.LetterTablesNotInstalledError || err?.code === 'LETTER_TABLES_NOT_INSTALLED') {
    return res.status(503).json({ success: false, code: 'LETTER_TABLES_NOT_INSTALLED', message: svc.TABLES_MESSAGE });
  }
  console.error(`[confirmationLetterController.${tag}]`, err?.message);
  return res.status(500).json({ success: false, message: 'Confirmation letter request failed.' });
};

const idParam = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

const letterSummary = (row) => {
  const snap = svc.parseSnapshot(row.snapshot_json) || {};
  return { ...svc.summariseLetter(row), employee_name: snap.employee?.name || null, job_title: snap.job_title || null };
};

/** The allowlisted particulars shown to HR before issuing (no issuer or source identifiers). */
const publicParticulars = (snap) => snap && ({
  company: snap.company, employee: snap.employee, job_title: snap.job_title, department: snap.department,
  commencement_date: snap.commencement_date, confirmation_date: snap.confirmation_date,
  employment_type: snap.employment_type, contract_term: snap.contract_term, salary_text: snap.salary_text,
  schedule: snap.schedule, signatory: snap.signatory,
});

// ── GET /api/confirmation-letters/settings ──────────────────────────────────────────────────
const getSettings = async (req, res) => {
  try {
    const settings = await svc.loadSettings();
    const unset = svc.unsetOptionalSettings(settings);
    return res.json({
      success: true,
      data: {
        legal_name: settings.legal_name ?? null,
        registered_address: settings.registered_address ?? null,
        registration_number: settings.registration_number ?? null,
        signatory_name: settings.signatory_name ?? null,
        signatory_title: settings.signatory_title ?? null,
        updated_at: settings.updated_at ?? null,
        required: false,                       // these details never block eligibility, preview or issuance
        complete: unset.length === 0,
        missing: unset,
        message: unset.length ? 'Optional: details not entered are left off the letter. Letters can be previewed and issued without them.' : null,
      },
    });
  } catch (err) { return fail(res, err, 'getSettings'); }
};

// ── PUT /api/confirmation-letters/settings (SYSTEM_ADMIN) ───────────────────────────────────
const LIMITS = { legal_name: 200, registered_address: 500, registration_number: 60, signatory_name: 150, signatory_title: 150 };
const updateSettings = async (req, res) => {
  try {
    const body = req.body || {};
    const patch = {};
    const errors = [];
    for (const [key, max] of Object.entries(LIMITS)) {
      if (!(key in body)) continue;
      const raw = body[key];
      if (raw !== null && typeof raw !== 'string') { errors.push(`${key} must be text.`); continue; }
      const v = raw == null ? '' : raw.replace(/\s+/g, ' ').trim();
      if (v.length > max) { errors.push(`${key} must be at most ${max} characters.`); continue; }
      const bad = unsupportedCharacters(v);
      if (bad.length) { errors.push(`${key} contains characters the letter font cannot print: ${bad.join(' ')}.`); continue; }
      patch[key] = v === '' ? null : v;
    }
    if (errors.length) return res.status(400).json({ success: false, message: errors.join(' ') });
    if (!Object.keys(patch).length) return res.status(400).json({ success: false, message: 'No company letter details supplied.' });

    patch.updated_by = req.user.user_id;
    await svc.guardTables(async () => {
      const row = await CompanyLetterSetting.findByPk(1);
      if (row) await row.update(patch);
      else await CompanyLetterSetting.create({ setting_id: 1, ...patch });
    });
    createAuditLog({
      userId: req.user.user_id, actionType: 'COMPANY_LETTER_SETTINGS_UPDATED',
      description: `Company letter details updated (${Object.keys(patch).filter((k) => k !== 'updated_by').join(', ')}).`,
      ipAddress: getIp(req),
    });
    return getSettings(req, res);
  } catch (err) { return fail(res, err, 'updateSettings'); }
};

// ── GET /api/confirmation-letters/eligibility/:recId (HR_ADMIN) ─────────────────────────────
const getEligibility = async (req, res) => {
  try {
    const recId = idParam(req.params.recId);
    if (!recId) return res.status(400).json({ success: false, message: 'Invalid recommendation id.' });
    const prep = await svc.prepare(recId);
    if (prep.gate?.status === 404) return res.status(404).json({ success: false, message: prep.gate.message });
    const blocking = prep.gate ? [{ code: prep.gate.code, message: prep.gate.message }] : prep.blocking;
    return res.json({
      success: true,
      data: {
        rec_id: recId,
        eligible: !prep.existing && blocking.length === 0,
        already_issued: prep.existing,
        blocking,
        warnings: prep.warnings,
        particulars: publicParticulars(prep.snapshot),
      },
    });
  } catch (err) { return fail(res, err, 'getEligibility'); }
};

const refuse = (res, prep) => {
  if (prep.gate) return res.status(prep.gate.status).json({ success: false, code: prep.gate.code, message: prep.gate.message });
  return res.status(422).json({ success: false, code: prep.blocking[0].code, message: prep.blocking[0].message, blocking: prep.blocking });
};

// ── GET /api/confirmation-letters/preview/:recId (HR_ADMIN) ─────────────────────────────────
// Renders a watermarked, unnumbered draft. Nothing is stored and the employee cannot see it.
const previewLetter = async (req, res) => {
  try {
    const recId = idParam(req.params.recId);
    if (!recId) return res.status(400).json({ success: false, message: 'Invalid recommendation id.' });
    const prep = await svc.prepare(recId);
    if (prep.existing) return res.status(409).json({ success: false, code: 'ALREADY_ISSUED', message: 'This letter has already been issued. Open the issued letter instead.', data: prep.existing });
    if (prep.gate || prep.blocking.length) return refuse(res, prep);

    const pdf = await renderConfirmationLetter(prep.snapshot, { preview: true });
    createAuditLog({
      userId: req.user.user_id, actionType: 'CONFIRMATION_LETTER_PREVIEWED',
      description: `Confirmation letter previewed for recommendation ID ${recId} (not issued).`, ipAddress: getIp(req),
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="confirmation-letter-preview-${recId}.pdf"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Read by the authenticated client (exposed through CORS in app.js) and sent back on issue.
    res.setHeader('X-Letter-Preview-Token', prep.token);
    return res.end(pdf);
  } catch (err) { return fail(res, err, 'previewLetter'); }
};

// ── POST /api/confirmation-letters/issue/:recId (HR_ADMIN) ───────────────────────────────────
const issueLetter = async (req, res) => {
  try {
    const recId = idParam(req.params.recId);
    if (!recId) return res.status(400).json({ success: false, message: 'Invalid recommendation id.' });
    const result = await svc.issue(recId, req.user, { acknowledgeWarnings: req.body?.acknowledge_warnings === true, previewToken: req.body?.preview_token });

    if (result.status === 200) {
      return res.status(200).json({ success: true, already_issued: true, message: 'This letter was already issued.', data: letterSummary(result.letter) });
    }
    if (result.status !== 201) {
      return res.status(result.status).json({ success: false, code: result.code, message: result.message, blocking: result.blocking, warnings: result.warnings });
    }
    const letter = result.letter;
    createAuditLog({
      userId: req.user.user_id, actionType: 'CONFIRMATION_LETTER_ISSUED',
      description: `Confirmation letter ${letter.reference_no} issued for recommendation ID ${recId}${result.acknowledged.length ? ` (warnings acknowledged: ${result.acknowledged.join(', ')})` : ''}.`,
      ipAddress: getIp(req),
    });
    createNotification({
      userId: result.employeeUserId, type: 'PROBATION_OUTCOME',
      message: 'Your employment confirmation letter is now available under My Confirmation Letter.',
      relatedEntityType: 'confirmation_letter', relatedEntityId: letter.letter_id,
    });
    return res.status(201).json({ success: true, data: letterSummary(letter) });
  } catch (err) { return fail(res, err, 'issueLetter'); }
};

// ── GET /api/confirmation-letters (HR_ADMIN) ─────────────────────────────────────────────────
const listLetters = async (req, res) => {
  try {
    const where = {};
    if (req.query.profile_id !== undefined) {
      const pid = idParam(req.query.profile_id);
      if (!pid) return res.status(400).json({ success: false, message: 'Invalid profile id.' });
      where.profile_id = pid;
    }
    const rows = await svc.guardTables(() => ConfirmationLetter.findAll({ where, order: [['issued_at', 'DESC']], limit: 200 }));
    return res.json({ success: true, data: rows.map(letterSummary) });
  } catch (err) { return fail(res, err, 'listLetters'); }
};

// ── GET /api/confirmation-letters/mine (NEW_EMPLOYEE) ────────────────────────────────────────
const listMine = async (req, res) => {
  try {
    const rows = await svc.guardTables(() => ConfirmationLetter.findAll({ where: { employee_user_id: req.user.user_id }, order: [['issued_at', 'DESC']] }));
    return res.json({ success: true, data: rows.map(letterSummary) });
  } catch (err) { return fail(res, err, 'listMine'); }
};

// ── GET /api/confirmation-letters/:letterId/pdf (HR_ADMIN or the owning NEW_EMPLOYEE) ────────
const downloadLetter = async (req, res) => {
  try {
    const letterId = idParam(req.params.letterId);
    if (!letterId) return res.status(400).json({ success: false, message: 'Invalid letter id.' });
    const row = await svc.guardTables(() => ConfirmationLetter.findByPk(letterId));
    // Ownership is checked on every request. A letter that is not the employee's is reported as not found.
    if (!row || (req.user.role === 'NEW_EMPLOYEE' && row.employee_user_id !== req.user.user_id)) {
      return res.status(404).json({ success: false, message: 'Confirmation letter not found.' });
    }
    if (!svc.verifySnapshot(row)) {
      console.error(`[confirmationLetterController.downloadLetter] snapshot hash mismatch for letter ${letterId}`);
      return res.status(500).json({ success: false, code: 'LETTER_INTEGRITY_FAILED', message: 'This letter failed its integrity check and cannot be served.' });
    }
    const pdf = await renderConfirmationLetter(svc.parseSnapshot(row.snapshot_json));
    createAuditLog({
      userId: req.user.user_id, actionType: 'CONFIRMATION_LETTER_DOWNLOADED',
      description: `Confirmation letter ${row.reference_no} opened by ${req.user.role}.`, ipAddress: getIp(req),
    });
    const safeRef = String(row.reference_no).replace(/[^A-Za-z0-9_-]/g, '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="confirmation-letter-${safeRef}.pdf"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.end(pdf);
  } catch (err) { return fail(res, err, 'downloadLetter'); }
};

module.exports = {
  getSettings, updateSettings, getEligibility, previewLetter, issueLetter, listLetters, listMine, downloadLetter,
};
