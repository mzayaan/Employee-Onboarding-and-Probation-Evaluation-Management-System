'use strict';
// =============================================================================
// src/services/salaryBandService.js
//
// Pure decision logic for salary validation. No database access: the caller
// (middleware/validateSalaryPolicy.js) loads the existing record, the configured
// minimum, the company bands and the policy settings, then calls decide().
//
// TWO SEPARATE POLICIES
//   1. Configured minimum (SystemConfig.min_salary_mur, by effective date).
//      Always applied to a resulting salary that is being written, whether or
//      not company-band enforcement is on.
//   2. Company salary bands (salary_bands, status APPROVED only). Applied only
//      when salary_policy_settings.enforcement_from is set and the reference
//      date is on or after it. PRB 2026 is a public-sector reference behind a
//      band, never a rule in itself. Conditional PRB progression is not part of
//      a band and is never used here.
//
// SALARY INTENT on an update
//   KEEP  - the salary key is absent or undefined: the stored salary is retained.
//   SET   - a value is supplied: it replaces the stored salary.
//   CLEAR - the key is present as null or an empty/blank string.
//
// WHEN A WRITE IS EVALUATED
//   The RESULTING record (resulting title + resulting salary) is evaluated only
//   if it has a salary and the write is a create/contract, or changes the salary,
//   or changes the title. An update that changes neither (for example a phone
//   number edit) is never evaluated, so unchanged legacy records stay editable.
//
// Codes (HTTP 400): SALARY_BELOW_CONFIGURED_MINIMUM, JOB_TITLE_UNMAPPED,
// SALARY_BELOW_BAND_MINIMUM, SALARY_ABOVE_BAND_MAXIMUM, SALARY_CLEAR_NOT_ALLOWED.
// Warnings: JOB_TITLE_UNMAPPED, SALARY_ABOVE_BAND_MAXIMUM.
//
// FR-04, FR-18, NFR-02, NFR-08 | Objective 1
// =============================================================================

// Amounts are DECIMAL(10,2): compare and persist in whole cents so what is validated is what is stored.
const MAX_SALARY = 99999999.99;
const toCents = (n) => Math.round(Number(n) * 100);
const sameAmount = (a, b) => toCents(a) === toCents(b);

/**
 * Canonical form of a submitted salary, the single value that is both validated and persisted.
 *   KEEP  key absent/undefined                       -> { intent:'KEEP' }
 *   CLEAR null, '' or blank string                   -> { intent:'CLEAR', value:null }
 *   SET   finite number/numeric string, 0..99999999.99, at most 2 decimals -> { intent:'SET', value:<number> }
 * Anything else returns { error }. More than two decimals is refused rather than rounded: the
 * database would round it silently, so a value just below the minimum could be stored as the minimum.
 */
function canonicaliseSalary(body, key = 'salary') {
  const intent = salaryIntent(body, key);
  if (intent !== 'SET') return { intent, value: intent === 'CLEAR' ? null : undefined };
  const raw = body[key];
  if (typeof raw !== 'number' && typeof raw !== 'string') return { error: `${key} must be a valid finite number.` };
  const text = String(raw).trim();
  const n = Number(text);
  if (!Number.isFinite(n)) return { error: `${key} must be a valid finite number.` };
  if (n < 0) return { error: `${key} must not be negative.` };
  if (n > MAX_SALARY) return { error: `${key} must not exceed ${MAX_SALARY}.` };
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return { error: `${key} must have at most 2 decimal places.` };
  return { intent: 'SET', value: Math.round(n * 100) / 100 };
}

const normaliseTitle = (t) => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();
const isoDay = (d) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
const toDate = (d) => new Date(`${isoDay(d)}T00:00:00Z`);

/**
 * Reference date, matching what validateSalary used before this service.
 *   create   : max(today, start_date); start_date counts only if it is a future YYYY-MM-DD string.
 *   update   : today.
 *   contract : today. Contract has no start-date column; its stored creation date is created_at,
 *              set to new Date() on insert, so today equals that date.
 */
function referenceDateFor(path, { today, startDate } = {}) {
  const t = isoDay(today);
  if (path === 'create' && typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDate) && startDate > t) return startDate;
  return t;
}

function salaryIntent(body, key = 'salary') {
  if (!body || !Object.prototype.hasOwnProperty.call(body, key) || body[key] === undefined) return 'KEEP';
  const v = body[key];
  if (v === null || String(v).trim() === '') return 'CLEAR';
  return 'SET';
}

/**
 * existing : stored { title, salary } or null on create.
 * incoming : { title?, salary? } (undefined or blank title = unchanged); salary key follows salaryIntent.
 */
function planEvaluation(existing, incoming) {
  const intent = salaryIntent(incoming, 'salary');
  const titleGiven = incoming.title !== undefined && incoming.title !== null && String(incoming.title).trim() !== '';
  const resultingTitle = titleGiven ? String(incoming.title).trim() : (existing ? existing.title : incoming.title);
  let resultingSalary;
  if (intent === 'SET') resultingSalary = Number(incoming.salary);
  else if (intent === 'CLEAR') resultingSalary = null;
  else resultingSalary = existing && existing.salary !== null && existing.salary !== undefined ? Number(existing.salary) : null;

  const titleChanged = !!existing && titleGiven && normaliseTitle(existing.title) !== normaliseTitle(incoming.title);
  const salaryChanged = intent === 'SET' && (!existing || existing.salary === null || existing.salary === undefined || !sameAmount(existing.salary, resultingSalary));
  const clearAttempt = intent === 'CLEAR' && !!existing && existing.salary !== null && existing.salary !== undefined;
  const evaluate = resultingSalary !== null && Number.isFinite(resultingSalary) && (!existing ? true : (salaryChanged || titleChanged));
  return { intent, resulting: { title: resultingTitle, salary: resultingSalary }, titleChanged, salaryChanged, evaluate, clearAttempt };
}

function findBand(bands, title, referenceDate) {
  const key = normaliseTitle(title);
  const d = toDate(referenceDate);
  return (bands || [])
    .filter((b) => b.status === 'APPROVED' && (b.job_title_normalised || normaliseTitle(b.job_title)) === key)
    .filter((b) => toDate(b.effective_from) <= d && (!b.effective_to || toDate(b.effective_to) > d))
    .sort((a, b) => toDate(b.effective_from) - toDate(a.effective_from))[0] || null;
}

/**
 * Why a title does or does not have a usable band on a reference date. Pure.
 *   AVAILABLE          an APPROVED band is in force (this is the only status that drives the salary slider)
 *   NOT_YET_EFFECTIVE  an APPROVED band exists but starts after the date
 *   EXPIRED            an APPROVED band existed but ended on or before the date
 *   AWAITING_APPROVAL  only PROPOSED rows exist (never applied)
 *   RETIRED            only RETIRED rows exist
 *   NONE               no row at all for the title (unresolved or not loaded)
 * Never falls back to another title or to the configured minimum.
 */
function bandAvailability(rows, title, referenceDate) {
  const key = normaliseTitle(title);
  const own = (rows || []).filter((b) => (b.job_title_normalised || normaliseTitle(b.job_title)) === key);
  const band = findBand(own, title, referenceDate);
  if (band) return { status: 'AVAILABLE', band };
  const d = toDate(referenceDate);
  const approved = own.filter((b) => b.status === 'APPROVED');
  if (approved.some((b) => toDate(b.effective_from) > d)) return { status: 'NOT_YET_EFFECTIVE', band: null };
  if (approved.length) return { status: 'EXPIRED', band: null };
  if (own.some((b) => b.status === 'PROPOSED')) return { status: 'AWAITING_APPROVAL', band: null };
  if (own.some((b) => b.status === 'RETIRED')) return { status: 'RETIRED', band: null };
  return { status: 'NONE', band: null };
}

/**
 * Relationship between a band and the configured minimum salary. The sourced figures are never altered:
 * a conflict is reported so that the interface does not pre-fill a salary the server would refuse.
 * Returns null (no conflict) or { kind: 'MIN_BELOW_CONFIGURED' | 'MAX_BELOW_CONFIGURED', ... }.
 */
function minimumConflict(band, configuredMinimum) {
  if (!band || configuredMinimum === null || configuredMinimum === undefined) return null;
  const min = Number(band.band_min_mur); const max = Number(band.band_max_mur); const floor = Number(configuredMinimum);
  if (max < floor) return { kind: 'MAX_BELOW_CONFIGURED', band_min_mur: min, band_max_mur: max, configured_minimum: floor };
  if (min < floor) return { kind: 'MIN_BELOW_CONFIGURED', band_min_mur: min, band_max_mur: max, configured_minimum: floor };
  return null;
}

const money = (n) => `Rs ${Number(n).toLocaleString('en-MU')}`;

/** True when company-band enforcement applies on the reference date. */
function enforcementActive(settings, referenceDate) {
  return !!(settings && settings.enforcement_from) && toDate(referenceDate) >= toDate(settings.enforcement_from);
}

/**
 * Policy 1: the configured minimum. Independent of company-band enforcement.
 * minimum: { value, effective_date } | number | null (no row = check skipped).
 */
function checkConfiguredMinimum({ salary, minimum, fieldName = 'salary' }) {
  const value = minimum && typeof minimum === 'object' ? Number(minimum.value) : Number(minimum);
  if (minimum === null || minimum === undefined || !Number.isFinite(value)) return null;
  if (Number(salary) < value) {
    const eff = minimum && typeof minimum === 'object' && minimum.effective_date ? ` (effective ${minimum.effective_date})` : '';
    return { ok: false, code: 'SALARY_BELOW_CONFIGURED_MINIMUM',
      message: `${fieldName} of ${Number(salary)} MUR is below the configured minimum of ${value} MUR${eff}.` };
  }
  return null;
}

/** Policy 2: the company band. Caller has already established that enforcement is active. */
function checkCompanyBand({ title, salary, referenceDate, bands, settings }) {
  const result = { ok: true, warnings: [] };
  const amount = Number(salary);
  const band = findBand(bands, title, referenceDate);
  if (!band) {
    if (settings.unmapped_title_policy === 'BLOCK') {
      return { ok: false, code: 'JOB_TITLE_UNMAPPED', warnings: [],
        message: `No approved salary band exists for "${title}". Ask the System Administrator to add one.` };
    }
    result.warnings.push('JOB_TITLE_UNMAPPED');
    return result;
  }
  result.band = band;
  if (amount < Number(band.band_min_mur)) {
    return { ...result, ok: false, code: 'SALARY_BELOW_BAND_MINIMUM',
      message: `Salary ${money(amount)} is below the minimum ${money(band.band_min_mur)} of the company band for ${title}.` };
  }
  if (amount > Number(band.band_max_mur)) {
    if (settings.ceiling_policy === 'HARD') {
      return { ...result, ok: false, code: 'SALARY_ABOVE_BAND_MAXIMUM',
        message: `Salary ${money(amount)} is above the maximum ${money(band.band_max_mur)} of the company band for ${title}.` };
    }
    result.warnings.push('SALARY_ABOVE_BAND_MAXIMUM');
  }
  return result;
}

/**
 * Check one RESULTING record: configured minimum always, then company band if enforcement is active.
 */
function evaluateSalary({ title, salary, referenceDate, minimum, configuredMinimum, bands, settings, fieldName }) {
  const min = minimum !== undefined ? minimum : configuredMinimum;
  const failMin = checkConfiguredMinimum({ salary, minimum: min, fieldName });
  if (failMin) return { ...failMin, warnings: [], enforcement: enforcementActive(settings, referenceDate) ? 'ON' : 'OFF' };
  if (!enforcementActive(settings, referenceDate)) return { ok: true, warnings: [], enforcement: 'OFF' };
  return { ...checkCompanyBand({ title, salary, referenceDate, bands, settings }), enforcement: 'ON' };
}

/**
 * Full decision for one write. path is 'create' | 'update' | 'contract'.
 * For 'contract', pass existing = null and incoming = { title: <employee job title>, salary: basic_salary_mur }.
 */
function decide({ path, existing, incoming, today, startDate, minimum, configuredMinimum, bands, settings, fieldName }) {
  const plan = planEvaluation(path === 'update' ? existing : null, incoming);
  const referenceDate = referenceDateFor(path, { today, startDate });
  if (plan.clearAttempt && enforcementActive(settings, referenceDate) && settings.clear_policy === 'BLOCK') {
    return { ok: false, code: 'SALARY_CLEAR_NOT_ALLOWED', message: 'The recorded salary cannot be cleared.', warnings: [], plan, referenceDate };
  }
  if (!plan.evaluate) return { ok: true, warnings: [], enforcement: 'SKIPPED', plan, referenceDate };
  const r = evaluateSalary({ title: plan.resulting.title, salary: plan.resulting.salary, referenceDate, minimum, configuredMinimum, bands, settings, fieldName });
  return { ...r, plan, referenceDate };
}

module.exports = {
  MAX_SALARY, toCents, sameAmount, canonicaliseSalary,
  normaliseTitle, referenceDateFor, salaryIntent, planEvaluation, findBand, bandAvailability, minimumConflict, enforcementActive,
  checkConfiguredMinimum, checkCompanyBand, evaluateSalary, decide,
};
