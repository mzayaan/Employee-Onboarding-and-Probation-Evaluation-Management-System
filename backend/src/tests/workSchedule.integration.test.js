// =============================================================================
// src/tests/workSchedule.integration.test.js
//
// Route-level tests for the fixed company working schedules (real Express app, JWT,
// authorize and controllers; only ../models and external services are faked).
//   * GET /api/work-schedules: one read-only catalogue, served to any authenticated role,
//     identical to config/workSchedulePolicy (the single source);
//   * no way to set start, finish or breaks per employee (no write routes; such keys are ignored);
//   * HR create/update: weekly hours must be one of the company options; unchanged legacy values
//     and unrelated edits keep working; HR-only; salary + hours together persist.
//
// FR-04, FR-12 | NFR-03 | Objective 1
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

describe('GET /api/work-schedules: one read-only catalogue', () => {
  test('TC-WS-020 requires authentication', async () => {
    expect((await request(app).get('/api/work-schedules')).status).toBe(401);
  });
  test('TC-WS-021 every authenticated role can read it, and all see the same eight schedules', async () => {
    const bodies = [];
    for (const auth of [HR, SA, EMP, LM]) {
      const res = await request(app).get('/api/work-schedules').set('Authorization', auth);
      expect(res.status).toBe(200);
      expect(res.body.data.schedules.map((s) => s.weekly_hours)).toEqual([10, 15, 20, 25, 30, 35, 40, 45]);
      bodies.push(JSON.stringify(res.body));
    }
    expect(new Set(bodies).size).toBe(1);
  });
  test('TC-WS-022 the response is exactly the central policy (no second copy), with start, finish, days and breaks', async () => {
    const res = await request(app).get('/api/work-schedules').set('Authorization', EMP);
    expect(res.body.data).toEqual(JSON.parse(JSON.stringify(policy.catalogue())));
    const forty = res.body.data.schedules.find((s) => s.weekly_hours === 40);
    expect(forty).toMatchObject({ start: '08:30', finish: '17:30', working_days: ['MON', 'TUE', 'WED', 'THU', 'FRI'] });
    expect(forty.breaks[0]).toMatchObject({ start: '12:00', end: '13:00', minutes: 60, paid: false });
    expect(res.body.data.policy_note).toMatch(/not a statutory requirement/);
  });
  test('TC-WS-023 there is no way to write a schedule: POST/PUT/PATCH/DELETE find no route', async () => {
    for (const verb of ['post', 'put', 'patch', 'delete']) {
      const res = await request(app)[verb]('/api/work-schedules').set('Authorization', HR).send({ weekly_hours: 40, start: '07:00' });
      expect(res.status).toBe(404);
    }
  });
});

describe('HR creates an employee', () => {
  test('TC-WS-030 a supported option is stored as a number', async () => {
    const res = await create({ weekly_working_hours: '40' });
    expect(res.status).toBe(201);
    expect(db.createdProfiles[0].weekly_working_hours).toBe(40);
  });
  test.each([['37.5'], [41], ['abc'], [0], [-5], [100]])('TC-WS-031 an unsupported value (%s) is refused and nothing is created', async (v) => {
    const res = await create({ weekly_working_hours: v });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('WEEKLY_HOURS_UNSUPPORTED');
    expect(models.User.create).not.toHaveBeenCalled();
    expect(db.createdProfiles).toHaveLength(0);
  });
  test('TC-WS-032 omitted hours stay optional on the API (stored null) as before', async () => {
    const res = await create({});
    expect(res.status).toBe(201);
    expect(db.createdProfiles[0].weekly_working_hours).toBeNull();
  });
  test('TC-WS-033 per-employee start/finish/break keys in the request are ignored and never stored', async () => {
    const res = await create({ weekly_working_hours: 35, work_start_time: '07:00', work_finish_time: '14:00', break_minutes: 5,
      schedule: { start: '06:00' }, working_days: ['SAT'] });
    expect(res.status).toBe(201);
    const keys = Object.keys(db.createdProfiles[0]);
    for (const k of ['work_start_time', 'work_finish_time', 'break_minutes', 'schedule', 'working_days']) expect(keys).not.toContain(k);
    expect(db.createdProfiles[0].weekly_working_hours).toBe(35);
  });
  test('TC-WS-034 work_schedule_type is stored as given and is not cross-checked against hours (thresholds unchanged)', async () => {
    const res = await create({ weekly_working_hours: 10, work_schedule_type: 'Full-Time' });
    expect(res.status).toBe(201);
    expect(db.createdProfiles[0].work_schedule_type).toBe('Full-Time');
  });
});

describe('HR edits an employee: PUT /api/employees/:id/profile', () => {
  test('TC-WS-040 changing to another option is saved (HR change)', async () => {
    stored();
    const res = await update({ weekly_working_hours: 30 });
    expect(res.status).toBe(200);
    expect(db.row.weekly_working_hours).toBe(30);
  });
  test('TC-WS-041 changing to a value that is not an option is refused and nothing is written', async () => {
    stored();
    const res = await update({ weekly_working_hours: 33 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('WEEKLY_HOURS_UNSUPPORTED');
    expect(db.patches).toHaveLength(0);
    expect(db.row.weekly_working_hours).toBe('40.0');
  });
  test('TC-WS-042 legacy hours (37.5) survive an unrelated edit, and re-sending the same value is accepted', async () => {
    stored({ weekly_working_hours: '37.5' });
    expect((await update({ phone: '5111 2222' })).status).toBe(200);
    expect(db.row.weekly_working_hours).toBe('37.5');
    expect((await update({ weekly_working_hours: 37.5, phone: '5111 3333' })).status).toBe(200);
    expect(Number(db.row.weekly_working_hours)).toBe(37.5);
  });
  test('TC-WS-043 a legacy record can only be moved to a supported option, not to another unsupported one', async () => {
    stored({ weekly_working_hours: '37.5' });
    expect((await update({ weekly_working_hours: 41 })).status).toBe(400);
    expect((await update({ weekly_working_hours: 35 })).status).toBe(200);
    expect(db.row.weekly_working_hours).toBe(35);
  });
  test('TC-WS-044 blank or null clears the hours; a malformed value is a 400', async () => {
    stored();
    expect((await update({ weekly_working_hours: '' })).status).toBe(200);
    expect(db.row.weekly_working_hours).toBeNull();
    stored();
    expect((await update({ weekly_working_hours: 'abc' })).status).toBe(400);
    expect(db.row.weekly_working_hours).toBe('40.0');
  });
  test('TC-WS-045 omitting the key leaves stored hours untouched and the patch does not carry the field', async () => {
    stored();
    expect((await update({ phone: '5999 0000' })).status).toBe(200);
    expect(db.patches[0]).not.toHaveProperty('weekly_working_hours');
    expect(db.row.weekly_working_hours).toBe('40.0');
  });
  test('TC-WS-046 start/finish/break keys are ignored on update', async () => {
    stored();
    expect((await update({ phone: '5999 0001', work_start_time: '07:00', break_minutes: 0, schedule: {} })).status).toBe(200);
    for (const k of ['work_start_time', 'break_minutes', 'schedule']) expect(db.patches[0]).not.toHaveProperty(k);
  });
  test('TC-WS-047 only HR_ADMIN may edit hours: employee, manager and system administrator get 403 and nothing changes', async () => {
    stored();
    for (const auth of [EMP, LM, SA]) expect((await update({ weekly_working_hours: 30 }, auth)).status).toBe(403);
    expect(db.patches).toHaveLength(0);
  });
  test('TC-WS-048 hours and salary changed together persist both (salary-guarded transactional path)', async () => {
    stored();
    const res = await update({ weekly_working_hours: 35, salary_monthly: 25000 });
    expect(res.status).toBe(200);
    expect(db.row).toMatchObject({ weekly_working_hours: 35, salary_monthly: 25000 });
  });
});
