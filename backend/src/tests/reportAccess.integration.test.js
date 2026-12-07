// =============================================================================
// src/tests/reportAccess.integration.test.js
// R6 — internal evaluation report (/api/reports/period/:periodId) is HR_ADMIN only.
//
// The real route module, the real authorize() middleware and the real
// pdfController run; authenticate() is replaced by a header-driven stub and the
// models are mocked, so these tests show request handling and access control,
// not MySQL persistence. PDFKit output is a stub stream that records nothing about
// layout; PDF layout is covered by the existing pdfHelpers/pdfRenderer suites.
//
//   TC-R6-001  LINE_MANAGER (including the employee's own manager) → 403
//   TC-R6-002  DIRECTOR, SYSTEM_ADMIN, NEW_EMPLOYEE (including the employee) → 403
//   TC-R6-003  denied roles never reach the database, the audit log or GeneratedReport
//   TC-R6-004  HR_ADMIN: recommendation not Director-APPROVED → 403 (approval gate kept)
//   TC-R6-005  HR_ADMIN: approved but no completed checkpoint → 400 (kept)
//   TC-R6-006  HR_ADMIN: approved → 200 application/pdf, inline, no-store
//   TC-R6-007  HR_ADMIN: one REPORT_GENERATED audit entry per request, accurately
//              worded; GeneratedReport row has no file_name key
//   TC-R6-008  controller refuses a non-HR caller even if the route were bypassed
//   TC-R6-009  checkpoints completed after the Director decision are excluded
//              (cycle isolation retained)
//
// FR-15, FR-16 | NFR-02, NFR-03 | Objective 3
// =============================================================================

jest.mock('../utils/auditLogger', () => ({
  createAuditLog: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../middleware/authenticate', () => (req, res, next) => {
  const role = req.headers['x-test-role'];
  if (!role) return res.status(401).json({ success: false, message: 'Authentication required.' });
  req.user = {
    user_id:    Number(req.headers['x-test-user'] || 1),
    role,
    first_name: 'Test',
    last_name:  'User',
    email:      't@example.test',
  };
  next();
});

// PDFKit stand-in: a real PassThrough stream (so pipe/end/events behave) whose
// unknown drawing methods are chainable no-ops. Records the text it was asked to draw.
const mockDrawn = [];
jest.mock('pdfkit', () => {
  const { PassThrough } = require('stream');
  return jest.fn(() => {
    const out = new PassThrough();
    out.page = { width: 595.28, height: 841.89 };
    out.y = 40;
    out.x = 40;
    out.bufferedPageRange = () => ({ start: 0, count: 1 });
    out.switchToPage = () => {};
    out.heightOfString = () => 10;
    out.widthOfString = () => 50;
    out.currentLineHeight = () => 10;
    const proxy = new Proxy(out, {
      get(target, prop) {
        if (prop in target) {
          const v = target[prop];
          return typeof v === 'function' ? v.bind(target) : v;
        }
        return (...args) => {
          if (prop === 'text' && typeof args[0] === 'string') mockDrawn.push(args[0]);
          return proxy;
        };
      },
      set(target, prop, value) { target[prop] = value; return true; },
    });
    return proxy;
  });
});

jest.mock('../models', () => {
  const stub = () => ({});
  return {
    ProbationPeriod:      { findByPk: jest.fn() },
    EmployeeProfile:      stub(),
    User:                 { findByPk: jest.fn().mockResolvedValue({ first_name: 'Dee', last_name: 'Rector' }) },
    Department:           stub(),
    EvaluationCheckpoint: stub(),
    ManagerEvaluation:    stub(),
    EvaluationScore:      stub(),
    EvaluationCriterion:  stub(),
    SelfAssessment:       stub(),
    SelfAssessmentScore:  stub(),
    FinalRecommendation:  stub(),
    PerformanceNote:      stub(),
    AttendanceRecord:     stub(),
    GeneratedReport:      { create: jest.fn().mockResolvedValue({}) },
    DevelopmentReview:    { findAll: jest.fn().mockResolvedValue([]) },
  };
});

const express   = require('express');
const supertest = require('supertest');
const pdfRoutes = require('../routes/pdfRoutes');
const models    = require('../models');
const { createAuditLog } = require('../utils/auditLogger');
const { generateReport } = require('../controllers/pdfController');

const app = express();
app.use('/api/reports', pdfRoutes);
const request = supertest(app);

const criterion = { name: 'Job Performance', weight_percent: 40, criterion_id: 1 };
const makeCheckpoint = (id, completedAt) => ({
  checkpoint_id:    id,
  day_number:       id * 30,
  checkpoint_label: `Month ${id} Review`,
  status:           'COMPLETED',
  completed_at:     completedAt,
  managerEvaluation: {
    weighted_score: 80,
    evaluator: { first_name: 'Mia', last_name: 'Gr' },
    scores: [{ raw_score: 4, criterion_id: 1, criterion, weight_percent_at_scoring: 40, weighted_contribution: 32 }],
  },
  selfAssessment:   null,
  performanceNotes: [],
});

const makePeriod = ({ status = 'APPROVED', checkpoints } = {}) => ({
  period_id:  7,
  start_date: '2026-01-01',
  end_date:   '2026-04-01',
  employeeProfile: {
    profile_id: 3, manager_id: 9, job_title: 'Developer',
    user:       { first_name: 'Ann', last_name: 'Lee', email: 'ann@example.test' },
    department: { name: 'IT' },
    manager:    { first_name: 'Mia', last_name: 'Gr' },
  },
  checkpoints: checkpoints || [makeCheckpoint(1, '2026-02-01T10:00:00Z')],
  attendanceRecords: [],
  finalRecommendations: [{
    approval_status:      status,
    cycle_number:         1,
    recommendation_type:  'CONFIRM',
    cumulative_score:     80,
    director_id:          5,
    director_decision_at: '2026-04-02T10:00:00Z',
    generated_at:         '2026-03-30T10:00:00Z',
  }],
});

const as = (role, userId = 1) =>
  request.get('/api/reports/period/7').set('x-test-role', role).set('x-test-user', String(userId));

beforeEach(() => {
  jest.clearAllMocks();
  mockDrawn.length = 0;
  models.ProbationPeriod.findByPk.mockResolvedValue(makePeriod());
  models.User.findByPk.mockResolvedValue({ first_name: 'Dee', last_name: 'Rector' });
  models.DevelopmentReview.findAll.mockResolvedValue([]);
  models.GeneratedReport.create.mockResolvedValue({});
});

describe('R6 — non-HR roles are denied server-side', () => {

  test('TC-R6-001: LINE_MANAGER, even the employee\'s own manager (user 9), gets 403', async () => {
    const res = await as('LINE_MANAGER', 9);
    expect(res.status).toBe(403);
    expect(res.headers['content-type']).not.toMatch(/pdf/);
  });

  test.each(['DIRECTOR', 'SYSTEM_ADMIN', 'NEW_EMPLOYEE'])('TC-R6-002: %s gets 403', async (role) => {
    const res = await as(role, 3);
    expect(res.status).toBe(403);
    expect(res.headers['content-type']).not.toMatch(/pdf/);
  });

  test('TC-R6-002b: unauthenticated request gets 401', async () => {
    const res = await request.get('/api/reports/period/7');
    expect(res.status).toBe(401);
  });

  test.each(['LINE_MANAGER', 'DIRECTOR', 'SYSTEM_ADMIN', 'NEW_EMPLOYEE'])(
    'TC-R6-003: %s request never loads data, writes an audit entry or records a report',
    async (role) => {
      await as(role, 9);
      expect(models.ProbationPeriod.findByPk).not.toHaveBeenCalled();
      expect(createAuditLog).not.toHaveBeenCalled();
      expect(models.GeneratedReport.create).not.toHaveBeenCalled();
    }
  );

  test('TC-R6-008: the controller itself refuses a non-HR caller (route bypass)', async () => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis(), setHeader: jest.fn() };
    await generateReport({ params: { periodId: '7' }, user: { role: 'LINE_MANAGER', user_id: 9 }, headers: {} }, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(models.ProbationPeriod.findByPk).not.toHaveBeenCalled();
    expect(res.setHeader).not.toHaveBeenCalled();
  });
});

describe('R6 — HR_ADMIN: existing business rules preserved', () => {

  test('TC-R6-004: recommendation not Director-APPROVED → 403 and no PDF', async () => {
    models.ProbationPeriod.findByPk.mockResolvedValue(makePeriod({ status: 'PENDING_DIRECTOR' }));
    const res = await as('HR_ADMIN');
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/Director has approved/i);
    expect(models.GeneratedReport.create).not.toHaveBeenCalled();
  });

  test('TC-R6-005: approved but no completed checkpoint → 400', async () => {
    models.ProbationPeriod.findByPk.mockResolvedValue(makePeriod({
      checkpoints: [{ ...makeCheckpoint(1, null), status: 'PENDING' }],
    }));
    const res = await as('HR_ADMIN');
    expect(res.status).toBe(400);
  });

  test('TC-R6-009: checkpoints completed after the Director decision are excluded (cycle isolation)', async () => {
    models.ProbationPeriod.findByPk.mockResolvedValue(makePeriod({
      checkpoints: [makeCheckpoint(1, '2026-04-03T10:00:00Z')], // after director_decision_at
    }));
    const res = await as('HR_ADMIN');
    expect(res.status).toBe(400); // nothing left inside the approved cycle
  });
});

describe('R6 — HR_ADMIN receives the report', () => {

  test('TC-R6-006: approved recommendation → 200 PDF, inline, not cacheable', async () => {
    const res = await as('HR_ADMIN');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/pdf/);
    expect(res.headers['content-disposition']).toMatch(/^inline;/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  test('TC-R6-007: one accurately worded REPORT_GENERATED entry; GeneratedReport has no file_name', async () => {
    await as('HR_ADMIN', 2);
    await new Promise((r) => setTimeout(r, 50)); // allow the stream 'end' handler to run
    expect(createAuditLog).toHaveBeenCalledTimes(1);
    const entry = createAuditLog.mock.calls[0][0];
    expect(entry.actionType).toBe('REPORT_GENERATED');
    expect(entry.userId).toBe(2);
    expect(entry.description).toMatch(/generated and delivered/i);
    expect(entry.description).toMatch(/does not record a separate download event/i);
    expect(models.GeneratedReport.create).toHaveBeenCalledTimes(1);
    const row = models.GeneratedReport.create.mock.calls[0][0];
    expect(row).toEqual(expect.objectContaining({ period_id: 7, generated_by: 2 }));
    expect(row).not.toHaveProperty('file_name');
  });
});
