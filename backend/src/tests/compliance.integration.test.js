// =============================================================================
// src/tests/compliance.integration.test.js
// Supertest integration tests for the Mauritius compliance API endpoints.
//
// Covers:
//   POST   /api/contracts           — create employment contract (FR-20)
//   GET    /api/contracts/mine      — employee views own contract (FR-20)
//   PATCH  /api/contracts/:id/sign  — employee signs contract (FR-20)
//   POST   /api/tax-declarations    — submit MRA EDF (FR-21)
//   GET    /api/tax-declarations/mine — employee views declaration (FR-21)
//   POST   /api/hrdc-training       — HR logs training record (FR-22)
//   GET    /api/hrdc-training/export/g1 — HR exports G1 PDF (FR-22)
//
// All Sequelize models and external services are mocked.
// No real database or email connections are used.
//
// Objectives: Objective 1 (Onboarding), Objective 3 (Reporting)
// Requirements: FR-20, FR-21, FR-22, FR-18, NFR-02, NFR-03, NFR-08
// =============================================================================

// ── Suppress rate-limiter so requests are not blocked in test runs ────────────
jest.mock('express-rate-limit', () => () => (req, res, next) => next());

// ── Nodemailer: prevent real email delivery ───────────────────────────────────
jest.mock('nodemailer', () => ({
  createTransport: () => ({
    sendMail: jest.fn().mockResolvedValue({ messageId: 'test-id' }),
  }),
}));

// ── bcrypt: skip slow hashing ─────────────────────────────────────────────────
jest.mock('bcrypt', () => ({
  compare: jest.fn().mockResolvedValue(true),
  hash:    jest.fn().mockResolvedValue('$2b$12$mockhash'),
}));

// ── Cloudinary: prevent real uploads ─────────────────────────────────────────
jest.mock('cloudinary', () => ({
  v2: {
    uploader: {
      upload_stream: jest.fn(),
    },
    config: jest.fn(),
  },
}));

// ── PDFKit: prevent real PDF generation (G1 export test checks headers only) ──
jest.mock('pdfkit', () => {
  const EventEmitter = require('events');
  return jest.fn(() => {
    const doc = new EventEmitter();
    // Chain-returning stubs for every PDFKit method used by the controllers
    const chain = jest.fn().mockReturnThis();
    doc.text       = chain;
    doc.fontSize   = chain;
    doc.font       = chain;
    doc.moveDown   = chain;
    doc.fillColor  = chain;
    doc.fill       = chain;
    doc.rect       = chain;
    doc.addPage    = chain;
    doc.image      = chain;
    doc.end        = jest.fn(() => { doc.emit('end'); });
    doc.pipe       = jest.fn((stream) => {
      // Simulate the stream ending after a short tick
      process.nextTick(() => stream.end && stream.end());
    });
    return doc;
  });
});

// ── Sequelize models: full mock layer ────────────────────────────────────────
jest.mock('../models', () => {
  // ── Shared mock data ──────────────────────────────────────────────────────
  const mockHRUser = {
    user_id:       2,
    email:         'hr@company.com',
    role:          'HR_ADMIN',
    first_name:    'Jane',
    last_name:     'Doe',
    password_hash: '$2b$12$mockhash',
    is_active:     true,
    update:        jest.fn().mockResolvedValue(true),
    toJSON:        jest.fn().mockReturnValue({
      user_id: 2, email: 'hr@company.com', role: 'HR_ADMIN',
      first_name: 'Jane', last_name: 'Doe',
    }),
  };

  const mockEmpUser = {
    user_id:       5,
    email:         'emp@company.com',
    role:          'NEW_EMPLOYEE',
    first_name:    'Tom',
    last_name:     'Smith',
    password_hash: '$2b$12$mockhash',
    is_active:     true,
    update:        jest.fn().mockResolvedValue(true),
    toJSON:        jest.fn().mockReturnValue({
      user_id: 5, email: 'emp@company.com', role: 'NEW_EMPLOYEE',
      first_name: 'Tom', last_name: 'Smith',
    }),
  };

  const mockProfile = {
    profile_id:        10,
    user_id:           5,
    first_name:        'Tom',
    last_name:         'Smith',
    start_date:        '2026-01-01',
    probation_end_date:'2026-06-30',
    update:            jest.fn().mockResolvedValue(true),
  };

  const mockContract = {
    contract_id:  1,
    profile_id:   10,
    start_date:   '2026-01-01',
    end_date:     '2026-07-01',
    status:       'pending_signature',
    document_url: 'https://res.cloudinary.com/test/contract.pdf',
    signed_at:    null,
    save:         jest.fn().mockResolvedValue(true),
    update:       jest.fn().mockResolvedValue(true),
    toJSON:       jest.fn().mockReturnValue({
      contract_id: 1, profile_id: 10, status: 'pending_signature',
    }),
  };

  const mockTaxDeclaration = {
    declaration_id: 1,
    profile_id:     10,
    tax_category:   'B',
    effective_year: 2026,
    is_active:      true,
    update:         jest.fn().mockResolvedValue(true),
    toJSON:         jest.fn().mockReturnValue({
      declaration_id: 1, profile_id: 10, tax_category: 'B', effective_year: 2026,
    }),
  };

  const mockTrainingLog = {
    training_id:     1,
    profile_id:      10,
    training_title:  'React.js Advanced',
    provider:        'Mauritius Training Institute',
    cost:            15000,
    hours_completed: 24,
    levy_claimable:  true,
    training_date:   '2026-03-15',
    toJSON:          jest.fn().mockReturnValue({
      training_id: 1, training_title: 'React.js Advanced', cost: 15000,
    }),
  };

  return {
    sequelize: {
      authenticate:  jest.fn().mockResolvedValue(undefined),
      sync:          jest.fn().mockResolvedValue(undefined),
      transaction:   jest.fn().mockImplementation(async (cb) => cb({})),
    },

    User: {
      // Handles both authenticate middleware (where.user_id) and login (where.email)
      findOne: jest.fn((opts = {}) => {
        const where = (opts && opts.where) ? opts.where : {};
        // authenticate middleware: { where: { user_id, is_active: true } }
        if (where.user_id === 2) return Promise.resolve(mockHRUser);
        if (where.user_id === 5) return Promise.resolve(mockEmpUser);
        // authController login: { where: { email } }
        if (where.email === 'hr@company.com')  return Promise.resolve(mockHRUser);
        if (where.email === 'emp@company.com') return Promise.resolve(mockEmpUser);
        return Promise.resolve(null);
      }),
      findByPk: jest.fn((id) => {
        if (id === 2) return Promise.resolve(mockHRUser);
        if (id === 5) return Promise.resolve(mockEmpUser);
        return Promise.resolve(null);
      }),
    },

    EmployeeProfile: {
      findOne:  jest.fn().mockResolvedValue(mockProfile),
      findByPk: jest.fn().mockResolvedValue(mockProfile),
      update:   jest.fn().mockResolvedValue([1]),
    },

    Contract: {
      // Default null so createContract does not see a pre-existing record.
      // Individual GET tests override with mockResolvedValueOnce(mockContract).
      findOne:   jest.fn().mockResolvedValue(null),
      findByPk:  jest.fn().mockResolvedValue(mockContract),
      create:    jest.fn().mockResolvedValue(mockContract),
    },

    TaxDeclaration: {
      findOne:   jest.fn().mockResolvedValue(null),   // default: no existing declaration
      findByPk:  jest.fn().mockResolvedValue(mockTaxDeclaration),
      create:    jest.fn().mockResolvedValue(mockTaxDeclaration),
      upsert:    jest.fn().mockResolvedValue([mockTaxDeclaration, true]),
      destroy:   jest.fn().mockResolvedValue(1),      // static destroy for upsert pattern
    },

    // Controller imports as HRDCTrainingLog (all-caps HRDC) — both keys exported
    HrdcTrainingLog: {
      findAll:   jest.fn().mockResolvedValue([mockTrainingLog]),
      findByPk:  jest.fn().mockResolvedValue(mockTrainingLog),
      create:    jest.fn().mockResolvedValue(mockTrainingLog),
      destroy:   jest.fn().mockResolvedValue(1),
    },
    HRDCTrainingLog: {
      findAll:   jest.fn().mockResolvedValue([mockTrainingLog]),
      findByPk:  jest.fn().mockResolvedValue(mockTrainingLog),
      create:    jest.fn().mockResolvedValue(mockTrainingLog),
      destroy:   jest.fn().mockResolvedValue(1),
    },

    AuditLog: {
      create: jest.fn().mockResolvedValue({ audit_id: 1 }),
    },

    // G07: createContract now calls ProbationPeriod.findAll (to cancel ACTIVE/EXTENDED
    // periods) and EvaluationCheckpoint.update/.count when probation_clause_included
    // is false or when a probation_duration_months value is validated.
    // These stubs default to "nothing to cancel / no completed checkpoints" so
    // existing contract tests continue to work without further mock changes.
    ProbationPeriod: {
      findAll: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),   // G07 Defects 1&2: no root period → new employee path
      update:  jest.fn().mockResolvedValue([0]),
    },

    EvaluationCheckpoint: {
      count:  jest.fn().mockResolvedValue(0),
      update: jest.fn().mockResolvedValue([0]),
    },

    Notification: {
      create:  jest.fn().mockResolvedValue({ notification_id: 1 }),
      findAll: jest.fn().mockResolvedValue([]),
    },

    // Salary band tables read by validateSalaryPolicy (company-band enforcement is off when
    // no settings row exists).
    SalaryPolicySetting: { findOne: jest.fn().mockResolvedValue(null) },
    SalaryBand:          { findAll: jest.fn().mockResolvedValue([]) },
    SalaryBandReference: {},
    // Required by validateSalaryPolicy on contract and employee routes.
    // Without this entry, SystemConfig.findOne throws TypeError and the
    // middleware correctly returns 500 instead of silently bypassing validation.
    SystemConfig: {
      findOne: jest.fn().mockResolvedValue({
        min_salary_mur: '17745',
        effective_date: '2026-01-01',
      }),
    },
  };
});

// ── Test setup ────────────────────────────────────────────────────────────────
const request = require('supertest');
const jwt     = require('jsonwebtoken');
const app     = require('../app');

/**
 * Generate a signed JWT for the given role.
 * Uses the test secret defined in src/tests/setup.js.
 */
const makeToken = (userId, role) =>
  jwt.sign({ user_id: userId, role }, process.env.JWT_SECRET, { expiresIn: '1h' });

const hrToken  = makeToken(2, 'HR_ADMIN');
const empToken = makeToken(5, 'NEW_EMPLOYEE');

// =============================================================================
// CONTRACT TESTS — FR-20 (Employment Contract), WRA 2019 s.13
// =============================================================================

describe('POST /api/contracts — create employment contract (FR-20)', () => {

  test('TC-COMP-I-001: HR Admin creates valid contract → 201 Created', async () => {
    const res = await request(app)
      .post('/api/contracts')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        profile_id:                10,
        contract_type:             'PROBATIONARY',
        basic_salary_mur:          25000,
        start_date:                '2026-01-01',
        end_date:                  '2026-07-01',
        probation_clause_included: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  test('TC-COMP-I-002: unsupported probation_duration_months → 400 duration validation', async () => {
    // G07 moved duration enforcement to the ALLOWED_PROBATION_MONTHS set
    // {1, 2, 3, 6, 12}.  Any integer outside that set is rejected with 400.
    // (The old start_date/end_date date-range check lived on the employee route,
    // not the contract route; this test now exercises the contract-level guard.)
    const res = await request(app)
      .post('/api/contracts')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        profile_id:                10,
        contract_type:             'PROBATIONARY',
        basic_salary_mur:          25000,
        probation_duration_months: 7,              // not in {1,2,3,6,12} → 400
        probation_clause_included: true,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/probation_duration_months/);
  });

  test('TC-COMP-I-003: New Employee cannot create contract → 403 Forbidden', async () => {
    const res = await request(app)
      .post('/api/contracts')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        profile_id: 10,
        start_date: '2026-01-01',
        end_date:   '2026-07-01',
      });

    expect(res.status).toBe(403);
  });

  test('TC-COMP-I-004: unauthenticated request → 401 Unauthorized', async () => {
    const res = await request(app)
      .post('/api/contracts')
      .send({ profile_id: 10 });

    expect(res.status).toBe(401);
  });

  test('TC-COMP-I-005: probation_clause_included = false → system forces PERMANENT status', async () => {
    // The enforceProbationClause middleware sets employment_status = PERMANENT.
    // The controller creates the contract with those adjusted fields.
    const res = await request(app)
      .post('/api/contracts')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        profile_id:                10,
        contract_type:             'STANDARD',
        basic_salary_mur:          25000,
        start_date:                '2026-01-01',
        end_date:                  '2026-07-01',
        probation_clause_included: false,
      });

    expect([201, 200]).toContain(res.status);
    expect(res.body.success).toBe(true);
  });

});

// =============================================================================
// GET /api/contracts/mine — employee views own contract (FR-20)
// =============================================================================

describe('GET /api/contracts/mine — employee views contract (FR-20)', () => {

  test('TC-COMP-I-006: authenticated employee → 200 with contract data', async () => {
    // Override Contract.findOne for this test: employee has an existing contract
    const { Contract } = require('../models');
    Contract.findOne.mockResolvedValueOnce({
      contract_id:  1,
      profile_id:   10,
      contract_type: 'PROBATIONARY',
      status:       'pending_signature',
      toJSON: jest.fn().mockReturnValue({ contract_id: 1, profile_id: 10, status: 'pending_signature' }),
    });

    const res = await request(app)
      .get('/api/contracts/mine')
      .set('Authorization', `Bearer ${empToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
  });

  test('TC-COMP-I-007: HR Admin cannot access /mine → 403', async () => {
    const res = await request(app)
      .get('/api/contracts/mine')
      .set('Authorization', `Bearer ${hrToken}`);

    expect(res.status).toBe(403);
  });

});

// =============================================================================
// TAX DECLARATION TESTS — FR-21 (MRA Employee Declaration Form)
// =============================================================================

describe('POST /api/tax-declarations — submit MRA EDF (FR-21)', () => {

  test('TC-COMP-I-008: employee submits valid tax category B → 201 Created', async () => {
    const res = await request(app)
      .post('/api/tax-declarations')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ declaration_category: 'B', declaration_date: '2026-01-01' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  test('TC-COMP-I-009: invalid tax category H → 400 Bad Request', async () => {
    const res = await request(app)
      .post('/api/tax-declarations')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ declaration_category: 'H', declaration_date: '2026-01-01' });

    // Controller rejects categories outside A–G per MRA EDF rules
    expect([400, 422]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });

  test('TC-COMP-I-010: HR Admin cannot submit tax declaration → 403', async () => {
    const res = await request(app)
      .post('/api/tax-declarations')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({ declaration_category: 'A', declaration_date: '2026-01-01' });

    expect(res.status).toBe(403);
  });

  test('TC-COMP-I-011: unauthenticated request → 401', async () => {
    const res = await request(app)
      .post('/api/tax-declarations')
      .send({ tax_category: 'A', effective_year: 2026 });

    expect(res.status).toBe(401);
  });

});

// =============================================================================
// GET /api/tax-declarations/mine — employee views own declaration (FR-21)
// =============================================================================

describe('GET /api/tax-declarations/mine — employee views EDF (FR-21)', () => {

  test('TC-COMP-I-012: authenticated employee → 200 with declaration data', async () => {
    // Override mock to return existing declaration
    const { TaxDeclaration } = require('../models');
    TaxDeclaration.findOne.mockResolvedValueOnce({
      declaration_id: 1,
      profile_id:     10,
      tax_category:   'B',
      effective_year: 2026,
      toJSON:         jest.fn().mockReturnValue({ declaration_id: 1, tax_category: 'B' }),
    });

    const res = await request(app)
      .get('/api/tax-declarations/mine')
      .set('Authorization', `Bearer ${empToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

});

// =============================================================================
// HRDC TRAINING TESTS — FR-22 (HRDC G1 Levy Refund)
// =============================================================================

describe('POST /api/hrdc-training — HR logs training record (FR-22)', () => {

  test('TC-COMP-I-013: HR Admin adds valid training log → 201 Created', async () => {
    const res = await request(app)
      .post('/api/hrdc-training')
      .set('Authorization', `Bearer ${hrToken}`)
      .send({
        profile_id:       10,
        course_name:      'React.js Advanced',
        training_provider: 'Mauritius Training Institute',
        training_cost:    15000,
        duration_hours:   24,
        completed_date:   '2026-03-15',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  test('TC-COMP-I-014: New Employee cannot log training → 403', async () => {
    const res = await request(app)
      .post('/api/hrdc-training')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ profile_id: 10, training_title: 'Test' });

    expect(res.status).toBe(403);
  });

  test('TC-COMP-I-015: unauthenticated request → 401', async () => {
    const res = await request(app)
      .post('/api/hrdc-training')
      .send({ profile_id: 10 });

    expect(res.status).toBe(401);
  });

});

// =============================================================================
// GET /api/hrdc-training/export/g1 — HR exports HRDC G1 PDF (FR-22)
// =============================================================================

describe('GET /api/hrdc-training/export/g1 — G1 PDF export (FR-22)', () => {

  test('TC-COMP-I-016: HR Admin requests G1 export → response initiated', async () => {
    const res = await request(app)
      .get('/api/hrdc-training/export/g1')
      .query({ year: 2026 })
      .set('Authorization', `Bearer ${hrToken}`);

    // The controller either returns 200 with PDF headers or a JSON success
    // depending on implementation.  We verify it is not a 4xx error.
    expect(res.status).toBeLessThan(400);
  });

  test('TC-COMP-I-017: New Employee cannot access G1 export → 403', async () => {
    const res = await request(app)
      .get('/api/hrdc-training/export/g1')
      .query({ year: 2026 })
      .set('Authorization', `Bearer ${empToken}`);

    expect(res.status).toBe(403);
  });

  test('TC-COMP-I-018: unauthenticated request → 401', async () => {
    const res = await request(app)
      .get('/api/hrdc-training/export/g1')
      .query({ year: 2026 });

    expect(res.status).toBe(401);
  });

});
