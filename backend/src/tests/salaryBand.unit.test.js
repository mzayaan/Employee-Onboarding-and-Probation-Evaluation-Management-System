'use strict';
// Unit tests for services/salaryBandService.js (pure decision logic). No database.
const S = require('../services/salaryBandService');
const { normaliseTitle, referenceDateFor, salaryIntent, planEvaluation, findBand, evaluateSalary, decide } = S;

const band = (o = {}) => ({ job_title_normalised: 'accountant', band_min_mur: 41080, band_max_mur: 86750,
  effective_from: '2026-01-01', effective_to: null, status: 'APPROVED', ...o });
const ON = { enforcement_from: '2026-07-01', unmapped_title_policy: 'BLOCK', ceiling_policy: 'HARD', clear_policy: 'ALLOW' };
const base = { title: 'Accountant', salary: 50000, referenceDate: '2026-08-01', configuredMinimum: 17745, bands: [band()], settings: ON };
const ctx = { today: '2026-08-01', configuredMinimum: 17745, bands: [band(), band({ job_title_normalised: 'senior accountant', band_min_mur: 41080 })], settings: ON };

describe('band check (evaluateSalary)', () => {
  test('TC-SAL-001 normalises titles', () => expect(normaliseTitle('  Senior   Accountant ')).toBe('senior accountant'));
  // Policy separation: company-band enforcement being off never switches off the configured minimum.
  test('TC-SAL-002 company bands off while enforcement_from is null, configured minimum still applies', () => {
    const off = { ...ON, enforcement_from: null };
    const low = evaluateSalary({ ...base, salary: 1, settings: off });
    expect(low.ok).toBe(false); expect(low.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM'); expect(low.enforcement).toBe('OFF');
    const belowBand = evaluateSalary({ ...base, salary: 20000, settings: off }); // below the 41,080 band minimum, above 17,745
    expect(belowBand.ok).toBe(true); expect(belowBand.enforcement).toBe('OFF'); expect(belowBand.warnings).toEqual([]);
  });
  test('TC-SAL-003 off before the enforcement date', () =>
    expect(evaluateSalary({ ...base, salary: 1, referenceDate: '2026-06-30' }).enforcement).toBe('OFF'));
  test('TC-SAL-004 inside the band passes', () => expect(evaluateSalary(base).warnings).toEqual([]));
  test('TC-SAL-005 band minimum is inclusive', () => {
    expect(evaluateSalary({ ...base, salary: 41080 }).ok).toBe(true);
    expect(evaluateSalary({ ...base, salary: 41079.99 }).code).toBe('SALARY_BELOW_BAND_MINIMUM');
  });
  test('TC-SAL-006 band maximum is inclusive; above it blocks under HARD', () => {
    expect(evaluateSalary({ ...base, salary: 86750 }).ok).toBe(true);
    expect(evaluateSalary({ ...base, salary: 86750.01 }).code).toBe('SALARY_ABOVE_BAND_MAXIMUM');
  });
  test('TC-SAL-007 above the maximum only warns under WARN', () => {
    const r = evaluateSalary({ ...base, salary: 90000, settings: { ...ON, ceiling_policy: 'WARN' } });
    expect(r.ok).toBe(true); expect(r.warnings).toContain('SALARY_ABOVE_BAND_MAXIMUM');
  });
  test('TC-SAL-008 unmapped title blocks under BLOCK, warns under WARN', () => {
    expect(evaluateSalary({ ...base, title: 'Unicorn Wrangler' }).code).toBe('JOB_TITLE_UNMAPPED');
    expect(evaluateSalary({ ...base, title: 'Unicorn Wrangler', settings: { ...ON, unmapped_title_policy: 'WARN' } }).warnings).toContain('JOB_TITLE_UNMAPPED');
  });
  test('TC-SAL-009 PROPOSED and RETIRED bands are never used', () => {
    expect(findBand([band({ status: 'PROPOSED' })], 'Accountant', '2026-08-01')).toBeNull();
    expect(findBand([band({ status: 'RETIRED' })], 'Accountant', '2026-08-01')).toBeNull();
  });
  test('TC-SAL-010 effective dates select the version', () => {
    const v1 = band(); const v2 = band({ band_min_mur: 45000, effective_from: '2027-01-01' });
    expect(findBand([v1, v2], 'Accountant', '2026-12-31').band_min_mur).toBe(41080);
    expect(findBand([v1, v2], 'Accountant', '2027-01-01').band_min_mur).toBe(45000);
  });
  test('TC-SAL-011 configured minimum is its own rule: it wins when it exceeds the band minimum', () => {
    const r = evaluateSalary({ ...base, salary: 20000, configuredMinimum: 25000, bands: [band({ band_min_mur: 10000 })] });
    expect(r.ok).toBe(false); expect(r.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
    expect(evaluateSalary({ ...base, salary: 30000, configuredMinimum: 25000, bands: [band({ band_min_mur: 40000 })] }).code).toBe('SALARY_BELOW_BAND_MINIMUM');
  });
});

describe('salary intent: omitted versus clear', () => {
  test('TC-SAL-012 absent or undefined = KEEP; value = SET', () => {
    expect(salaryIntent({})).toBe('KEEP'); expect(salaryIntent({ salary: undefined })).toBe('KEEP');
    expect(salaryIntent({ salary: 50000 })).toBe('SET'); expect(salaryIntent({ salary: 0 })).toBe('SET');
  });
  test('TC-SAL-013 null, empty and blank = CLEAR', () => {
    expect(salaryIntent({ salary: null })).toBe('CLEAR'); expect(salaryIntent({ salary: '' })).toBe('CLEAR'); expect(salaryIntent({ salary: '  ' })).toBe('CLEAR');
  });
});

describe('plan: which resulting record is validated', () => {
  const stored = { title: 'Receptionist', salary: 30000 };
  test('TC-SAL-014 job-title-only update loads the stored salary and evaluates the resulting record', () => {
    const p = planEvaluation(stored, { title: 'Accountant' });
    expect(p.evaluate).toBe(true); expect(p.resulting).toEqual({ title: 'Accountant', salary: 30000 }); expect(p.intent).toBe('KEEP');
  });
  test('TC-SAL-015 title-only change is blocked when the stored salary is outside the new band', () => {
    const r = decide({ ...ctx, path: 'update', existing: stored, incoming: { title: 'Accountant' } });
    expect(r.ok).toBe(false); expect(r.code).toBe('SALARY_BELOW_BAND_MINIMUM');
  });
  test('TC-SAL-016 title-only change passes when the stored salary fits the new band', () => {
    const r = decide({ ...ctx, path: 'update', existing: { title: 'Receptionist', salary: 60000 }, incoming: { title: 'Accountant' } });
    expect(r.ok).toBe(true);
  });
  test('TC-SAL-017 title and salary corrected together are evaluated as one resulting record', () => {
    expect(decide({ ...ctx, path: 'update', existing: stored, incoming: { title: 'Accountant', salary: 50000 } }).ok).toBe(true);
  });
  test('TC-SAL-018 unrelated edit to an unchanged legacy record is not evaluated (even if out of band)', () => {
    const legacy = { title: 'Accountant', salary: 20000 };
    const r = decide({ ...ctx, path: 'update', existing: legacy, incoming: { phone: '5123 4567' } });
    expect(r.ok).toBe(true); expect(r.enforcement).toBe('SKIPPED'); expect(r.plan.evaluate).toBe(false);
  });
  test('TC-SAL-019 same salary and same title (different case) is not evaluated', () => {
    expect(decide({ ...ctx, path: 'update', existing: { title: 'Accountant', salary: 20000 }, incoming: { title: ' accountant ', salary: 20000 } }).plan.evaluate).toBe(false);
  });
  test('TC-SAL-020 title-only change on a record with no salary has nothing to evaluate', () => {
    const r = decide({ ...ctx, path: 'update', existing: { title: 'Receptionist', salary: null }, incoming: { title: 'Accountant' } });
    expect(r.ok).toBe(true); expect(r.plan.evaluate).toBe(false);
  });
  test('TC-SAL-021 omitted salary is not a clear: stored salary survives', () => {
    expect(planEvaluation(stored, { phone: 'x' }).resulting.salary).toBe(30000);
  });
  test('TC-SAL-022 explicit null is a clear attempt, allowed under ALLOW, no band evaluation', () => {
    const r = decide({ ...ctx, path: 'update', existing: stored, incoming: { salary: null } });
    expect(r.plan.clearAttempt).toBe(true); expect(r.plan.resulting.salary).toBeNull(); expect(r.ok).toBe(true);
  });
  test('TC-SAL-023 clear attempt is rejected under clear_policy BLOCK once enforcement is on', () => {
    const r = decide({ ...ctx, settings: { ...ON, clear_policy: 'BLOCK' }, path: 'update', existing: stored, incoming: { salary: '' } });
    expect(r.ok).toBe(false); expect(r.code).toBe('SALARY_CLEAR_NOT_ALLOWED');
  });
  test('TC-SAL-024 create without a salary is not evaluated; create with a salary is', () => {
    expect(decide({ ...ctx, path: 'create', incoming: { title: 'Accountant' } }).plan.evaluate).toBe(false);
    expect(decide({ ...ctx, path: 'create', incoming: { title: 'Accountant', salary: 30000 } }).code).toBe('SALARY_BELOW_BAND_MINIMUM');
  });
});

describe('reference dates match the existing validateSalary behaviour', () => {
  test('TC-SAL-025 create uses max(today, start_date): future start date wins', () =>
    expect(referenceDateFor('create', { today: '2026-08-01', startDate: '2026-09-15' })).toBe('2026-09-15'));
  test('TC-SAL-026 create uses today when start_date is past, today, absent or malformed', () => {
    for (const sd of ['2026-07-01', '2026-08-01', undefined, '15/09/2026', 20260915]) expect(referenceDateFor('create', { today: '2026-08-01', startDate: sd })).toBe('2026-08-01');
  });
  test('TC-SAL-027 update and contract always use today', () => {
    expect(referenceDateFor('update', { today: '2026-08-01', startDate: '2026-12-01' })).toBe('2026-08-01');
    expect(referenceDateFor('contract', { today: '2026-08-01' })).toBe('2026-08-01');
  });
  test('TC-SAL-028 a band that starts after today but on or before a future start date applies at creation', () => {
    const future = band({ effective_from: '2026-09-01' });
    const todayOnly = decide({ ...ctx, bands: [future], settings: { ...ON, unmapped_title_policy: 'BLOCK' }, path: 'update', existing: { title: 'X', salary: 1 }, incoming: { title: 'Accountant', salary: 50000 }, today: '2026-08-01' });
    expect(todayOnly.code).toBe('JOB_TITLE_UNMAPPED');
    const atCreate = decide({ ...ctx, bands: [future], path: 'create', incoming: { title: 'Accountant', salary: 50000 }, today: '2026-08-01', startDate: '2026-09-15' });
    expect(atCreate.ok).toBe(true); expect(atCreate.referenceDate).toBe('2026-09-15');
  });
  test('TC-SAL-029 contract path validates basic_salary_mur against the employee job title as a new row', () => {
    const r = decide({ ...ctx, path: 'contract', incoming: { title: 'Accountant', salary: 30000 } });
    expect(r.code).toBe('SALARY_BELOW_BAND_MINIMUM'); expect(r.referenceDate).toBe('2026-08-01');
  });
});

describe('correction pass 3: clear timing and configured minimum', () => {
  const stored50k = { title: 'Receptionist', salary: 50000 };
  const clearCtx = { ...ctx, settings: { ...ON, clear_policy: 'BLOCK', enforcement_from: '2027-01-01' } };

  // --- 1. salary clearing and the enforcement date ---------------------------------------------
  test('TC-SAL-030 REPRODUCTION: clear 50,000 -> null on 2026-08-01, BLOCK, enforcement_from 2027-01-01 stays allowed', () => {
    const r = decide({ ...clearCtx, today: '2026-08-01', path: 'update', existing: stored50k, incoming: { salary: null } });
    expect(r.plan.clearAttempt).toBe(true);
    expect(r.ok).toBe(true);
    expect(r.code).toBeUndefined();
  });
  test('TC-SAL-031 boundary: day before enforcement is allowed', () => {
    expect(decide({ ...clearCtx, today: '2026-12-31', path: 'update', existing: stored50k, incoming: { salary: null } }).ok).toBe(true);
  });
  test('TC-SAL-032 boundary: on the enforcement date the clear is blocked', () => {
    const r = decide({ ...clearCtx, today: '2027-01-01', path: 'update', existing: stored50k, incoming: { salary: '' } });
    expect(r.ok).toBe(false); expect(r.code).toBe('SALARY_CLEAR_NOT_ALLOWED');
  });
  test('TC-SAL-033 boundary: after the enforcement date the clear is blocked', () => {
    expect(decide({ ...clearCtx, today: '2027-01-02', path: 'update', existing: stored50k, incoming: { salary: null } }).code).toBe('SALARY_CLEAR_NOT_ALLOWED');
  });
  test('TC-SAL-034 BLOCK with enforcement_from null never blocks a clear', () => {
    expect(decide({ ...clearCtx, settings: { ...ON, clear_policy: 'BLOCK', enforcement_from: null }, path: 'update', existing: stored50k, incoming: { salary: null } }).ok).toBe(true);
  });
  test('TC-SAL-035 ALLOW policy permits a clear after the enforcement date', () => {
    expect(decide({ ...clearCtx, settings: { ...ON, clear_policy: 'ALLOW', enforcement_from: '2027-01-01' }, today: '2027-06-01', path: 'update', existing: stored50k, incoming: { salary: null } }).ok).toBe(true);
  });
  test('TC-SAL-036 clearing a record that has no salary is not a clear attempt and is never blocked', () => {
    const r = decide({ ...clearCtx, today: '2027-06-01', path: 'update', existing: { title: 'Receptionist', salary: null }, incoming: { salary: null } });
    expect(r.plan.clearAttempt).toBe(false); expect(r.ok).toBe(true);
  });

  // --- 2. configured minimum survives a job-title-only change ----------------------------------
  const lowRec = { title: 'Receptionist', salary: 10000 };
  const noBands = { ...ctx, bands: [], settings: { ...ON, unmapped_title_policy: 'WARN' } };
  test('TC-SAL-037 REPRODUCTION: title-only change to an unmapped title fails the configured minimum (no bands, WARN)', () => {
    const r = decide({ ...noBands, path: 'update', existing: lowRec, incoming: { title: 'Unmapped Job' } });
    expect(r.plan.intent).toBe('KEEP'); expect(r.plan.resulting).toEqual({ title: 'Unmapped Job', salary: 10000 });
    expect(r.ok).toBe(false); expect(r.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
  });
  test('TC-SAL-038 an unmapped band does not bypass the minimum when a salary is SET below it', () => {
    const r = decide({ ...noBands, path: 'update', existing: { title: 'X', salary: 30000 }, incoming: { title: 'Unmapped Job', salary: 10000 } });
    expect(r.ok).toBe(false); expect(r.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
  });
  test('TC-SAL-039 unmapped title with a salary meeting the minimum gets only the intended warning', () => {
    const r = decide({ ...noBands, path: 'update', existing: { title: 'Receptionist', salary: 20000 }, incoming: { title: 'Unmapped Job' } });
    expect(r.ok).toBe(true); expect(r.warnings).toEqual(['JOB_TITLE_UNMAPPED']); expect(r.code).toBeUndefined();
  });
  test('TC-SAL-040 salary exactly at the configured minimum passes (inclusive) with only the warning', () => {
    const r = decide({ ...noBands, path: 'update', existing: { title: 'Receptionist', salary: 17745 }, incoming: { title: 'Unmapped Job' } });
    expect(r.ok).toBe(true); expect(r.warnings).toEqual(['JOB_TITLE_UNMAPPED']);
  });
  test('TC-SAL-041 under BLOCK an unmapped title with an adequate salary is blocked as unmapped; below the minimum the minimum failure comes first', () => {
    const blk = { ...noBands, settings: { ...ON, unmapped_title_policy: 'BLOCK' } };
    expect(decide({ ...blk, path: 'update', existing: { title: 'R', salary: 20000 }, incoming: { title: 'Unmapped Job' } }).code).toBe('JOB_TITLE_UNMAPPED');
    expect(decide({ ...blk, path: 'update', existing: lowRec, incoming: { title: 'Unmapped Job' } }).code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
  });
  test('TC-SAL-042 unrelated edit to an unchanged low-salary legacy record is still not evaluated', () => {
    const r = decide({ ...noBands, path: 'update', existing: lowRec, incoming: { phone: '5123 4567' } });
    expect(r.ok).toBe(true); expect(r.enforcement).toBe('SKIPPED');
  });
  test('TC-SAL-043 before enforcement_from a title-only change skips the band but still checks the configured minimum', () => {
    const early = { ...noBands, settings: { ...noBands.settings, enforcement_from: '2027-01-01' } };
    const low = decide({ ...early, path: 'update', existing: lowRec, incoming: { title: 'Unmapped Job' } });
    expect(low.ok).toBe(false); expect(low.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM'); expect(low.enforcement).toBe('OFF');
    const ok = decide({ ...early, path: 'update', existing: { title: 'Receptionist', salary: 20000 }, incoming: { title: 'Unmapped Job' } });
    expect(ok.ok).toBe(true); expect(ok.enforcement).toBe('OFF'); expect(ok.warnings).toEqual([]);
  });
  test('TC-SAL-045 enforcement_from null: minimum applies, bands and unmapped warnings do not', () => {
    const off = { ...noBands, settings: { ...noBands.settings, enforcement_from: null } };
    expect(decide({ ...off, path: 'update', existing: lowRec, incoming: { title: 'Unmapped Job' } }).code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
    const ok = decide({ ...off, path: 'update', existing: { title: 'Receptionist', salary: 20000 }, incoming: { title: 'Unmapped Job' } });
    expect(ok.ok).toBe(true); expect(ok.warnings).toEqual([]);
  });
  test('TC-SAL-046 an unchanged legacy low-salary record is still not evaluated while bands are off', () => {
    const off = { ...noBands, settings: { ...noBands.settings, enforcement_from: null } };
    const r = decide({ ...off, path: 'update', existing: lowRec, incoming: { phone: '5123 4567' } });
    expect(r.ok).toBe(true); expect(r.enforcement).toBe('SKIPPED');
  });
  test('TC-SAL-044 above the configured minimum but below the band minimum gives the band code', () => {
    expect(evaluateSalary({ ...base, salary: 20000, configuredMinimum: 17745 }).code).toBe('SALARY_BELOW_BAND_MINIMUM');
  });
});

// ── Correction pass: canonical salary (what is validated is what is persisted) ──────────────
describe('canonicaliseSalary and cents comparison (correction pass)', () => {
  const c = (v) => S.canonicaliseSalary({ salary: v }, 'salary');
  test('TC-SAL-050 KEEP when the key is absent or undefined; CLEAR for null, empty and blank; never ""', () => {
    expect(S.canonicaliseSalary({}, 'salary')).toEqual({ intent: 'KEEP', value: undefined });
    expect(c(undefined).intent).toBe('KEEP');
    for (const v of [null, '', '   ']) expect(c(v)).toEqual({ intent: 'CLEAR', value: null });
  });
  test('TC-SAL-051 SET returns a number: numeric strings are converted, cents are kept, whitespace trimmed', () => {
    expect(c('50000')).toEqual({ intent: 'SET', value: 50000 });
    expect(c(' 20000.50 ')).toEqual({ intent: 'SET', value: 20000.5 });
    expect(c(20000.55).value).toBe(20000.55);
    expect(c(0).value).toBe(0);
    expect(c('99999999.99').value).toBe(99999999.99);
  });
  test('TC-SAL-052 refuses non-numeric, negative, over-precise and out-of-range values instead of rounding', () => {
    expect(c('abc').error).toMatch(/valid finite number/);
    expect(c(NaN).error).toMatch(/valid finite number/);
    expect(c(Infinity).error).toMatch(/valid finite number/);
    expect(c(true).error).toMatch(/valid finite number/);
    expect(c({}).error).toMatch(/valid finite number/);
    expect(c(-1).error).toMatch(/must not be negative/);
    expect(c('17744.999').error).toMatch(/at most 2 decimal places/);   // would round up to the minimum in MySQL
    expect(c(100000000).error).toMatch(/must not exceed/);
  });
  test('TC-SAL-053 sameAmount compares in whole cents', () => {
    expect(S.sameAmount('20000.50', 20000.5)).toBe(true);
    expect(S.sameAmount('20000.50', 20000.51)).toBe(false);
    expect(S.sameAmount('0.10', 0.1)).toBe(true);
  });
  test('TC-SAL-054 an unchanged cents salary is not a salary change, so a title-unchanged legacy edit is not evaluated', () => {
    const plan = S.planEvaluation({ title: 'Accountant', salary: '20000.50' }, { title: 'Accountant', salary: 20000.5 });
    expect(plan.salaryChanged).toBe(false);
    expect(plan.evaluate).toBe(false);
    expect(S.planEvaluation({ title: 'Accountant', salary: '20000.50' }, { title: 'Accountant', salary: 20000.51 }).salaryChanged).toBe(true);
  });
});

describe('bandAvailability and minimumConflict (salary slider support)', () => {
  const row = (over = {}) => ({ job_title: 'Test Clerk', job_title_normalised: 'test clerk', band_min_mur: 20000, band_max_mur: 30000, effective_from: '2026-01-01', effective_to: null, status: 'APPROVED', ...over });
  test('TC-SALB-U20 AVAILABLE only for an APPROVED band in force; every other state is named and carries no band', () => {
    expect(S.bandAvailability([row()], 'Test Clerk', '2026-12-01')).toEqual(expect.objectContaining({ status: 'AVAILABLE' }));
    expect(S.bandAvailability([], 'Test Clerk', '2026-12-01')).toEqual({ status: 'NONE', band: null });
    expect(S.bandAvailability([row({ status: 'PROPOSED' })], 'Test Clerk', '2026-12-01')).toEqual({ status: 'AWAITING_APPROVAL', band: null });
    expect(S.bandAvailability([row({ effective_to: '2026-06-01' })], 'Test Clerk', '2026-12-01')).toEqual({ status: 'EXPIRED', band: null });
    expect(S.bandAvailability([row({ effective_from: '2027-01-01' })], 'Test Clerk', '2026-12-01')).toEqual({ status: 'NOT_YET_EFFECTIVE', band: null });
    expect(S.bandAvailability([row({ status: 'RETIRED' })], 'Test Clerk', '2026-12-01')).toEqual({ status: 'RETIRED', band: null });
  });
  test('TC-SALB-U21 another title\'s rows are ignored (no fuzzy matching) and the end date is exclusive', () => {
    expect(S.bandAvailability([row()], 'Test Clerk II', '2026-12-01').status).toBe('NONE');
    expect(S.bandAvailability([row({ effective_to: '2026-12-01' })], 'Test Clerk', '2026-12-01').status).toBe('EXPIRED');
    expect(S.bandAvailability([row({ effective_from: '2026-12-01' })], 'Test Clerk', '2026-12-01').status).toBe('AVAILABLE');
  });
  test('TC-SALB-U22 minimumConflict: only a band that dips below the configured minimum conflicts; figures are never altered', () => {
    expect(S.minimumConflict({ band_min_mur: 15000, band_max_mur: 40000 }, 17745)).toEqual({ kind: 'MIN_BELOW_CONFIGURED', band_min_mur: 15000, band_max_mur: 40000, configured_minimum: 17745 });
    expect(S.minimumConflict({ band_min_mur: 9000, band_max_mur: 12000 }, 17745).kind).toBe('MAX_BELOW_CONFIGURED');
    expect(S.minimumConflict({ band_min_mur: 17745, band_max_mur: 20000 }, 17745)).toBeNull();
    expect(S.minimumConflict(null, 17745)).toBeNull(); expect(S.minimumConflict({ band_min_mur: 1, band_max_mur: 2 }, null)).toBeNull();
  });
});
