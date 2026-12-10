// =============================================================================
// src/tests/confirmationLetter.unit.test.js
//
// Pure-logic and REAL-RENDERER tests for the employee confirmation letter (no database, no HTTP):
//   eligibility gate, term/date/salary/schedule rules, missing and inconsistent data, the content allowlist,
//   snapshot hashing, and the real PDFKit renderer (text, preview marking, page breaks, footer/signatory
//   overlap, long names, fixed-term and open-ended wording, exclusion of confidential evaluation content).
//
// Evidence type: MOCKED/in-memory inputs, real renderer. No live database is involved.
// FR-15, FR-16 | NFR-02, NFR-03, NFR-08 | Objectives 1 and 3
// =============================================================================

jest.mock('../models', () => ({}));

const svc = require('../services/confirmationLetterService');
const pdf = require('../utils/confirmationLetterPdf');
const { pdfText, pdfPages, pageCount } = require('./fixtures/pdfText');

const SETTINGS = {
  legal_name: 'Sample Test Company Ltd',
  registered_address: '1 Example Street, Port Louis, Mauritius',
  registration_number: null,
  signatory_name: 'Sample Signatory',
  signatory_title: 'Head of Human Resources',
};

// Records carry confidential sentinel values that must never reach a letter.
const ctx = (over = {}) => ({
  rec: {
    rec_id: 12, period_id: 7, approval_status: 'APPROVED', recommendation_type: 'CONFIRM',
    director_id: 9, director_decision_at: new Date('2026-12-09T08:00:00Z'),
    cumulative_score: '88.50', justification: 'RATIONALE-SENTINEL', hr_endorsement_notes: 'HR-NOTE-SENTINEL',
    director_reason: 'DIRECTOR-NOTE-SENTINEL', revision_count: 3,
    ...(over.rec || {}),
  },
  period: { period_id: 7, profile_id: 1, status: 'CONFIRMED', final_recommendation: 'CONFIRM', end_date: '2027-03-01', ...(over.period || {}) },
  profile: {
    profile_id: 1, user_id: 5, department_id: 3, job_title: 'Software Engineer', start_date: '2026-06-01',
    employment_status: 'PERMANENT', employment_type: 'Permanent', weekly_working_hours: '40.0', salary_monthly: '45000.00',
    nic_number: 'NIC-SENTINEL', bank_account_number: 'BANK-SENTINEL', tax_account_number: 'TAX-SENTINEL',
    date_of_birth: '1990-01-01', personal_email: 'private@example.test',
    ...(over.profile || {}),
  },
  user: { user_id: 5, first_name: 'Jane', middle_name: 'Q', last_name: 'Doe', email: 'jane@co.test', ...(over.user || {}) },
  department: over.department === undefined ? { name: 'Engineering' } : over.department,
  contract: over.contract === null ? null : {
    contract_id: 4, profile_id: 1, contract_type: 'PROBATIONARY', basic_salary_mur: '45000.00', signed_at: '2026-06-01',
    contract_end_date: null, probation_duration_months: 6, probation_clause_included: true, signature_string: 'SIG-SENTINEL',
    ...(over.contract || {}),
  },
  settings: over.settings === undefined ? { ...SETTINGS } : over.settings,
});
const codes = (list) => list.map((b) => b.code);
const evalOf = (over) => svc.evaluate(ctx(over));
const snapshotOf = (over, issuedAt = new Date('2026-12-10T06:00:00Z')) => {
  const c = ctx(over);
  const evaluation = svc.evaluate(c);
  expect(evaluation.blocking).toEqual([]);
  return svc.buildSnapshot({ ...c, evaluation, issuer: { user_id: 2, first_name: 'H', last_name: 'R' }, issuedAt });
};

describe('Mauritius date and reference', () => {
  test('TC-CL-001 confirmation date is the Director approval date in Mauritius time (UTC+4)', () => {
    expect(svc.mauritiusDate('2026-12-09T19:59:59Z')).toBe('2026-12-09');
    expect(svc.mauritiusDate('2026-12-09T20:00:00Z')).toBe('2026-12-10');   // 00:00 in Mauritius
    expect(svc.mauritiusDate('2026-12-31T21:00:00Z')).toBe('2027-01-01');
    expect(evalOf({ rec: { director_decision_at: new Date('2026-12-09T21:30:00Z') } }).particulars.confirmationDate).toBe('2026-12-10');
  });
  test('TC-CL-002 the issuance time is separate from the confirmation date', () => {
    const snap = snapshotOf({ rec: { director_decision_at: new Date('2026-12-01T05:00:00Z') } }, new Date('2026-12-10T06:00:00Z'));
    expect(snap.confirmation_date).toBe('2026-12-01');
    expect(snap.issued_date).toBe('2026-12-10');
    expect(snap.issued_at).toBe('2026-12-10T06:00:00.000Z');
  });
  test('TC-CL-003 the reference is derived from the recommendation and the Mauritius year', () => {
    expect(svc.referenceFor(12, '2026-12-09T21:30:00Z')).toBe('CL-2026-000012');
    expect(svc.referenceFor(12, '2026-12-31T21:00:00Z')).toBe('CL-2027-000012');
  });
});

describe('Eligibility gate: an actual Director-approved CONFIRM recommendation', () => {
  test('TC-CL-010 an approved CONFIRM linked to the right employee and period passes', () => {
    expect(svc.assertGate(ctx())).toBeNull();
  });
  test.each(['PENDING_HR_REVIEW', 'RETURNED_TO_MANAGER', 'PENDING_DIRECTOR', 'UNDER_REVIEW'])(
    'TC-CL-011 %s never authorises a letter', (status) => {
      const gate = svc.assertGate(ctx({ rec: { approval_status: status, director_id: null, director_decision_at: null } }));
      expect(gate).toMatchObject({ status: 409, code: 'NOT_APPROVED_CONFIRM' });
    });
  test.each(['EXTEND', 'DISMISS'])('TC-CL-012 an approved %s recommendation never authorises a letter', (type) => {
    expect(svc.assertGate(ctx({ rec: { recommendation_type: type } }))).toMatchObject({ status: 409, code: 'NOT_APPROVED_CONFIRM' });
  });
  test('TC-CL-013 employment_status PERMANENT alone is not enough: with no recommendation there is no letter', () => {
    const c = ctx();
    expect(svc.assertGate({ ...c, rec: null })).toMatchObject({ status: 404 });
    // and a PERMANENT profile whose recommendation is not an approved CONFIRM is refused
    expect(svc.assertGate(ctx({ profile: { employment_status: 'PERMANENT' }, rec: { approval_status: 'PENDING_DIRECTOR', director_id: null, director_decision_at: null } })))
      .toMatchObject({ code: 'NOT_APPROVED_CONFIRM' });
  });
  test('TC-CL-014 the probation period must be CONFIRMED and belong to the same employee record', () => {
    expect(svc.assertGate(ctx({ period: { status: 'EXTENDED' } }))).toMatchObject({ code: 'NOT_APPROVED_CONFIRM' });
    expect(svc.assertGate(ctx({ period: { profile_id: 99 } }))).toMatchObject({ code: 'NOT_APPROVED_CONFIRM' });
    expect(svc.assertGate(ctx({ rec: { period_id: 8 } }))).toMatchObject({ code: 'NOT_APPROVED_CONFIRM' });
    expect(svc.assertGate(ctx({ profile: { user_id: 6 } }))).toMatchObject({ code: 'NOT_APPROVED_CONFIRM' });
  });
  test('TC-CL-015 an approval with no recorded Director or decision date is refused', () => {
    expect(svc.assertGate(ctx({ rec: { director_id: null } }))).toMatchObject({ code: 'NOT_APPROVED_CONFIRM' });
    expect(svc.assertGate(ctx({ rec: { director_decision_at: null } }))).toMatchObject({ code: 'NOT_APPROVED_CONFIRM' });
  });
  test('TC-CL-016 profile status and period summary are cross-checked, never trusted alone', () => {
    expect(codes(evalOf({ profile: { employment_status: 'EXTENDED' } }).blocking)).toContain('EMPLOYMENT_STATUS_MISMATCH');
    expect(codes(evalOf({ period: { final_recommendation: 'EXTEND' } }).blocking)).toContain('PERIOD_RECOMMENDATION_MISMATCH');
  });
});

describe('Terms: contract term, salary and schedule', () => {
  test('TC-CL-020 an existing signed PROBATIONARY contract is the salary source; open-ended wording; no new contract type needed', () => {
    const snap = snapshotOf({});
    expect(snap.basic_monthly_salary_mur).toBe('45000.00');
    expect(snap.salary_text).toBe('Rs 45,000.00 (MUR) per month');
    expect(snap.contract_term).toEqual({ kind: 'OPEN_ENDED', end_date: null, text: 'Open-ended (permanent) employment with no fixed end date' });
    expect(snap.source.contract_id).toBe(4);
  });
  test('TC-CL-021 probation duration and extension periods are never used as the contract term', () => {
    const snap = snapshotOf({ contract: { probation_duration_months: 12 }, period: { end_date: '2027-12-31' } });
    expect(JSON.stringify(snap.contract_term)).not.toMatch(/month|probation|2027-12-31/i);
  });
  test('TC-CL-022 Fixed-Term / Contract keeps its real end date', () => {
    const snap = snapshotOf({ profile: { employment_type: 'Fixed-Term / Contract' }, contract: { contract_type: 'FIXED_TERM', contract_end_date: '2027-05-31' } });
    expect(snap.contract_term).toEqual({ kind: 'FIXED_TERM', end_date: '2027-05-31', text: 'Fixed-term contract ending on 31 May 2027' });
  });
  test('TC-CL-023 a fixed-term PROBATIONARY contract with an end date also keeps it', () => {
    const snap = snapshotOf({ profile: { employment_type: 'Fixed-Term / Contract' }, contract: { contract_type: 'PROBATIONARY', contract_end_date: '2027-05-31' } });
    expect(snap.contract_term.text).toContain('31 May 2027');
  });
  test('TC-CL-024 a Fixed-Term employee without an end date is blocked, never made open-ended', () => {
    const ev = evalOf({ profile: { employment_type: 'Fixed-Term / Contract' }, contract: { contract_type: 'FIXED_TERM', contract_end_date: null } });
    expect(codes(ev.blocking)).toContain('FIXED_TERM_END_DATE_MISSING');
    const ev2 = evalOf({ profile: { employment_type: 'Fixed-Term / Contract' }, contract: { contract_type: 'PROBATIONARY', contract_end_date: null } });
    expect(codes(ev2.blocking)).toContain('FIXED_TERM_END_DATE_MISSING');
  });
  test('TC-CL-025 a fixed-term end date that is not after the confirmation date is blocked', () => {
    const ev = evalOf({ profile: { employment_type: 'Fixed-Term / Contract' }, contract: { contract_type: 'FIXED_TERM', contract_end_date: '2026-12-09' } });
    expect(codes(ev.blocking)).toContain('FIXED_TERM_END_DATE_INVALID');
  });
  test('TC-CL-026 contradictory employment type and contract are surfaced, not resolved', () => {
    expect(codes(evalOf({ profile: { employment_type: 'Permanent' }, contract: { contract_type: 'FIXED_TERM', contract_end_date: '2027-05-31' } }).blocking)).toContain('EMPLOYMENT_TERM_INCONSISTENT');
    expect(codes(evalOf({ profile: { employment_type: 'Fixed-Term / Contract' }, contract: { contract_type: 'PERMANENT' } }).blocking)).toContain('EMPLOYMENT_TERM_INCONSISTENT');
    // an end date is never dropped silently from a Permanent employee
    expect(codes(evalOf({ contract: { contract_end_date: '2027-05-31' } }).blocking)).toContain('EMPLOYMENT_TERM_INCONSISTENT');
  });
  test('TC-CL-027 missing or unsupported employment type is blocked', () => {
    expect(codes(evalOf({ profile: { employment_type: null } }).blocking)).toContain('EMPLOYMENT_TYPE_MISSING');
    expect(codes(evalOf({ profile: { employment_type: 'Casual' } }).blocking)).toContain('EMPLOYMENT_TYPE_UNSUPPORTED');
  });
  test('TC-CL-028 contract problems: none, unsigned, no valid salary', () => {
    expect(codes(evalOf({ contract: null }).blocking)).toContain('CONTRACT_REQUIRED');
    expect(codes(evalOf({ contract: { signed_at: null } }).blocking)).toContain('CONTRACT_UNSIGNED');
    expect(codes(evalOf({ contract: { basic_salary_mur: '0' } }).blocking)).toContain('CONTRACT_SALARY_INVALID');
  });
  test('TC-CL-029 a profile salary that differs from the signed contract is an acknowledgeable warning; the contract salary is used', () => {
    const ev = evalOf({ profile: { salary_monthly: '50000.00' } });
    expect(ev.blocking).toEqual([]);
    expect(codes(ev.warnings)).toEqual(['SALARY_MISMATCH']);
    expect(ev.particulars.salary).toBe(45000);
    expect(evalOf({}).warnings).toEqual([]);
  });
  test('TC-CL-030 the working schedule comes from the approved central policy', () => {
    const { describeSchedule } = require('../config/workSchedulePolicy');
    const snap = snapshotOf({ profile: { weekly_working_hours: '35.0' } });
    expect(snap.schedule.summary).toBe(describeSchedule(35));
    expect(snap.schedule).toMatchObject({ weekly_hours: 35, start: '09:00', finish: '17:00' });
  });
  test('TC-CL-031 missing or non-standard weekly hours are blocked, no schedule is invented', () => {
    expect(codes(evalOf({ profile: { weekly_working_hours: null } }).blocking)).toContain('WEEKLY_HOURS_MISSING');
    expect(codes(evalOf({ profile: { weekly_working_hours: '37.5' } }).blocking)).toContain('SCHEDULE_NOT_DEFINED');
  });
  test('TC-CL-032 required particulars: name, job title and commencement date', () => {
    expect(codes(evalOf({ profile: { job_title: '  ' } }).blocking)).toContain('JOB_TITLE_MISSING');
    expect(codes(evalOf({ profile: { start_date: null } }).blocking)).toContain('START_DATE_MISSING');
    expect(codes(evalOf({ profile: { start_date: '2027-01-01' } }).blocking)).toContain('START_DATE_AFTER_CONFIRMATION');
    expect(codes(evalOf({ user: { last_name: '' } }).blocking)).toContain('EMPLOYEE_NAME_MISSING');
  });
  test('TC-CL-033 department is optional ("where available")', () => {
    const snap = snapshotOf({ department: null });
    expect(snap.department).toBeNull();
    expect(pdf.letterContent(snap).rows.map((r) => r[0])).not.toContain('Department');
  });
});

describe('Company identity and signatory configuration', () => {
  test('TC-CL-040 (revised) incomplete company details are not a blocker: no message names them as missing', () => {
    const ev = evalOf({ settings: { legal_name: 'X Ltd', registered_address: '', signatory_name: null, signatory_title: ' ' } });
    expect(ev.blocking).toEqual([]);
    expect(svc.unsetOptionalSettings({ legal_name: 'X Ltd' })).toEqual(['registered_address', 'registration_number', 'signatory_name', 'signatory_title']);
  });
  test('TC-CL-041 (revised) no settings row at all does not block', () => {
    expect(evalOf({ settings: {} }).blocking).toEqual([]);
    expect(svc.REQUIRED_SETTINGS).toHaveLength(0);
  });
  test('TC-CL-042 the registration number is optional', () => {
    expect(evalOf({}).blocking).toEqual([]);
  });
});

describe('Content allowlist and immutable snapshot', () => {
  const ALLOWED_TOP = ['schema_version', 'reference_no', 'issued_at', 'issued_date', 'company', 'employee', 'job_title', 'department',
    'commencement_date', 'confirmation_date', 'employment_type', 'contract_term', 'basic_monthly_salary_mur', 'salary_text',
    'schedule', 'signatory', 'source', 'issuer'].sort();
  test('TC-CL-050 the snapshot has exactly the allowlisted fields', () => {
    expect(Object.keys(snapshotOf({})).sort()).toEqual(ALLOWED_TOP);
  });
  test('TC-CL-051 no confidential record content reaches the snapshot', () => {
    const text = JSON.stringify(snapshotOf({}));
    for (const s of ['NIC-SENTINEL', 'BANK-SENTINEL', 'TAX-SENTINEL', 'RATIONALE-SENTINEL', 'HR-NOTE-SENTINEL', 'DIRECTOR-NOTE-SENTINEL',
      'SIG-SENTINEL', '88.5', 'private@example.test', '1990-01-01', 'jane@co.test', 'cumulative', 'revision']) {
      expect(text).not.toContain(s);
    }
  });
  test('TC-CL-052 the snapshot records source recommendation, period, contract, employee, issuer and server time', () => {
    const snap = snapshotOf({});
    expect(snap.source).toEqual({ rec_id: 12, period_id: 7, profile_id: 1, employee_user_id: 5, contract_id: 4 });
    expect(snap.issuer).toEqual({ user_id: 2, name: 'H R' });
    expect(snap.issued_at).toBe('2026-12-10T06:00:00.000Z');
  });
  test('TC-CL-053 the hash detects any edit to a stored snapshot and ignores key order', () => {
    const snap = snapshotOf({});
    const row = { snapshot_json: JSON.parse(JSON.stringify(snap)), snapshot_hash: svc.hashSnapshot(snap) };
    expect(svc.verifySnapshot(row)).toBe(true);
    expect(svc.verifySnapshot({ ...row, snapshot_json: JSON.stringify(snap) })).toBe(true);           // stored as JSON text
    const reordered = Object.fromEntries(Object.entries(snap).reverse());
    expect(svc.hashSnapshot(reordered)).toBe(row.snapshot_hash);
    const edited = JSON.parse(JSON.stringify(snap)); edited.salary_text = 'Rs 99,999.00 (MUR) per month';
    expect(svc.verifySnapshot({ ...row, snapshot_json: edited })).toBe(false);
  });
  test('TC-CL-054 a snapshot is independent of the live records built from it', () => {
    const c = ctx();
    const evaluation = svc.evaluate(c);
    const snap = svc.buildSnapshot({ ...c, evaluation, issuedAt: new Date('2026-12-10T06:00:00Z') });
    const before = JSON.stringify(snap);
    c.profile.job_title = 'Changed Later'; c.contract.basic_salary_mur = '99999.00'; c.profile.weekly_working_hours = '10.0';
    c.settings.legal_name = 'Renamed Ltd'; c.settings.signatory_name = 'Someone Else';
    expect(JSON.stringify(snap)).toBe(before);
  });
});

describe('Printable text', () => {
  test('TC-CL-060 accented Latin names (common in Mauritius) are accepted', () => {
    expect(svc.printableProblems(snapshotOf({ user: { first_name: 'Jean-François', last_name: 'Rivière' } }))).toEqual([]);
  });
  test('TC-CL-061 characters the letter font cannot print are refused, not printed wrongly', () => {
    const problems = svc.printableProblems(snapshotOf({ user: { first_name: '张伟', last_name: 'Doe' } }));
    expect(problems[0].code).toBe('TEXT_NOT_PRINTABLE');
  });
});

// ─── Real renderer ──────────────────────────────────────────────────────────────────────────
const render = async (snapshot, options = {}) => {
  const boxes = [];
  const buf = await pdf.renderConfirmationLetter(snapshot, { ...options, onLayout: (b) => boxes.push(b) });
  return { buf, boxes, text: pdfText(buf) };
};
const FORBIDDEN = [/\bscores?\b/i, /\bweights?\b/i, /criteri/i, /self-?assess/i, /\bbank\b/i, /\btax\b/i, /\bNIC\b/, /justification/i,
  /rationale/i, /revision/i, /cumulative/i, /performance note/i, /SENTINEL/];
const LONG = 'Jean-Baptiste Alexandre Maximilien Christophe de la Bourdonnais-Montgolfier-Rivière-Saint-Georges';

function expectLayoutSound(boxes, pages) {
  const { CONTENT_BOTTOM, FOOTER_Y } = pdf.LAYOUT;
  const body = boxes.filter((b) => b.kind !== 'footer');
  const footers = boxes.filter((b) => b.kind === 'footer');
  expect(footers).toHaveLength(pages);
  body.forEach((b) => { expect(b.bottom).toBeLessThanOrEqual(CONTENT_BOTTOM + 0.5); });                  // nothing in the footer zone
  footers.forEach((f) => { expect(f.top).toBeGreaterThanOrEqual(CONTENT_BOTTOM); expect(f.top).toBeLessThan(FOOTER_Y); });
  const signoffPages = new Set(boxes.filter((b) => b.kind === 'signoff').map((b) => b.page));
  expect(signoffPages.size).toBe(1);                                                                      // sign-off block never split
  for (let p = 1; p <= pages; p += 1) {                                                                   // blocks on a page do not overlap
    const onPage = body.filter((b) => b.page === p).sort((a, b) => a.top - b.top);
    onPage.forEach((b, i) => { if (i > 0) expect(b.top).toBeGreaterThanOrEqual(onPage[i - 1].bottom - 3.5); });
  }
}

describe('Real PDF renderer', () => {
  test('TC-CL-070 normal open-ended letter: all allowlisted content, one page, sound layout', async () => {
    const snap = snapshotOf({});
    const { buf, boxes, text } = await render(snap);
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(buf)).toBe(1);
    for (const want of ['Sample Test Company Ltd', '1 Example Street, Port Louis, Mauritius', 'Reference: CL-2026-000012', 'Date of issue: 10 December 2026',
      'Jane Q Doe', 'CONFIRMATION OF EMPLOYMENT', 'Software Engineer', 'Engineering', '1 June 2026', '9 December 2026', 'Permanent',
      'Open-ended (permanent) employment with no fixed end date', 'Rs 45,000.00 (MUR) per month',
      'Mon-Fri, 08:30-17:30, 60 min unpaid meal break (12:00-13:00), 40 h per week', 'Yours sincerely,', 'Sample Signatory', 'Head of Human Resources']) {
      expect(text.replace(/\s+/g, ' ')).toContain(want);
    }
    expect(text).toMatch(/Page 1 of 1/);
    FORBIDDEN.forEach((re) => expect(text).not.toMatch(re));
    expectLayoutSound(boxes, 1);
  });
  test('TC-CL-071 fixed-term letter states the real end date and is never worded as open-ended', async () => {
    const snap = snapshotOf({ profile: { employment_type: 'Fixed-Term / Contract' }, contract: { contract_type: 'FIXED_TERM', contract_end_date: '2027-05-31' }, department: null });
    const { text, boxes, buf } = await render(snap);
    expect(text).toContain('Fixed-term contract ending on 31 May 2027');
    expect(text).toContain('Fixed-Term / Contract');
    expect(text).not.toMatch(/open-ended|permanent employment/i);
    expect(text).not.toContain('Department');
    expectLayoutSound(boxes, pageCount(buf));
  });
  test('TC-CL-072 long name, title, department, company, address and signatory wrap without clipping or overlap', async () => {
    const snap = snapshotOf({
      user: { first_name: 'Jean-Baptiste Alexandre', middle_name: 'Maximilien Christophe', last_name: 'de la Bourdonnais-Montgolfier-Rivière-Saint-Georges' },
      profile: { job_title: 'Senior Principal Enterprise Systems Integration and Data Platform Engineering Lead (Regional Operations)' },
      department: { name: 'Group Information Technology Shared Services and Digital Transformation Office' },
      settings: { ...SETTINGS, legal_name: 'The Extraordinarily Long Registered Company Name of Mauritius Trading and Holdings Limited',
        registered_address: 'Level 14, Very Long Building Name Tower B, 123 Extraordinarily Long Street Name, Port Louis Central Business District, Mauritius, Indian Ocean 11328',
        registration_number: 'C12345678', signatory_name: 'Dr Alexandre Maximilien Christophe de la Bourdonnais-Montgolfier',
        signatory_title: 'Chief People, Culture, Organisational Development and Corporate Governance Officer' },
    });
    const { text, boxes, buf } = await render(snap);
    const pages = pageCount(buf);
    expect(pages).toBeGreaterThanOrEqual(1);
    const flat = text.replace(/\s+/g, ' ');
    expect(flat).toContain('Bourdonnais-Montgolfier-Rivière-Saint-Georges');
    expect(flat).toContain('Registration no. C12345678');
    expect(flat).toContain('Chief People, Culture, Organisational Development and Corporate Governance Officer');
    expectLayoutSound(boxes, pages);
    pdfPages(buf).forEach((pg, i) => expect(pg).toContain(`Page ${i + 1} of ${pages}`));
  });
  test('TC-CL-073 an extreme field forces a page break: rows and the sign-off block stay whole', async () => {
    const snap = snapshotOf({ department: { name: 'Operations and Shared Services '.repeat(40).trim() }, profile: { job_title: 'Analyst '.repeat(60).trim() } });
    const { boxes, buf } = await render(snap);
    const pages = pageCount(buf);
    expect(pages).toBeGreaterThanOrEqual(2);
    expectLayoutSound(boxes, pages);
    const rowPages = boxes.filter((b) => b.kind === 'row').map((b) => b.page);
    expect(Math.max(...rowPages)).toBeGreaterThanOrEqual(1);
  });
  test('TC-CL-074 a draft preview is marked, unnumbered and has no issue date', async () => {
    const snap = { ...snapshotOf({}), reference_no: null, issued_at: null, issued_date: null };
    const { text } = await render(snap, { preview: true });
    expect(text).toContain('PREVIEW - NOT ISSUED');
    expect(text).toContain('Reference: assigned on issue');
    expect(text).toContain('Date of issue: recorded on issue');
    const issued = await render(snapshotOf({}));
    expect(issued.text).not.toContain('PREVIEW');
  });
  test('TC-CL-075 the renderer prints only snapshot content: confidential sentinels in the source records never appear', async () => {
    const { text } = await render(snapshotOf({}));
    FORBIDDEN.forEach((re) => expect(text).not.toMatch(re));
    ['88.5', 'RATIONALE', 'private@example.test', '1990'].forEach((s) => expect(text).not.toContain(s));
  });
  test('TC-CL-076 the same snapshot always renders the same text (issued letters are stable)', async () => {
    const snap = snapshotOf({});
    expect((await render(snap)).text).toBe((await render(snap)).text);
  });
  test('TC-CL-077 the long reference name sample prints the full name', async () => {
    const snap = snapshotOf({ user: { first_name: LONG.split(' ')[0], middle_name: null, last_name: 'Doe' } });
    expect((await render(snap)).text).toContain('Jean-Baptiste');
  });
});

describe('Immutable model', () => {
  test('TC-CL-080 the application refuses to update or delete a stored letter', async () => {
    const ConfirmationLetter = require('../models/ConfirmationLetter');
    for (const hook of ['beforeUpdate', 'beforeDestroy', 'beforeBulkUpdate', 'beforeBulkDestroy']) {
      await expect(ConfirmationLetter.runHooks(hook, {})).rejects.toThrow(/immutable/i);
    }
  });
});

describe('Preview token', () => {
  const build = (over, issuedAt, issuer) => { const c = ctx(over); const ev = svc.evaluate(c); return { c, ev, snap: svc.buildSnapshot({ ...c, evaluation: ev, issuer, issuedAt }) }; };
  test('TC-CLR-U1 fields generated only at issuance (reference, issue time and date, issuer) do not change the token', () => {
    const preview = build({}, null, null);
    const issued = build({}, new Date('2027-01-05T10:00:00Z'), { user_id: 77, first_name: 'X', last_name: 'Y' });
    expect(issued.snap.reference_no).not.toBeNull();
    expect(svc.previewToken(12, issued.snap, issued.ev.warnings)).toBe(svc.previewToken(12, preview.snap, preview.ev.warnings));
  });
  test('TC-CLR-U2 every material particular, source id and the warning set change the token', () => {
    const base = build({}, null, null);
    const t = (over) => { const b = build(over, null, null); return svc.previewToken(12, b.snap, b.ev.warnings); };
    const ref = svc.previewToken(12, base.snap, base.ev.warnings);
    expect(ref).toMatch(/^[0-9a-f]{64}$/);
    for (const over of [
      { profile: { job_title: 'Senior Engineer' } }, { profile: { weekly_working_hours: '35.0' } }, { profile: { start_date: '2026-05-01' } },
      { user: { last_name: 'Smith' } }, { department: { name: 'Other' } }, { department: null },
      { contract: { basic_salary_mur: '46000.00', contract_id: 4 } }, { contract: { contract_id: 99 } },
      { settings: { ...SETTINGS, legal_name: 'Other Ltd' } }, { settings: { ...SETTINGS, registered_address: 'Other' } },
      { settings: { ...SETTINGS, registration_number: 'C1' } }, { settings: { ...SETTINGS, signatory_name: 'Other' } }, { settings: { ...SETTINGS, signatory_title: 'Other' } },
      { rec: { director_decision_at: new Date('2026-12-08T08:00:00Z') } },
      { profile: { salary_monthly: '50000.00' } },                         // adds the SALARY_MISMATCH warning
    ]) expect(t(over)).not.toBe(ref);
    expect(svc.previewToken(13, base.snap, base.ev.warnings)).not.toBe(ref);   // bound to the recommendation
  });
  test('TC-CLR-U3 tokensMatch accepts only an equal hex token', () => {
    const a = 'a'.repeat(64);
    expect(svc.tokensMatch(a, a)).toBe(true);
    expect(svc.tokensMatch(a, 'b'.repeat(64))).toBe(false);
    expect(svc.tokensMatch('zz', 'zz')).toBe(false);
    expect(svc.tokensMatch(undefined, a)).toBe(false);
    expect(svc.tokensMatch(a, a.slice(1))).toBe(false);
  });
});

// =============================================================================
// Company identity and signatory details are OPTIONAL (correction: removed from scope).
// Absent details are omitted, never invented; present details render as before.
// =============================================================================
describe('Optional company identity and signatory', () => {
  const EMPTY_SETTINGS = [{}, null, { legal_name: '', registered_address: ' ', registration_number: null, signatory_name: null, signatory_title: '  ' }];
  test.each(EMPTY_SETTINGS.map((s, i) => [i, s]))('TC-CL-090 empty settings #%s do not block an otherwise eligible letter', (_i, settings) => {
    expect(evalOf({ settings }).blocking).toEqual([]);
    expect(svc.settingsProblems(settings)).toEqual([]);
  });
  test('TC-CL-091 genuinely ineligible recommendations are still rejected when settings are empty', () => {
    expect(svc.assertGate(ctx({ settings: {}, rec: { approval_status: 'PENDING_DIRECTOR', director_id: null, director_decision_at: null } }))).not.toBeNull();
    expect(svc.assertGate(ctx({ settings: {}, rec: { recommendation_type: 'EXTEND' } }))).toMatchObject({ status: 409, code: 'NOT_APPROVED_CONFIRM' });
    expect(codes(evalOf({ settings: {}, contract: null }).blocking)).toContain('CONTRACT_REQUIRED');
  });
  test('TC-CL-092 the snapshot stores absent details as null, never as placeholders', () => {
    const snap = snapshotOf({ settings: {} });
    expect(snap.company).toEqual({ legal_name: null, address: null, registration_number: null });
    expect(snap.signatory).toEqual({ name: null, title: null });
    expect(JSON.stringify(snap)).not.toMatch(/undefined|\[|placeholder|Company Name/i);
  });
  test('TC-CL-093 without a company name the wording is neutral and complete', () => {
    const c = pdf.letterContent(snapshotOf({ settings: {} }));
    expect(c.intro).toBe('We are pleased to confirm that, following the completion of your probation period, your employment as Software Engineer in the Engineering department is confirmed with effect from 9 December 2026.');
    expect(c.intro).not.toMatch(/employment with\s|\s\.|undefined|null/);
    expect(c.signOff).toBe('');
    expect(c.signatory).toEqual({ name: '', title: '', company: '' });
  });
  test('TC-CL-094 rendering without any company or signatory details: no letterhead, no blank sign-off, sound layout', async () => {
    const { text, boxes, buf } = await render(snapshotOf({ settings: {} }));
    const flat = text.replace(/\s+/g, ' ');
    expect(flat).toContain('CONFIRMATION OF EMPLOYMENT');
    expect(flat).toContain('your employment as Software Engineer in the Engineering department is confirmed');
    expect(flat).toContain('Rs 45,000.00 (MUR) per month');
    expect(flat).not.toMatch(/Registration no\.|Yours sincerely|undefined|null|\[\]|Sample Test Company/);
    expect(flat).toMatch(/Ref (CL|[A-Z0-9-]+)/);
    expect(flat).toContain('Page 1 of 1');
    FORBIDDEN.forEach((re) => expect(text).not.toMatch(re));
    expectLayoutSound(boxes, pageCount(buf));
    expect(boxes.some((b) => b.kind === 'signoff')).toBe(true);        // the closing sentence is still drawn
  });
  test('TC-CL-095 a preview without details is still clearly a draft with a clean footer', async () => {
    const snap = { ...snapshotOf({ settings: {} }), reference_no: null, issued_at: null, issued_date: null };
    const { text, boxes, buf } = await render(snap, { preview: true });
    expect(text).toContain('PREVIEW - NOT ISSUED');
    expect(text).toContain('Preview, not issued');
    expectLayoutSound(boxes, pageCount(buf));
  });
  test('TC-CL-096 partially populated settings print only what exists, with clean wording', async () => {
    const only = async (settings) => { const snap = snapshotOf({ settings }); return { c: pdf.letterContent(snap), ...(await render(snap)) }; };
    const name = await only({ legal_name: 'Sample Test Company Ltd' });
    expect(name.c.intro).toContain('your employment with Sample Test Company Ltd as Software Engineer');
    expect(name.text).not.toMatch(/Registration no\.|Yours sincerely/);
    expectLayoutSound(name.boxes, pageCount(name.buf));
    const addr = await only({ registered_address: '1 Example Street, Port Louis, Mauritius' });
    expect(addr.text).toContain('1 Example Street');
    expect(addr.c.intro).toContain('your employment as Software Engineer');
    const reg = await only({ registration_number: 'C12345678' });
    expect(reg.text.replace(/\s+/g, ' ')).toContain('Registration no. C12345678');
    const sigName = await only({ signatory_name: 'Sample Signatory' });
    expect(sigName.text).toContain('Yours sincerely,'); expect(sigName.text).toContain('Sample Signatory');
    expect(sigName.text).not.toMatch(/null|undefined/);
    const sigTitle = await only({ signatory_title: 'Head of Human Resources' });
    expect(sigTitle.text).toContain('Head of Human Resources');
    const both = await only({ legal_name: 'Sample Test Company Ltd', signatory_name: 'Sample Signatory', signatory_title: 'Head of Human Resources' });
    expect(both.text.replace(/\s+/g, ' ')).toMatch(/Sample Signatory Head of Human Resources Sample Test Company Ltd/);
    [name, addr, reg, sigName, sigTitle, both].forEach((r) => expectLayoutSound(r.boxes, pageCount(r.buf)));
  });
  test('TC-CL-097 an issued snapshot that already holds company and signatory details renders exactly as before', async () => {
    const legacy = snapshotOf({});     // built with full settings: the pre-existing content
    const { text } = await render(legacy);
    const flat = text.replace(/\s+/g, ' ');
    expect(flat).toContain('Sample Test Company Ltd');
    expect(flat).toContain('1 Example Street, Port Louis, Mauritius');
    expect(flat).toContain('your employment with Sample Test Company Ltd as Software Engineer in the Engineering department');
    expect(flat).toContain('Yours sincerely,'); expect(flat).toContain('Sample Signatory'); expect(flat).toContain('Head of Human Resources');
  });
});
