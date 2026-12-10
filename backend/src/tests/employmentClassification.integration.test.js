// =============================================================================
// src/tests/employmentClassification.integration.test.js
//
// HR edit of employment_type, work_schedule_type and work_location (PUT /api/employees/:id/profile).
// Valid authorised changes save; unsupported values are rejected (never silently ignored); signed-contract
// consistency; unchanged legacy values do not block unrelated edits. FR-04, FR-12 | NFR-03 | Objective 1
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
const policy = require('../config/workSchedulePolicy');

const db = models.__db;
const token = (id, role) => `Bearer ${jwt.sign({ user_id: id, role, token_version: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' })}`;
const HR = token(2, 'HR_ADMIN'), SA = token(3, 'SYSTEM_ADMIN'), EMP = token(5, 'NEW_EMPLOYEE'), LM = token(6, 'LINE_MANAGER');

const stored = (over = {}) => { db.row = { profile_id: 1, user_id: null, job_title: 'Receptionist', salary_monthly: 20000, weekly_working_hours: '40.0',
  start_date: '2025-01-10', probation_end_date: '2025-04-10', ...over }; };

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
const create = (over, auth = HR) => request(app).post('/api/employees').set('Authorization', auth).send(newEmployee(over));
const update = (body, auth = HR) => request(app).put('/api/employees/1/profile').set('Authorization', auth).send(body);

const cfg = require('../config/employmentClassification');

describe('HR edit: employment classification fields', () => {
  test('TC-EC-001 supported values save and are persisted', async () => {
    stored();
    const res = await update({ employment_type: 'Fixed-Term / Contract', work_schedule_type: 'Part-Time', work_location: '  Head Office, Port Louis ' });
    expect(res.status).toBe(200);
    expect(db.row).toMatchObject({ employment_type: 'Fixed-Term / Contract', work_schedule_type: 'Part-Time', work_location: 'Head Office, Port Louis' });
  });
  test('TC-EC-002 previously offered form values (FULL_TIME, CONTRACT, STANDARD) are rejected with a clear message, not ignored', async () => {
    stored();
    for (const body of [{ employment_type: 'CONTRACT' }, { employment_type: 'FULL_TIME' }, { work_schedule_type: 'STANDARD' }, { work_schedule_type: 'REMOTE' }]) {
      const res = await update(body);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('UNSUPPORTED_VALUE');
      expect(res.body.field).toBe(Object.keys(body)[0]);
      expect(res.body.message).toMatch(/must be one of/);
    }
    expect(db.patches).toHaveLength(0);
  });
  test('TC-EC-003 an unchanged legacy stored value does not block an unrelated edit and is not rewritten', async () => {
    stored({ employment_type: 'FULL_TIME', work_schedule_type: 'STANDARD' });
    const res = await update({ employment_type: 'FULL_TIME', work_schedule_type: 'STANDARD', phone: '5555' });
    expect(res.status).toBe(200);
    expect(db.row.employment_type).toBe('FULL_TIME');
    expect(db.row.work_schedule_type).toBe('STANDARD');
  });
  test('TC-EC-004 omitted fields are left alone; blank clears; over-long location is rejected', async () => {
    stored({ employment_type: 'Permanent', work_schedule_type: 'Full-Time', work_location: 'HQ' });
    expect((await update({ phone: '1' })).status).toBe(200);
    expect(db.row).toMatchObject({ employment_type: 'Permanent', work_schedule_type: 'Full-Time', work_location: 'HQ' });
    expect((await update({ work_location: '', employment_type: '' })).status).toBe(200);
    expect(db.row.work_location).toBeNull();
    expect(db.row.employment_type).toBeNull();
    expect((await update({ work_location: 'x'.repeat(151) })).status).toBe(400);
  });
  test('TC-EC-005 a signed fixed-term or permanent contract blocks a conflicting employment type (409)', async () => {
    stored({ employment_type: 'Fixed-Term / Contract' });
    models.Contract.findOne.mockResolvedValueOnce({ contract_type: 'FIXED_TERM', signed_at: '2026-01-02' });
    const res = await update({ employment_type: 'Permanent' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMPLOYMENT_TYPE_CONTRACT_CONFLICT');
    expect(db.row.employment_type).toBe('Fixed-Term / Contract');
    models.Contract.findOne.mockResolvedValueOnce({ contract_type: 'PERMANENT', signed_at: '2026-01-02' });
    expect((await update({ employment_type: 'Casual' })).status).toBe(409);
    models.Contract.findOne.mockResolvedValueOnce({ contract_type: 'FIXED_TERM', signed_at: '2026-01-02' });
    expect((await update({ employment_type: 'Fixed-Term / Contract' })).status).toBe(200);
  });
  test('TC-EC-006 only HR can edit; employees are refused', async () => {
    stored();
    expect((await update({ work_location: 'X' }, EMP)).status).toBe(403);
    expect(db.patches).toHaveLength(0);
  });
  test('TC-EC-007 no hours threshold: a Part-Time label with 40 hours, or Full-Time with 20, is stored as given', async () => {
    stored();
    expect((await update({ work_schedule_type: 'Part-Time', weekly_working_hours: 40 })).status).toBe(200);
    expect(db.row.work_schedule_type).toBe('Part-Time');
    expect((await update({ work_schedule_type: 'Full-Time', weekly_working_hours: 20 })).status).toBe(200);
    expect(db.row.work_schedule_type).toBe('Full-Time');
  });
  test('TC-EC-008 shared lists match the Sequelize model ENUMs (no drift)', () => {
    const attrs = jest.requireActual('sequelize').DataTypes;
    expect(attrs).toBeDefined();
    const src = require('fs').readFileSync(require('path').join(__dirname, '../models/EmployeeProfile.js'), 'utf8');
    cfg.EMPLOYMENT_TYPES.forEach((v) => expect(src).toContain(`'${v}'`));
    cfg.WORK_SCHEDULE_TYPES.forEach((v) => expect(src).toContain(`'${v}'`));
  });
});

describe('Correction pass: signed-contract term, stored state under concurrent edits, checkpoint plan', () => {
  beforeEach(() => { models.Contract.findOne.mockReset(); models.Contract.findOne.mockResolvedValue(null); });   // no queued value may leak between tests
  test('TC-EC-009 a signed PROBATIONARY contract with a real end date keeps the profile Fixed-Term / Contract (409, nothing rewritten)', async () => {
    stored({ employment_type: 'Fixed-Term / Contract' });
    models.Contract.findOne.mockResolvedValueOnce({ contract_type: 'PROBATIONARY', signed_at: '2026-01-02', contract_end_date: '2028-06-10' });
    const res = await update({ employment_type: 'Permanent' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMPLOYMENT_TYPE_CONTRACT_CONFLICT');
    expect(res.body.message).toMatch(/end date|fixed-term/i);
    expect(db.row.employment_type).toBe('Fixed-Term / Contract');
    expect(db.patches).toHaveLength(0);
    expect(models.Contract.create).not.toHaveBeenCalled();
  });
  test('TC-EC-010 a signed PROBATIONARY contract with no end date does not block Permanent; an end date allows Fixed-Term', async () => {
    stored({ employment_type: 'Fixed-Term / Contract' });
    models.Contract.findOne.mockResolvedValueOnce({ contract_type: 'PROBATIONARY', signed_at: '2026-01-02', contract_end_date: null });
    expect((await update({ employment_type: 'Permanent' })).status).toBe(200);
    expect(db.row.employment_type).toBe('Permanent');
    models.Contract.findOne.mockResolvedValueOnce({ contract_type: 'PROBATIONARY', signed_at: '2026-01-02', contract_end_date: '2028-06-10' });
    expect((await update({ employment_type: 'Fixed-Term / Contract' })).status).toBe(200);
  });
  test('TC-EC-011 stored state: HR B changed the three fields; HR A saves only a phone change with those keys omitted', async () => {
    stored({ employment_type: 'Casual', work_schedule_type: 'Part-Time', work_location: 'Branch B' });   // B has already saved
    const res = await update({ phone: '5999 9999' });                                                       // A's payload omits the keys
    expect(res.status).toBe(200);
    expect(db.row).toMatchObject({ employment_type: 'Casual', work_schedule_type: 'Part-Time', work_location: 'Branch B', phone: '5999 9999' });
  });
  test('TC-EC-012 explicit clears (null) empty the three fields', async () => {
    stored({ employment_type: 'Casual', work_schedule_type: 'Part-Time', work_location: 'Branch B' });
    expect((await update({ employment_type: null, work_schedule_type: null, work_location: null })).status).toBe(200);
    expect(db.row).toMatchObject({ employment_type: null, work_schedule_type: null, work_location: null });
  });
  test('TC-EC-013 the demonstration checkpoint plan equals what the production create-employee route writes, and the seed uses it', async () => {
    const { buildCheckpointPlan } = require('../utils/checkpointPlan');
    const res = await create({ start_date: '2027-09-01', probation_duration_months: 3 });
    expect(res.status).toBe(201);
    const rows = models.EvaluationCheckpoint.bulkCreate.mock.calls[0][0];
    expect(rows.map(({ checkpoint_label, day_number, due_date }) => ({ checkpoint_label, day_number, due_date })))
      .toEqual(buildCheckpointPlan('2027-09-01', 3));
    expect(rows.map((r) => r.due_date)).toEqual(['2027-10-01', '2027-11-01', '2027-12-01']);
    expect(buildCheckpointPlan('2026-09-01', 3).map((r) => r.due_date)).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
    const seed = require('fs').readFileSync(require('path').join(__dirname, '../scripts/seedDemoDirectorPending.js'), 'utf8');
    expect(seed).toContain("require('../utils/checkpointPlan')");
    expect(seed).not.toMatch(/day \* DAY/);
  });
});
