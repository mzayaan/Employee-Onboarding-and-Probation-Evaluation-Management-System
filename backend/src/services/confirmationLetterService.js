'use strict';
// =============================================================================
// src/services/confirmationLetterService.js
//
// Eligibility, content allowlist, snapshot and issuance for the employee-facing employment confirmation
// letter. Separate from the internal HR evaluation report.
//
// ELIGIBILITY (assertGate): the letter is tied to ONE final_recommendations row, which must be
//   approval_status = APPROVED, recommendation_type = CONFIRM, with a Director and a Director decision
//   timestamp, linked to a probation period (status CONFIRMED) that belongs to the same employee.
//   EmployeeProfile.employment_status = PERMANENT is NOT sufficient on its own (other workflows set it);
//   it is only cross-checked. Pending, returned, EXTEND and DISMISS recommendations never qualify.
//
// CONTENT (buildSnapshot): an explicit allowlist, assembled field by field from the employee, user, department,
//   contract, schedule policy and company settings. Nothing is copied wholesale from a record, so evaluation
//   scores, criteria, weights, notes, self-assessments, recommendation rationale, revision history, NIC,
//   banking and tax details cannot enter a letter.
//
// TERMS: confirmation date = the Director's approval date in Mauritius time (UTC+4). Issuance time is the
//   server clock, recorded separately. Contract term is the EMPLOYMENT term (fixed-term end date or open-ended),
//   never the probation duration or an extension. A Fixed-Term / Contract employee keeps the real end date; if
//   it is missing the letter is blocked rather than turned into open-ended employment. Salary is the signed
//   contract's basic salary (a PROBATIONARY contract is a valid source). Nothing is fabricated or rewritten.
//
// ISSUANCE (issue): one transaction, recommendation row locked, UNIQUE (rec_id): repeated or concurrent
//   requests return the same letter; any failure rolls back and leaves no letter. The snapshot is immutable.
//
// PREVIEW BINDING: a preview returns a token = HMAC(rec_id + every material particular + the warning set).
//   Issuance recomputes it INSIDE the transaction from the live records (profile, contract, company details
//   locked FOR UPDATE) and refuses with 409 PREVIEW_STALE / PREVIEW_REQUIRED if it differs, so HR can only
//   issue what they previewed. Fields generated only at issuance (reference, issue time, issuer) are excluded.
//   An already issued letter is returned before this check, so retries stay idempotent.
//
// FR-15, FR-16, FR-18 | NFR-02, NFR-03, NFR-08 | Objectives 1 and 3
// =============================================================================

const crypto = require('crypto');
const { describeSchedule, scheduleForHours, normaliseHours } = require('../config/workSchedulePolicy');
const { printedStrings, unsupportedCharacters } = require('../utils/confirmationLetterPdf');

const MAURITIUS_TZ = 'Indian/Mauritius';
const SNAPSHOT_VERSION = 1;

/** 'YYYY-MM-DD' for an instant, in Mauritius time. */
function mauritiusDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: MAURITIUS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const toCents = (n) => Math.round(Number(n) * 100);
const dayString = (v) => (v == null ? null : (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10));
const isBlank = (v) => v == null || String(v).trim() === '';
const squash = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(iso ?? '');
};
const formatMur = (n) => `Rs ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (MUR) per month`;

// Company identity and authorised-signatory details are OPTIONAL. Nothing is required for eligibility, preview or
// issuance; whatever is present is printed and whatever is absent is omitted. Nothing is ever invented.
const REQUIRED_SETTINGS = Object.freeze([]);
const OPTIONAL_SETTINGS = Object.freeze([
  ['legal_name', 'company name'],
  ['registered_address', 'registered address'],
  ['registration_number', 'registration number'],
  ['signatory_name', 'signatory name'],
  ['signatory_title', 'signatory title'],
]);

const EMPLOYMENT_TERM = Object.freeze({ Permanent: 'OPEN_ENDED', 'Fixed-Term / Contract': 'FIXED_TERM' });

// ─── Errors for absent letter tables ────────────────────────────────────────────────────────
const TABLES_MESSAGE = 'The confirmation letter tables are not installed yet. Run the prepared 20261210_confirmation_letters.sql migration.';
function isMissingTable(err) {
  const code = err?.original?.code || err?.parent?.code || err?.code;
  return code === 'ER_NO_SUCH_TABLE' || /doesn't exist/i.test(String(err?.original?.message || err?.parent?.message || ''));
}
class LetterTablesNotInstalledError extends Error {
  constructor() { super(TABLES_MESSAGE); this.name = 'LetterTablesNotInstalledError'; this.code = 'LETTER_TABLES_NOT_INSTALLED'; }
}
const guardTables = async (fn) => {
  try { return await fn(); } catch (err) { if (isMissingTable(err)) throw new LetterTablesNotInstalledError(); throw err; }
};

// ─── Snapshot helpers ───────────────────────────────────────────────────────────────────────
function canonicalise(value) {
  if (Array.isArray(value)) return value.map(canonicalise);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((acc, k) => { acc[k] = canonicalise(value[k]); return acc; }, {});
  }
  return value;
}
const canonicalJson = (value) => JSON.stringify(canonicalise(value));
const hashSnapshot = (snapshot) => crypto.createHash('sha256').update(canonicalJson(snapshot)).digest('hex');
const parseSnapshot = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
/** True when the stored snapshot still matches its hash (detects tampering or accidental edits). */
const verifySnapshot = (row) => {
  try { return hashSnapshot(parseSnapshot(row.snapshot_json)) === row.snapshot_hash; } catch { return false; }
};
const referenceFor = (recId, issuedAt) => `CL-${mauritiusDate(issuedAt).slice(0, 4)}-${String(recId).padStart(6, '0')}`;

// Fields created only when the letter is issued: never part of what HR previews.
const ISSUANCE_ONLY = ['reference_no', 'issued_at', 'issued_date', 'issuer'];
/** Canonical text of everything material to the letter plus the warnings HR must acknowledge. */
function previewFingerprint(snapshot, warnings = []) {
  const material = Object.fromEntries(Object.entries(snapshot).filter(([k]) => !ISSUANCE_ONLY.includes(k)));
  return canonicalJson({ material, warnings: warnings.map((w) => ({ code: w.code, message: w.message })) });
}
/** Server-verifiable token HR carries from preview to issue. Bound to the recommendation. */
function previewToken(recId, snapshot, warnings = []) {
  return crypto.createHmac('sha256', String(process.env.JWT_SECRET || ''))
    .update(`confirmation-letter-preview:${recId}:${previewFingerprint(snapshot, warnings)}`).digest('hex');
}
const tokensMatch = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !/^[0-9a-f]+$/.test(a)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
};

// ─── Settings ───────────────────────────────────────────────────────────────────────────────
/** Required letter settings that are missing. There are none: company details are optional. Kept so callers need not change. */
function settingsProblems(settings) {
  const missing = REQUIRED_SETTINGS.filter(([key]) => isBlank(settings?.[key]));
  return missing.length ? [{ code: 'LETTER_SETTINGS_INCOMPLETE', fields: missing.map(([key]) => key), message: 'Required letter details are missing.' }] : [];
}

/** Optional details that have not been entered (informational only; never a blocker). */
function unsetOptionalSettings(settings) {
  return OPTIONAL_SETTINGS.filter(([key]) => isBlank(settings?.[key])).map(([key]) => key);
}

// ─── Pure evaluation ────────────────────────────────────────────────────────────────────────
/**
 * Gate: is there an actual Director-approved CONFIRM recommendation linked to this employee and period?
 * Returns null when it passes, otherwise { status, code, message }.
 */
function assertGate({ rec, period, profile, user }) {
  const fail = (message) => ({ status: 409, code: 'NOT_APPROVED_CONFIRM', message });
  if (!rec) return { status: 404, code: 'RECOMMENDATION_NOT_FOUND', message: 'Recommendation not found.' };
  if (rec.approval_status !== 'APPROVED') return fail(`The recommendation is "${rec.approval_status}". A confirmation letter needs a Director-approved CONFIRM recommendation.`);
  if (rec.recommendation_type !== 'CONFIRM') return fail(`The approved recommendation is "${rec.recommendation_type}", not CONFIRM. No confirmation letter can be issued.`);
  if (!rec.director_id || !rec.director_decision_at) return fail('The recommendation has no recorded Director decision date.');
  if (!period || period.period_id !== rec.period_id) return fail('The recommendation is not linked to a probation period.');
  if (period.status !== 'CONFIRMED') return fail(`The probation period is "${period.status}", not CONFIRMED.`);
  if (!profile || profile.profile_id !== period.profile_id) return fail('The probation period does not belong to this employee record.');
  if (!user || user.user_id !== profile.user_id) return fail('The employee record has no matching user account.');
  return null;
}

/**
 * Collect blocking problems and acknowledgeable warnings, and the resolved particulars.
 * Never reads evaluation data: only the allowlisted employment fields.
 */
function evaluate({ rec, period, profile, user, department, contract, settings }) {
  const blocking = [];
  const warnings = [];
  const block = (code, message) => blocking.push({ code, message });

  blocking.push(...settingsProblems(settings));

  const confirmationDate = rec?.director_decision_at ? mauritiusDate(rec.director_decision_at) : null;
  if (!confirmationDate) block('DIRECTOR_APPROVAL_DATE_MISSING', 'The Director approval date is missing, so the confirmation date cannot be stated.');

  const name = squash([user?.first_name, user?.middle_name, user?.last_name].filter((p) => !isBlank(p)).join(' '));
  if (!squash(user?.first_name) || !squash(user?.last_name)) block('EMPLOYEE_NAME_MISSING', 'The employee has no first and last name on record.');

  const jobTitle = squash(profile?.job_title);
  if (!jobTitle) block('JOB_TITLE_MISSING', 'The employee profile has no job title. Set it on the employee profile.');

  const commencement = dayString(profile?.start_date);
  if (!commencement) block('START_DATE_MISSING', 'The employee profile has no employment commencement date.');
  else if (confirmationDate && commencement > confirmationDate) block('START_DATE_AFTER_CONFIRMATION', 'The commencement date is after the confirmation date. Correct the employee profile.');

  if (profile?.employment_status !== 'PERMANENT') {
    block('EMPLOYMENT_STATUS_MISMATCH', `The employee profile status is "${profile?.employment_status}" although the recommendation is approved as CONFIRM. Resolve the inconsistency before issuing.`);
  }
  if (period?.final_recommendation && period.final_recommendation !== 'CONFIRM') {
    block('PERIOD_RECOMMENDATION_MISMATCH', `The probation period records "${period.final_recommendation}" instead of CONFIRM. Resolve the inconsistency before issuing.`);
  }

  // Contract: the existing signed contract is the salary source. A PROBATIONARY contract is acceptable.
  let salary = null;
  if (!contract) {
    block('CONTRACT_REQUIRED', 'No contract exists for this employee, so the basic salary cannot be stated.');
  } else {
    if (!contract.signed_at) block('CONTRACT_UNSIGNED', 'The contract has not been signed. A letter can only state terms from a signed contract.');
    const amount = Number(contract.basic_salary_mur);
    if (!Number.isFinite(amount) || amount <= 0) block('CONTRACT_SALARY_INVALID', 'The contract has no valid basic salary.');
    else salary = Math.round(amount * 100) / 100;
    if (salary != null && profile?.salary_monthly != null && Number.isFinite(Number(profile.salary_monthly)) && toCents(profile.salary_monthly) !== toCents(salary)) {
      warnings.push({
        code: 'SALARY_MISMATCH',
        message: `The employee profile salary (Rs ${Number(profile.salary_monthly).toFixed(2)}) differs from the signed contract (Rs ${salary.toFixed(2)}). The letter states the signed contract salary.`,
      });
    }
  }

  // Employment term: the contract/employment term, never the probation length or an extension.
  const employmentType = squash(profile?.employment_type);
  let termKind = null;
  let endDate = null;
  if (!employmentType) {
    block('EMPLOYMENT_TYPE_MISSING', 'The employee profile has no employment type. Set it on the employee profile.');
  } else if (!EMPLOYMENT_TERM[employmentType]) {
    block('EMPLOYMENT_TYPE_UNSUPPORTED', `Employment type "${employmentType}" is not covered by this letter template. Prepare this confirmation manually.`);
  } else {
    termKind = EMPLOYMENT_TERM[employmentType];
    const ct = contract?.contract_type;
    const contractEnd = dayString(contract?.contract_end_date);
    if (contract && ((termKind === 'OPEN_ENDED' && ct === 'FIXED_TERM') || (termKind === 'FIXED_TERM' && ct === 'PERMANENT'))) {
      block('EMPLOYMENT_TERM_INCONSISTENT', `The profile employment type "${employmentType}" contradicts the ${ct} contract. Resolve the inconsistency; signed terms are not altered.`);
      termKind = null;
    } else if (termKind === 'OPEN_ENDED' && contractEnd) {
      block('EMPLOYMENT_TERM_INCONSISTENT', 'The employee is recorded as Permanent but the contract carries an end date. Resolve the inconsistency; the end date is not dropped silently.');
      termKind = null;
    } else if (termKind === 'FIXED_TERM') {
      if (!contract) { /* CONTRACT_REQUIRED already reported */ } else if (!contractEnd) {
        block('FIXED_TERM_END_DATE_MISSING', 'The employee is on a Fixed-Term / Contract basis but the contract has no end date. Confirming probation does not make it open-ended, so the letter is blocked.');
        termKind = null;
      } else if (confirmationDate && contractEnd <= confirmationDate) {
        block('FIXED_TERM_END_DATE_INVALID', 'The fixed-term contract end date is not after the confirmation date.');
        termKind = null;
      } else {
        endDate = contractEnd;
      }
    }
  }

  // Working schedule: the approved company schedule for the stored weekly hours.
  const hours = normaliseHours(profile?.weekly_working_hours);
  const schedule = hours == null ? null : scheduleForHours(hours);
  if (hours == null) block('WEEKLY_HOURS_MISSING', 'The employee profile has no weekly working hours, so the working schedule cannot be stated.');
  else if (!schedule) block('SCHEDULE_NOT_DEFINED', `${hours} hours per week is not one of the company schedule options, so no working schedule is defined.`);

  const particulars = {
    confirmationDate, name, jobTitle, commencement, employmentType, termKind, endDate, salary, schedule, hours,
    department: squash(department?.name),
  };
  return { blocking, warnings, particulars };
}

/** Build the allowlisted snapshot. Only called when evaluate() found no blocking problem. */
function buildSnapshot({ rec, period, profile, user, contract, settings: rawSettings, evaluation, issuer = null, issuedAt = null }) {
  const settings = rawSettings || {};
  const p = evaluation.particulars;
  const sched = p.schedule;
  const brk = sched.breaks[0];
  const term = p.termKind === 'FIXED_TERM'
    ? { kind: 'FIXED_TERM', end_date: p.endDate, text: `Fixed-term contract ending on ${longDate(p.endDate)}` }
    : { kind: 'OPEN_ENDED', end_date: null, text: 'Open-ended (permanent) employment with no fixed end date' };
  const snapshot = {
    schema_version: SNAPSHOT_VERSION,
    reference_no: issuedAt ? referenceFor(rec.rec_id, issuedAt) : null,
    issued_at: issuedAt ? new Date(issuedAt).toISOString() : null,
    issued_date: issuedAt ? mauritiusDate(issuedAt) : null,
    company: {
      legal_name: squash(settings.legal_name) || null,
      address: squash(settings.registered_address) || null,
      registration_number: squash(settings.registration_number) || null,
    },
    employee: { name: p.name, identifier: String(profile.profile_id) },
    job_title: p.jobTitle,
    department: p.department || null,
    commencement_date: p.commencement,
    confirmation_date: p.confirmationDate,
    employment_type: p.employmentType,
    contract_term: term,
    basic_monthly_salary_mur: p.salary.toFixed(2),
    salary_text: formatMur(p.salary),
    schedule: {
      weekly_hours: sched.weekly_hours,
      start: sched.start,
      finish: sched.finish,
      break: brk ? `${brk.minutes} min unpaid ${brk.label} (${brk.start}-${brk.end})` : null,
      summary: describeSchedule(sched.weekly_hours),
    },
    signatory: { name: squash(settings.signatory_name) || null, title: squash(settings.signatory_title) || null },
    source: {
      rec_id: rec.rec_id,
      period_id: period.period_id,
      profile_id: profile.profile_id,
      employee_user_id: user.user_id,
      contract_id: contract.contract_id,
    },
    issuer: issuer ? { user_id: issuer.user_id, name: squash(`${issuer.first_name || ''} ${issuer.last_name || ''}`) } : null,
  };
  return snapshot;
}

/** Characters the letter font cannot show are refused, never printed wrongly. */
function printableProblems(snapshot) {
  const bad = new Set();
  printedStrings(snapshot).forEach((s) => unsupportedCharacters(s).forEach((ch) => bad.add(ch)));
  if (!bad.size) return [];
  return [{
    code: 'TEXT_NOT_PRINTABLE',
    message: `The letter font cannot print these characters: ${[...bad].join(' ')}. Correct the name, title or company details.`,
  }];
}

// ─── Database-bound operations ──────────────────────────────────────────────────────────────
const models = () => require('../models');

async function loadSettings(transaction, lock) {
  const { CompanyLetterSetting } = models();
  const row = await guardTables(() => CompanyLetterSetting.findByPk(1, { transaction, lock }));
  return row ? (typeof row.toJSON === 'function' ? row.toJSON() : row) : {};
}

async function loadContext(rec, transaction, lock = false) {
  const { ProbationPeriod, EmployeeProfile, User, Department, Contract } = models();
  // When issuing, the records the letter is built from are read FOR UPDATE so they cannot change
  // between the preview check and the insert.
  const opts = { transaction, lock: lock && transaction ? transaction.LOCK.UPDATE : undefined };
  const period = rec ? await ProbationPeriod.findByPk(rec.period_id, opts) : null;
  const profile = period ? await EmployeeProfile.findByPk(period.profile_id, opts) : null;
  const user = profile ? await User.findByPk(profile.user_id, opts) : null;
  const department = profile?.department_id ? await Department.findByPk(profile.department_id, opts) : null;
  const contract = profile ? await Contract.findOne({ where: { profile_id: profile.profile_id }, ...opts }) : null;
  const settings = await loadSettings(transaction, opts.lock);
  return { rec, period, profile, user, department, contract, settings };
}

const summariseLetter = (row) => ({
  letter_id: row.letter_id,
  rec_id: row.rec_id,
  reference_no: row.reference_no,
  confirmation_date: dayString(row.confirmation_date),
  issued_at: row.issued_at instanceof Date ? row.issued_at.toISOString() : row.issued_at,
});

/**
 * Preview / eligibility for HR. Never writes. Returns
 * { gate, blocking, warnings, snapshot (reference and issue time not yet assigned), existing }.
 */
async function prepare(recId) {
  const { FinalRecommendation, ConfirmationLetter } = models();
  const rec = await FinalRecommendation.findByPk(recId);
  if (!rec) return { gate: { status: 404, code: 'RECOMMENDATION_NOT_FOUND', message: 'Recommendation not found.' }, blocking: [], warnings: [], snapshot: null, existing: null };
  const existing = await guardTables(() => ConfirmationLetter.findOne({ where: { rec_id: recId } }));
  const ctx = await loadContext(rec);
  const gate = assertGate(ctx);
  if (gate) return { gate, blocking: [], warnings: [], snapshot: null, existing: existing ? summariseLetter(existing) : null };
  const evaluation = evaluate(ctx);
  let snapshot = null;
  if (!evaluation.blocking.length) {
    snapshot = buildSnapshot({ ...ctx, evaluation });
    evaluation.blocking.push(...printableProblems(snapshot));
    if (evaluation.blocking.length) snapshot = null;
  }
  const token = snapshot ? previewToken(recId, snapshot, evaluation.warnings) : null;
  return { gate: null, blocking: evaluation.blocking, warnings: evaluation.warnings, snapshot, token, existing: existing ? summariseLetter(existing) : null, ctx };
}

/**
 * Issue (or return the already issued) letter for a recommendation. Idempotent and atomic.
 * @returns {Promise<{status:number, code?:string, message?:string, blocking?:object[], warnings?:object[], letter?:object, alreadyIssued?:boolean, acknowledged?:string[]}>}
 */
async function issue(recId, issuer, { acknowledgeWarnings = false, previewToken: supplied = null, now = new Date() } = {}) {
  const { sequelize, FinalRecommendation, ConfirmationLetter } = models();
  const t = await sequelize.transaction();
  let finished = false;
  const rollback = async () => { if (!finished) { finished = true; await t.rollback(); } };
  try {
    const rec = await FinalRecommendation.findByPk(recId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!rec) { await rollback(); return { status: 404, code: 'RECOMMENDATION_NOT_FOUND', message: 'Recommendation not found.' }; }

    // Already issued: return it unchanged, whatever has changed since (idempotent retry).
    const existing = await guardTables(() => ConfirmationLetter.findOne({ where: { rec_id: recId }, transaction: t }));
    if (existing) { await rollback(); return { status: 200, alreadyIssued: true, letter: existing }; }

    const ctx = await loadContext(rec, t, true);
    const gate = assertGate(ctx);
    if (gate) { await rollback(); return gate; }

    const evaluation = evaluate(ctx);
    let snapshot = null;
    if (!evaluation.blocking.length) {
      snapshot = buildSnapshot({ ...ctx, evaluation, issuer, issuedAt: now });
      evaluation.blocking.push(...printableProblems(snapshot));
    }
    if (evaluation.blocking.length) {
      await rollback();
      return { status: 422, code: evaluation.blocking[0].code, message: evaluation.blocking[0].message, blocking: evaluation.blocking, warnings: evaluation.warnings };
    }
    // Bind to what HR previewed: recomputed here, inside the transaction, from the locked live records.
    if (supplied === null || supplied === undefined || supplied === '') {
      await rollback();
      return { status: 409, code: 'PREVIEW_REQUIRED', message: 'Preview the letter before issuing it.', blocking: [], warnings: evaluation.warnings };
    }
    if (!tokensMatch(supplied, previewToken(recId, snapshot, evaluation.warnings))) {
      await rollback();
      return { status: 409, code: 'PREVIEW_STALE', message: 'The letter details changed since you previewed it. Nothing was issued. Preview the letter again and confirm any warnings again before issuing.', blocking: [], warnings: evaluation.warnings };
    }
    if (evaluation.warnings.length && acknowledgeWarnings !== true) {
      await rollback();
      return { status: 409, code: 'WARNINGS_NOT_ACKNOWLEDGED', message: 'Review the warnings and confirm them to issue the letter.', blocking: [], warnings: evaluation.warnings };
    }

    const acknowledged = evaluation.warnings.map((w) => w.code);
    const letter = await ConfirmationLetter.create({
      rec_id: rec.rec_id,
      period_id: ctx.period.period_id,
      profile_id: ctx.profile.profile_id,
      employee_user_id: ctx.user.user_id,
      contract_id: ctx.contract.contract_id,
      reference_no: snapshot.reference_no,
      confirmation_date: snapshot.confirmation_date,
      snapshot_json: snapshot,
      snapshot_hash: hashSnapshot(snapshot),
      warnings_acknowledged: acknowledged.length ? acknowledged : null,
      issued_by: issuer.user_id,
      issued_at: now,
    }, { transaction: t });

    finished = true;
    await t.commit();
    return { status: 201, letter, acknowledged, employeeUserId: ctx.user.user_id };
  } catch (err) {
    await rollback().catch(() => {});
    if (err?.name === 'SequelizeUniqueConstraintError') {
      // A concurrent request issued it first: return that letter.
      const existing = await ConfirmationLetter.findOne({ where: { rec_id: recId } });
      if (existing) return { status: 200, alreadyIssued: true, letter: existing };
    }
    throw err;
  }
}

module.exports = {
  MAURITIUS_TZ, REQUIRED_SETTINGS,
  mauritiusDate, longDate, formatMur, referenceFor,
  canonicalJson, hashSnapshot, verifySnapshot, parseSnapshot,
  settingsProblems, unsetOptionalSettings, OPTIONAL_SETTINGS, assertGate, evaluate, buildSnapshot, printableProblems,
  isMissingTable, guardTables, LetterTablesNotInstalledError, TABLES_MESSAGE,
  previewFingerprint, previewToken, tokensMatch,
  loadSettings, loadContext, prepare, issue, summariseLetter,
};
