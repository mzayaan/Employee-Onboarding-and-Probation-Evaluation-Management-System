'use strict';
// =============================================================================
// src/utils/confirmationLetterPdf.js
//
// Renders the employee-facing employment confirmation letter. This is a SEPARATE template from the
// internal HR evaluation report (controllers/pdfController.js): it shares no code with it, and its only
// input is the allowlisted letter snapshot built by services/confirmationLetterService. It cannot print
// anything that is not in that snapshot, so evaluation scores, criteria, weights, notes, self-assessments,
// recommendation rationale, revision history, NIC, banking and tax details have no way to reach the page.
//
// Layout rules (checked by tests/confirmationLetterPdf.unit.test.js against the real renderer):
//   * a reserved footer zone below the content area, so body text and footer never overlap;
//   * every block is measured before it is drawn; a row or the sign-off block that does not fit moves
//     to a new page whole (no row or signature block is split across pages);
//   * long names, titles, addresses and schedule text wrap inside their column.
//
// The standard PDF Helvetica font is used (Latin-1 plus common punctuation). Text outside that range is
// refused by the service (TEXT_NOT_PRINTABLE) rather than printed as wrong characters.
//
// FR-15, FR-16 | NFR-02, NFR-08 | Objectives 1 and 3
// =============================================================================

const PDFDocument = require('pdfkit');

const PAGE = { width: 595.28, height: 841.89 };            // A4 in points
const M = { top: 64, left: 64, right: 64, bottom: 96 };      // bottom = reserved footer zone
const CONTENT_W = PAGE.width - M.left - M.right;
const CONTENT_BOTTOM = PAGE.height - M.bottom;
const LABEL_W = 150;
const VALUE_W = CONTENT_W - LABEL_W - 10;
const FOOTER_Y = PAGE.height - 58;

const FONT = 'Helvetica';
const BOLD = 'Helvetica-Bold';
const INK = '#1f2937';
const MUTED = '#6b7280';
const RULE = '#cbd5e1';

// Characters the standard Helvetica font can show: printable Latin-1 plus these punctuation marks.
const EXTRA_OK = new Set(['–', '—', '‘', '’', '“', '”', '•', '€', '…']);
function unsupportedCharacters(text) {
  const bad = new Set();
  for (const ch of String(text ?? '').normalize('NFC')) {
    const c = ch.codePointAt(0);
    const latin1 = (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff);
    if (!latin1 && !EXTRA_OK.has(ch)) bad.add(ch);
  }
  return [...bad];
}
const clean = (v) => String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 'YYYY-MM-DD' -> '9 December 2026'. Anything else is returned unchanged. */
function longDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return clean(iso);
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/**
 * The text of every printed field, derived from the snapshot alone. Exported so tests and the service can
 * check printable characters without drawing anything.
 */
function letterContent(snapshot) {
  const s = snapshot || {};
  const company = s.company || {};
  const emp = s.employee || {};
  const term = s.contract_term || {};
  const sched = s.schedule || {};
  const signatory = s.signatory || {};
  const dept = clean(s.department);
  const jobTitle = clean(s.job_title);
  const rows = [
    ['Employee name', clean(emp.name)],
    ['Employee record no.', clean(emp.identifier)],
    ['Job title', jobTitle],
    ...(dept ? [['Department', dept]] : []),
    ['Employment commencement date', longDate(s.commencement_date)],
    ['Date of confirmation', longDate(s.confirmation_date)],
    ['Employment type', clean(s.employment_type)],
    ['Contract term', clean(term.text)],
    ['Basic monthly salary', clean(s.salary_text)],
    ['Working schedule', clean(sched.summary)],
  ];
  const companyName = clean(company.legal_name);
  const hasSignatory = !!(clean(signatory.name) || clean(signatory.title));
  // Without a company name the sentence reads "your employment as <title>"; nothing is invented to fill the gap.
  const intro =
    `We are pleased to confirm that, following the completion of your probation period, your employment ` +
    `${companyName ? `with ${companyName} ` : ''}as ${jobTitle}${dept ? ` in the ${dept} department` : ''} is confirmed with effect from ` +
    `${longDate(s.confirmation_date)}.`;
  return {
    company: {
      name: clean(company.legal_name),
      address: clean(company.address),
      registration: clean(company.registration_number),
    },
    reference: clean(s.reference_no),
    issueDate: s.issued_date ? longDate(s.issued_date) : '',
    addressee: clean(emp.name),
    subject: 'Confirmation of Employment',
    salutation: `Dear ${clean(emp.name)},`,
    intro,
    lead: 'The particulars of your employment are set out below.',
    rows,
    closing: 'Your other terms and conditions of employment are as set out in your signed contract of employment.',
    signOff: hasSignatory ? 'Yours sincerely,' : '',
    signatory: { name: clean(signatory.name), title: clean(signatory.title), company: hasSignatory ? companyName : '' },
  };
}

/** Every text value that will be printed, for the printable-character check. */
function printedStrings(snapshot) {
  const c = letterContent(snapshot);
  return [
    c.company.name, c.company.address, c.company.registration, c.reference, c.addressee, c.intro,
    c.signatory.name, c.signatory.title,
    ...c.rows.map((r) => r[1]),
  ].filter(Boolean);
}

/**
 * Render the letter. Resolves with a Buffer.
 * @param {object} snapshot  allowlisted snapshot (see confirmationLetterService.buildSnapshot)
 * @param {{preview?: boolean, onLayout?: function}} [options]  preview: draw a "PREVIEW - NOT ISSUED" banner and
 *   watermark. onLayout(box) is called for every drawn block ({page, kind, top, bottom}) so tests can check
 *   page breaks and overlap against the real renderer.
 */
function renderConfirmationLetter(snapshot, { preview = false, onLayout = null } = {}) {
  return new Promise((resolve, reject) => {
    try {
      const c = letterContent(snapshot);
      const created = snapshot?.issued_at ? new Date(snapshot.issued_at) : new Date();
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: M.top, left: M.left, right: M.right, bottom: M.bottom },
        bufferPages: true,
        info: {
          Title: `${c.subject}${c.reference ? ` ${c.reference}` : ''}`,
          ...(c.company.name ? { Author: c.company.name } : {}),
          Subject: c.subject,
          CreationDate: Number.isNaN(created.getTime()) ? new Date() : created,
        },
      });
      const chunks = [];
      let pageNo = 1;
      doc.on('pageAdded', () => { pageNo += 1; });
      const record = (kind, top, bottom, page = pageNo) => { if (onLayout) onLayout({ page, kind, top, bottom }); };
      doc.on('data', (b) => chunks.push(b));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const height = (text, width, font = FONT, size = 10.5, extra = {}) => {
        doc.font(font).fontSize(size);
        return doc.heightOfString(text || ' ', { width, lineGap: 2, ...extra });
      };
      const ensure = (needed) => {
        if (doc.y + needed > CONTENT_BOTTOM) { doc.addPage(); doc.y = M.top; return true; }
        return false;
      };
      const text = (str, { font = FONT, size = 10.5, color = INK, width = CONTENT_W, x = M.left, align = 'left', gap = 0, kindOf = null } = {}) => {
        const top = doc.y;
        doc.font(font).fontSize(size).fillColor(color).text(str, x, doc.y, { width, align, lineGap: 2 });
        record(kindOf || 'text', top, doc.y);
        if (gap) doc.y += gap;
      };

      // ── Letterhead: legal name and address from settings, never hard-coded ──────────────────
      // Every line is optional: with no company details at all there is no letterhead and no rule.
      if (c.company.name || c.company.address || c.company.registration) {
        if (c.company.name) text(c.company.name, { font: BOLD, size: 15 });
        if (c.company.address) text(c.company.address, { size: 9.5, color: MUTED });
        if (c.company.registration) text(`Registration no. ${c.company.registration}`, { size: 9.5, color: MUTED });
        doc.moveDown(0.4);
        doc.moveTo(M.left, doc.y).lineTo(M.left + CONTENT_W, doc.y).lineWidth(0.7).strokeColor(RULE).stroke();
        doc.y += 14;
      }

      if (preview) {
        text('PREVIEW - NOT ISSUED. This draft has no reference number and is not available to the employee.',
          { font: BOLD, size: 9.5, color: '#b91c1c', gap: 8 });
      }

      // ── Reference and date ──────────────────────────────────────────────────────────────
      text(`Reference: ${c.reference || 'assigned on issue'}`, { size: 10 });
      text(`Date of issue: ${c.issueDate || 'recorded on issue'}`, { size: 10, gap: 12 });

      // ── Addressee, subject, salutation ──────────────────────────────────────────────────
      text(c.addressee, { font: BOLD, gap: 10 });
      text(c.subject.toUpperCase(), { font: BOLD, size: 12, gap: 8 });
      text(c.salutation, { gap: 6 });
      text(c.intro, { gap: 8 });
      text(c.lead, { gap: 8 });

      // ── Particulars table: each row measured, kept whole ────────────────────────────────
      for (const [label, value] of c.rows) {
        const h = Math.max(height(label, LABEL_W, BOLD), height(value, VALUE_W)) + 7;
        ensure(h);
        const y = doc.y;
        doc.font(BOLD).fontSize(10.5).fillColor(MUTED).text(label, M.left, y, { width: LABEL_W, lineGap: 2 });
        doc.font(FONT).fontSize(10.5).fillColor(INK).text(value, M.left + LABEL_W + 10, y, { width: VALUE_W, lineGap: 2 });
        doc.y = y + h - 3;
        record('row', y, doc.y);
        doc.moveTo(M.left, doc.y).lineTo(M.left + CONTENT_W, doc.y).lineWidth(0.4).strokeColor(RULE).stroke();
        doc.y += 3;
      }
      doc.y += 10;

      // ── Closing and sign-off: kept together on one page ─────────────────────────────────
      const closingH = height(c.closing, CONTENT_W);
      const signed = !!c.signOff;
      const blockH = closingH + 10
        + (signed ? height(c.signOff, CONTENT_W) + 46 : 0)            // blank space left for the authorised signatory
        + (c.signatory.name ? height(c.signatory.name, CONTENT_W, BOLD) : 0)
        + (c.signatory.title ? height(c.signatory.title, CONTENT_W) : 0)
        + (c.signatory.company ? height(c.signatory.company, CONTENT_W) : 0);
      ensure(blockH);
      text(c.closing, { gap: signed ? 10 : 0, kindOf: 'signoff' });
      if (signed) {
        text(c.signOff, { kindOf: 'signoff' });
        doc.y += 46;
        if (c.signatory.name) text(c.signatory.name, { font: BOLD, kindOf: 'signoff' });
        if (c.signatory.title) text(c.signatory.title, { kindOf: 'signoff' });
        if (c.signatory.company) text(c.signatory.company, { kindOf: 'signoff' });
      }

      // ── Footer + preview watermark on every page (drawn into the reserved zone) ─────────
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        const bottom = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;                  // allow drawing inside the reserved zone without a page break
        doc.moveTo(M.left, FOOTER_Y - 8).lineTo(M.left + CONTENT_W, FOOTER_Y - 8).lineWidth(0.4).strokeColor(RULE).stroke();
        const footer = [c.company.name, c.reference ? `Ref ${c.reference}` : 'Preview, not issued'].filter(Boolean).join('  |  ');
        doc.font(FONT).fontSize(8).fillColor(MUTED)
          .text(footer, M.left, FOOTER_Y, { width: CONTENT_W - 70, height: 24, lineBreak: true, ellipsis: true })
          .text(`Page ${i - range.start + 1} of ${range.count}`, M.left + CONTENT_W - 70, FOOTER_Y, { width: 70, align: 'right', lineBreak: false });
        if (preview) {
          doc.save();
          doc.rotate(-35, { origin: [PAGE.width / 2, PAGE.height / 2] });
          doc.font(BOLD).fontSize(70).fillColor('#fee2e2').fillOpacity(0.5)
            .text('PREVIEW', PAGE.width / 2 - 170, PAGE.height / 2 - 35, { lineBreak: false });
          doc.restore();
        }
        record('footer', FOOTER_Y - 8, FOOTER_Y + 24, i - range.start + 1);
        doc.page.margins.bottom = bottom;
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = {
  renderConfirmationLetter,
  letterContent,
  printedStrings,
  unsupportedCharacters,
  longDate,
  LAYOUT: Object.freeze({ PAGE, M, CONTENT_BOTTOM, FOOTER_Y }),
};
