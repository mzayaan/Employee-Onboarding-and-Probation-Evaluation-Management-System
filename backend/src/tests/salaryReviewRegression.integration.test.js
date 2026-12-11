// =============================================================================
// src/tests/salaryReviewRegression.integration.test.js
//
// RECREATED FROM REVIEWER EVIDENCE. The independent review's own regression patch was
// not available, so these are equivalent tests written from the reviewer's reproduction
// steps. They are not the reviewer's original patch and the original patch was not applied.
//
// Route-level (real Express app, JWT, authorize, validateSalaryPolicy and controllers;
// only ../models and external services are faked). The reviewer used controlled model
// interleaving, not live MySQL, and so does this file: db.hook commits a competing,
// already-valid update right after the first profile read of the request under test.
//
//   finding 3  blank salary validated as CLEAR but persisted as ""      TC-SALR-R10/R10b
//   finding 4  blank title checked as the old title but saved empty     TC-SALR-R11/R11b
//   finding 5  concurrent title change invalidates the salary check     TC-SALR-R12..R15
//   finding 6  missing band table bypasses active enforcement           TC-SALR-R20..R26
//
// Assertions are semantic: they check the resulting stored state, not only that a
// transaction or lock was requested.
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
    // review-regression additions: one shared stored profile row, controlled interleaving
    failBands: null, row: null, history: [], patches: [], hook: null, hookFired: false, deferred: null, reads: [],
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
      findByPk: jest.fn(async (id, opts = {}) => {
        if (!db.row) return null;
        db.reads.push({ id, lock: !!opts.lock, tx: !!opts.transaction });
        const snap = { ...db.row };
        snap.update = jest.fn(async (patch) => {
          db.patches.push({ ...patch });
          // like Sequelize instance.update: only attributes that differ from the loaded instance are written
          Object.entries(patch).forEach(([k, v]) => { if (snap[k] !== v) db.row[k] = v; });
          db.history.push({ by: 'A', job_title: db.row.job_title, salary_monthly: db.row.salary_monthly });
          return snap;
        });
        // A competing, already-valid update commits right after this read. A locked read would have
        // blocked that writer until A finished, so with a lock the competitor is queued instead.
        if (db.hook && !db.hookFired) {
          db.hookFired = true;
          if (opts.lock) db.deferred = db.hook; else db.hook();
        }
        return snap;
      }),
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
      create: jest.fn(async (row) => { db.contracts.push({ ...row, title_at_write: db.row && db.row.job_title }); return { contract_id: 1, ...row }; }),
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
        if (db.failBands) throw db.failBands;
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

const db = models.__db;
const token = (id, role) => `Bearer ${jwt.sign({ user_id: id, role, token_version: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' })}`;
const HR = token(2, 'HR_ADMIN');
const ACTIVE = '2000-01-01';

const settingsRow = (over = {}) => db.wrap({
  setting_id: 1, enforcement_from: null, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN', clear_policy: 'ALLOW', ...over,
});
const addBand = (over = {}) => {
  const b = db.wrap({
    band_id: db.nextBandId++, job_title: 'Accountant', job_title_normalised: 'accountant',
    band_min_mur: 41080, band_max_mur: 86750, effective_from: '2026-01-01', effective_to: null,
    status: 'APPROVED', mapping_class: 'DIRECT', prb_scale_key: 'K55', ...over,
  });
  db.bands.push(b); return b;
};
const BANDS = { accountant: [41080, 86750], 'senior accountant': [80000, 120000] };
const consistent = (title, salary) => {
  const band = BANDS[String(title).trim().toLowerCase()];
  return salary === null || !band || (salary >= band[0] && salary <= band[1]);
};
const stored = (title, salary) => { db.row = { profile_id: 1, user_id: null, job_title: title, salary_monthly: salary, start_date: '2025-01-10', probation_end_date: '2025-04-10' }; };
const competitorCommits = (title, salary) => () => {
  db.row.job_title = title; db.row.salary_monthly = salary;
  db.history.push({ by: 'B', job_title: title, salary_monthly: salary });
};
const missingTable = () => Object.assign(new Error("Table 'fyp.salary_bands' doesn't exist"), { original: { code: 'ER_NO_SUCH_TABLE' } });

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(db, { configs: [{ min_salary_mur: '17745', effective_date: '2026-01-01' }], settings: null, bands: [], refs: [],
    nextBandId: 1, profile: null, createdProfiles: [], contracts: [], failSettings: null, failConfig: false,
    failBands: null, row: null, history: [], patches: [], hook: null, hookFired: false, deferred: null, reads: [] });
  models.User.create.mockResolvedValue({ user_id: 42, email: 'new@co.test', role: 'NEW_EMPLOYEE', first_name: 'A', last_name: 'S', is_active: true });
  models.EmployeeProfile.create.mockImplementation(async (row) => { db.createdProfiles.push(row); return { profile_id: 1, user_id: 42, ...row }; });
});

const newEmployee = (over = {}) => ({
  email: 'newstaff@co.test', password: 'SecurePass1!', role: 'NEW_EMPLOYEE', first_name: 'Alice', last_name: 'Smith',
  job_title: 'Accountant', start_date: '2027-06-01', probation_duration_months: 3, gender: 'Female', ...over,
});
const create = (over) => request(app).post('/api/employees').set('Authorization', HR).send(newEmployee(over));
const update = (body) => request(app).put('/api/employees/1/profile').set('Authorization', HR).send(body);
const contract = (over) => request(app).post('/api/contracts').set('Authorization', HR)
  .send({ profile_id: 1, contract_type: 'PERMANENT', probation_clause_included: false, basic_salary_mur: 50000, ...over });
const enforceActive = (over) => { db.settings = settingsRow({ enforcement_from: ACTIVE, ...over }); };

// =============================================================================
describe('Finding 3: a blank salary is validated as CLEAR, so CLEAR must be what is persisted', () => {
  test('TC-SALR-R10 REGRESSION {"salary_monthly": ""} stores NULL, never an empty string', async () => {
    stored('Accountant', 50000); addBand(); enforceActive({ clear_policy: 'ALLOW' });
    const res = await update({ salary_monthly: '' });
    expect(res.status).toBe(200);
    expect(db.patches.some((p) => p.salary_monthly === '')).toBe(false);
    expect(db.row.salary_monthly).toBeNull();
  });
  test('TC-SALR-R10b omitted salary keeps the stored value; explicit null and whitespace clear it', async () => {
    stored('Accountant', 50000); addBand(); enforceActive();
    expect((await update({ phone: '5111 0000' })).status).toBe(200);
    expect(db.row.salary_monthly).toBe(50000);
    expect((await update({ salary_monthly: null })).status).toBe(200);
    expect(db.row.salary_monthly).toBeNull();
    stored('Accountant', 50000);
    expect((await update({ salary_monthly: '   ' })).status).toBe(200);
    expect(db.row.salary_monthly).toBeNull();
  });
});

describe('Canonical amounts: cents are supported and over-precision is refused (supports finding 2)', () => {
  test('TC-SALR-R16 a cents salary on update is persisted as the number that was validated', async () => {
    stored('Accountant', 20000.5); enforceActive({ unmapped_title_policy: 'WARN' });
    const res = await update({ salary_monthly: '20000.55' });
    expect(res.status).toBe(200);
    expect(db.row.salary_monthly).toBe(20000.55);
  });
  test('TC-SALR-R17 more than two decimals is refused on all three write paths, so it cannot round up to the minimum in MySQL', async () => {
    stored('Accountant', 60000);
    expect((await update({ salary_monthly: 17744.999 })).status).toBe(400);
    expect((await create({ salary_monthly: 17744.999 })).status).toBe(400);
    expect((await contract({ basic_salary_mur: 17744.999 })).status).toBe(400);
    expect(db.patches).toHaveLength(0); expect(db.createdProfiles).toHaveLength(0); expect(db.contracts).toHaveLength(0);
  });
});

// =============================================================================
describe('Finding 4: a blank title must not be validated as the old title and then saved empty', () => {
  test('TC-SALR-R11 REGRESSION {"job_title": "   ", "salary_monthly": 50000} never persists an empty title', async () => {
    stored('Accountant', 60000); addBand(); enforceActive({ unmapped_title_policy: 'BLOCK' });
    const res = await update({ job_title: '   ', salary_monthly: 50000 });
    // acceptable outcomes: rejected, or consistently treated as "title unchanged"
    expect(String(db.row.job_title).trim()).not.toBe('');
    if (res.status === 200) expect(db.row.job_title).toBe('Accountant');
    else expect(res.status).toBe(400);
    expect(db.patches.some((p) => typeof p.job_title === 'string' && p.job_title.trim() === '')).toBe(false);
  });
  test('TC-SALR-R11b a real title change is still saved trimmed and validated against the new title', async () => {
    stored('Accountant', 60000); addBand(); enforceActive({ unmapped_title_policy: 'BLOCK' });
    const res = await update({ job_title: '  Accountant  ', salary_monthly: 50000 });
    expect(res.status).toBe(200);
    expect(db.row.job_title).toBe('Accountant');
    expect(db.row.salary_monthly).toBe(50000);
  });
});

// =============================================================================
describe('Finding 5: validation and persistence must use a consistently protected record', () => {
  const twoBands = () => {
    addBand({ job_title: 'Accountant', job_title_normalised: 'accountant', band_min_mur: 41080, band_max_mur: 86750 });
    addBand({ job_title: 'Senior Accountant', job_title_normalised: 'senior accountant', band_min_mur: 80000, band_max_mur: 120000 });
    enforceActive();
  };
  test('TC-SALR-R12 control: with no competing update, salary-only 50000 on an Accountant is saved', async () => {
    stored('Accountant', 60000); twoBands();
    const res = await update({ salary_monthly: 50000 });
    expect(res.status).toBe(200);
    expect(db.row).toMatchObject({ job_title: 'Accountant', salary_monthly: 50000 });
  });
  test('TC-SALR-R13 REGRESSION profile update: a title change committed between validation and write never leaves Senior Accountant at 50000', async () => {
    stored('Accountant', 60000); twoBands();
    db.hook = competitorCommits('Senior Accountant', 90000);
    const res = await update({ salary_monthly: 50000 });
    // the request must not succeed on the strength of a check made against the old title
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(db.history.every((h) => consistent(h.job_title, h.salary_monthly))).toBe(true);
    expect(db.row).toMatchObject({ job_title: 'Senior Accountant', salary_monthly: 90000 });
  });
  test('TC-SALR-R13b the conflict is reported as a retryable error, not as a silent success', async () => {
    stored('Accountant', 60000); twoBands();
    db.hook = competitorCommits('Senior Accountant', 90000);
    const res = await update({ salary_monthly: 50000 });
    expect([400, 409]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });
  test('TC-SALR-R14 control: contract for an Accountant at 50000 is created when nothing changes', async () => {
    stored('Accountant', 60000); twoBands();
    const res = await contract();
    expect(res.status).toBe(201);
    expect(db.contracts).toHaveLength(1);
  });
  test('TC-SALR-R15 REGRESSION contract creation: a title change committed between validation and insert never creates a contract that violates the new title band', async () => {
    stored('Accountant', 60000); twoBands();
    db.hook = competitorCommits('Senior Accountant', 90000);
    const res = await contract();
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(db.contracts.every((c) => consistent(c.title_at_write, Number(c.basic_salary_mur)))).toBe(true);
    expect(db.contracts).toHaveLength(0);
  });
});

// =============================================================================
describe('Finding 6: active enforcement must fail closed when its band table cannot be read', () => {
  test('TC-SALR-R20 REGRESSION create: band table missing while enforcement is active returns 5xx and writes nothing', async () => {
    enforceActive({ unmapped_title_policy: 'WARN' }); db.failBands = missingTable();
    const res = await create({ job_title: 'Accountant', salary_monthly: 30000, start_date: '2020-01-01' });
    expect([500, 503]).toContain(res.status);
    expect(res.body.code).not.toBe('JOB_TITLE_UNMAPPED');
    expect(models.User.create).not.toHaveBeenCalled();
    expect(db.createdProfiles).toHaveLength(0);
  });
  test('TC-SALR-R21 REGRESSION update: band table missing while enforcement is active returns 5xx and writes nothing', async () => {
    stored('Accountant', 60000); enforceActive(); db.failBands = missingTable();
    const res = await update({ salary_monthly: 30000 });
    expect([500, 503]).toContain(res.status);
    expect(db.patches).toHaveLength(0);
    expect(db.row.salary_monthly).toBe(60000);
  });
  test('TC-SALR-R22 REGRESSION contract: band table missing while enforcement is active returns 5xx and writes nothing', async () => {
    stored('Accountant', 60000); enforceActive(); db.failBands = missingTable();
    const res = await contract({ basic_salary_mur: 30000 });
    expect([500, 503]).toContain(res.status);
    expect(db.contracts).toHaveLength(0);
  });
  test('TC-SALR-R23 a non-missing-table database error while enforcement is active also fails closed', async () => {
    stored('Accountant', 60000); enforceActive(); db.failBands = new Error('connection lost');
    const res = await update({ salary_monthly: 50000 });
    expect([500, 503]).toContain(res.status);
    expect(db.patches).toHaveLength(0);
  });
  test('TC-SALR-R24 enforcement OFF and band table not installed: minimum-only operation is preserved (create, update, contract)', async () => {
    db.failBands = missingTable();
    expect((await create({ job_title: 'Accountant', salary_monthly: 30000 })).status).toBe(201);
    stored('Accountant', 60000);
    expect((await update({ salary_monthly: 30000 })).status).toBe(200);
    expect((await contract({ basic_salary_mur: 30000 })).status).toBe(201);
  });
  test('TC-SALR-R25 enforcement OFF: the configured minimum is still applied when the band table is missing', async () => {
    db.failBands = missingTable();
    const res = await create({ job_title: 'Accountant', salary_monthly: 17744 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('SALARY_BELOW_CONFIGURED_MINIMUM');
  });
  test('TC-SALR-R26 guidance endpoint: tolerates a missing band table only while enforcement is off', async () => {
    db.failBands = missingTable();
    const off = await request(app).get('/api/salary-bands/guidance').query({ job_title: 'Accountant' }).set('Authorization', HR);
    expect(off.status).toBe(200);
    expect(off.body.data.band).toBeNull();
    enforceActive();
    const on = await request(app).get('/api/salary-bands/guidance').query({ job_title: 'Accountant' }).set('Authorization', HR);
    expect([500, 503]).toContain(on.status);
  });
});

// =============================================================================
// Blocked job titles under concurrency (final salary decisions, correction pass).
// The blockJobTitle middleware reads the profile WITHOUT a lock, so an existing holder passes its "unchanged title" check.
// If another HR user then changes the stored title, the stale request must not write the blocked title back over it:
// the exclusion is re-checked against the current LOCKED row inside the write transaction.
// =============================================================================
describe('Blocked title: stale unchanged-holder request after a concurrent reassignment', () => {
  test.each(['Creative Director', 'Production Supervisor'])('TC-SALR-R30 REGRESSION: a stale %s request never writes the blocked title back over Graphic Designer', async (blocked) => {
    stored(blocked, 50000);
    db.hook = competitorCommits('Graphic Designer', 50000);          // another HR commits right after the middleware's read
    const res = await update({ job_title: blocked, phone: '5111 0000' });
    expect([400, 409]).toContain(res.status);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('JOB_TITLE_NOT_AVAILABLE');
    expect(db.row.job_title).toBe('Graphic Designer');                // the concurrent change is preserved
    expect(db.patches.some((p) => p.job_title === blocked)).toBe(false);
    expect(db.history.some((h) => h.by === 'A')).toBe(false);          // the stale request wrote nothing
  });
  test('TC-SALR-R30b the refusal is decided inside the write transaction on a LOCKED read of the current row', async () => {
    stored('Creative Director', 50000);
    db.hook = competitorCommits('Graphic Designer', 50000);
    await update({ job_title: 'Creative Director' });
    expect(db.reads.some((r) => r.lock && r.tx)).toBe(true);
    expect(models.sequelize.transaction).toHaveBeenCalled();
  });
  test.each(['Creative Director', 'Production Supervisor'])('TC-SALR-R31 control: a genuine existing %s holder keeps the title and saves unrelated edits', async (blocked) => {
    stored(blocked, 50000);
    const res = await update({ job_title: blocked, phone: '5111 0000' });
    expect(res.status).toBe(200);
    expect(db.row.job_title).toBe(blocked);
  });
  test('TC-SALR-R32 control: a genuine holder resubmitting the title with different case/spacing still saves', async () => {
    stored('Production Supervisor', 50000);
    const res = await update({ job_title: '  production   supervisor ', phone: '5111 0000' });
    expect(res.status).toBe(200);
  });
  test('TC-SALR-R33 control: changing from another title to a blocked one is refused with nothing written', async () => {
    stored('Graphic Designer', 50000);
    const res = await update({ job_title: 'Creative Director' });
    expect([400, 409]).toContain(res.status);
    expect(db.row.job_title).toBe('Graphic Designer'); expect(db.patches).toHaveLength(0);
  });
});
