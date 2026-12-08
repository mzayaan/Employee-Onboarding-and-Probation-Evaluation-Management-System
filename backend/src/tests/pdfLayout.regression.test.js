// =============================================================================
// src/tests/pdfLayout.regression.test.js
// PDF layout regressions for the HR evaluation report (FR-16 | Objective 3).
//
//   TC-PDFL-001  signature heading and all four cards share one page, for every
//                amount of preceding content (sweep across the page boundary)
//   TC-PDFL-002  cards stay clear of the page-number footer and inside the page
//   TC-PDFL-003  wrapped (long) names stay inside their card; card height follows text
//   TC-PDFL-004  checkpoint column headers carry each checkpoint's own label
//                (six-month: Month 2/4/6; twelve-month: 3/6/9/12) - not a bare "MONTH"
//   TC-PDFL-005  extension reviews stay identifiable and distinct
//   TC-PDFL-006  header labels never overflow their column into a neighbour
//   TC-PDFL-007  checkpointHeaderLines unit behaviour
//   TC-PDFL-008  twelve-month + two extension reviews: every checkpoint column is rendered
//                (continuation tables), scores per criterion intact, extensions distinct
//   TC-PDFL-009  cumulative total covers ALL checkpoints (86.7), repeated on each table
//   TC-PDFL-010  50-character label: header lines never overlap, stay inside the band and
//                clear of data rows; full label kept in a legend
//   TC-PDFL-011  moderately long label wraps: band grows from measured text height
//   TC-PDFL-012  summary-card label and info-card checkpoint field never wrap into content below
//
// The REAL pdfController runs against the REAL PDFKit. PDFKit is subclassed only to
// record where each text/rect call lands (page index, x/y, measured width/height), so
// the assertions are about rendered geometry rather than extracted text.
// Models are mocked: this is fixture-based rendering, not a live-database check.
// =============================================================================

jest.mock('../utils/auditLogger', () => ({ createAuditLog: jest.fn().mockResolvedValue(undefined) }));

// Geometry recorder wrapped around the real PDFKit.
const mockCalls = [];
jest.mock('pdfkit', () => {
  const Real = jest.requireActual('pdfkit');
  class Recording extends Real {
    _pg() { return this._pageBuffer ? this._pageBuffer.indexOf(this.page) : 0; }
    text(str, x, y, opts) {
      if (typeof str === 'string' && typeof x === 'number' && typeof y === 'number') {
        const width = (opts && opts.width) || 0;
        mockCalls.push({
          kind: 'text', str, x, y, width, page: this._pg(),
          font: this._font && this._font.name, size: this._fontSize,
          textW: this.widthOfString(str),
          textH: this.heightOfString(str, { width: width || undefined }),
        });
      }
      return super.text(str, x, y, opts);
    }
    rect(x, y, w, h) {
      mockCalls.push({ kind: 'rect', x, y, w, h, page: this._pg() });
      return super.rect(x, y, w, h);
    }
  }
  return Recording;
});

let mockPeriod;
jest.mock('../models', () => {
  const stub = () => ({});
  return {
    ProbationPeriod:      { findByPk: jest.fn(async () => mockPeriod) },
    EmployeeProfile:      stub(), Department: stub(), EvaluationCheckpoint: stub(),
    ManagerEvaluation:    stub(), EvaluationScore: stub(), EvaluationCriterion: stub(),
    SelfAssessment:       stub(), SelfAssessmentScore: stub(), FinalRecommendation: stub(),
    PerformanceNote:      stub(), AttendanceRecord: stub(),
    User:                 { findByPk: jest.fn(async () => ({ first_name: 'Dora', last_name: 'Director' })) },
    GeneratedReport:      { create: jest.fn().mockResolvedValue({}) },
    DevelopmentReview:    { findAll: jest.fn().mockResolvedValue([]) },
  };
});

const { PassThrough } = require('stream');
const { generateReport } = require('../controllers/pdfController');
const { checkpointHeaderLines } = require('../utils/pdfHelpers');
const { buildPeriod } = require('./fixtures/pdfReportFixture');

const PAGE_H = 841.89;
const FOOTER_TOP = PAGE_H - 40 - 20;          // footer baseline used by the controller
const SIG_W = (515.28 - 30) / 4;

async function render(period) {
  mockPeriod = period;
  mockCalls.length = 0;
  const out = new PassThrough();
  const chunks = [];
  out.on('data', (c) => chunks.push(c));
  out.setHeader = () => {};
  out.status = jest.fn().mockReturnThis();
  out.json = jest.fn().mockReturnThis();
  const done = new Promise((r) => out.on('end', r));
  await generateReport(
    { params: { periodId: '1' }, user: { role: 'HR_ADMIN', user_id: 1, first_name: 'Hana', last_name: 'Admin' }, headers: {}, ip: '127.0.0.1' },
    out
  );
  await done;
  expect(out.status).not.toHaveBeenCalled();
  const pdf = Buffer.concat(chunks);
  expect(pdf.slice(0, 5).toString()).toBe('%PDF-');
  return { calls: [...mockCalls], pdf };
}

// Signature block geometry: heading + the four cards (rects of card width drawn after it)
function signatureBlock(calls) {
  const head = calls.find((c) => c.kind === 'text' && /^8\. AUTHORISATION/i.test(c.str));
  expect(head).toBeDefined();
  const idx = calls.indexOf(head);
  const cards = calls.slice(idx).filter((c) => c.kind === 'rect' && Math.abs(c.w - SIG_W) < 0.01 && c.h >= 70);
  expect(cards).toHaveLength(4);
  return { head, cards };
}

describe('Signature block pagination and footer clearance', () => {
  test('TC-PDFL-001/002: heading and cards share a page and clear the footer at every content length', async () => {
    const pagesSeen = new Set();
    let splitCandidates = 0;
    for (let notes = 0; notes <= 34; notes++) {
      const { calls } = await render(buildPeriod({ notes }));
      const { head, cards } = signatureBlock(calls);
      pagesSeen.add(head.page);
      cards.forEach((c) => {
        expect(c.page).toBe(head.page);                       // heading never stranded
        expect(c.y).toBeGreaterThan(head.y);                  // cards below heading
        expect(c.y + c.h).toBeLessThanOrEqual(FOOTER_TOP - 4); // clear of the footer line
        expect(c.y).toBeGreaterThanOrEqual(40);               // not drawn above the margin
      });
      if (head.page > 0 && head.y < 80) splitCandidates++;   // heading was pushed to a fresh page
    }
    // The sweep crosses at least one page boundary, so the pagination path is exercised.
    expect(pagesSeen.size).toBeGreaterThan(1);
    expect(splitCandidates).toBeGreaterThan(0);
  });

  test('TC-PDFL-003: long wrapped names stay inside their card; cards grow to fit', async () => {
    const names = {
      employee: ['Alexandrina-Marguerite', 'Montgomery-Featherstonehaugh'],
      manager:  ['Bartholomew', 'Cholmondeley-Warner'],
      director: ['Maximilian-Theodoros', 'Papadopoulos-Vandenberghe'],
    };
    const base = await render(buildPeriod({ notes: 2 }));
    const baseH = signatureBlock(base.calls).cards[0].h;
    for (let notes = 0; notes <= 34; notes += 2) {
      const { calls } = await render(buildPeriod({ notes, names }));
      const { head, cards } = signatureBlock(calls);
      const card = cards[0];
      expect(card.h).toBeGreaterThan(baseH);                      // measured, not fixed 70pt
      cards.forEach((c) => {
        expect(c.page).toBe(head.page);
        expect(c.y + c.h).toBeLessThanOrEqual(FOOTER_TOP - 4);
      });
      // every text drawn inside a card ends above that card's bottom edge
      const idx = calls.indexOf(head);
      const inside = calls.slice(idx).filter((c) => c.kind === 'text' && c.page === head.page
        && c.width === SIG_W - 16 && c.y >= cards[0].y);
      expect(inside.length).toBeGreaterThanOrEqual(12);            // name+role+date x 4
      inside.forEach((t) => {
        const c = cards.find((cd) => t.x >= cd.x && t.x < cd.x + cd.w);
        expect(c).toBeDefined();
        expect(t.y + t.textH).toBeLessThanOrEqual(c.y + c.h);
      });
    }
  });
});

// Header texts of the criteria table: small bold labels on the header band
function headerTexts(calls) {
  const crit = calls.find((c) => c.kind === 'text' && c.str === 'CRITERION');
  expect(crit).toBeDefined();
  const skip = new Set(['CRITERION', 'WT', 'WEIGHTED', 'PROGRESS']);
  return calls.filter((c) => c.kind === 'text' && c.page === crit.page && c.y >= crit.y - 7 && c.y <= crit.y + 12
    && !skip.has(c.str) && c.x > 150 && c.x < 420);
}
const col = (t) => Math.round(t.x);
const byColumn = (texts) => {
  const m = new Map();
  texts.forEach((t) => { const k = col(t); m.set(k, [...(m.get(k) || []), t]); });
  return [...m.entries()].sort((a, b) => a[0] - b[0])
    .map(([, ts]) => ts.sort((a, b) => a.y - b.y).map((x) => x.str));
};

describe('Checkpoint column headers', () => {
  const cp = (label, day, raws = [4, 4, 4]) => ({ label, day, raws });

  test('TC-PDFL-004: six-month review shows Month 2 / 4 / 6, not three bare MONTH headers', async () => {
    const { calls } = await render(buildPeriod({ checkpoints: [cp('Month 2 Review', 60), cp('Month 4 Review', 120), cp('Month 6 Review', 180)] }));
    expect(byColumn(headerTexts(calls))).toEqual([['MONTH', '2'], ['MONTH', '4'], ['MONTH', '6']]);
  });

  test('TC-PDFL-004b: twelve-month review shows Month 3 / 6 / 9 / 12', async () => {
    const { calls } = await render(buildPeriod({
      checkpoints: [3, 6, 9, 12].map((m) => cp(`Month ${m} Review`, m * 30)),
    }));
    expect(byColumn(headerTexts(calls))).toEqual([['MONTH', '3'], ['MONTH', '6'], ['MONTH', '9'], ['MONTH', '12']]);
  });

  test('TC-PDFL-005: extension reviews are identifiable and distinct; a fifth checkpoint is kept', async () => {
    const { calls } = await render(buildPeriod({
      checkpoints: [cp('Month 1 Review', 30), cp('Month 2 Review', 60), cp('Month 3 Review', 90),
                    cp('Extension Review', 120), cp('Extension Review', 150)],
    }));
    const cols = byColumn(headerTexts(calls));
    expect(cols).toHaveLength(5);                                   // previously capped at 4
    expect(cols.slice(0, 3)).toEqual([['MONTH', '1'], ['MONTH', '2'], ['MONTH', '3']]);
    expect(cols[3]).toEqual(['EXTENSION', 'D120']);
    expect(cols[4]).toEqual(['EXTENSION', 'D150']);
  });

  test('TC-PDFL-006: no header label is wider than its column (rendered width at drawn size)', async () => {
    const { calls } = await render(buildPeriod({
      checkpoints: [cp('Month 1 Review', 30), cp('Month 2 Review', 60), cp('Month 3 Review', 90),
                    cp('Extension Review', 120), cp('Extension Review', 150)],
    }));
    const texts = headerTexts(calls);
    expect(texts.length).toBeGreaterThanOrEqual(8);
    texts.forEach((t) => { expect(t.textW).toBeLessThanOrEqual(t.width + 0.01); });
  });
});

describe('checkpointHeaderLines', () => {
  test('TC-PDFL-007: derives labels from the checkpoint, never from position', () => {
    expect(checkpointHeaderLines([
      { checkpoint_label: 'Month 2 Review', day_number: 60 },
      { checkpoint_label: 'Month 4 Review', day_number: 120 },
    ])).toEqual([['MONTH', '2'], ['MONTH', '4']]);
    expect(checkpointHeaderLines([{ checkpoint_label: 'Day-30 Review', day_number: 30 }])).toEqual([['DAY', '30']]);
    expect(checkpointHeaderLines([{ checkpoint_label: 'Extension Review', day_number: 120 }])).toEqual([['EXTENSION']]);
    expect(checkpointHeaderLines([{ checkpoint_label: '', day_number: 45 }])).toEqual([['DAY 45']]);
    expect(checkpointHeaderLines([{ checkpoint_label: null }])).toEqual([['CHECKPOINT']]);
    expect(checkpointHeaderLines([
      { checkpoint_label: 'Extension Review', day_number: 120 },
      { checkpoint_label: 'Extension Review', day_number: 150 },
    ])).toEqual([['EXTENSION', 'D120'], ['EXTENSION', 'D150']]);
  });
});


// ---------------------------------------------------------------------------
// All-checkpoint rendering and wrapped-header geometry
// ---------------------------------------------------------------------------
const SCORE_RE = /^\d(\.\d)?\/5$/;
const CRIT_X0 = 40 + 138 + 28;                    // left edge of the first checkpoint column
const CP_COL_W = 40;                              // checkpoint column width (5 per table)

// One entry per criteria table: header band rect, header texts, score cells, footer.
function criteriaTables(calls) {
  const tables = [];
  calls.forEach((c, i) => {
    if (c.kind !== 'text' || c.str !== 'CRITERION' || c.width !== 130) return;   // criteria table, not section 3
    const band = [...calls.slice(0, i)].reverse().find((r) => r.kind === 'rect' && Math.abs(r.w - 515.28) < 0.01);
    expect(band).toBeDefined();
    let j = i + 1;
    const header = [];
    while (j < calls.length && !(calls[j].kind === 'text' && SCORE_RE.test(calls[j].str))) {
      const t = calls[j];
      if (t.kind === 'text' && t.x >= CRIT_X0 && t.x < CRIT_X0 + 5 * CP_COL_W
          && !['WEIGHTED', 'PROGRESS', 'WT'].includes(t.str)) header.push(t);
      j++;
    }
    const scores = [];
    let footer = null;
    for (; j < calls.length; j++) {
      const t = calls[j];
      if (t.kind !== 'text') continue;
      if (/^\d+(\.\d)? \/ 100$/.test(t.str)) { footer = t; break; }
      if (SCORE_RE.test(t.str)) scores.push(t);
    }
    tables.push({ band, header, scores, footer, firstScore: scores[0], crit: c });
  });
  return tables;
}
const headerColumns = (t) => byColumn(t.header);

const twelveSix = () => buildPeriod({
  checkpoints: [['Month 3 Review', 90], ['Month 6 Review', 180], ['Month 9 Review', 270], ['Month 12 Review', 360],
                ['Extension Review', 450], ['Extension Review', 540]]
    .map(([label, day], i) => ({ label, day, raws: i < 5 ? [5, 5, 5] : [1, 1, 1] })),
});

describe('Every checkpoint is shown (continuation tables)', () => {
  test('TC-PDFL-008: six checkpoints -> two tables (5 + 1); every column and criterion score present', async () => {
    const { calls } = await render(twelveSix());
    const tables = criteriaTables(calls);
    expect(tables).toHaveLength(2);
    expect(headerColumns(tables[0])).toEqual([['MONTH', '3'], ['MONTH', '6'], ['MONTH', '9'], ['MONTH', '12'], ['EXTENSION', 'D450']]);
    expect(headerColumns(tables[1])).toEqual([['EXTENSION', 'D540']]);
    // 3 criteria x 6 checkpoints, none dropped
    expect(tables[0].scores).toHaveLength(15);
    expect(tables[1].scores).toHaveLength(3);
    expect(tables[0].scores.every((t) => t.str === '5.0/5')).toBe(true);
    expect(tables[1].scores.every((t) => t.str === '1.0/5')).toBe(true);
    // the extension score sits directly under its own header column
    expect(Math.round(tables[1].scores[0].x)).toBe(Math.round(tables[1].header.find((h) => h.str === 'EXTENSION').x));
    // continuation tables are labelled and the summary cards still show all six
    const caps = calls.filter((c) => c.kind === 'text' && /^Checkpoints? \d/.test(c.str));
    expect(caps.map((c) => c.str.split('.')[0])).toEqual(['Checkpoints 1-5 of 6', 'Checkpoint 6 of 6 (continued)']);
    expect(calls.filter((c) => c.kind === 'text' && /%$/.test(c.str) && c.size === 18)).toHaveLength(6);
  });

  test('TC-PDFL-009: cumulative total spans all six checkpoints and is identical on both tables', async () => {
    const { calls } = await render(twelveSix());
    const tables = criteriaTables(calls);
    // (5 x 100 + 1 x 20) / 6 = 86.666... -> existing one-decimal rounding
    expect(tables.map((t) => t.footer.str)).toEqual(['86.7 / 100', '86.7 / 100']);
    // a group-only average would be 100 (first five) or 20 (last one)
    expect(calls.some((c) => c.kind === 'text' && /^(100\.0|20\.0) \/ 100$/.test(c.str))).toBe(false);
  });
});

describe('Wrapped checkpoint headers', () => {
  const LONG = 'Senior Performance Evaluation Development 1 Review';
  const longCase = () => buildPeriod({
    checkpoints: [
      { label: 'Month 3 Review', day: 90, raws: [4, 4, 4] },
      { label: 'Month 6 Review', day: 180, raws: [4, 5, 4] },
      { label: 'Extension Review', day: 270, raws: [5, 5, 4] },
      { label: 'Extension Review', day: 360, raws: [5, 5, 5] },
      { label: LONG, day: 450, raws: [3, 4, 5] },
    ],
  });

  // geometry rules: inside band, no vertical overlap within a column, clear of data rows
  const assertHeaderGeometry = (t) => {
    const bandTop = t.band.y;
    const bandBottom = t.band.y + t.band.h;
    t.header.forEach((h) => {
      expect(h.y).toBeGreaterThanOrEqual(bandTop - 0.01);
      expect(h.y + h.textH).toBeLessThanOrEqual(bandBottom + 0.01);
      if (h.textH < 9) {
        expect(h.textW).toBeLessThanOrEqual(h.width + 0.01);          // single line: whole text fits
      } else {
        // wrapped: the measured height (checked above) covers all lines, and no word may be
        // wider than the column (that would break mid-word and overprint the neighbour)
        const doc = new (jest.requireActual('pdfkit'))();
        doc.font(h.font).fontSize(h.size);
        h.str.split(/\s+/).forEach((w) => expect(doc.widthOfString(w)).toBeLessThanOrEqual(h.width + 0.01));
      }
    });
    const cols = new Map();
    t.header.forEach((h) => cols.set(Math.round(h.x), [...(cols.get(Math.round(h.x)) || []), h]));
    cols.forEach((ts) => {
      const sorted = ts.sort((a, b) => a.y - b.y);
      for (let k = 1; k < sorted.length; k++) {
        expect(sorted[k - 1].y + sorted[k - 1].textH).toBeLessThanOrEqual(sorted[k].y + 0.01);
      }
    });
    expect(t.firstScore.y).toBeGreaterThanOrEqual(bandBottom);      // first data row starts below the band
  };

  test('TC-PDFL-010: 50-character label cannot overprint; abbreviated with a full-label legend', async () => {
    const { calls } = await render(longCase());
    const tables = criteriaTables(calls);
    expect(tables).toHaveLength(1);
    tables.forEach(assertHeaderGeometry);
    // the long label is not drawn into the header at all: a short code is, plus a legend
    expect(headerColumns(tables[0])).toEqual([['MONTH', '3'], ['MONTH', '6'], ['EXTENSION', 'D270'], ['EXTENSION', 'D360'], ['CP5']]);
    expect(calls.some((c) => c.kind === 'text' && c.str.includes(`CP5 = ${LONG} (day 450)`))).toBe(true);
    // its scores are still rendered, under the CP5 column
    const last = tables[0].scores.filter((t) => Math.round(t.x) === CRIT_X0 + 4 * CP_COL_W + 2);
    expect(last.map((t) => t.str)).toEqual(['3.0/5', '5.0/5', '4.0/5']);
  });

  test('TC-PDFL-011: a label that wraps to several lines grows the band from measured heights', async () => {
    const { calls } = await render(buildPeriod({
      checkpoints: [
        { label: 'Skills Check 7 Review', day: 90, raws: [4, 4, 4] },     // "SKILLS CHECK" wraps, + "7"
        { label: 'Month 6 Review', day: 180, raws: [4, 5, 4] },
      ],
    }));
    const [t] = criteriaTables(calls);
    assertHeaderGeometry(t);
    expect(t.band.h).toBeGreaterThan(22);                                    // taller than the two-line default
    const first = headerColumns(t)[0];
    expect(first.join(' ')).toBe('SKILLS CHECK 7');
    expect(t.header.filter((h) => h.str === 'SKILLS CHECK')[0].textH).toBeGreaterThan(10); // measured as wrapped
  });

  test('TC-PDFL-012: summary-card label and info-card field stay on one line, clear of what follows', async () => {
    const { calls } = await render(longCase());
    const label = calls.find((c) => c.kind === 'text' && c.str === 'CP5' && c.size === 7);
    expect(label).toBeDefined();
    expect(label.textH).toBeLessThan(10);                                    // single 7pt line; pct text starts 8pt below
    const field = calls.find((c) => c.kind === 'text' && c.size === 8.5 && c.str.startsWith('Senior'));
    expect(field).toBeDefined();
    expect(field.textW).toBeLessThanOrEqual(field.width);
    expect(field.textH).toBeLessThan(12);                                    // one line
  });
});
