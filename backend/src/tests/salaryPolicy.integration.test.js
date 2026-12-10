// =============================================================================
// src/tests/salaryPolicy.integration.test.js
//
// Route-level tests for the salary feature: the whole Express app, real JWT
// authentication, real authorize(), real validateSalaryPolicy middleware and real
// controllers. Only the database layer (../models) and external services are faked,
// with small stateful in-memory stores so that band status, effective dates,
// versioning and settings really drive the outcome.
//
// Two separate policies are tested (see services/salaryBandService.js):
//   * configured minimum (SystemConfig): applied to every salary being written,
//     independent of company-band enforcement;
//   * company bands: only APPROVED bands, only once enforcement_from is reached.
//     Enforcement is OFF by default (no settings row / enforcement_from NULL).
//
// Write paths:  create  POST /api/employees               (salary_monthly, optional)
//               update  PUT  /api/employees/:id/profile   (salary_monthly, title-only changes validated)
//               contract POST /api/contracts              (basic_salary_mur, required)
// Management:   /api/salary-bands  (SYSTEM_ADMIN) and /guidance (HR_ADMIN, SYSTEM_ADMIN)
//
// FR-04, FR-18 | NFR-02, NFR-03, NFR-08 | Objective 1
// =============================================================================

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('$2b$12$mockhash'),
  compare: jest.fn().mockResolvedValue(true),
  genSalt: jest.fn().mockResolvedValue('salt'),
}));
jest.mock('cloudinary', () => ({ v2: { uploader: { upload_stream: jest.fn() }, config: jest.fn() } }));
jest.mock('../utils/auditLogger', () => ({ createAuditLog: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../utils/mailer', () => ({
  sendWelcomeEmail: jest.fn().mockResolvedValue(undefined),
  sendManagerAssignmentEmail: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../utils/generatePassword', () => ({ generateSecurePassword: jest.fn().mockReturnValue('AutoPass123!') }));
jest.mock('../utils/passwordValidator', () => ({ validatePasswordStrength: jest.fn().mockReturnValue({ valid: true }) }));
jest.mock('../services/notificationService', () => ({ createNotification: jest.fn().mockResolvedValue(undefined) }));

jest.mock('../models', () => {
  const { Op } = require('sequelize');

  // ---- tiny where-clause evaluator for the in-memory stores ----------------
  const ops = (cond, value) => {
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) return cond === value;
    return Reflect.ownKeys(cond).every((k) => {
      const v = cond[k];
      if (k === Op.lte) return value <= v;
      if (k === Op.lt)  return value < v;
      if (k === Op.gt)  return value > v;
      if (k === Op.like) return new RegExp(`^${String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`).test(value);
      return false;
    });
  };
  const matches = (row, where = {}) => Reflect.ownKeys(where).every((k) => {
    if (k === Op.or) return where[k].some((w) => matches(row, w));
    return ops(where[k], row[k]);
  });

  const db = {
    configs: [], settings: null, bands: [], refs: [], nextBandId: 1,
    profile: null, createdProfiles: [], contracts: [],
    failSettings: null, failConfig: false,
  };
  const wrap = (o) => {
    const row = { ...o };
    row.update = jest.fn(async (patch) => { Object.assign(row, patch); return row; });
    row.toJSON = () => { const c = { ...row }; delete c.update; delete c.toJSON; return c; };
    return row;
  };
  db.wrap = wrap;

  const users = {
    2: { user_id: 2, role: 'HR_ADMIN', email: 'hr@co.test', first_name: 'H', last_name: 'R', token_version: 0 },
    3: { user_id: 3, role: 'SYSTEM_ADMIN', email: 'sa@co.test', first_name: 'S', last_name: 'A', token_version: 0 },
    5: { user_id: 5, role: 'NEW_EMPLOYEE', email: 'emp@co.test', first_name: 'N', last_name: 'E', token_version: 0 },
    6: { user_id: 6, role: 'LINE_MANAGER', email: 'lm@co.test', first_name: 'L', last_name: 'M', token_version: 0 },
  };
  const mockTx = { commit: jest.fn(), rollback: jest.fn() };

  return {
    __db: db,
    sequelize: {
      authenticate: jest.fn().mockResolvedValue(undefined),
      transaction: jest.fn(async (arg) => (typeof arg === 'function' ? arg(mockTx) : mockTx)),
    },
    User: {
      count: jest.fn().mockResolvedValue(0),
      findOne: jest.fn(async (opts = {}) => {
        const w = (opts && opts.where) || {};
        return w.user_id !== undefined && users[w.user_id] ? { ...users[w.user_id], toJSON() { return { ...users[w.user_id] }; } } : null;
      }),
      findAll: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ user_id: 42, email: 'new@co.test', role: 'NEW_EMPLOYEE', first_name: 'A', last_name: 'S', is_active: true }),
    },
    EmployeeProfile: {
      create: jest.fn(async (row) => { db.createdProfiles.push(row); return { profile_id: 1, user_id: 42, ...row }; }),
      findByPk: jest.fn(async () => db.profile),
      findOne: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue([1]),
    },
    ProbationPeriod: {
      create: jest.fn().mockResolvedValue({ period_id: 1 }),
      findOne: jest.fn().mockResolvedValue(null),
      findAll: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue([0]),
    },
    EvaluationCheckpoint: {
      bulkCreate: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockResolvedValue([0]),
    },
    LeaveBalance: { create: jest.fn().mockResolvedValue({}), findOne: jest.fn().mockResolvedValue(null), findOrCreate: jest.fn().mockResolvedValue([{}, true]) },
    DocumentType: { findAll: jest.fn().mockResolvedValue([]) },
    OnboardingDocument: { count: jest.fn().mockResolvedValue(0) },
    TaskAssignment: { count: jest.fn().mockResolvedValue(0) },
    Notification: { create: jest.fn().mockResolvedValue({}), findAll: jest.fn().mockResolvedValue([]) },
    AuditLog: { create: jest.fn().mockResolvedValue({}) },
    Contract: {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn(async (row) => { db.contracts.push(row); return { contract_id: 1, ...row }; }),
    },
    SystemConfig: {
      findOne: jest.fn(async (opts = {}) => {
        if (db.failConfig) throw new Error('config read failed');
        const rows = db.configs.filter((c) => matches(c, opts.where)).sort((a, b) => (a.effective_date < b.effective_date ? 1 : -1));
        return rows[0] || null;
      }),
    },
    SalaryPolicySetting: {
      findOne: jest.fn(async () => { if (db.failSettings) throw db.failSettings; return db.settings; }),
      create: jest.fn(async (row) => { db.settings = wrap({ updated_at: new Date(), ...row }); return db.settings; }),
    },
    SalaryBand: {
      findAll: jest.fn(async (opts = {}) => {
        if (db.failSettings && db.failSettings.tableFor === 'bands') throw db.failSettings;
        const rows = db.bands.filter((b) => matches(b, opts.where));
        rows.sort((a, b) => (a.job_title_normalised + a.effective_from > b.job_title_normalised + b.effective_from ? 1 : -1));
        if (opts.order && opts.order[0] && opts.order[0][1] === 'DESC') rows.reverse();
        return rows.map((b) => Object.assign(b, { references: db.refs.filter((r) => r.band_id === b.band_id) }));
      }),
      findOne: jest.fn(async (opts = {}) => {
        const rows = db.bands.filter((b) => matches(b, opts.where));
        rows.sort((a, b) => (a.effective_from > b.effective_from ? 1 : -1));
        return rows[0] || null;
      }),
      findByPk: jest.fn(async (id) => db.bands.find((b) => b.band_id === Number(id)) || null),
      count: jest.fn(async (opts = {}) => db.bands.filter((b) => matches(b, opts.where)).length),
      create: jest.fn(async (row) => { const b = wrap({ band_id: db.nextBandId++, ...row }); db.bands.push(b); return b; }),
    },
    SalaryBandReference: {
      create: jest.fn(async (row) => { db.refs.push({ reference_id: db.refs.length + 1, ...row }); return row; }),
    },
  };
});

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../app');
const models = require('../models');
const { createAuditLog } = require('../utils/auditLogger');

const db = models.__db;
const token = (id, role) => `Bearer ${jwt.sign({ user_id: id, role, token_version: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' })}`;
const HR = token(2, 'HR_ADMIN');
const SA = token(3, 'SYSTEM_ADMIN');
const EMP = token(5, 'NEW_EMPLOYEE');
const LM = token(6, 'LINE_MANAGER');

const day = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const TODAY = day(0);
// Employee creation checks the probation start date against Mauritius today (UTC+4); salary validation
// uses the UTC date. Fixtures for a start_date of "today" must therefore use the Mauritius date, which
// is one day ahead of UTC between 20:00 and 24:00 UTC.
const mauritiusDay = (offset = 0) => new Date(Date.now() + 4 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
const ACTIVE = '2000-01-01';    // enforcement already reached
const FUTURE = '2999-01-01';    // enforcement not reached

const settingsRow = (over = {}) => db.wrap({
  setting_id: 1, enforcement_from: null, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN', clear_policy: 'ALLOW', ...over,
});
const addBand = (over = {}) => {
  const b = db.wrap({
    band_id: db.nextBandId++, job_title: 'Accountant', job_title_normalised: 'accountant',
    band_min_mur: 41080, band_max_mur: 86750, effective_from: '2026-01-01', effective_to: null,
    status: 'APPROVED', mapping_class: 'DIRECT', prb_scale_key: 'K55', ...over,
  });
  db.bands.push(b);
  return b;
};
const legacyProfile = (over = {}) => {
  db.profile = db.wrap({
    profile_id: 1, user_id: null, job_title: 'Receptionist', salary_monthly: 10000,
    start_date: '2025-01-10', probation_end_date: '2025-04-10', ...over,
  });
  return db.profile;
};
const lastAudit = () => createAuditLog.mock.calls[createAuditLog.mock.calls.length - 1][0];
const auditTypes = () => createAuditLog.mock.calls.map((c) => c[0].actionType);

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(db, { configs: [{ min_salary_mur: '17745', effective_date: '2026-01-01' }], settings: null, bands: [], refs: [],
    nextBandId: 1, profile: null, createdProfiles: [], contracts: [], failSettings: null, failConfig: false });
  models.User.create.mockResolvedValue({ user_id: 42, email: 'new@co.test', role: 'NEW_EMPLOYEE', first_name: 'A', last_name: 'S', is_active: true });
  models.EmployeeProfile.create.mockImplementation(async (row) => { db.createdProfiles.push(row); return { profile_id: 1, user_id: 42, ...row }; });
});

// ── request helpers ─────────────────────────────────────────────────────────
const newEmployee = (over = {}) => ({
  email: 'newstaff@co.test', password: 'SecurePass1!', role: 'NEW_EMPLOYEE', first_name: 'Alice', last_name: 'Smith',
  job_title: 'Accountant', start_date: '2027-06-01', probation_duration_months: 3, gender: 'Female', ...over,
});
const create = (over, auth = HR) => request(app).post('/api/employees').set('Authorization', auth).send(newEmployee(over));
const update = (body, auth = HR) => request(app).put('/api/employees/1/profile').set('Authorization', auth).send(body);
const contract = (over, auth = HR) => request(app).post('/api/contracts').set('Authorization', auth)
  .send({ profile_id: 10, contract_type: 'PERMANENT', probation_clause_included: false, basic_salary_mur: 50000, ...over });

// =============================================================================
describe('Access control on the three salary write paths', () => {
  test('TC-SALR-001 no token → 401 on create, update and contract', async () => {
    expect((await request(app).post('/api/employees').send(newEmployee())).status).toBe(401);
    expect((await request(app).put('/api/employees/1/profile').send({ salary_monthly: 30000 })).status).toBe(401);
    expect((await request(app).post('/api/contracts').send({})).status).toBe(401);
  });
  test('TC-SALR-002 only HR_ADMIN may write salaries: employee, manager and system admin get 403 and nothing is written', async () => {
    legacyProfile();
    for (const auth of [EMP, LM, SA]) {
      expect((await create({ salary_monthly: 30000 }, auth)).status).toBe(403);
      expect((await update({ salary_monthly: 30000 }, auth)).status).toBe(403);
      expect((await contract({}, auth)).status).toBe(403);
    }
    expect(models.User.create).not.toHaveBeenCalled();
    expect(db.profile.update).not.toHaveBeenCalled();
    expect(db.contracts).toHaveLength(0);
  });
});

// =============================================================================
describe('Employee creation: POST /api/employees (salary optional)', () => {
  test('TC-SALR-010 enforcement OFF by default: salary above the configured minimum is saved with no band rule and no warning', async () => {
    const res = await create({ salary_monthly: 20000 }); // far below the 41,080 band, but no enforcement
    expect(res.status).toBe(201);
    expect(res.body.salary_warnings).toBeUndefined();
    expect(db.createdProfiles[0].salary_monthly).toBe(20000);
  });
  test('TC-SALR-011 configured minimum applies even though company bands are off → 400 and nothing is created', async () => {
    const res = await create({ salary_monthly: 17744 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
    expect(models.User.create).not.toHaveBeenCalled();
  });
  test('TC-SALR-012 minimum is inclusive', async () => {
    expect((await create({ salary_monthly: 17745 })).status).toBe(201);
  });
  test('TC-SALR-013 salary stays optional: omitted, null and blank are accepted and no salary rule runs', async () => {
    models.SystemConfig.findOne.mockClear();
    expect((await create({})).status).toBe(201);
    expect((await create({ salary_monthly: null })).status).toBe(201);
    expect((await create({ salary_monthly: '' })).status).toBe(201);
    expect(models.SystemConfig.findOne).not.toHaveBeenCalled();
  });
  test('TC-SALR-014 malformed or negative salary → 400 with the existing messages', async () => {
    expect((await create({ salary_monthly: 'abc' })).body.message).toMatch(/valid finite number/);
    expect((await create({ salary_monthly: -5 })).body.message).toMatch(/must not be negative/);
  });
  test('TC-SALR-015 enforcement active: below the band minimum → 400; inside → saved; above max under default WARN → saved with a warning', async () => {
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    addBand();
    const low = await create({ salary_monthly: 30000 });
    expect(low.status).toBe(400); expect(low.body.code).toBe('SALARY_BELOW_BAND_MINIMUM');
    expect((await create({ salary_monthly: 50000 })).status).toBe(201);
    const high = await create({ salary_monthly: 90000 });
    expect(high.status).toBe(201); expect(high.body.salary_warnings).toEqual(['SALARY_ABOVE_BAND_MAXIMUM']);
  });
  test('TC-SALR-016 HARD ceiling blocks above the band maximum', async () => {
    db.settings = settingsRow({ enforcement_from: ACTIVE, ceiling_policy: 'HARD' });
    addBand();
    const res = await create({ salary_monthly: 90000 });
    expect(res.status).toBe(400); expect(res.body.code).toBe('SALARY_ABOVE_BAND_MAXIMUM');
  });
  test('TC-SALR-017 unmapped title: default WARN saves with a warning; BLOCK rejects', async () => {
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    const warn = await create({ job_title: 'Unmapped Job', salary_monthly: 30000 });
    expect(warn.status).toBe(201); expect(warn.body.salary_warnings).toEqual(['JOB_TITLE_UNMAPPED']);
    db.settings = settingsRow({ enforcement_from: ACTIVE, unmapped_title_policy: 'BLOCK' });
    const block = await create({ job_title: 'Unmapped Job', salary_monthly: 30000 });
    expect(block.status).toBe(400); expect(block.body.code).toBe('JOB_TITLE_UNMAPPED');
  });
  test('TC-SALR-018 an unmapped title cannot bypass the configured minimum even under WARN', async () => {
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    const res = await create({ job_title: 'Unmapped Job', salary_monthly: 10000 });
    expect(res.status).toBe(400); expect(res.body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
  });
  test('TC-SALR-019 PROPOSED and RETIRED bands are ignored: the title counts as unmapped', async () => {
    db.settings = settingsRow({ enforcement_from: ACTIVE, unmapped_title_policy: 'BLOCK' });
    addBand({ status: 'PROPOSED' });
    addBand({ status: 'RETIRED', effective_from: '2025-01-01' });
    const res = await create({ salary_monthly: 50000 });
    expect(res.status).toBe(400); expect(res.body.code).toBe('JOB_TITLE_UNMAPPED');
  });
  test('TC-SALR-020 activation boundary on creation: reference date is max(today, future start_date)', async () => {
    db.settings = settingsRow({ enforcement_from: '2999-01-01' });
    addBand({ effective_from: '2026-01-01' });
    // start_date before enforcement_from: bands not yet active, low salary above the minimum is saved
    expect((await create({ start_date: '2998-12-31', salary_monthly: 20000 })).status).toBe(201);
    // start_date on the enforcement date: bands apply
    const on = await create({ start_date: '2999-01-01', salary_monthly: 20000 });
    expect(on.status).toBe(400); expect(on.body.code).toBe('SALARY_BELOW_BAND_MINIMUM');
    // a start_date of today (Mauritius, as the creation start-date guard defines it) is not in the future,
    // so today is the reference date (before 2999) and the not-yet-active bands do not apply
    expect((await create({ start_date: mauritiusDay(), salary_monthly: 20000 })).status).toBe(201);
  });
  describe('TC-SALR-020 frozen clock around 20:00 UTC (Mauritius midnight)', () => {
    const freeze = (iso) => jest.useFakeTimers({ now: new Date(iso), doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'hrtime', 'performance'] });
    afterEach(() => jest.useRealTimers());
    const arrange = () => { db.settings = settingsRow({ enforcement_from: '2999-01-01' }); addBand({ effective_from: '2026-01-01' }); };

    test('TC-SALR-020a 19:59:59Z (still 10 Dec in Mauritius): a start_date of 2026-12-10 is accepted and bands are not yet active', async () => {
      freeze('2026-12-10T19:59:59Z'); arrange();
      expect((await create({ start_date: '2026-12-10', salary_monthly: 20000 })).status).toBe(201);
    });
    test('TC-SALR-020b 20:00:00Z (11 Dec in Mauritius): the UTC date is rejected by the production start-date guard, 2026-12-11 is accepted', async () => {
      freeze('2026-12-10T20:00:00Z'); arrange();
      const old = await create({ start_date: '2026-12-10', salary_monthly: 20000 });
      expect(old.status).toBe(400);
      expect(old.body.message).toMatch(/Probation start date must be today or a future date/);   // the guard, not a salary code
      expect(old.body.code).toBeUndefined();
      expect((await create({ start_date: '2026-12-11', salary_monthly: 20000 })).status).toBe(201);
    });
    test('TC-SALR-020c 20:33Z (the reproduced failure time): the Mauritius-date fixture is accepted and the activation boundary still holds', async () => {
      freeze('2026-12-10T20:33:00Z'); arrange();
      expect(mauritiusDay()).toBe('2026-12-11');
      expect((await create({ start_date: mauritiusDay(), salary_monthly: 20000 })).status).toBe(201);
      const on = await create({ start_date: '2999-01-01', salary_monthly: 20000 });
      expect(on.status).toBe(400); expect(on.body.code).toBe('SALARY_BELOW_BAND_MINIMUM');
    });
  });
  test('TC-SALR-021 effective-date versioning: the band in force on the reference date is used', async () => {
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    addBand({ effective_from: '2026-01-01', effective_to: '2999-01-01', band_min_mur: 41080 });
    addBand({ effective_from: '2999-01-01', band_min_mur: 60000 });
    expect((await create({ start_date: '2998-06-01', salary_monthly: 45000 })).status).toBe(201);
    const v2 = await create({ start_date: '2999-02-01', salary_monthly: 45000 });
    expect(v2.status).toBe(400); expect(v2.body.code).toBe('SALARY_BELOW_BAND_MINIMUM');
  });
  test('TC-SALR-022 configured minimum effective date: a future minimum applies from the start date, not today', async () => {
    db.configs.push({ min_salary_mur: '30000', effective_date: '2999-01-01' });
    expect((await create({ start_date: '2998-01-01', salary_monthly: 20000 })).status).toBe(201);
    const res = await create({ start_date: '2999-01-01', salary_monthly: 20000 });
    expect(res.status).toBe(400); expect(res.body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
  });
});

// =============================================================================
describe('HR profile update: PUT /api/employees/:id/profile', () => {
  test('TC-SALR-030 unrelated edit to an unchanged legacy record (salary 10,000) is saved and no salary rule runs', async () => {
    legacyProfile();
    models.SystemConfig.findOne.mockClear(); models.EmployeeProfile.findByPk.mockClear();
    const res = await update({ phone: '5123 4567' });
    expect(res.status).toBe(200);
    expect(db.profile.update).toHaveBeenCalled();
    expect(models.SystemConfig.findOne).not.toHaveBeenCalled();
  });
  test('TC-SALR-031 unrelated edit stays allowed with enforcement ON and an unmapped title', async () => {
    legacyProfile();
    db.settings = settingsRow({ enforcement_from: ACTIVE, unmapped_title_policy: 'BLOCK' });
    expect((await update({ phone: '5123 4567' })).status).toBe(200);
  });
  test('TC-SALR-032 resubmitting the SAME title and salary (a form that sends every field) is not treated as a change', async () => {
    legacyProfile();
    const res = await update({ job_title: 'Receptionist', salary_monthly: 10000, phone: '5123 4567' });
    expect(res.status).toBe(200);
    expect(db.profile.update).toHaveBeenCalled();
  });
  test('TC-SALR-033 REPRODUCTION: title-only change Receptionist 10,000 → "Unmapped Job", enforcement active, WARN, minimum 17,745 → 400', async () => {
    legacyProfile();
    db.settings = settingsRow({ enforcement_from: ACTIVE, unmapped_title_policy: 'WARN' });
    const res = await update({ job_title: 'Unmapped Job' });
    expect(res.status).toBe(400); expect(res.body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
    expect(db.profile.update).not.toHaveBeenCalled();
  });
  test('TC-SALR-034 same title-only change with enforcement OFF is also rejected: the minimum does not depend on band enforcement', async () => {
    legacyProfile();
    const res = await update({ job_title: 'Unmapped Job' });
    expect(res.status).toBe(400); expect(res.body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
    expect(db.profile.update).not.toHaveBeenCalled();
  });
  test('TC-SALR-035 title-only change to an unmapped title with a salary that meets the minimum: saved, only the unmapped warning', async () => {
    legacyProfile({ salary_monthly: 20000 });
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    const res = await update({ job_title: 'Unmapped Job' });
    expect(res.status).toBe(200);
    expect(res.body.salary_warnings).toEqual(['JOB_TITLE_UNMAPPED']);
    expect(db.profile.update).toHaveBeenCalledWith(expect.objectContaining({ job_title: 'Unmapped Job', salary_monthly: 20000 }), expect.anything());
  });
  test('TC-SALR-036 the same change with enforcement OFF is saved with no warning', async () => {
    legacyProfile({ salary_monthly: 20000 });
    const res = await update({ job_title: 'Unmapped Job' });
    expect(res.status).toBe(200); expect(res.body.salary_warnings).toBeUndefined();
  });
  test('TC-SALR-037 title-only change to a mapped title validates the STORED salary against that band', async () => {
    legacyProfile({ job_title: 'Receptionist', salary_monthly: 30000 });
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    addBand();
    const out = await update({ job_title: 'Accountant' });
    expect(out.status).toBe(400); expect(out.body.code).toBe('SALARY_BELOW_BAND_MINIMUM');
    expect(db.profile.update).not.toHaveBeenCalled();
    legacyProfile({ job_title: 'Receptionist', salary_monthly: 50000 });
    expect((await update({ job_title: 'Accountant' })).status).toBe(200);
  });
  test('TC-SALR-038 title and salary corrected together are validated as one resulting record', async () => {
    legacyProfile({ job_title: 'Receptionist', salary_monthly: 10000 });
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    addBand();
    expect((await update({ job_title: 'Accountant', salary_monthly: 50000 })).status).toBe(200);
  });
  test('TC-SALR-039 raising a legacy salary that is still below the configured minimum → 400', async () => {
    legacyProfile();
    const res = await update({ salary_monthly: 12000 });
    expect(res.status).toBe(400); expect(res.body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
  });
  test('TC-SALR-040 malformed / negative salary on update → 400', async () => {
    legacyProfile();
    expect((await update({ salary_monthly: -1 })).body.message).toMatch(/must not be negative/);
    expect((await update({ salary_monthly: 'x' })).body.message).toMatch(/valid finite number/);
  });
  test('TC-SALR-041 clearing the salary is ALLOWED by default (enforcement off) and writes null', async () => {
    legacyProfile({ salary_monthly: 50000 });
    const res = await update({ salary_monthly: null });
    expect(res.status).toBe(200);
    expect(db.profile.update).toHaveBeenCalledWith(expect.objectContaining({ salary_monthly: null }), expect.anything());
  });
  test('TC-SALR-042 REPRODUCTION: clear 50,000 → null, clear_policy BLOCK, enforcement_from in the future → still allowed', async () => {
    legacyProfile({ salary_monthly: 50000 });
    db.settings = settingsRow({ enforcement_from: FUTURE, clear_policy: 'BLOCK' });
    expect((await update({ salary_monthly: null })).status).toBe(200);
  });
  test('TC-SALR-043 clear boundary: day before enforcement allowed, on the date and after blocked (BLOCK)', async () => {
    legacyProfile({ salary_monthly: 50000 });
    db.settings = settingsRow({ enforcement_from: day(1), clear_policy: 'BLOCK' });
    expect((await update({ salary_monthly: null })).status).toBe(200);          // enforcement starts tomorrow
    legacyProfile({ salary_monthly: 50000 });
    db.settings = settingsRow({ enforcement_from: TODAY, clear_policy: 'BLOCK' });
    const on = await update({ salary_monthly: '' });
    expect(on.status).toBe(400); expect(on.body.code).toBe('SALARY_CLEAR_NOT_ALLOWED');
    db.settings = settingsRow({ enforcement_from: day(-1), clear_policy: 'BLOCK' });
    expect((await update({ salary_monthly: null })).body.code).toBe('SALARY_CLEAR_NOT_ALLOWED');
    expect(db.profile.update).not.toHaveBeenCalled();
  });
  test('TC-SALR-044 clear_policy ALLOW permits a clear after enforcement; BLOCK never applies when enforcement is null', async () => {
    legacyProfile({ salary_monthly: 50000 });
    db.settings = settingsRow({ enforcement_from: ACTIVE, clear_policy: 'ALLOW' });
    expect((await update({ salary_monthly: null })).status).toBe(200);
    db.settings = settingsRow({ enforcement_from: null, clear_policy: 'BLOCK' });
    expect((await update({ salary_monthly: null })).status).toBe(200);
  });
  test('TC-SALR-045 clearing a record that has no salary is not a clear attempt', async () => {
    legacyProfile({ salary_monthly: null });
    db.settings = settingsRow({ enforcement_from: ACTIVE, clear_policy: 'BLOCK' });
    expect((await update({ salary_monthly: null })).status).toBe(200);
  });
  test('TC-SALR-046 unknown profile → 404 from the controller (the policy middleware does not mask it)', async () => {
    db.profile = null;
    expect((await update({ job_title: 'Accountant' })).status).toBe(404);
  });
});

// =============================================================================
describe('Contract creation: POST /api/contracts (salary required)', () => {
  beforeEach(() => { legacyProfile({ profile_id: 10, job_title: 'Accountant', salary_monthly: 50000, start_date: '2025-01-10' }); });

  test('TC-SALR-050 valid contract above the minimum is created; Fixed-Term type and Contract End Date pass through unchanged', async () => {
    const res = await contract({ contract_type: 'FIXED_TERM', contract_end_date: '2999-12-31', basic_salary_mur: 25000 });
    expect(res.status).toBe(201);
    expect(db.contracts[0]).toEqual(expect.objectContaining({ contract_type: 'FIXED_TERM', contract_end_date: '2999-12-31', basic_salary_mur: 25000 }));
  });
  test('TC-SALR-051 contract salary is still required: omitted → 400 from the controller', async () => {
    const res = await contract({ basic_salary_mur: undefined });
    expect(res.status).toBe(400); expect(res.body.message).toMatch(/basic_salary_mur are required/);
    const nul = await contract({ basic_salary_mur: null });
    expect(nul.status).toBe(400); expect(db.contracts).toHaveLength(0);
  });
  test('TC-SALR-052 below the configured minimum → 400 even with company bands off', async () => {
    const res = await contract({ basic_salary_mur: 100 });
    expect(res.status).toBe(400); expect(res.body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
    expect(db.contracts).toHaveLength(0);
  });
  test('TC-SALR-053 negative / non-numeric → 400', async () => {
    expect((await contract({ basic_salary_mur: -100 })).body.message).toMatch(/must not be negative/);
    expect((await contract({ basic_salary_mur: 'abc' })).body.message).toMatch(/valid finite number/);
  });
  test('TC-SALR-054 enforcement active: the band of the EMPLOYEE\'s stored job title is used', async () => {
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    addBand();
    const low = await contract({ basic_salary_mur: 30000, job_title: 'Somebody Else' });
    expect(low.status).toBe(400); expect(low.body.code).toBe('SALARY_BELOW_BAND_MINIMUM');
    expect((await contract({ basic_salary_mur: 50000 })).status).toBe(201);
  });
  test('TC-SALR-055 contract activation boundary: reference date is today (the stored created_at date)', async () => {
    addBand();
    db.settings = settingsRow({ enforcement_from: day(1) });
    expect((await contract({ basic_salary_mur: 30000 })).status).toBe(201);   // starts tomorrow
    db.settings = settingsRow({ enforcement_from: TODAY });
    expect((await contract({ basic_salary_mur: 30000 })).body.code).toBe('SALARY_BELOW_BAND_MINIMUM');
  });
  test('TC-SALR-056 unmapped employee title under WARN: contract created with a warning; the minimum still applies', async () => {
    legacyProfile({ profile_id: 10, job_title: 'Unmapped Job' });
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    const ok = await contract({ basic_salary_mur: 30000 });
    expect(ok.status).toBe(201); expect(ok.body.salary_warnings).toEqual(['JOB_TITLE_UNMAPPED']);
    expect((await contract({ basic_salary_mur: 10000 })).body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
  });
  test('TC-SALR-057 unknown profile_id: the band rule is skipped and the controller\'s own handling applies', async () => {
    db.profile = null;
    db.settings = settingsRow({ enforcement_from: ACTIVE, unmapped_title_policy: 'BLOCK' });
    const res = await contract({ basic_salary_mur: 50000 });
    expect(res.body.code).not.toBe('JOB_TITLE_UNMAPPED');
  });
});

// =============================================================================
describe('Failure handling and defaults', () => {
  test('TC-SALR-060 SystemConfig read failure → 500 on every write path, nothing written', async () => {
    legacyProfile({ profile_id: 10, job_title: 'Accountant' });
    db.failConfig = true;
    expect((await create({ salary_monthly: 30000 })).status).toBe(500);
    expect((await update({ salary_monthly: 30000 })).status).toBe(500);
    expect((await contract({ basic_salary_mur: 30000 })).status).toBe(500);
    expect(models.User.create).not.toHaveBeenCalled(); expect(db.contracts).toHaveLength(0);
  });
  test('TC-SALR-061 no SystemConfig row: the minimum check is skipped (existing behaviour)', async () => {
    db.configs = [];
    expect((await create({ salary_monthly: 10 })).status).toBe(201);
  });
  test('TC-SALR-062 salary band tables not installed yet: enforcement is off, the minimum still applies, writes work', async () => {
    db.failSettings = Object.assign(new Error("Table 'x.salary_policy_settings' doesn't exist"), { original: { code: 'ER_NO_SUCH_TABLE' } });
    expect((await create({ salary_monthly: 30000 })).status).toBe(201);
    expect((await create({ salary_monthly: 100 })).body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
  });
  test('TC-SALR-063 any other settings read error fails closed with 500', async () => {
    db.failSettings = new Error('connection lost');
    const res = await create({ salary_monthly: 30000 });
    expect(res.status).toBe(500);
    expect(models.User.create).not.toHaveBeenCalled();
  });
  test('TC-SALR-064 default policies are WARN / WARN / ALLOW and enforcement is null', async () => {
    const res = await request(app).get('/api/salary-bands/settings').set('Authorization', SA);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(expect.objectContaining({
      enforcement_from: null, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN', clear_policy: 'ALLOW',
    }));
  });
});

// =============================================================================
describe('Band management and guidance: /api/salary-bands', () => {
  const body = (over = {}) => ({ job_title: 'Accountant', band_min_mur: 41080, band_max_mur: 86750, effective_from: '2026-01-01', ...over });
  const ref = { prb_file: 'mbc.pdf', source_url: 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', prb_grade: 'Accountant (MBC 50)',
    prb_code: 'K55', printed_page: 269, pdf_page: 15, scale_text: '41080 x 970 - ... - 86750',
    conditional_progression: 'Rs 60,600 (HR Officer route) - not part of the band' };

  test('TC-SALR-070 access: HR_ADMIN, LINE_MANAGER and NEW_EMPLOYEE cannot manage bands or settings (403); anonymous gets 401', async () => {
    addBand({ status: 'PROPOSED' });
    for (const auth of [HR, LM, EMP]) {
      expect((await request(app).get('/api/salary-bands').set('Authorization', auth)).status).toBe(403);
      expect((await request(app).post('/api/salary-bands').set('Authorization', auth).send(body())).status).toBe(403);
      expect((await request(app).post('/api/salary-bands/1/approve').set('Authorization', auth)).status).toBe(403);
      expect((await request(app).post('/api/salary-bands/1/retire').set('Authorization', auth)).status).toBe(403);
      expect((await request(app).get('/api/salary-bands/settings').set('Authorization', auth)).status).toBe(403);
      expect((await request(app).put('/api/salary-bands/settings').set('Authorization', auth).send({ clear_policy: 'BLOCK' })).status).toBe(403);
    }
    expect((await request(app).get('/api/salary-bands')).status).toBe(401);
    expect(db.bands[0].status).toBe('PROPOSED'); expect(createAuditLog).not.toHaveBeenCalled();
  });
  test('TC-SALR-071 guidance is available to HR_ADMIN and SYSTEM_ADMIN only', async () => {
    const q = '/api/salary-bands/guidance?job_title=Accountant';
    expect((await request(app).get(q).set('Authorization', HR)).status).toBe(200);
    expect((await request(app).get(q).set('Authorization', SA)).status).toBe(200);
    expect((await request(app).get(q).set('Authorization', LM)).status).toBe(403);
    expect((await request(app).get(q).set('Authorization', EMP)).status).toBe(403);
  });
  test('TC-SALR-072 create always yields PROPOSED (a client-supplied status is ignored) and is audited as SALARY_BAND_CREATED', async () => {
    const res = await request(app).post('/api/salary-bands').set('Authorization', SA).send(body({ status: 'APPROVED', references: [ref] }));
    expect(res.status).toBe(201);
    expect(db.bands[0].status).toBe('PROPOSED');
    expect(db.refs[0].conditional_progression).toMatch(/not part of the band/);
    expect(db.bands[0].band_max_mur).toBe(86750);
    expect(lastAudit()).toEqual(expect.objectContaining({ actionType: 'SALARY_BAND_CREATED', userId: 3 }));
  });
  test('TC-SALR-073 create validation: bad range, bad dates, bad class, duplicate version', async () => {
    const post = (b) => request(app).post('/api/salary-bands').set('Authorization', SA).send(b);
    expect((await post(body({ band_min_mur: 50000, band_max_mur: 40000 }))).status).toBe(400);
    expect((await post(body({ band_min_mur: 0 }))).status).toBe(400);
    expect((await post(body({ effective_from: '2026-13-40' }))).status).toBe(400);
    expect((await post(body({ effective_to: '2025-01-01' }))).status).toBe(400);
    expect((await post(body({ mapping_class: 'MAGIC' }))).status).toBe(400);
    expect((await post(body({ job_title: '   ' }))).status).toBe(400);
    expect((await post(body({ references: [{ prb_file: 'x' }] }))).status).toBe(400);
    expect((await post(body())).status).toBe(201);
    expect((await post(body({ job_title: '  accountant ' }))).status).toBe(409);
    expect(db.bands).toHaveLength(1);
  });
  test('TC-SALR-074 a PROPOSED band changes no salary outcome even with enforcement on', async () => {
    await request(app).post('/api/salary-bands').set('Authorization', SA).send(body());
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    const res = await create({ salary_monthly: 20000 });
    expect(res.status).toBe(201); expect(res.body.salary_warnings).toEqual(['JOB_TITLE_UNMAPPED']);
  });
  test('TC-SALR-075 approve: PROPOSED → APPROVED with approver recorded and SALARY_BAND_APPROVED audited; approving again → 409', async () => {
    addBand({ status: 'PROPOSED' });
    const res = await request(app).post('/api/salary-bands/1/approve').set('Authorization', SA);
    expect(res.status).toBe(200);
    expect(db.bands[0]).toEqual(expect.objectContaining({ status: 'APPROVED', approved_by: 3 }));
    expect(lastAudit().actionType).toBe('SALARY_BAND_APPROVED');
    expect((await request(app).post('/api/salary-bands/1/approve').set('Authorization', SA)).status).toBe(409);
    expect((await request(app).post('/api/salary-bands/99/approve').set('Authorization', SA)).status).toBe(404);
  });
  test('TC-SALR-076 approving does not switch enforcement on', async () => {
    addBand({ status: 'PROPOSED' });
    await request(app).post('/api/salary-bands/1/approve').set('Authorization', SA);
    const res = await create({ salary_monthly: 20000 });
    expect(res.status).toBe(201); expect(res.body.salary_warnings).toBeUndefined();
  });
  test('TC-SALR-077 versioning: approving a later version ends the earlier one on that date; an earlier-dated approval ends at the later version', async () => {
    addBand({ effective_from: '2026-01-01' });                                   // v1 approved, open-ended
    addBand({ effective_from: '2027-01-01', band_min_mur: 45000, status: 'PROPOSED' });
    await request(app).post('/api/salary-bands/2/approve').set('Authorization', SA);
    expect(db.bands[0].effective_to).toBe('2027-01-01');
    addBand({ effective_from: '2025-01-01', band_min_mur: 30000, status: 'PROPOSED' });
    await request(app).post('/api/salary-bands/3/approve').set('Authorization', SA);
    expect(db.bands[2].effective_to).toBe('2026-01-01');
  });
  test('TC-SALR-078 retire: → RETIRED, audited as SALARY_BAND_RETIRED, ignored by validation; retiring twice → 409', async () => {
    addBand();
    db.settings = settingsRow({ enforcement_from: ACTIVE });
    expect((await create({ salary_monthly: 20000 })).status).toBe(400);
    expect((await request(app).post('/api/salary-bands/1/retire').set('Authorization', SA)).status).toBe(200);
    expect(lastAudit().actionType).toBe('SALARY_BAND_RETIRED');
    expect(db.bands[0].status).toBe('RETIRED');
    expect((await create({ salary_monthly: 20000 })).status).toBe(201);
    expect((await request(app).post('/api/salary-bands/1/retire').set('Authorization', SA)).status).toBe(409);
  });
  test('TC-SALR-079 list: filter by status; includes PRB references with conditional progression kept in its own field', async () => {
    const b = addBand({ status: 'PROPOSED' });
    db.refs.push({ reference_id: 1, band_id: b.band_id, ...ref });
    addBand({ job_title: 'Clerk', job_title_normalised: 'clerk', status: 'APPROVED', effective_from: '2026-01-01' });
    const all = await request(app).get('/api/salary-bands').set('Authorization', SA);
    expect(all.body.count).toBe(2);
    const proposed = await request(app).get('/api/salary-bands?status=PROPOSED').set('Authorization', SA);
    expect(proposed.body.count).toBe(1);
    expect(proposed.body.data[0].references[0].conditional_progression).toMatch(/Rs 60,600/);
    expect(proposed.body.data[0].band_max_mur).toBe(86750);
    expect((await request(app).get('/api/salary-bands?status=BOGUS').set('Authorization', SA)).status).toBe(400);
  });
  test('TC-SALR-080 guidance: only APPROVED bands, labelled public-sector reference, conditional progression separate from the limits', async () => {
    const approved = addBand();
    db.refs.push({ reference_id: 1, band_id: approved.band_id, ...ref });
    addBand({ job_title: 'Clerk', job_title_normalised: 'clerk', status: 'PROPOSED' });
    const res = await request(app).get('/api/salary-bands/guidance?job_title=accountant').set('Authorization', HR);
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.configured_minimum).toEqual({ value: 17745, effective_date: '2026-01-01' });
    expect(d.enforcement.active).toBe(false);
    expect(d.band.band_min_mur).toBe(41080); expect(d.band.band_max_mur).toBe(86750);
    expect(d.band.references[0].conditional_progression).toMatch(/not part of the band/);
    expect(d.band.reference_note).toMatch(/public-sector pay reference/);
    expect(d.band.reference_note).toMatch(/not a statutory minimum/);
    const proposedOnly = await request(app).get('/api/salary-bands/guidance?job_title=Clerk').set('Authorization', HR);
    expect(proposedOnly.body.data.band).toBeNull();
    expect((await request(app).get('/api/salary-bands/guidance').set('Authorization', HR)).status).toBe(400);
    expect((await request(app).get('/api/salary-bands/guidance?job_title=A&date=nope').set('Authorization', HR)).status).toBe(400);
  });
  test('TC-SALR-081 guidance respects effective dates', async () => {
    addBand({ effective_from: '2026-01-01', effective_to: '2027-01-01' });
    addBand({ effective_from: '2027-01-01', band_min_mur: 45000 });
    const at = async (date) => (await request(app).get(`/api/salary-bands/guidance?job_title=Accountant&date=${date}`).set('Authorization', HR)).body.data.band;
    expect((await at('2026-12-31')).band_min_mur).toBe(41080);
    expect((await at('2027-01-01')).band_min_mur).toBe(45000);
    expect(await at('2025-12-31')).toBeNull();
  });
  test('TC-SALR-082 settings update: audited with before/after as SALARY_POLICY_UPDATED; enforcement can be set and switched off', async () => {
    addBand();
    const on = await request(app).put('/api/salary-bands/settings').set('Authorization', SA)
      .send({ enforcement_from: '2027-01-01', ceiling_policy: 'HARD' });
    expect(on.status).toBe(200);
    expect(db.settings).toEqual(expect.objectContaining({ enforcement_from: '2027-01-01', ceiling_policy: 'HARD', unmapped_title_policy: 'WARN' }));
    expect(lastAudit()).toEqual(expect.objectContaining({ actionType: 'SALARY_POLICY_UPDATED', userId: 3 }));
    expect(lastAudit().description).toMatch(/Before: enforcement_from=off/);
    expect(lastAudit().description).toMatch(/After: enforcement_from=2027-01-01/);
    const off = await request(app).put('/api/salary-bands/settings').set('Authorization', SA).send({ enforcement_from: null });
    expect(off.status).toBe(200); expect(db.settings.enforcement_from).toBeNull();
  });
  test('TC-SALR-083 settings validation: bad values rejected; enforcing with BLOCK and no APPROVED band is refused', async () => {
    const put = (b) => request(app).put('/api/salary-bands/settings').set('Authorization', SA).send(b);
    expect((await put({})).status).toBe(400);
    expect((await put({ enforcement_from: 'tomorrow' })).status).toBe(400);
    expect((await put({ clear_policy: 'MAYBE' })).status).toBe(400);
    expect((await put({ unmapped_title_policy: 'warn' })).status).toBe(400);
    const refused = await put({ enforcement_from: '2027-01-01', unmapped_title_policy: 'BLOCK' });
    expect(refused.status).toBe(409);
    expect(db.settings).toBeNull(); expect(createAuditLog).not.toHaveBeenCalled();
    addBand();
    expect((await put({ enforcement_from: '2027-01-01', unmapped_title_policy: 'BLOCK' })).status).toBe(200);
  });
  test('TC-SALR-084 end to end: SYSTEM_ADMIN approves a band and enables enforcement; HR writes are then governed by it', async () => {
    await request(app).post('/api/salary-bands').set('Authorization', SA).send(body());
    await request(app).post('/api/salary-bands/1/approve').set('Authorization', SA);
    await request(app).put('/api/salary-bands/settings').set('Authorization', SA).send({ enforcement_from: ACTIVE });
    expect((await create({ salary_monthly: 20000 })).body.code).toBe('SALARY_BELOW_BAND_MINIMUM');
    expect((await create({ salary_monthly: 50000 })).status).toBe(201);
    expect(auditTypes().filter((t) => t.startsWith('SALARY_'))).toEqual(['SALARY_BAND_CREATED', 'SALARY_BAND_APPROVED', 'SALARY_POLICY_UPDATED']);
  });
});

// =============================================================================
describe('Audit ENUM and prepared SQL (static checks)', () => {
  const fs = require('fs'); const path = require('path');
  const read = (rel) => fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');
  const code = (rel) => read(rel).split('\n').filter((l) => !/^\s*--/.test(l)).join('\n'); // SQL without comment lines
  const NEW = ['SALARY_BAND_CREATED', 'SALARY_BAND_APPROVED', 'SALARY_BAND_RETIRED', 'SALARY_POLICY_UPDATED'];

  test('TC-SALR-090 AuditLog.js lists the four salary events and keeps the existing values', () => {
    const src = read('src/models/AuditLog.js');
    for (const v of NEW) expect(src).toContain(`'${v}'`);
    for (const v of ['EMPLOYEE_UPDATED', 'CREATE_CONTRACT', 'UPDATE_SYSTEM_CONFIG', 'EMPLOYEE_SELF_UPDATE', 'RECOMMENDATION_APPROVED']) expect(src).toContain(`'${v}'`);
  });
  test('TC-SALR-091 audit migration reads the LIVE column, appends only missing values, never repeats a fixed list', () => {
    const sql = code('migrations/20261209_audit_action_type_salary.sql');
    expect(sql).toMatch(/information_schema\.COLUMNS/);
    expect(sql).toMatch(/COLUMN_NAME = 'action_type'/);
    for (const v of NEW) expect(sql).toContain(`LOCATE('''${v}'''`);
    expect(sql).not.toMatch(/'EMPLOYEE_CREATED'/);
    expect(sql).not.toMatch(/DROP |TRUNCATE|DELETE /i);
    expect(sql).not.toMatch(/\baudit_logs\.action\b(?!_type)/);
  });
  test('TC-SALR-092 audit rollback refuses when SALARY_* rows exist', () => {
    const sql = read('migrations/20261209_audit_action_type_salary.rollback.sql');
    expect(sql).toMatch(/@in_use = 0/);
    for (const v of NEW) expect(sql).toContain(v);
  });
  test('TC-SALR-095 preview instructions: all four SET statements, then SELECT, with no PREPARE/EXECUTE; the old wording is gone', () => {
    const raw = read('migrations/20261209_audit_action_type_salary.sql');
    expect(raw).toMatch(/run all four SET statements/);
    expect(raw).toMatch(/SELECT @col_type, @new_type, @ddl;/);
    expect(raw).not.toMatch(/first three/);
    const executable = code('migrations/20261209_audit_action_type_salary.sql');
    const beforePrepare = executable.slice(0, executable.indexOf('PREPARE'));
    expect((beforePrepare.match(/^SET @/gm) || []).length).toBe(4);
    for (const v of ['@col_type', '@nullable', '@new_type', '@ddl']) expect(beforePrepare).toContain(`SET ${v} :=`);
  });
  test('TC-SALR-093 tables migration is additive, defaults to enforcement off, and rollback drops only the three new tables', () => {
    const up = code('migrations/20261209_salary_bands.sql');
    expect(up).toMatch(/CREATE TABLE IF NOT EXISTS salary_bands/);
    expect(up).toMatch(/enforcement_from\s+DATE NULL/);
    expect(up).toMatch(/unmapped_title_policy ENUM\('BLOCK','WARN'\) NOT NULL DEFAULT 'WARN'/);
    expect(up).toMatch(/ceiling_policy\s+ENUM\('HARD','WARN'\)\s+NOT NULL DEFAULT 'WARN'/);
    expect(up).toMatch(/clear_policy\s+ENUM\('ALLOW','BLOCK'\) NOT NULL DEFAULT 'ALLOW'/);
    expect(up).toMatch(/status\s+ENUM\('PROPOSED','APPROVED','RETIRED'\) NOT NULL DEFAULT 'PROPOSED'/);
    expect(up).not.toMatch(/ALTER TABLE|(?<!ON )UPDATE |(?<!ON )DELETE |DROP /i);
    const down = read('migrations/20261209_salary_bands.rollback.sql');
    expect((down.match(/DROP TABLE/g) || []).length).toBe(3);
  });
  test('TC-SALR-094 proposed-data file: 99 mapped titles, all PROPOSED, none APPROVED, the 23 unresolved titles absent', () => {
    const sql = code('migrations/20261209_salary_bands_proposed_data.sql');
    const rows = sql.split('\n').filter((l) => /^  \('/.test(l));
    expect(rows).toHaveLength(99);
    for (const l of rows) {
      expect(l).toContain("'PROPOSED'");
      const m = l.match(/, (\d+), (\d+), '2026-01-01'/);
      expect(Number(m[1])).toBeLessThanOrEqual(Number(m[2]));
    }
    expect(sql).not.toMatch(/'APPROVED'/);
    expect(sql).not.toMatch(/enforcement_from/);
    expect(sql).not.toMatch(/UPDATE |DELETE |DROP /i);
    const unresolved = ['Payroll Officer', 'QA Engineer', 'UI/UX Designer', 'Architect', 'Brand Executive', 'Key Account Executive',
      'Operations Officer', 'Operations Executive', 'Process Coordinator', 'Inventory Controller', 'Distribution Officer', 'Research Officer',
      'R&D Officer', 'Innovation Specialist', 'Product Owner', 'UX Researcher', 'Creative Director', 'Security Officer',
      'Information Security Analyst', 'Cybersecurity Engineer', 'Project Coordinator', 'PMO Officer', 'Digital Content Coordinator'];
    expect(unresolved).toHaveLength(23);
    for (const t of unresolved) expect(rows.some((l) => l.startsWith(`  ('${t}',`))).toBe(false);
    expect((sql.match(/INSERT INTO salary_band_references/g) || []).length).toBeGreaterThanOrEqual(99);
  });
});

// =============================================================================
// Salary auto-selection support: GET /api/salary-bands/guidance reports WHY a title has or lacks a usable band
// (availability) and any conflict with the configured minimum. Approved SYNTHETIC bands only, in the in-memory fake.
// The slider is a convenience: the write paths above remain the authority and are re-checked at the boundaries here.
// TC-SALR-10x | FR-04 | Objective 1
// =============================================================================
describe('Guidance availability for the salary slider', () => {
  const ask = (title, date = '2026-12-01') =>
    request(app).get(`/api/salary-bands/guidance?job_title=${encodeURIComponent(title)}&date=${date}`).set('Authorization', HR);
  const synthetic = (over = {}) => addBand({ job_title: 'Test Clerk', job_title_normalised: 'test clerk', band_min_mur: 20000, band_max_mur: 30000, ...over });

  test('TC-SALR-100 an approved effective band is AVAILABLE with its limits, mapping class and references; no conflict', async () => {
    const b = synthetic({ mapping_class: 'APPROXIMATE' });
    db.refs.push({ reference_id: 1, band_id: b.band_id, prb_file: 'x.pdf', source_url: 'https://example.test/x.pdf', prb_grade: 'Comparator (T1)', prb_code: 'T1', printed_page: 3, conditional_progression: 'Rs 99,999 on a condition' });
    const res = await ask('  TEST   clerk ');
    expect(res.status).toBe(200);
    expect(res.body.data.availability).toBe('AVAILABLE');
    expect(res.body.data.minimum_conflict).toBeNull();
    expect(res.body.data.band).toEqual(expect.objectContaining({ band_min_mur: 20000, band_max_mur: 30000, mapping_class: 'APPROXIMATE' }));
    expect(res.body.data.band.references[0].conditional_progression).toMatch(/condition/);
  });
  test('TC-SALR-101 missing, proposed, expired, future-effective and retired bands are reported by status and never applied', async () => {
    expect((await ask('Nothing Here')).body.data).toEqual(expect.objectContaining({ availability: 'NONE', band: null }));
    synthetic({ job_title: 'Test Proposed', job_title_normalised: 'test proposed', status: 'PROPOSED' });
    expect((await ask('Test Proposed')).body.data).toEqual(expect.objectContaining({ availability: 'AWAITING_APPROVAL', band: null }));
    synthetic({ job_title: 'Test Expired', job_title_normalised: 'test expired', effective_from: '2026-01-01', effective_to: '2026-06-01' });
    expect((await ask('Test Expired')).body.data).toEqual(expect.objectContaining({ availability: 'EXPIRED', band: null }));
    synthetic({ job_title: 'Test Future', job_title_normalised: 'test future', effective_from: '2027-03-01' });
    expect((await ask('Test Future')).body.data).toEqual(expect.objectContaining({ availability: 'NOT_YET_EFFECTIVE', band: null }));
    synthetic({ job_title: 'Test Retired', job_title_normalised: 'test retired', status: 'RETIRED' });
    expect((await ask('Test Retired')).body.data).toEqual(expect.objectContaining({ availability: 'RETIRED', band: null }));
    // the effective-date edge: a band ending on the reference date is already expired, one starting on it is in force
    synthetic({ job_title: 'Test Edge', job_title_normalised: 'test edge', effective_from: '2026-12-01', effective_to: '2027-01-01' });
    expect((await ask('Test Edge', '2026-12-01')).body.data.availability).toBe('AVAILABLE');
    expect((await ask('Test Edge', '2027-01-01')).body.data.availability).toBe('EXPIRED');
  });
  test('TC-SALR-102 a title never borrows another title\'s band or the configured minimum (no fuzzy matching)', async () => {
    synthetic();
    const res = await ask('Test Clerk II');
    expect(res.body.data.availability).toBe('NONE'); expect(res.body.data.band).toBeNull();
    expect(res.body.data.configured_minimum.value).toBe(17745);       // reported separately, never presented as the title's band
  });
  test('TC-SALR-103 a band below the configured minimum is reported as a conflict with its sourced figures unchanged', async () => {
    synthetic({ job_title: 'Test Low', job_title_normalised: 'test low', band_min_mur: 15000, band_max_mur: 40000 });
    const low = (await ask('Test Low')).body.data;
    expect(low.band.band_min_mur).toBe(15000); expect(low.band.band_max_mur).toBe(40000);
    expect(low.minimum_conflict).toEqual({ kind: 'MIN_BELOW_CONFIGURED', band_min_mur: 15000, band_max_mur: 40000, configured_minimum: 17745 });
    synthetic({ job_title: 'Test Tiny', job_title_normalised: 'test tiny', band_min_mur: 9000, band_max_mur: 12000 });
    expect((await ask('Test Tiny')).body.data.minimum_conflict.kind).toBe('MAX_BELOW_CONFIGURED');
    synthetic({ job_title: 'Test Exact', job_title_normalised: 'test exact', band_min_mur: 17745, band_max_mur: 20000 });
    expect((await ask('Test Exact')).body.data.minimum_conflict).toBeNull();     // equal to the configured minimum is not a conflict
  });
  test('TC-SALR-104 an equal minimum and maximum (fixed salary) is returned as a valid band', async () => {
    synthetic({ job_title: 'Test Fixed', job_title_normalised: 'test fixed', band_min_mur: 25000.5, band_max_mur: 25000.5 });
    const d = (await ask('Test Fixed')).body.data;
    expect(d.availability).toBe('AVAILABLE'); expect(d.band.band_min_mur).toBe(25000.5); expect(d.band.band_max_mur).toBe(25000.5);
  });
  test('TC-SALR-105 band tables not installed: NOT_INSTALLED (200, no band) while enforcement is off', async () => {
    db.failSettings = Object.assign(new Error("Table 'x.salary_bands' doesn't exist"), { tableFor: 'bands', original: { code: 'ER_NO_SUCH_TABLE' } });
    const off = await ask('Test Clerk');
    expect(off.status).toBe(200); expect(off.body.data).toEqual(expect.objectContaining({ availability: 'NOT_INSTALLED', band: null }));
  });
  test('TC-SALR-106 guidance is read-only: it writes no band, setting, audit entry or contract and leaves enforcement and policies as they were', async () => {
    synthetic(); db.settings = settingsRow({ enforcement_from: null, ceiling_policy: 'HARD', unmapped_title_policy: 'BLOCK' });
    const before = JSON.stringify(db.settings);
    await ask('Test Clerk'); await ask('Unknown Title');
    expect(models.SalaryBand.create).not.toHaveBeenCalled(); expect(models.SalaryPolicySetting.create).not.toHaveBeenCalled();
    expect(db.contracts).toHaveLength(0); expect(JSON.stringify(db.settings)).toBe(before);
    expect(createAuditLog).not.toHaveBeenCalled();
    expect((await ask('Test Clerk')).body.data.enforcement).toEqual(expect.objectContaining({ active: false, ceiling_policy: 'HARD', unmapped_title_policy: 'BLOCK' }));
  });
  test('TC-SALR-107 the server still enforces the configured policy at the band boundaries whatever the slider offered', async () => {
    synthetic({ job_title: 'Accountant', job_title_normalised: 'accountant', band_min_mur: 41080, band_max_mur: 86750 });
    db.settings = settingsRow({ enforcement_from: ACTIVE, ceiling_policy: 'HARD' });
    expect((await create({ salary_monthly: 41080 })).status).toBe(201);                         // minimum itself
    expect((await create({ salary_monthly: 86750 })).status).toBe(201);                         // maximum itself
    const below = await create({ salary_monthly: 41079.99 });
    expect(below.status).toBe(400); expect(below.body.code).toBe('SALARY_BELOW_BAND_MINIMUM');
    const above = await create({ salary_monthly: 86750.01 });
    expect(above.status).toBe(400); expect(above.body.code).toBe('SALARY_ABOVE_BAND_MAXIMUM');
    const cents = await create({ salary_monthly: 41080.005 });                                   // never rounded into range
    expect(cents.status).toBe(400);
  });
  test('TC-SALR-108 a salary or title edit on an employee never creates or rewrites contracts (signed contracts and history are untouched)', async () => {
    legacyProfile({ salary_monthly: 10000 });
    synthetic({ job_title: 'Accountant', job_title_normalised: 'accountant', band_min_mur: 41080, band_max_mur: 86750 });
    const res = await update({ job_title: 'Accountant', salary_monthly: 41080 });
    expect(res.status).toBe(200);
    expect(db.contracts).toHaveLength(0);
    expect(models.Contract.create).not.toHaveBeenCalled();
  });
});
