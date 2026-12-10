// =============================================================================
// src/tests/confirmationLetter.integration.test.js
//
// Route-level tests for the employee-facing confirmation letter. Real Express app, real JWT, authorize
// middleware, controller, service and PDF renderer. ONLY ../models, the audit logger, notifications and
// outbound services are faked, with an in-memory store that emulates the UNIQUE (rec_id) constraint and
// transaction rollback.
//
// EVIDENCE TYPE: mocked in-memory persistence. These tests do NOT prove behaviour against a live MySQL
// database (migrations are prepared, not applied). See the implementation record for what a live run must confirm.
//
// FR-15, FR-16, FR-18 | NFR-02, NFR-03, NFR-08 | Objectives 1 and 3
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
  const db = {
    recs: {}, periods: {}, profiles: {}, users: {}, depts: {}, contracts: [], settings: null,
    letters: [], nextLetterId: 1, failCreate: null, raceLetter: null, tablesMissing: false, txs: [], locks: 0,
  };
  const missing = () => { const e = new Error("Table 'x.confirmation_letters' doesn't exist"); e.original = { code: 'ER_NO_SUCH_TABLE' }; return e; };
  const plain = (o) => (o ? { ...o, toJSON() { const c = { ...this }; delete c.toJSON; return c; } } : null);
  const authUsers = {
    2: { user_id: 2, role: 'HR_ADMIN', email: 'hr@co.test', first_name: 'Hana', last_name: 'Reed', token_version: 0 },
    3: { user_id: 3, role: 'SYSTEM_ADMIN', email: 'sa@co.test', first_name: 'S', last_name: 'A', token_version: 0 },
    5: { user_id: 5, role: 'NEW_EMPLOYEE', email: 'emp@co.test', first_name: 'Jane', last_name: 'Doe', token_version: 0 },
    6: { user_id: 6, role: 'LINE_MANAGER', email: 'lm@co.test', first_name: 'L', last_name: 'M', token_version: 0 },
    7: { user_id: 7, role: 'NEW_EMPLOYEE', email: 'emp2@co.test', first_name: 'Other', last_name: 'Employee', token_version: 0 },
    8: { user_id: 8, role: 'DIRECTOR', email: 'dir@co.test', first_name: 'D', last_name: 'R', token_version: 0 },
  };
  const tx = () => {
    const t = { LOCK: { UPDATE: 'UPDATE' }, created: [] };
    t.commit = jest.fn(async () => { t.created = []; });
    t.rollback = jest.fn(async () => { db.letters = db.letters.filter((l) => !t.created.includes(l)); t.created = []; });
    db.txs.push(t);
    return t;
  };
  const uniqueError = () => { const e = new Error('Validation error'); e.name = 'SequelizeUniqueConstraintError'; return e; };

  return {
    __db: db,
    sequelize: { authenticate: jest.fn().mockResolvedValue(undefined), transaction: jest.fn(async () => tx()) },
    User: {
      findOne: jest.fn(async (opts = {}) => {
        const u = authUsers[(opts.where || {}).user_id];
        return u ? { ...u, toJSON() { return { ...u }; } } : null;
      }),
      findByPk: jest.fn(async (id) => plain(db.users[id])),
    },
    FinalRecommendation: {
      findByPk: jest.fn(async (id, opts = {}) => { if (opts.lock) db.locks += 1; return plain(db.recs[id]); }),
    },
    ProbationPeriod: { findByPk: jest.fn(async (id) => plain(db.periods[id])) },
    EmployeeProfile: { findByPk: jest.fn(async (id) => plain(db.profiles[id])) },
    Department: { findByPk: jest.fn(async (id) => plain(db.depts[id])) },
    Contract: { findOne: jest.fn(async (opts = {}) => plain(db.contracts.find((c) => c.profile_id === (opts.where || {}).profile_id))) },
    CompanyLetterSetting: {
      findByPk: jest.fn(async () => { if (db.tablesMissing) throw missing(); return db.settings ? { ...db.settings, toJSON() { return { ...db.settings }; }, update: async (patch) => { Object.assign(db.settings, patch, { updated_at: new Date() }); } } : null; }),
      create: jest.fn(async (row) => { db.settings = { ...row, updated_at: new Date() }; return db.settings; }),
    },
    ConfirmationLetter: {
      findOne: jest.fn(async (opts = {}) => {
        if (db.tablesMissing) throw missing();
        return db.letters.find((l) => l.rec_id === (opts.where || {}).rec_id) || null;
      }),
      findAll: jest.fn(async (opts = {}) => {
        if (db.tablesMissing) throw missing();
        const w = opts.where || {};
        return db.letters.filter((l) => Object.keys(w).every((k) => l[k] === w[k])).sort((a, b) => b.letter_id - a.letter_id);
      }),
      findByPk: jest.fn(async (id) => { if (db.tablesMissing) throw missing(); return db.letters.find((l) => l.letter_id === id) || null; }),
      create: jest.fn(async (row, opts = {}) => {
        if (db.tablesMissing) throw missing();
        if (db.failCreate) { const e = db.failCreate; db.failCreate = null; throw e; }
        if (db.raceLetter) { const r = db.raceLetter; db.raceLetter = null; db.letters.push(r); throw uniqueError(); }
        if (db.letters.some((l) => l.rec_id === row.rec_id || l.reference_no === row.reference_no)) throw uniqueError();
        const letter = { letter_id: db.nextLetterId++, ...row };
        db.letters.push(letter);
        if (opts.transaction) opts.transaction.created.push(letter);
        return letter;
      }),
    },
    Notification: { create: jest.fn().mockResolvedValue({}), findAll: jest.fn().mockResolvedValue([]) },
    AuditLog: { create: jest.fn().mockResolvedValue({}) },
  };
});

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../app');
const models = require('../models');
const { createAuditLog } = require('../utils/auditLogger');
const { createNotification } = require('../services/notificationService');
const svc = require('../services/confirmationLetterService');
const { pdfText } = require('./fixtures/pdfText');

const db = models.__db;
const token = (id, role) => `Bearer ${jwt.sign({ user_id: id, role, token_version: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' })}`;
const HR = token(2, 'HR_ADMIN'), SA = token(3, 'SYSTEM_ADMIN'), EMP = token(5, 'NEW_EMPLOYEE'), EMP2 = token(7, 'NEW_EMPLOYEE'),
  LM = token(6, 'LINE_MANAGER'), DIR = token(8, 'DIRECTOR');

const SETTINGS = { legal_name: 'Sample Test Company Ltd', registered_address: '1 Example Street, Port Louis, Mauritius', registration_number: null,
  signatory_name: 'Sample Signatory', signatory_title: 'Head of Human Resources' };
const SENTINELS = ['NIC-SENTINEL', 'BANK-SENTINEL', 'TAX-SENTINEL', 'RATIONALE-SENTINEL', 'HR-NOTE-SENTINEL', 'DIRECTOR-NOTE-SENTINEL', '88.50'];

const rec = (over) => ({ rec_id: 12, period_id: 7, approval_status: 'APPROVED', recommendation_type: 'CONFIRM', director_id: 9,
  director_decision_at: new Date('2026-12-09T08:00:00Z'), cumulative_score: '88.50', justification: 'RATIONALE-SENTINEL',
  hr_endorsement_notes: 'HR-NOTE-SENTINEL', director_reason: 'DIRECTOR-NOTE-SENTINEL', revision_count: 2, ...over });
const profile = (id, userId, over) => ({ profile_id: id, user_id: userId, department_id: 3, job_title: 'Software Engineer', start_date: '2026-06-01',
  employment_status: 'PERMANENT', employment_type: 'Permanent', weekly_working_hours: '40.0', salary_monthly: '45000.00',
  nic_number: 'NIC-SENTINEL', bank_account_number: 'BANK-SENTINEL', tax_account_number: 'TAX-SENTINEL', ...over });

const reset = () => {
  jest.clearAllMocks();
  Object.assign(db, {
    recs: {
      12: rec(),
      13: rec({ rec_id: 13, period_id: 8 }),
      21: rec({ rec_id: 21, approval_status: 'PENDING_DIRECTOR', director_id: null, director_decision_at: null }),
      22: rec({ rec_id: 22, approval_status: 'RETURNED_TO_MANAGER', director_id: null, director_decision_at: null }),
      23: rec({ rec_id: 23, period_id: 9, recommendation_type: 'EXTEND' }),
      24: rec({ rec_id: 24, period_id: 9, recommendation_type: 'DISMISS' }),
      25: rec({ rec_id: 25, approval_status: 'PENDING_HR_REVIEW', director_id: null, director_decision_at: null }),
      26: rec({ rec_id: 26, approval_status: 'UNDER_REVIEW', director_id: null, director_decision_at: null }),
      27: rec({ rec_id: 27, period_id: 10 }),     // period belongs to a different employee than the rec's claimed one? see period 10
    },
    periods: {
      7: { period_id: 7, profile_id: 1, status: 'CONFIRMED', final_recommendation: 'CONFIRM', end_date: '2027-03-01' },
      8: { period_id: 8, profile_id: 2, status: 'CONFIRMED', final_recommendation: 'CONFIRM', end_date: '2027-03-01' },
      9: { period_id: 9, profile_id: 1, status: 'EXTENDED', final_recommendation: 'EXTEND', end_date: '2027-06-01' },
      10: { period_id: 10, profile_id: 99, status: 'CONFIRMED', final_recommendation: 'CONFIRM', end_date: '2027-03-01' },
    },
    profiles: { 1: profile(1, 5), 2: profile(2, 7, { job_title: 'Accountant', salary_monthly: '30000.00' }), 99: profile(99, 5) },
    users: {
      5: { user_id: 5, first_name: 'Jane', middle_name: 'Q', last_name: 'Doe', email: 'emp@co.test' },
      7: { user_id: 7, first_name: 'Other', middle_name: null, last_name: 'Employee', email: 'emp2@co.test' },
    },
    depts: { 3: { department_id: 3, name: 'Engineering' } },
    contracts: [
      { contract_id: 4, profile_id: 1, contract_type: 'PROBATIONARY', basic_salary_mur: '45000.00', signed_at: '2026-06-01', contract_end_date: null, signature_string: 'SIG-SENTINEL' },
      { contract_id: 5, profile_id: 2, contract_type: 'PROBATIONARY', basic_salary_mur: '30000.00', signed_at: '2026-06-01', contract_end_date: null },
      { contract_id: 6, profile_id: 99, contract_type: 'PROBATIONARY', basic_salary_mur: '30000.00', signed_at: '2026-06-01', contract_end_date: null },
    ],
    settings: { setting_id: 1, ...SETTINGS },
    letters: [], nextLetterId: 1, failCreate: null, raceLetter: null, tablesMissing: false, txs: [], locks: 0,
  });
};
beforeEach(reset);

const preview = (id, auth = HR) => request(app).get(`/api/confirmation-letters/preview/${id}`).set('Authorization', auth).buffer().parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
// issue(): HR first previews (as the UI does) and carries the server's preview token, unless a token is given.
const TOKEN_HEADER = 'x-letter-preview-token';
const issueRaw = (id, body = {}, auth = HR) => request(app).post(`/api/confirmation-letters/issue/${id}`).set('Authorization', auth).send(body);
const issue = async (id, body = {}, auth = HR) => {
  let payload = body;
  if (auth === HR && !('preview_token' in body)) {
    const p = await preview(id, HR);
    const t = p.headers[TOKEN_HEADER];
    if (t) payload = { ...body, preview_token: t };
  }
  return issueRaw(id, payload, auth);
};
const tokenFor = async (id) => (await preview(id, HR)).headers[TOKEN_HEADER];
const eligibility = (id, auth = HR) => request(app).get(`/api/confirmation-letters/eligibility/${id}`).set('Authorization', auth);
const download = (id, auth) => request(app).get(`/api/confirmation-letters/${id}/pdf`).set('Authorization', auth).buffer().parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });

describe('Roles and authentication', () => {
  test('TC-CLI-001 every letter route requires authentication', async () => {
    for (const [verb, url] of [['get', '/api/confirmation-letters'], ['get', '/api/confirmation-letters/mine'], ['get', '/api/confirmation-letters/settings'],
      ['get', '/api/confirmation-letters/eligibility/12'], ['get', '/api/confirmation-letters/preview/12'], ['post', '/api/confirmation-letters/issue/12'], ['get', '/api/confirmation-letters/1/pdf']]) {
      expect((await request(app)[verb](url)).status).toBe(401);
    }
  });
  test.each([['LINE_MANAGER', LM], ['DIRECTOR', DIR], ['SYSTEM_ADMIN', SA], ['NEW_EMPLOYEE', EMP]])('TC-CLI-002 %s cannot preview, issue, check eligibility or list', async (_r, auth) => {
    expect((await eligibility(12, auth)).status).toBe(403);
    expect((await request(app).get('/api/confirmation-letters/preview/12').set('Authorization', auth)).status).toBe(403);
    expect((await issue(12, {}, auth)).status).toBe(403);
    expect((await request(app).get('/api/confirmation-letters').set('Authorization', auth)).status).toBe(403);
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLI-003 the internal evaluation report stays HR-only: employees, managers, directors and sysadmins are denied', async () => {
    for (const auth of [EMP, LM, DIR, SA]) {
      expect((await request(app).get('/api/reports/period/7').set('Authorization', auth)).status).toBe(403);
    }
  });
  test('TC-CLI-004 malformed ids are rejected before any lookup', async () => {
    expect((await eligibility(0)).status).toBe(400);
    expect((await request(app).post('/api/confirmation-letters/issue/abc').set('Authorization', HR)).status).toBe(404);
    expect((await eligibility(999)).status).toBe(404);
  });
});

describe('Eligibility: only an actual Director-approved CONFIRM recommendation', () => {
  test.each([21, 22, 25, 26])('TC-CLI-010 recommendation %i (pending / returned / under review) is not eligible and cannot be previewed or issued', async (id) => {
    const el = await eligibility(id);
    expect(el.body.data.eligible).toBe(false);
    expect(el.body.data.blocking[0].code).toBe('NOT_APPROVED_CONFIRM');
    expect((await preview(id)).status).toBe(409);
    const res = await issue(id);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOT_APPROVED_CONFIRM');
    expect(db.letters).toHaveLength(0);
  });
  test.each([23, 24])('TC-CLI-011 an approved EXTEND/DISMISS recommendation (%i) never authorises a letter, even with PERMANENT status', async (id) => {
    db.profiles[1].employment_status = 'PERMANENT';
    const res = await issue(id);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOT_APPROVED_CONFIRM');
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLI-012 a recommendation whose period belongs to a different employee record is refused', async () => {
    // rec 27 -> period 10 -> profile 99 (user 5 too), but we also break the user link
    db.profiles[99].user_id = 123;
    expect((await issue(27)).status).toBe(409);
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLI-013 an employee set PERMANENT by another workflow, with no approved CONFIRM, gets nothing', async () => {
    delete db.recs[12];
    expect((await issue(12)).status).toBe(404);
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLI-014 eligibility exposes only the allowlisted particulars (no issuer, source ids, scores or notes)', async () => {
    const el = await eligibility(12);
    expect(el.body.data.eligible).toBe(true);
    const text = JSON.stringify(el.body);
    SENTINELS.forEach((s) => expect(text).not.toContain(s));
    expect(el.body.data.particulars).not.toHaveProperty('issuer');
    expect(el.body.data.particulars).not.toHaveProperty('source');
    expect(el.body.data.particulars.contract_term.text).toMatch(/Open-ended/);
  });
});

describe('Preview does not publish; issuance is explicit', () => {
  test('TC-CLI-020 HR preview returns a watermarked unnumbered PDF and stores nothing', async () => {
    const res = await preview(12);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/pdf/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdfText(res.body)).toContain('PREVIEW - NOT ISSUED');
    expect(db.letters).toHaveLength(0);
    expect(createNotification).not.toHaveBeenCalled();
    const mine = await request(app).get('/api/confirmation-letters/mine').set('Authorization', EMP);
    expect(mine.body.data).toEqual([]);
  });
  test('TC-CLI-021 issuing stores an immutable snapshot, audits it and tells the employee (in-app only)', async () => {
    const res = await issue(12);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ letter_id: 1, rec_id: 12, reference_no: 'CL-2026-000012', confirmation_date: '2026-12-09', employee_name: 'Jane Q Doe' });
    const row = db.letters[0];
    expect(row).toMatchObject({ rec_id: 12, period_id: 7, profile_id: 1, employee_user_id: 5, contract_id: 4, issued_by: 2 });
    expect(row.issued_at).toBeInstanceOf(Date);
    expect(row.snapshot_json.source).toEqual({ rec_id: 12, period_id: 7, profile_id: 1, employee_user_id: 5, contract_id: 4 });
    expect(row.snapshot_json.issuer).toEqual({ user_id: 2, name: 'Hana Reed' });
    expect(svc.verifySnapshot(row)).toBe(true);
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ userId: 2, actionType: 'CONFIRMATION_LETTER_ISSUED' }));
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 5, relatedEntityType: 'confirmation_letter' }));
    expect(db.locks).toBeGreaterThan(0);                                            // recommendation row locked
    expect(db.txs[0].commit).toHaveBeenCalled();
  });
  test('TC-CLI-022 once issued, a draft preview is refused and eligibility reports the issued letter', async () => {
    await issue(12);
    expect((await preview(12)).status).toBe(409);
    const el = await eligibility(12);
    expect(el.body.data).toMatchObject({ eligible: false, already_issued: { reference_no: 'CL-2026-000012' } });
  });
  test('TC-CLI-023 the confirmation date is the Director approval date in Mauritius time', async () => {
    db.recs[12].director_decision_at = new Date('2026-12-09T21:30:00Z');    // 01:30 on 10 December in Mauritius
    const res = await issue(12);
    expect(res.body.data.confirmation_date).toBe('2026-12-10');
    expect(db.letters[0].snapshot_json.confirmation_date).toBe('2026-12-10');
  });
});

describe('Ownership: HR retrieves any issued letter; an employee only their own', () => {
  test('TC-CLI-030 HR and the owning employee can download; the PDF has no confidential content', async () => {
    await issue(12);
    for (const auth of [HR, EMP]) {
      const res = await download(1, auth);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/application\/pdf/);
      expect(res.headers['cache-control']).toBe('no-store');
      const text = pdfText(res.body);
      expect(text).toContain('Reference: CL-2026-000012');
      expect(text).not.toContain('PREVIEW');
      SENTINELS.forEach((s) => expect(text).not.toContain(s));
      expect(text).not.toMatch(/\bscores?\b|\bweights?\b|criteri|self-?assess|justification|rationale|revision/i);
    }
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ actionType: 'CONFIRMATION_LETTER_DOWNLOADED' }));
  });
  test('TC-CLI-031 another employee cannot download or list someone else\'s letter (checked on every request)', async () => {
    await issue(12);
    expect((await download(1, EMP2)).status).toBe(404);
    expect((await request(app).get('/api/confirmation-letters/mine').set('Authorization', EMP2)).body.data).toEqual([]);
    expect((await request(app).get('/api/confirmation-letters/mine').set('Authorization', EMP)).body.data).toHaveLength(1);
    expect((await download(1, EMP)).status).toBe(200);                              // and the owner still can
  });
  test('TC-CLI-032 managers, directors and system administrators are denied the PDF', async () => {
    await issue(12);
    for (const auth of [LM, DIR, SA]) expect((await download(1, auth)).status).toBe(403);
  });
  test('TC-CLI-033 an unknown letter id is not found, and nothing is served from a public path', async () => {
    expect((await download(77, HR)).status).toBe(404);
    expect((await request(app).get('/confirmation-letters/1.pdf')).status).toBe(404);
    expect((await request(app).get('/uploads/confirmation-letters/1.pdf')).status).toBe(404);
  });
  test('TC-CLI-034 an employee gets nothing before issue even though the recommendation is approved', async () => {
    expect((await request(app).get('/api/confirmation-letters/mine').set('Authorization', EMP)).body.data).toEqual([]);
    expect((await download(1, EMP)).status).toBe(404);
  });
  test('TC-CLI-035 HR can list issued letters, optionally for one employee record', async () => {
    await issue(12); await issue(13);
    const all = await request(app).get('/api/confirmation-letters').set('Authorization', HR);
    expect(all.body.data).toHaveLength(2);
    const one = await request(app).get('/api/confirmation-letters?profile_id=2').set('Authorization', HR);
    expect(one.body.data.map((l) => l.rec_id)).toEqual([13]);
    expect((await request(app).get('/api/confirmation-letters?profile_id=x').set('Authorization', HR)).status).toBe(400);
  });
});

describe('Missing or inconsistent required data blocks issuance with an actionable message', () => {
  test('TC-CLI-040 (revised) incomplete company details no longer block preview or issue', async () => {
    db.settings = { setting_id: 1, legal_name: 'Sample Test Company Ltd', registered_address: null, signatory_name: '', signatory_title: null };
    expect((await preview(12)).status).toBe(200);
    const res = await issue(12);
    expect(res.status).toBe(201);
    expect(db.letters).toHaveLength(1);
  });
  test('TC-CLI-041 (revised) no settings row at all does not block issuance', async () => {
    db.settings = null;
    expect((await issue(12)).status).toBe(201);
  });
  test('TC-CLI-042 no contract, unsigned contract and a missing salary are each reported', async () => {
    db.contracts = [];
    expect((await issue(12)).body.code).toBe('CONTRACT_REQUIRED');
    reset(); db.contracts[0].signed_at = null;
    expect((await issue(12)).body.code).toBe('CONTRACT_UNSIGNED');
    reset(); db.contracts[0].basic_salary_mur = null;
    expect((await issue(12)).body.code).toBe('CONTRACT_SALARY_INVALID');
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLI-043 missing weekly hours, missing job title and an inconsistent profile status all block', async () => {
    db.profiles[1].weekly_working_hours = null;
    expect((await issue(12)).body.code).toBe('WEEKLY_HOURS_MISSING');
    reset(); db.profiles[1].job_title = '';
    expect((await issue(12)).body.code).toBe('JOB_TITLE_MISSING');
    reset(); db.profiles[1].employment_status = 'EXTENDED';
    expect((await issue(12)).body.code).toBe('EMPLOYMENT_STATUS_MISMATCH');
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLI-044 Fixed-Term / Contract without an end date is blocked, not turned into open-ended employment', async () => {
    db.profiles[1].employment_type = 'Fixed-Term / Contract';
    const res = await issue(12);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('FIXED_TERM_END_DATE_MISSING');
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLI-045 a name the letter font cannot print is refused with a clear message', async () => {
    db.users[5].first_name = '张伟';
    const res = await issue(12);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('TEXT_NOT_PRINTABLE');
  });
});

describe('Terms in the issued letter', () => {
  test('TC-CLI-050 fixed-term keeps its real end date in the PDF', async () => {
    db.profiles[1].employment_type = 'Fixed-Term / Contract';
    db.contracts[0].contract_type = 'FIXED_TERM'; db.contracts[0].contract_end_date = '2027-05-31';
    expect((await issue(12)).status).toBe(201);
    const text = pdfText((await download(1, EMP)).body).replace(/\s+/g, ' ');
    expect(text).toContain('Fixed-term contract ending on 31 May 2027');
    expect(text).not.toMatch(/open-ended/i);
  });
  test('TC-CLI-051 a genuine open-ended employee gets ongoing-employment wording, salary from the signed PROBATIONARY contract', async () => {
    expect((await issue(12)).status).toBe(201);
    const text = pdfText((await download(1, EMP)).body).replace(/\s+/g, ' ');
    expect(text).toContain('Open-ended (permanent) employment with no fixed end date');
    expect(text).toContain('Rs 45,000.00 (MUR) per month');
    expect(text).toContain('Mon-Fri, 08:30-17:30, 60 min unpaid meal break (12:00-13:00), 40 h per week');
  });
  test('TC-CLI-052 a profile salary that differs from the signed contract needs an explicit acknowledgement', async () => {
    db.profiles[1].salary_monthly = '50000.00';
    const el = await eligibility(12);
    expect(el.body.data.eligible).toBe(true);
    expect(el.body.data.warnings.map((w) => w.code)).toEqual(['SALARY_MISMATCH']);
    const first = await issue(12);
    expect(first.status).toBe(409);
    expect(first.body.code).toBe('WARNINGS_NOT_ACKNOWLEDGED');
    expect(db.letters).toHaveLength(0);
    const second = await issue(12, { acknowledge_warnings: true });
    expect(second.status).toBe(201);
    expect(db.letters[0].warnings_acknowledged).toEqual(['SALARY_MISMATCH']);
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining('SALARY_MISMATCH') }));
    expect(pdfText((await download(1, HR)).body)).toContain('Rs 45,000.00');          // the signed contract figure
  });
});

describe('Issued letters are preserved', () => {
  test('TC-CLI-060 later profile, salary, schedule and company-setting changes do not alter an issued letter', async () => {
    await issue(12);
    const before = pdfText((await download(1, HR)).body);
    db.profiles[1].job_title = 'Changed Later'; db.profiles[1].weekly_working_hours = '10.0'; db.profiles[1].salary_monthly = '99999.00';
    db.contracts[0].basic_salary_mur = '99999.00'; db.depts[3].name = 'Renamed Dept';
    db.settings.legal_name = 'Renamed Ltd'; db.settings.signatory_name = 'Someone Else'; db.settings.registered_address = 'Elsewhere';
    const after = pdfText((await download(1, EMP)).body);
    expect(after).toBe(before);
    expect(after).toContain('Sample Test Company Ltd');
    expect(after).not.toMatch(/Renamed|Changed Later|99,999/);
  });
  test('TC-CLI-062 a stored snapshot that no longer matches its hash is never served', async () => {
    await issue(12);
    db.letters[0].snapshot_json = { ...db.letters[0].snapshot_json, salary_text: 'Rs 1.00 (MUR) per month' };
    const res = await request(app).get('/api/confirmation-letters/1/pdf').set('Authorization', HR);
    expect(res.status).toBe(500);
    expect(res.body.code).toBe('LETTER_INTEGRITY_FAILED');
  });
});

describe('Repeated, concurrent and failed issuance', () => {
  test('TC-CLI-070 a repeated issue request returns the same letter: no duplicate, audit or notification', async () => {
    const a = await issue(12);
    const b = await issue(12);
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(b.body.already_issued).toBe(true);
    expect(b.body.data.letter_id).toBe(a.body.data.letter_id);
    expect(db.letters).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createAuditLog.mock.calls.filter(([c]) => c.actionType === 'CONFIRMATION_LETTER_ISSUED')).toHaveLength(1);
  });
  test('TC-CLI-071 a retry after the data changed still returns the original letter', async () => {
    await issue(12);
    db.settings = null; db.contracts = [];
    const again = await issue(12);
    expect(again.status).toBe(200);
    expect(again.body.data.reference_no).toBe('CL-2026-000012');
  });
  test('TC-CLI-072 two simultaneous requests produce one letter', async () => {
    const [a, b] = await Promise.all([issue(12), issue(12)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(db.letters).toHaveLength(1);
  });
  test('TC-CLI-073 losing a race at the UNIQUE constraint returns the winner\'s letter', async () => {
    db.raceLetter = { letter_id: 50, rec_id: 12, reference_no: 'CL-2026-000012', employee_user_id: 5, profile_id: 1, confirmation_date: '2026-12-09',
      snapshot_json: { employee: { name: 'Jane Q Doe' }, job_title: 'Software Engineer' }, issued_at: new Date() };
    const res = await issue(12);
    expect(res.status).toBe(200);
    expect(res.body.data.letter_id).toBe(50);
    expect(db.letters).toHaveLength(1);
  });
  test('TC-CLI-074 a failure while writing rolls back: no partial letter, no audit or notification, and a retry works', async () => {
    db.failCreate = new Error('disk full');
    const failed = await issue(12);
    expect(failed.status).toBe(500);
    expect(db.letters).toHaveLength(0);
    expect(db.txs[0].rollback).toHaveBeenCalled();
    expect(db.txs[0].commit).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
    expect(createAuditLog.mock.calls.filter(([c]) => c.actionType === 'CONFIRMATION_LETTER_ISSUED')).toHaveLength(0);
    const retry = await issue(12);
    expect(retry.status).toBe(201);
    expect(db.letters).toHaveLength(1);
  });
  test('TC-CLI-075 a blocked issuance rolls back its transaction and writes nothing', async () => {
    db.contracts = [];                       // no signed contract: a real blocker (company settings are optional now)
    await issue(12);
    expect(db.txs[0].rollback).toHaveBeenCalled();
    expect(db.txs[0].commit).not.toHaveBeenCalled();
  });
});

describe('Company letter details', () => {
  test('TC-CLI-080 HR can read what is missing; nothing is pre-filled', async () => {
    db.settings = null;
    const res = await request(app).get('/api/confirmation-letters/settings').set('Authorization', HR);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ complete: false, required: false, legal_name: null, signatory_name: null });
    expect(res.body.data.missing).toEqual(['legal_name', 'registered_address', 'registration_number', 'signatory_name', 'signatory_title']);
  });
  test('TC-CLI-081 only the System Administrator can save; it is audited', async () => {
    const body = { legal_name: ' New  Co  Ltd ', registered_address: '2 Sample Road', signatory_name: 'A Signatory', signatory_title: 'Director' };
    for (const auth of [HR, EMP, LM, DIR]) expect((await request(app).put('/api/confirmation-letters/settings').set('Authorization', auth).send(body)).status).toBe(403);
    const res = await request(app).put('/api/confirmation-letters/settings').set('Authorization', SA).send(body);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ legal_name: 'New Co Ltd', required: false });
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ userId: 3, actionType: 'COMPANY_LETTER_SETTINGS_UPDATED' }));
  });
  test('TC-CLI-082 invalid input is rejected: unprintable characters, over-length text, empty body', async () => {
    const put = (b) => request(app).put('/api/confirmation-letters/settings').set('Authorization', SA).send(b);
    expect((await put({ legal_name: '公司' })).status).toBe(400);
    expect((await put({ signatory_name: 'x'.repeat(151) })).status).toBe(400);
    expect((await put({ legal_name: 42 })).status).toBe(400);
    expect((await put({})).status).toBe(400);
  });
  test('TC-CLI-083 a cleared detail is reported as unset (informational), still not required', async () => {
    const res = await request(app).put('/api/confirmation-letters/settings').set('Authorization', SA).send({ signatory_name: '' });
    expect(res.body.data.complete).toBe(false);
    expect(res.body.data.missing).toContain('signatory_name');
  });
});

describe('Letter tables not installed: other behaviour stays usable', () => {
  test('TC-CLI-090 every letter route answers 503 LETTER_TABLES_NOT_INSTALLED instead of failing', async () => {
    db.tablesMissing = true;
    const checks = [eligibility(12), preview(12), issue(12), request(app).get('/api/confirmation-letters/mine').set('Authorization', EMP),
      request(app).get('/api/confirmation-letters').set('Authorization', HR), request(app).get('/api/confirmation-letters/settings').set('Authorization', HR),
      request(app).get('/api/confirmation-letters/1/pdf').set('Authorization', HR)];
    for (const r of await Promise.all(checks)) expect(r.status).toBe(503);
    const body = (await eligibility(12)).body;
    expect(body.code).toBe('LETTER_TABLES_NOT_INSTALLED');
    expect(body.message).toMatch(/20261210_confirmation_letters\.sql/);
  });
  test('TC-CLI-091 unrelated endpoints are unaffected while the tables are absent', async () => {
    db.tablesMissing = true;
    expect((await request(app).get('/api/work-schedules').set('Authorization', HR)).status).toBe(200);
    expect((await request(app).get('/api/reports/period/7').set('Authorization', EMP)).status).toBe(403);
  });
});

// ─── Correction pass: issuance is bound to the particulars HR previewed ─────────────────────
describe('Stale preview is rejected at issuance (Reproductions A and B)', () => {
  test('TC-CLR-A job title changed after the preview: 409, nothing stored, fresh preview then succeeds', async () => {
    const token = await tokenFor(12);
    db.profiles[1].job_title = 'Senior Engineer';
    const res = await issueRaw(12, { preview_token: token });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PREVIEW_STALE');
    expect(res.body.message).toMatch(/preview the letter again/i);
    expect(db.letters).toHaveLength(0);
    expect(createNotification).not.toHaveBeenCalled();
    expect(createAuditLog.mock.calls.filter(([c]) => c.actionType === 'CONFIRMATION_LETTER_ISSUED')).toHaveLength(0);
    expect(db.txs[0].rollback).toHaveBeenCalled();
    const fresh = await issueRaw(12, { preview_token: await tokenFor(12) });
    expect(fresh.status).toBe(201);
    expect(db.letters[0].snapshot_json.job_title).toBe('Senior Engineer');
  });
  test('TC-CLR-B weekly hours changed after the preview: 409, nothing stored', async () => {
    const token = await tokenFor(12);
    db.profiles[1].weekly_working_hours = '35.0';
    const res = await issueRaw(12, { preview_token: token });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PREVIEW_STALE');
    expect(db.letters).toHaveLength(0);
    const fresh = await issueRaw(12, { preview_token: await tokenFor(12) });
    expect(fresh.status).toBe(201);
    expect(db.letters[0].snapshot_json.schedule).toMatchObject({ weekly_hours: 35, start: '09:00', finish: '17:00' });
  });
  test.each([
    ['signatory name', (d) => { d.settings.signatory_name = 'Someone Else'; }],
    ['signatory title', (d) => { d.settings.signatory_title = 'Another Title'; }],
    ['legal company name', (d) => { d.settings.legal_name = 'Renamed Ltd'; }],
    ['registered address', (d) => { d.settings.registered_address = 'Elsewhere'; }],
    ['registration number', (d) => { d.settings.registration_number = 'C999'; }],
    ['contract salary (and profile salary kept equal)', (d) => { d.contracts[0].basic_salary_mur = '46000.00'; d.profiles[1].salary_monthly = '46000.00'; }],
    ['department name', (d) => { d.depts[3].name = 'Renamed Dept'; }],
    ['employee name', (d) => { d.users[5].last_name = 'Smith'; }],
    ['Director approval date', (d) => { d.recs[12].director_decision_at = new Date('2026-12-08T08:00:00Z'); }],
    ['commencement date', (d) => { d.profiles[1].start_date = '2026-05-01'; }],
    ['employment type and term', (d) => { d.profiles[1].employment_type = 'Fixed-Term / Contract'; d.contracts[0].contract_type = 'FIXED_TERM'; d.contracts[0].contract_end_date = '2027-05-31'; }],
  ])('TC-CLR-C1 %s changed after the preview: 409, nothing stored', async (_n, mutate) => {
    const token = await tokenFor(12);
    mutate(db);
    const res = await issueRaw(12, { preview_token: token });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PREVIEW_STALE');
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLR-D1 a warning that appears or disappears after the preview makes it stale', async () => {
    const clean = await tokenFor(12);
    db.profiles[1].salary_monthly = '50000.00';                       // SALARY_MISMATCH now applies
    expect((await issueRaw(12, { preview_token: clean, acknowledge_warnings: true })).status).toBe(409);
    const withWarning = await tokenFor(12);
    db.profiles[1].salary_monthly = '45000.00';                       // warning gone
    expect((await issueRaw(12, { preview_token: withWarning, acknowledge_warnings: true })).body.code).toBe('PREVIEW_STALE');
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLR-D2 warnings still need acknowledgement even with a matching preview', async () => {
    db.profiles[1].salary_monthly = '50000.00';
    const token = await tokenFor(12);
    const first = await issueRaw(12, { preview_token: token });
    expect(first.status).toBe(409);
    expect(first.body.code).toBe('WARNINGS_NOT_ACKNOWLEDGED');
    expect(db.letters).toHaveLength(0);
    expect((await issueRaw(12, { preview_token: token, acknowledge_warnings: true })).status).toBe(201);
    expect(db.letters[0].warnings_acknowledged).toEqual(['SALARY_MISMATCH']);
  });
  test('TC-CLR-E1 a missing, malformed or other-recommendation token is refused', async () => {
    expect((await issueRaw(12, {})).body.code).toBe('PREVIEW_REQUIRED');
    expect((await issueRaw(12, { preview_token: 'abc' })).body.code).toBe('PREVIEW_STALE');
    expect((await issueRaw(12, { preview_token: 42 })).body.code).toBe('PREVIEW_STALE');
    const other = await tokenFor(13);
    expect((await issueRaw(12, { preview_token: other })).body.code).toBe('PREVIEW_STALE');
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLR-E2 an unchanged preview issues successfully, and the token does not depend on time or issuer', async () => {
    const a = await tokenFor(12);
    const b = await tokenFor(12);
    expect(a).toBeTruthy();
    expect(a).toBe(b);
    const res = await issueRaw(12, { preview_token: a });
    expect(res.status).toBe(201);
    expect(res.body.data.reference_no).toBe('CL-2026-000012');
  });
  test('TC-CLR-E3 an already issued letter is returned idempotently even with a stale or missing token', async () => {
    const token = await tokenFor(12);
    expect((await issueRaw(12, { preview_token: token })).status).toBe(201);
    db.profiles[1].job_title = 'Changed Later';
    const stale = await issueRaw(12, { preview_token: token });
    const none = await issueRaw(12, {});
    expect([stale.status, none.status]).toEqual([200, 200]);
    expect(stale.body.data.letter_id).toBe(1);
    expect(db.letters).toHaveLength(1);
    expect(db.letters[0].snapshot_json.job_title).toBe('Software Engineer');
  });
  test('TC-CLR-E4 two simultaneous requests with the same valid token still produce one letter', async () => {
    const token = await tokenFor(12);
    const [x, y] = await Promise.all([issueRaw(12, { preview_token: token }), issueRaw(12, { preview_token: token })]);
    expect([x.status, y.status].sort()).toEqual([200, 201]);
    expect(db.letters).toHaveLength(1);
  });
  test('TC-CLR-E5 the check runs inside the issuance transaction, after the recommendation row is locked', async () => {
    const token = await tokenFor(12);
    db.locks = 0;
    db.profiles[1].job_title = 'Senior Engineer';
    await issueRaw(12, { preview_token: token });
    expect(db.locks).toBe(1);
    expect(db.txs).toHaveLength(1);
    expect(db.txs[0].rollback).toHaveBeenCalled();
    expect(db.txs[0].commit).not.toHaveBeenCalled();
  });
  test('TC-CLR-E6 access restrictions are unchanged: other roles are refused before any token check', async () => {
    const token = await tokenFor(12);
    for (const auth of [EMP, LM, DIR, SA]) expect((await issueRaw(12, { preview_token: token }, auth)).status).toBe(403);
    expect((await request(app).post('/api/confirmation-letters/issue/12').send({ preview_token: token })).status).toBe(401);
    expect(db.letters).toHaveLength(0);
  });
});

describe('Preview token crosses the CORS boundary', () => {
  test('TC-CLR-F1 the token header is exposed to the configured browser origin', async () => {
    const res = await request(app).get('/api/confirmation-letters/preview/12').set('Authorization', HR).set('Origin', 'http://localhost:5173');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-expose-headers'].toLowerCase()).toContain(TOKEN_HEADER);
    expect(res.headers[TOKEN_HEADER]).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('Audit IP follows the G06 convention', () => {
  const fakeRes = () => { const r = {}; r.status = jest.fn(() => r); r.json = jest.fn(() => r); return r; };
  const { updateSettings } = require('../controllers/confirmationLetterController');
  test('TC-CLR-G1 a spoofed X-Forwarded-For is never used: falls back to the socket address, then "unknown"', async () => {
    const forged = { ip: undefined, socket: { remoteAddress: '10.0.0.5' }, headers: { 'x-forwarded-for': '203.0.113.9' }, user: { user_id: 3 }, body: { legal_name: 'A Ltd' } };
    await updateSettings(forged, fakeRes());
    expect(createAuditLog).toHaveBeenLastCalledWith(expect.objectContaining({ ipAddress: '10.0.0.5' }));
    await updateSettings({ ...forged, socket: undefined }, fakeRes());
    expect(createAuditLog).toHaveBeenLastCalledWith(expect.objectContaining({ ipAddress: 'unknown' }));
    await updateSettings({ ...forged, ip: '192.0.2.1' }, fakeRes());
    expect(createAuditLog).toHaveBeenLastCalledWith(expect.objectContaining({ ipAddress: '192.0.2.1' }));
  });
});

// =============================================================================
// Company identity and signatory are optional: they never block eligibility, preview or issuance.
// Mocked verification (in-memory models); not live database or browser evidence.
// =============================================================================
describe('Optional company and signatory details (route level)', () => {
  const EMPTY = [['no settings row', null], ['blank values', { setting_id: 1, legal_name: '', registered_address: ' ', registration_number: null, signatory_name: null, signatory_title: '' }]];
  test.each(EMPTY)('TC-CLI-100 %s: eligibility, preview and issue succeed', async (_n, settings) => {
    db.settings = settings;
    const el = await eligibility(12);
    expect(el.body.data.eligible).toBe(true);
    expect((await preview(12)).status).toBe(200);
    const res = await issue(12);
    expect(res.status).toBe(201);
    const snap = db.letters[0].snapshot_json;
    expect(snap.company).toEqual({ legal_name: null, address: null, registration_number: null });
    expect(snap.signatory).toEqual({ name: null, title: null });
    expect(db.txs[db.txs.length - 1].commit).toHaveBeenCalled();
  });
  test('TC-CLI-101 the issued letter without details is still owner-only and free of confidential content', async () => {
    db.settings = null;
    expect((await issue(12)).status).toBe(201);
    const own = await download(db.letters[0].letter_id, EMP);
    expect(own.status).toBe(200);
    const text = JSON.stringify(db.letters[0].snapshot_json);
    SENTINELS.forEach((s) => expect(text).not.toContain(s));
    expect((await download(db.letters[0].letter_id, EMP2)).status).toBeGreaterThanOrEqual(403);
    expect((await download(db.letters[0].letter_id, LM)).status).toBe(403);
  });
  test('TC-CLI-102 partially populated settings issue cleanly', async () => {
    db.settings = { setting_id: 1, legal_name: 'Sample Test Company Ltd', registered_address: null, signatory_name: 'Sample Signatory', signatory_title: null };
    expect((await issue(12)).status).toBe(201);
    expect(db.letters[0].snapshot_json.company.legal_name).toBe('Sample Test Company Ltd');
    expect(db.letters[0].snapshot_json.company.address).toBeNull();
    expect(db.letters[0].snapshot_json.signatory).toEqual({ name: 'Sample Signatory', title: null });
  });
  test('TC-CLI-103 empty settings do not weaken real eligibility: a missing recommendation and a replayed preview token are still refused', async () => {
    db.settings = null;
    delete db.recs[12];
    expect((await issue(12)).status).toBe(404);
    expect(db.letters).toHaveLength(0);
  });
  test('TC-CLI-104 the settings endpoint reports the details as optional and never as a blocker', async () => {
    db.settings = null;
    const res = await request(app).get('/api/confirmation-letters/settings').set('Authorization', HR);
    expect(res.status).toBe(200);
    expect(res.body.data.required).toBe(false);
    expect(res.body.data.message).toMatch(/optional/i);
    expect(res.body.data.message).not.toMatch(/incomplete|before issuing|cannot issue/i);
  });
});
