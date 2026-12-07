// =============================================================================
// src/tests/r4Probation.integration.test.js
// R4 — new probation selections are 3, 6 or 12 calendar months.
// Route-level (Supertest) tests with mocked models: they show request handling
// and the data passed to the models, not MySQL persistence.
//
//   TC-R4-E-001  1 month rejected (400); no user/profile/period created
//   TC-R4-E-002  2 months rejected (400)
//   TC-R4-E-003  3, 6, 12 months accepted; end date and checkpoint dates are
//                calendar-month based
//   TC-R4-E-004  explicit end dates use the same rule (no 184-day cap)
//   TC-R4-E-005  month/date disagreement rejected
//   TC-R4-E-006  checkpoint_days (legacy day offsets) rejected for new records
//   TC-R4-E-007  Fixed-Term / Contract employment type and end date unaffected
//   TC-R4-E-008  profile update does not re-validate a stored 1/2-month end date
//
// FR-04 | FR-11 | Objective 2
// =============================================================================

// ─── bcrypt mock (PE32+ Windows binary cannot run in Linux sandbox) ──────────
jest.mock('bcrypt', () => ({
  hash:    jest.fn().mockResolvedValue('$2b$12$mockhash'),
  compare: jest.fn().mockResolvedValue(true),
  genSalt: jest.fn().mockResolvedValue('salt'),
}));

// ─── Cloudinary mock (avoid real uploads) ────────────────────────────────────
jest.mock('cloudinary', () => ({
  v2: {
    uploader: {
      upload_stream: jest.fn((_opts, cb) => {
        const { Writable } = require('stream');
        const ws = new Writable({ write(_c, _e, done) { done(); } });
        ws.on('finish', () => cb(null, { secure_url: 'https://res.cloudinary.com/test/image.jpg' }));
        return ws;
      }),
    },
    config: jest.fn(),
  },
}));

// ─── Utilities that touch external services ──────────────────────────────────
jest.mock('../utils/auditLogger', () => ({
  createAuditLog: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../utils/mailer', () => ({
  sendWelcomeEmail:           jest.fn().mockResolvedValue(undefined),
  sendManagerAssignmentEmail: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../utils/generatePassword', () => ({
  generateSecurePassword: jest.fn().mockReturnValue('AutoPass123!'),
}));
jest.mock('../utils/passwordValidator', () => ({
  validatePasswordStrength: jest.fn().mockReturnValue({ valid: true }),
}));
jest.mock('../services/notificationService', () => ({
  createNotification: jest.fn().mockResolvedValue(undefined),
}));

// ─── Auth middleware mocks ────────────────────────────────────────────────────
jest.mock('../middleware/authenticate', () => (req, _res, next) => {
  req.user = { user_id: 1, role: 'HR_ADMIN', email: 'hr@test.com' };
  next();
});
jest.mock('../middleware/authorize', () =>
  (..._roles) => (_req, _res, next) => next()
);

// ─── Models mock ─────────────────────────────────────────────────────────────
// SystemConfig.findOne returns a minimum of 17 745 MUR by default.
// Individual tests can override via mockResolvedValueOnce / mockRejectedValueOnce.
const MOCK_MIN_SALARY = 17745;

jest.mock('../models', () => {
  const mockTx = {
    commit:   jest.fn().mockResolvedValue(undefined),
    rollback: jest.fn().mockResolvedValue(undefined),
  };
  return {
    sequelize: {
      // Handle both invocation styles:
      //   manual:   const t = await sequelize.transaction(); ... t.commit();
      //   callback: await sequelize.transaction(async (t) => { ... });
      transaction: jest.fn().mockImplementation(async (optionsOrCallback) => {
        if (typeof optionsOrCallback === 'function') {
          return optionsOrCallback(mockTx);
        }
        return mockTx;
      }),
    },
    User: {
      count:   jest.fn().mockResolvedValue(0),
      findOne: jest.fn().mockResolvedValue(null),
      create:  jest.fn().mockResolvedValue({
        user_id: 42, email: 'new@test.com', role: 'NEW_EMPLOYEE',
        first_name: 'Test', last_name: 'User', is_active: true,
      }),
    },
    EmployeeProfile: {
      create:      jest.fn().mockResolvedValue({ profile_id: 1, user_id: 42 }),
      findByPk:    jest.fn().mockResolvedValue({
        profile_id: 1, job_title: 'Dev',
        update: jest.fn().mockResolvedValue(undefined),
      }),
      findOne: jest.fn().mockResolvedValue(null),
      update:  jest.fn().mockResolvedValue([1]),
    },
    ProbationPeriod: {
      create:  jest.fn().mockResolvedValue({ period_id: 1 }),
      findOne: jest.fn().mockResolvedValue(null),
    },
    EvaluationCheckpoint: {
      bulkCreate: jest.fn().mockResolvedValue([]),
    },
    LeaveBalance: {
      create:       jest.fn().mockResolvedValue({}),
      findOne:      jest.fn().mockResolvedValue(null),
      findOrCreate: jest.fn().mockResolvedValue([{}, true]),
    },
    DocumentType:       { findAll: jest.fn().mockResolvedValue([]) },
    OnboardingDocument: { count:   jest.fn().mockResolvedValue(0)  },
    TaskAssignment:     { count:   jest.fn().mockResolvedValue(0)  },
    Contract: {
      findOne: jest.fn().mockResolvedValue(null),
      create:  jest.fn().mockResolvedValue({ contract_id: 1 }),
    },
    SystemConfig: {
      findOne: jest.fn().mockResolvedValue({
        min_salary_mur: String(MOCK_MIN_SALARY),
        effective_date: '2026-01-01',
      }),
    },
  };
});

// ─── App setup ───────────────────────────────────────────────────────────────
const express        = require('express');
const supertest      = require('supertest');
const FormData       = require('form-data');
const employeeRouter = require('../routes/employeeRoutes');
const contractRouter = require('../routes/contractRoutes');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/api/employees', employeeRouter);
app.use('/api/contracts', contractRouter);

const request = supertest(app);

// ─── Stable reference to mocked models ───────────────────────────────────────
// After jest.mock('../models', factory), require('../models') returns the same
// mock object.  Holding a module-level reference lets all tests configure and
// assert against mock functions without re-requiring each time.
const mockedModels = require('../models');

// ─── Minimal valid employee body (JSON) ──────────────────────────────────────
const validEmployeeBase = () => ({
  email:                     'newstaff@company.com',
  password:                  'SecurePass1!',
  role:                      'NEW_EMPLOYEE',
  first_name:                'Alice',
  last_name:                 'Smith',
  job_title:                 'Software Engineer',
  start_date:                '2027-06-01',
  probation_duration_months: 3,
  gender:                    'Female',
});


beforeEach(() => {
  jest.clearAllMocks();
  mockedModels.SystemConfig.findOne.mockResolvedValue({
    min_salary_mur: String(MOCK_MIN_SALARY),
    effective_date: '2026-01-01',
  });
  mockedModels.User.findOne.mockResolvedValue(null);
});

const post = (body) => request.post('/api/employees').send({ ...validEmployeeBase(), ...body });
const created = () => mockedModels.User.create.mock.calls.length;

describe('R4 — new employee probation selection', () => {

  test.each([1, 2])('TC-R4-E-001/002: %i month(s) → 400 and nothing is created', async (months) => {
    const res = await post({ probation_duration_months: months });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/3, 6, 12/);
    expect(created()).toBe(0);
    expect(mockedModels.ProbationPeriod.create).not.toHaveBeenCalled();
  });

  test.each([
    [3,  '2027-06-01', '2027-09-01', ['2027-07-01', '2027-08-01', '2027-09-01']],
    [6,  '2027-06-01', '2027-12-01', ['2027-08-01', '2027-10-01', '2027-12-01']],
    [12, '2027-06-01', '2028-06-01', ['2027-09-01', '2027-12-01', '2028-03-01', '2028-06-01']],
  ])('TC-R4-E-003: %i months from %s → end date %s and calendar-month checkpoints', async (months, start, end, due) => {
    const res = await post({ probation_duration_months: months, start_date: start });
    expect(res.status).not.toBe(400);
    expect(mockedModels.ProbationPeriod.create).toHaveBeenCalledWith(
      expect.objectContaining({ start_date: start, end_date: end, status: 'ACTIVE' }),
      expect.anything()
    );
    const rows = mockedModels.EvaluationCheckpoint.bulkCreate.mock.calls[0][0];
    expect(rows.map((r) => r.due_date)).toEqual(due);
  });

  test('TC-R4-E-003b: month-end start date clamps to the last day of the target month', async () => {
    const res = await post({ probation_duration_months: 6, start_date: '2027-08-31' });
    expect(res.status).not.toBe(400);
    expect(mockedModels.ProbationPeriod.create).toHaveBeenCalledWith(
      expect.objectContaining({ end_date: '2028-02-29' }),
      expect.anything()
    );
  });

  test('TC-R4-E-004: explicit end date of exactly 12 calendar months is accepted (no 184-day cap)', async () => {
    const body = { ...validEmployeeBase(), start_date: '2027-06-01', probation_end_date: '2028-06-01' };
    delete body.probation_duration_months;
    const res = await request.post('/api/employees').send(body);
    expect(res.status).not.toBe(400);
    expect(mockedModels.ProbationPeriod.create).toHaveBeenCalledWith(
      expect.objectContaining({ end_date: '2028-06-01' }),
      expect.anything()
    );
    expect(mockedModels.EvaluationCheckpoint.bulkCreate.mock.calls[0][0]).toHaveLength(4);
  });

  test.each(['2027-07-01', '2027-08-01', '2027-12-02', '2028-06-02'])(
    'TC-R4-E-004b: explicit end date %s is not 3/6/12 calendar months → 400',
    async (end) => {
      const body = { ...validEmployeeBase(), start_date: '2027-06-01', probation_end_date: end };
      delete body.probation_duration_months;
      const res = await request.post('/api/employees').send(body);
      expect(res.status).toBe(400);
      expect(created()).toBe(0);
    }
  );

  test('TC-R4-E-005: months and end date that disagree → 400', async () => {
    const res = await post({ probation_duration_months: 3, probation_end_date: '2027-12-01' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/does not match/);
  });

  test('TC-R4-E-006: checkpoint_days is rejected for new employees', async () => {
    const res = await post({ checkpoint_days: [10, 20] });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/checkpoint_days/);
    expect(created()).toBe(0);
  });

  test('TC-R4-E-007: Fixed-Term / Contract employee type is still accepted with a contract end date', async () => {
    const res = await post({
      employment_type: 'Fixed-Term / Contract',
      contract_end_date: '2028-12-31',
      probation_duration_months: 3,
    });
    expect(res.status).not.toBe(400);
    expect(mockedModels.EmployeeProfile.create).toHaveBeenCalledWith(
      expect.objectContaining({ employment_type: 'Fixed-Term / Contract' }),
      expect.anything()
    );
  });

  test('TC-R4-E-008: profile update with an existing (legacy) end date is not re-validated against 3/6/12', async () => {
    const update = jest.fn().mockResolvedValue(undefined);
    mockedModels.EmployeeProfile.findByPk.mockResolvedValueOnce({
      profile_id: 1, job_title: 'Dev', start_date: '2026-01-01', probation_end_date: '2026-02-01', update,
    });
    const res = await request.put('/api/employees/1/profile').send({
      job_title: 'Developer', start_date: '2026-01-01', probation_end_date: '2026-02-01',
    });
    expect(res.status).not.toBe(400);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ probation_end_date: '2026-02-01' }));
  });
});
