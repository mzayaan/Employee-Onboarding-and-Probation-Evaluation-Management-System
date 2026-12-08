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
//   TC-R4-E-009..016  PUT /:id/profile cannot bypass R4 through an explicit end date
//                (the only write path that accepted an arbitrary end date)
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
      findOne:    jest.fn().mockResolvedValue(null),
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
    // Salary band tables (company-band enforcement is off when no settings row exists)
    SalaryPolicySetting: { findOne: jest.fn().mockResolvedValue(null) },
    SalaryBand:          { findAll: jest.fn().mockResolvedValue([]) },
    SalaryBandReference: {},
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
  mockedModels.ProbationPeriod.findOne.mockResolvedValue(null);
  mockedModels.EvaluationCheckpoint.findOne.mockResolvedValue(null);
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
    const legacy = {
      profile_id: 1, job_title: 'Dev', start_date: '2026-01-01', probation_end_date: '2026-02-01', update,
    };
    // A job_title in the body makes validateSalaryPolicy load the stored profile once before the
    // controller does, so the same profile is queued for both reads.
    mockedModels.EmployeeProfile.findByPk.mockResolvedValueOnce(legacy).mockResolvedValueOnce(legacy);
    const res = await request.put('/api/employees/1/profile').send({
      job_title: 'Developer', start_date: '2026-01-01', probation_end_date: '2026-02-01',
    });
    expect(res.status).not.toBe(400);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ probation_end_date: '2026-02-01' }), expect.anything());
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Existing-record end-date edits: PUT /api/employees/:id/profile
// Other write paths: createEmployee (validated above) and the Director's
// approveRecommendation(EXTEND), which is not reachable through this route.
// ─────────────────────────────────────────────────────────────────────────────
describe('R4 — editing an existing probation end date cannot bypass the rule', () => {
  const makeProfile = (over = {}) => {
    const update = jest.fn().mockResolvedValue(undefined);
    const profile = {
      profile_id: 1, job_title: 'Dev', employment_status: 'ACTIVE',
      start_date: '2026-06-01', probation_end_date: '2026-09-01', update, ...over,
    };
    mockedModels.EmployeeProfile.findByPk.mockResolvedValueOnce(profile);
    return profile;
  };
  const put = (body) => request.put('/api/employees/1/profile').send(body);
  const periodUpdate = jest.fn();

  beforeEach(() => {
    periodUpdate.mockReset().mockResolvedValue(undefined);
  });

  test.each(['2027-02-01', '2026-10-01', '2026-09-02', '2026-06-02'])(
    'TC-R4-E-009: 3-month record, end date edited to %s (not 3/6/12 months) → 400, nothing written',
    async (end) => {
      const profile = makeProfile();
      const res = await put({ start_date: '2026-06-01', probation_end_date: end });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/3, 6, 12 calendar months/);
      expect(profile.update).not.toHaveBeenCalled();
    }
  );

  test('TC-R4-E-009b: a 20-month end date is rejected through the same rule', async () => {
    const profile = makeProfile();
    const res = await put({ probation_end_date: '2028-02-01' });
    expect(res.status).toBe(400);
    expect(profile.update).not.toHaveBeenCalled();
  });

  // Deliberately changed expectation (was: a valid 6-month edit was accepted and synced to the
  // period). Rescheduling through the generic profile endpoint left the period's checkpoints
  // (30/60/90) inconsistent with the new end date and broke contract creation, so once a
  // probation period exists the edit is rejected. Without a period the R4 rule still applies.
  test('TC-R4-E-010: once a probation period exists, a date edit (even to a valid 6-month end) is rejected (409)', async () => {
    const profile = makeProfile();
    mockedModels.ProbationPeriod.findOne.mockResolvedValue({ period_id: 5, status: 'ACTIVE', update: periodUpdate });
    const res = await put({ start_date: '2026-06-01', probation_end_date: '2026-12-01' });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/once a probation period exists/);
    expect(profile.update).not.toHaveBeenCalled();
    expect(periodUpdate).not.toHaveBeenCalled();
  });

  test('TC-R4-E-010b: with no probation period, a valid 6-month end date is accepted', async () => {
    const profile = makeProfile();
    const res = await put({ start_date: '2026-06-01', probation_end_date: '2026-12-01' });
    expect(res.status).toBe(200);
    expect(profile.update).toHaveBeenCalledWith(expect.objectContaining({ probation_end_date: '2026-12-01' }));
  });

  test('TC-R4-E-011: unchanged historical dates (non-3/6/12) are preserved when other fields change', async () => {
    const profile = makeProfile({ start_date: '2025-01-10', probation_end_date: '2025-04-20' });
    // A job_title in the body makes validateSalaryPolicy load the stored profile once before the
    // controller does, so the same profile is queued for both reads.
    mockedModels.EmployeeProfile.findByPk.mockResolvedValueOnce(profile);
    const res = await put({ job_title: 'Senior Dev', start_date: '2025-01-10T00:00:00.000Z', probation_end_date: '2025-04-20' });
    expect(res.status).toBe(200);
    expect(profile.update).toHaveBeenCalledWith(expect.objectContaining({ probation_end_date: '2025-04-20' }), expect.anything());
  });

  test('TC-R4-E-012: a legacy 1-month record may keep its legacy duration when the start date moves', async () => {
    const profile = makeProfile({ start_date: '2026-01-01', probation_end_date: '2026-02-01' });
    const res = await put({ start_date: '2026-01-15', probation_end_date: '2026-02-15' });
    expect(res.status).toBe(200);
    expect(profile.update).toHaveBeenCalledWith(expect.objectContaining({ probation_end_date: '2026-02-15' }));
  });

  test('TC-R4-E-012b: a legacy 1-month record cannot be edited into a different non-3/6/12 duration', async () => {
    const profile = makeProfile({ start_date: '2026-01-01', probation_end_date: '2026-02-01' });
    const res = await put({ probation_end_date: '2026-03-01' });
    expect(res.status).toBe(400);
    expect(profile.update).not.toHaveBeenCalled();
  });

  test('TC-R4-E-013: moving only the start date so the duration is no longer 3/6/12 → 400', async () => {
    const profile = makeProfile();
    const res = await put({ start_date: '2026-01-01' });
    expect(res.status).toBe(400);
    expect(profile.update).not.toHaveBeenCalled();
  });

  describe('Director-approved extensions', () => {
    // After approveRecommendation(EXTEND) the end date is original + 90 days.
    const extended = () => makeProfile({ employment_status: 'EXTENDED', probation_end_date: '2026-11-30' });

    test('TC-R4-E-014: HR cannot overwrite an extended end date (409); nothing written', async () => {
      const profile = extended();
      const res = await put({ start_date: '2026-06-01', probation_end_date: '2026-12-01' });
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/once a probation period exists/);
      expect(profile.update).not.toHaveBeenCalled();
    });

    test('TC-R4-E-014b: extension detected from period status or an Extension Review checkpoint', async () => {
      makeProfile({ probation_end_date: '2026-11-30' });
      mockedModels.ProbationPeriod.findOne.mockResolvedValue({ period_id: 5, status: 'EXTENDED' });
      expect((await put({ probation_end_date: '2026-12-15' })).status).toBe(409);

      makeProfile({ probation_end_date: '2026-11-30' });
      mockedModels.ProbationPeriod.findOne.mockResolvedValue({ period_id: 5, status: 'CONFIRMED' });
      mockedModels.EvaluationCheckpoint.findOne.mockResolvedValue({ checkpoint_id: 9 });
      expect((await put({ probation_end_date: '2026-12-15' })).status).toBe(409);
    });

    test('TC-R4-E-014c: chronology is validated on extended records (start after unchanged end → 400)', async () => {
      const profile = extended();
      const res = await put({ start_date: '2027-01-01' });
      expect(res.status).toBe(400);
      expect(profile.update).not.toHaveBeenCalled();
    });

    test('TC-R4-E-015: the extended end date is NOT forced into 3/6/12 — unchanged value saves normally', async () => {
      const profile = extended();
      // A job_title in the body makes validateSalaryPolicy load the stored profile once before the
      // controller does, so the same profile is queued for both reads.
      mockedModels.EmployeeProfile.findByPk.mockResolvedValueOnce(profile);
      const res = await put({ job_title: 'Dev II', start_date: '2026-06-01', probation_end_date: '2026-11-30' });
      expect(res.status).toBe(200);
      expect(profile.update).toHaveBeenCalledWith(expect.objectContaining({ probation_end_date: '2026-11-30' }), expect.anything());
    });
  });

  test('TC-R4-E-016: clearing the end date or sending an invalid date is rejected', async () => {
    const p1 = makeProfile();
    expect((await put({ probation_end_date: '' })).status).toBe(400);
    expect(p1.update).not.toHaveBeenCalled();
    const p2 = makeProfile();
    expect((await put({ probation_end_date: 'not-a-date' })).status).toBe(400);
    expect(p2.update).not.toHaveBeenCalled();
  });
});


describe('Independent review reproductions', () => {
  function fixture({start='2026-06-01',end='2026-09-01',status='ACTIVE',employment='ON_PROBATION',extension=false}={}) {
    const profile={profile_id:1,user_id:42,job_title:'Dev',employment_status:employment,start_date:start,probation_end_date:end};
    profile.update=jest.fn(async values=>{Object.assign(profile,values);return profile;});
    const period={period_id:5,profile_id:1,parent_period_id:null,start_date:start,end_date:end,status};
    period.update=jest.fn(async values=>{Object.assign(period,values);return period;});
    mockedModels.EmployeeProfile.findByPk.mockReset().mockResolvedValue(profile);
    mockedModels.ProbationPeriod.findOne.mockReset().mockImplementation(async()=>period);
    mockedModels.EvaluationCheckpoint.findOne.mockReset().mockResolvedValue(extension?{checkpoint_label:'Extension Review'}:null);
    const checkpoints=[1,2,3].map(n=>({day_number:n*30,checkpoint_label:`Month ${n} Review`}));
    if(extension)checkpoints.push({day_number:180,checkpoint_label:'Extension Review'});
    mockedModels.EvaluationCheckpoint.findAll=jest.fn(async()=>checkpoints);
    return {profile,period,checkpoints};
  }
  const contractBody={profile_id:1,contract_type:'PROBATIONARY',probation_clause_included:true,basic_salary_mur:25000};

  test('Independent review: extended original 3-month period remains contract-creatable through actual form duration choice', async()=>{
    const {period}=fixture({start:'2025-10-01',end:'2026-04-01',status:'EXTENDED',employment:'EXTENDED',extension:true});
    const {execFileSync}=require('child_process');
    const {pathToFileURL}=require('url');
    const {resolve}=require('path');
    const moduleUrl=pathToFileURL(resolve(__dirname,'../../../frontend/src/lib/probationOptions.js')).href;
    const script=`import {contractProbationChoice} from ${JSON.stringify(moduleUrl)};console.log(JSON.stringify(contractProbationChoice(${JSON.stringify([period])})));`;
    const choice=JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8'}));
    const payload={...contractBody,...(choice.mode==='established'?{probation_duration_months:choice.months}:{})};
    const res=await request.post('/api/contracts').send(payload);
    console.log('REPRO_EXTENDED_FORM',JSON.stringify({choice,status:res.status,body:res.body}));
    expect(res.status).toBe(201);
  });

  test('Independent review: an accepted profile reschedule preserves consistency with contract creation', async()=>{
    const {profile,period,checkpoints}=fixture();
    const edit=await request.put('/api/employees/1/profile').send({start_date:'2026-06-01',probation_end_date:'2026-12-01'});
    if(edit.status!==200){
      expect([400,409]).toContain(edit.status);
      expect(profile.update).not.toHaveBeenCalled();
      return;
    }
    const res=await request.post('/api/contracts').send({...contractBody,probation_duration_months:6});
    console.log('REPRO_RESCHEDULE',JSON.stringify({editStatus:edit.status,start:period.start_date,end:period.end_date,checkpointDays:checkpoints.map(c=>c.day_number),contractStatus:res.status,body:res.body}));
    expect(res.status).toBe(201);
  });

  test('Independent review: extended probation rejects a start date after its end date', async()=>{
    const {profile}=fixture({end:'2026-11-30',status:'EXTENDED',employment:'EXTENDED',extension:true});
    const res=await request.put('/api/employees/1/profile').send({start_date:'2027-01-01'});
    console.log('REPRO_REVERSED_DATES',JSON.stringify({status:res.status,savedStart:profile.start_date,savedEnd:profile.probation_end_date}));
    expect([400,409]).toContain(res.status);
    expect(profile.update).not.toHaveBeenCalled();
  });
});
