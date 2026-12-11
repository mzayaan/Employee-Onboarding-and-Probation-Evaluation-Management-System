// =============================================================================
// src/controllers/salaryBandController.js
// Company salary bands: management (SYSTEM_ADMIN) and guidance (HR_ADMIN, SYSTEM_ADMIN).
// Base path: /api/salary-bands
//
// Bands are versioned: a revision is a NEW row with a later effective_from, never an
// in-place edit. New bands are always PROPOSED; a SYSTEM_ADMIN moves a band to
// APPROVED or RETIRED (a status change, not a separate workflow). Only APPROVED bands
// affect validation, and only when company-band enforcement is switched on in the
// policy settings (off by default). PRB evidence is stored as a labelled reference;
// conditional PRB progression is kept apart from the band limits.
//
// FR-04, FR-18 | NFR-02, NFR-03, NFR-08 | Objective 1
// =============================================================================
const { Op } = require('sequelize');
const { sequelize, SalaryBand, SalaryBandReference, SalaryPolicySetting } = require('../models');
const { createAuditLog } = require('../utils/auditLogger');
const service = require('../services/salaryBandService');
const store   = require('../services/salaryPolicyContext');
const { describeReference } = require('../services/qualificationBar');

const MAPPING_CLASSES = ['DIRECT', 'APPROXIMATE', 'WEAK', 'COMPANY_SET'];
const REFERENCE_NOTE =
  'PRB 2026 is a public-sector pay reference. It is not a statutory minimum or a private-sector pay rule.';

const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
  && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const clientIp = (req) => req.ip || req.socket?.remoteAddress || null;
const fail = (res, status, message, code) => res.status(status).json({ success: false, ...(code ? { code } : {}), message });
const serverError = (res, tag, err) => {
  console.error(`[salaryBandController.${tag}]`, err.message);
  return fail(res, 500, 'Salary band request failed.');
};

const publicReference = (r) => ({
  prb_file: r.prb_file, source_url: r.source_url, prb_grade: r.prb_grade, prb_code: r.prb_code,
  printed_page: r.printed_page, pdf_page: r.pdf_page, scale_text: r.scale_text,
  qualification: r.qualification, conditional_progression: r.conditional_progression,
  // Derived beside the stored evidence (never replacing it): qualification_bar / qualification_bar_source_text are PRB source
  // context inside the printed scale (not a company rule); beyond_maximum_progression is progression BEYOND the printed maximum.
  ...describeReference(r),
});

// ── GET /guidance?job_title=…[&date=YYYY-MM-DD] — HR_ADMIN, SYSTEM_ADMIN ─────
const getGuidance = async (req, res) => {
  try {
    const title = String(req.query.job_title || '').trim();
    if (!title) return fail(res, 400, 'job_title is required.');
    const today = new Date().toISOString().slice(0, 10);
    const date = req.query.date === undefined ? today : req.query.date;
    if (!isDay(date)) return fail(res, 400, 'date must be a valid YYYY-MM-DD date.');

    const [minimum, settings] = await Promise.all([store.loadMinimum(date), store.loadSettings()]);
    const enforcing = service.enforcementActive(settings, date);
    // A missing band table is tolerated only while enforcement is off; otherwise "no band" would be misleading.
    const { rows, tableMissing } = await store.loadAllBandsForTitle(title, { tolerateMissingTable: !enforcing });
    const found = service.bandAvailability(rows, title, date);
    const band = found.band;
    const availability = tableMissing ? 'NOT_INSTALLED' : found.status;
    return res.json({
      success: true,
      data: {
        job_title: title,
        reference_date: date,
        configured_minimum: minimum,
        enforcement: {
          active: enforcing,
          enforcement_from: settings.enforcement_from,
          unmapped_title_policy: settings.unmapped_title_policy,
          ceiling_policy: settings.ceiling_policy,
        },
        availability,
        minimum_conflict: service.minimumConflict(band, minimum ? minimum.value : null),
        band: band ? {
          band_id: band.band_id, job_title: band.job_title,
          band_min_mur: Number(band.band_min_mur), band_max_mur: Number(band.band_max_mur),
          effective_from: band.effective_from, effective_to: band.effective_to, mapping_class: band.mapping_class,
          references: (band.references || []).map(publicReference),
          reference_note: REFERENCE_NOTE,
        } : null,
      },
    });
  } catch (err) {
    if (store.isMissingTable(err)) return fail(res, 503, 'Salary band tables are not installed, but company-band enforcement is active.');
    return serverError(res, 'getGuidance', err);
  }
};

// ── GET / — SYSTEM_ADMIN ─────────────────────────────────────────────────────
const listBands = async (req, res) => {
  try {
    const where = {};
    if (req.query.status) {
      if (!['PROPOSED', 'APPROVED', 'RETIRED'].includes(req.query.status)) return fail(res, 400, 'Invalid status filter.');
      where.status = req.query.status;
    }
    if (req.query.q) where.job_title_normalised = { [Op.like]: `%${service.normaliseTitle(req.query.q)}%` };
    const rows = await SalaryBand.findAll({
      where, order: [['job_title_normalised', 'ASC'], ['effective_from', 'DESC']],
      include: [{ model: SalaryBandReference, as: 'references' }],
    });
    // Same separation as the guidance endpoint, so the admin page never labels a qualification bar as progression beyond the band.
    const data = rows.map((row) => {
      const j = row.toJSON();
      j.references = (j.references || []).map((r) => ({ ...r, ...describeReference(r) }));
      return j;
    });
    return res.json({ success: true, count: data.length, data, reference_note: REFERENCE_NOTE });
  } catch (err) {
    if (store.isMissingTable(err)) return fail(res, 503, 'Salary band tables are not installed yet.');
    return serverError(res, 'listBands', err);
  }
};

// ── POST / — SYSTEM_ADMIN. Always creates a PROPOSED band. ───────────────────
const createBand = async (req, res) => {
  try {
    const b = req.body || {};
    const title = String(b.job_title || '').trim().replace(/\s+/g, ' ');
    if (!title || title.length > 150) return fail(res, 400, 'job_title is required (max 150 characters).');
    const min = Number(b.band_min_mur), max = Number(b.band_max_mur);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max < min) {
      return fail(res, 400, 'band_min_mur and band_max_mur must be numbers with 0 < min <= max.');
    }
    if (!isDay(b.effective_from)) return fail(res, 400, 'effective_from must be a valid YYYY-MM-DD date.');
    if (b.effective_to !== undefined && b.effective_to !== null) {
      if (!isDay(b.effective_to) || b.effective_to <= b.effective_from) return fail(res, 400, 'effective_to must be a valid date after effective_from.');
    }
    const mappingClass = b.mapping_class === undefined ? 'COMPANY_SET' : b.mapping_class;
    if (!MAPPING_CLASSES.includes(mappingClass)) return fail(res, 400, `mapping_class must be one of ${MAPPING_CLASSES.join(', ')}.`);
    const refs = b.references === undefined ? [] : b.references;
    if (!Array.isArray(refs) || refs.length > 10) return fail(res, 400, 'references must be an array of at most 10 items.');
    for (const r of refs) {
      if (!r || !r.prb_file || !r.source_url || !r.prb_grade || !r.scale_text
        || !Number.isInteger(r.printed_page) || !Number.isInteger(r.pdf_page)) {
        return fail(res, 400, 'Each reference needs prb_file, source_url, prb_grade, scale_text, printed_page and pdf_page.');
      }
    }

    const normalised = service.normaliseTitle(title);
    const dup = await SalaryBand.findOne({ where: { job_title_normalised: normalised, effective_from: b.effective_from } });
    if (dup) return fail(res, 409, 'A band for this job title already exists with that effective_from date.');

    const band = await sequelize.transaction(async (t) => {
      const created = await SalaryBand.create({
        job_title: title, job_title_normalised: normalised, band_min_mur: min, band_max_mur: max,
        effective_from: b.effective_from, effective_to: b.effective_to || null,
        status: 'PROPOSED', mapping_class: mappingClass, prb_scale_key: b.prb_scale_key || null,
      }, { transaction: t });
      for (const r of refs) {
        await SalaryBandReference.create({
          band_id: created.band_id, prb_file: r.prb_file, source_url: r.source_url, prb_grade: r.prb_grade,
          prb_code: r.prb_code || null, printed_page: r.printed_page, pdf_page: r.pdf_page, scale_text: r.scale_text,
          qualification: r.qualification || null, conditional_progression: r.conditional_progression || null,
        }, { transaction: t });
      }
      return created;
    });

    await createAuditLog({
      userId: req.user.user_id, actionType: 'SALARY_BAND_CREATED', ipAddress: clientIp(req),
      description: `Proposed salary band for "${title}": ${min}-${max} MUR effective ${b.effective_from} (band ${band.band_id}, PROPOSED).`,
    });
    return res.status(201).json({ success: true, message: 'Salary band created as PROPOSED.', data: band });
  } catch (err) { return serverError(res, 'createBand', err); }
};

// ── POST /:id/approve — SYSTEM_ADMIN. PROPOSED -> APPROVED, closes the previous version. ──
const approveBand = async (req, res) => {
  try {
    const result = await sequelize.transaction(async (t) => {
      const band = await SalaryBand.findByPk(req.params.id, { transaction: t });
      if (!band) return { status: 404, message: 'Salary band not found.' };
      if (band.status !== 'PROPOSED') return { status: 409, message: `Only a PROPOSED band can be approved (this one is ${band.status}).` };

      // Versioning: end the earlier approved version when this one starts, and end this one
      // when a later approved version already exists.
      const earlier = await SalaryBand.findAll({ where: {
        job_title_normalised: band.job_title_normalised, status: 'APPROVED', effective_from: { [Op.lt]: band.effective_from },
        [Op.or]: [{ effective_to: null }, { effective_to: { [Op.gt]: band.effective_from } }],
      }, transaction: t });
      for (const e of earlier) await e.update({ effective_to: band.effective_from }, { transaction: t });
      const later = await SalaryBand.findOne({ where: {
        job_title_normalised: band.job_title_normalised, status: 'APPROVED', effective_from: { [Op.gt]: band.effective_from },
      }, order: [['effective_from', 'ASC']], transaction: t });
      const patch = { status: 'APPROVED', approved_by: req.user.user_id, approved_at: new Date() };
      if (later && (!band.effective_to || band.effective_to > later.effective_from)) patch.effective_to = later.effective_from;
      await band.update(patch, { transaction: t });
      return { status: 200, band, closed: earlier.length };
    });
    if (result.status !== 200) return fail(res, result.status, result.message);

    await createAuditLog({
      userId: req.user.user_id, actionType: 'SALARY_BAND_APPROVED', ipAddress: clientIp(req),
      description: `Approved salary band ${result.band.band_id} for "${result.band.job_title}" (${result.band.band_min_mur}-${result.band.band_max_mur} MUR from ${result.band.effective_from}). Approval does not switch enforcement on.`,
    });
    return res.json({ success: true, message: 'Salary band approved.', data: result.band });
  } catch (err) { return serverError(res, 'approveBand', err); }
};

// ── POST /:id/retire — SYSTEM_ADMIN. PROPOSED or APPROVED -> RETIRED. ─────────
const retireBand = async (req, res) => {
  try {
    const band = await SalaryBand.findByPk(req.params.id);
    if (!band) return fail(res, 404, 'Salary band not found.');
    if (band.status === 'RETIRED') return fail(res, 409, 'This band is already RETIRED.');
    const was = band.status;
    await band.update({ status: 'RETIRED' });
    await createAuditLog({
      userId: req.user.user_id, actionType: 'SALARY_BAND_RETIRED', ipAddress: clientIp(req),
      description: `Retired salary band ${band.band_id} for "${band.job_title}" (was ${was}).`,
    });
    return res.json({ success: true, message: 'Salary band retired.', data: band });
  } catch (err) { return serverError(res, 'retireBand', err); }
};

// ── GET /settings and PUT /settings — SYSTEM_ADMIN ───────────────────────────
const getSettings = async (_req, res) => {
  try {
    return res.json({ success: true, data: await store.loadSettings() });
  } catch (err) { return serverError(res, 'getSettings', err); }
};

const updateSettings = async (req, res) => {
  try {
    const b = req.body || {};
    const allowed = {
      unmapped_title_policy: ['BLOCK', 'WARN'], ceiling_policy: ['HARD', 'WARN'], clear_policy: ['ALLOW', 'BLOCK'],
    };
    const patch = {};
    if (Object.prototype.hasOwnProperty.call(b, 'enforcement_from')) {
      if (b.enforcement_from !== null && !isDay(b.enforcement_from)) return fail(res, 400, 'enforcement_from must be null (off) or a valid YYYY-MM-DD date.');
      patch.enforcement_from = b.enforcement_from;
    }
    for (const [k, values] of Object.entries(allowed)) {
      if (b[k] !== undefined) {
        if (!values.includes(b[k])) return fail(res, 400, `${k} must be one of ${values.join(', ')}.`);
        patch[k] = b[k];
      }
    }
    if (!Object.keys(patch).length) return fail(res, 400, 'No settings supplied.');

    const before = await store.loadSettings();
    const after = { ...before, ...patch };
    if (after.enforcement_from && after.unmapped_title_policy === 'BLOCK') {
      const approved = await SalaryBand.count({ where: { status: 'APPROVED' } });
      if (approved === 0) return fail(res, 409, 'Enforcement with unmapped_title_policy BLOCK would reject every salary because no band is APPROVED.');
    }
    let row = await SalaryPolicySetting.findOne({ where: { setting_id: 1 } });
    if (row) await row.update({ ...patch, updated_by: req.user.user_id });
    else row = await SalaryPolicySetting.create({
      setting_id: 1, enforcement_from: after.enforcement_from, unmapped_title_policy: after.unmapped_title_policy,
      ceiling_policy: after.ceiling_policy, clear_policy: after.clear_policy, updated_by: req.user.user_id,
    });

    const show = (s) => `enforcement_from=${s.enforcement_from || 'off'}, unmapped=${s.unmapped_title_policy}, ceiling=${s.ceiling_policy}, clear=${s.clear_policy}`;
    await createAuditLog({
      userId: req.user.user_id, actionType: 'SALARY_POLICY_UPDATED', ipAddress: clientIp(req),
      description: `Salary band policy changed. Before: ${show(before)}. After: ${show(after)}.`,
    });
    return res.json({ success: true, message: 'Salary band policy updated.', data: await store.loadSettings() });
  } catch (err) {
    if (store.isMissingTable(err)) return fail(res, 503, 'Salary band tables are not installed yet.');
    return serverError(res, 'updateSettings', err);
  }
};

module.exports = { getGuidance, listBands, createBand, approveBand, retireBand, getSettings, updateSettings, _publicReference: publicReference };
