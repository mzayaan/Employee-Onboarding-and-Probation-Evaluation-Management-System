// =============================================================================
// src/controllers/pdfController.js
// Generates a downloadable PDF probation evaluation report using PDFKit.
// Redesigned to match the approved Figma prototype (node 42:2).
// FR-15, FR-16 | NFR-02, NFR-03 | Objective 3
// =============================================================================

const PDFDocument = require('pdfkit');
const { Op }      = require('sequelize');
const {
  ProbationPeriod,
  EmployeeProfile,
  User,
  Department,
  EvaluationCheckpoint,
  ManagerEvaluation,
  EvaluationScore,
  EvaluationCriterion,
  SelfAssessment,
  SelfAssessmentScore,
  FinalRecommendation,
  PerformanceNote,
  AttendanceRecord,
  GeneratedReport,
  DevelopmentReview,
} = require('../models');
const { createAuditLog }                                        = require('../utils/auditLogger');
const { filterCheckpointsByCycle, buildCriteriaMap,
        calcCriteriaWeightedScores,
        formatWtLabel, formatWgtText,
        shouldRenderProgressBar, checkpointHeaderLines }                               = require('../utils/pdfHelpers');

// ── Colour palette (matches Figma design) ──────────────────────────────────
const NAVY      = '#1e3a5f';   // header background, avatar, table header
const DARK      = '#0f1c2e';   // primary body text
const ACCENT    = '#3d7dd3';   // logo square, blue elements
const GREEN     = '#16a34a';   // Confirm Employment, positive
const AMBER     = '#d97706';   // Extend Probation
const RED_C     = '#dc2626';   // Recommend Dismissal, negative
const LIGHT_BG  = '#eef3f8';   // employee card background
const CARD_BG   = '#f4f7fb';   // score summary card background
const WHITE     = '#ffffff';
const BORDER    = '#e2e8f0';
const GREY      = '#64748b';   // secondary text
const LGREY     = '#94a3b8';   // labels, muted

// ── Layout constants ─────────────────────────────────────────────────────────
const MARGIN = 40;
const ROW_H  = 14;
const CP_HDR_H = 22;   // criteria-table header: room for a two-line checkpoint label
const HDR_H  = 16;

// ── Formatting helpers ────────────────────────────────────────────────────────
const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }) : 'N/A';

const fmtScore = (v) => (v != null ? Number.parseFloat(v).toFixed(1) : '—');

const recLabel = (t) =>
  ({ CONFIRM: 'CONFIRM EMPLOYMENT', EXTEND: 'EXTEND PROBATION', DISMISS: 'RECOMMEND DISMISSAL' }[t] || t || 'PENDING');

const recColour = (t) =>
  ({ CONFIRM: GREEN, EXTEND: AMBER, DISMISS: RED_C }[t] || GREY);

const recBgColour = (t) =>
  ({ CONFIRM: '#f0fdf4', EXTEND: '#fffbeb', DISMISS: '#fef2f2' }[t] || '#f8fafc');

const recBorderColour = (t) =>
  ({ CONFIRM: '#86efac', EXTEND: '#fcd34d', DISMISS: '#fca5a5' }[t] || BORDER);

const getIp = (req) =>
  req.ip || req.socket?.remoteAddress || 'unknown'; // honours app trust proxy setting (G06)

// ── Drawing helpers ───────────────────────────────────────────────────────────

/**
 * Adds a new page if adding `needed` more points would reach the bottom margin.
 * Returns true if a new page was added.
 */
// Truncate text with "..." so it fits one line of the given width at the doc's
// current font/size (used where a long free-text label must not wrap into content below).
function fitOneLine(doc, text, width) {
  let t = String(text ?? '');
  if (doc.widthOfString(t) <= width) return t;
  while (t.length > 1 && doc.widthOfString(`${t}...`) > width) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}

function ensureSpace(doc, needed) {
  if (doc.y + needed > doc.page.height - 75) {
    doc.addPage();
    doc.y = MARGIN;
    return true;
  }
  return false;
}

/**
 * Section header: left navy accent bar + bold uppercase title + thin rule below.
 */
function sectionHeader(doc, title) {
  ensureSpace(doc, 38);
  doc.moveDown(0.25);
  const y = doc.y;
  // Left accent bar
  doc.rect(MARGIN, y, 3, 13).fill(NAVY);
  // Title
  doc.save()
     .fillColor(DARK)
     .font('Helvetica-Bold')
     .fontSize(8.5)
     .text(title.toUpperCase(), MARGIN + 9, y + 1)
     .restore();
  doc.y = y + 14;
  const pW = doc.page.width;
  doc.moveTo(MARGIN, doc.y)
     .lineTo(pW - MARGIN, doc.y)
     .lineWidth(0.5)
     .strokeColor(BORDER)
     .stroke();
  doc.y += 4;
}

/**
 * Horizontal progress bar.
 * @param {number} pct 0..1
 */
function progressBar(doc, x, y, barW, pct, color) {
  const fillW = Math.max(0, Math.min(1, pct)) * barW;
  doc.rect(x, y, barW, 5).fill('#e2e8f0');
  if (fillW > 0.5) {
    doc.rect(x, y, fillW, 5).fill(color);
  }
}

// =============================================================================
// GET /api/reports/period/:periodId
// Internal probation evaluation report. HR_ADMIN only (R6).
//
// The same response serves both the authenticated in-app preview and the file
// save: the client fetches it once as a blob, shows it in a preview dialog and
// may then save that blob locally. Saving a blob on the client does not call the
// server again, so the server records ONE event per request (REPORT_GENERATED,
// "generated and delivered to the HR_ADMIN requester"); it cannot tell whether
// the user then only viewed the file or also saved it.
//
// FR-15, FR-16 | NFR-02, NFR-03
// =============================================================================
const generateReport = async (req, res) => {
  const { periodId } = req.params;
  const { role, user_id, first_name, last_name } = req.user || {};

  // Defence in depth: the route already applies authorize('HR_ADMIN'). The check
  // is repeated here, before any data is loaded, so the controller can never
  // serve the internal report to another role if it is mounted elsewhere.
  if (role !== 'HR_ADMIN') {
    return res.status(403).json({ success: false, message: 'Access denied. The internal evaluation report is restricted to HR administrators.' });
  }

  try {
    // ── Load full probation data ──────────────────────────────────────────
    const period = await ProbationPeriod.findByPk(periodId, {
      include: [
        {
          model: EmployeeProfile,
          as: 'employeeProfile',
          include: [
            { model: User,       as: 'user',       attributes: ['first_name', 'last_name', 'email'] },
            { model: Department, as: 'department',  attributes: ['name'] },
            { model: User,       as: 'manager',     attributes: ['first_name', 'last_name'] },
          ],
        },
        {
          model: EvaluationCheckpoint,
          as: 'checkpoints',
          include: [
            {
              model: ManagerEvaluation,
              as: 'managerEvaluation',
              include: [
                {
                  model: EvaluationScore,
                  as: 'scores',
                  // Include weight_percent_at_scoring and weighted_contribution
                  // (snapshots taken at submission, G09).  weighted_contribution
                  // is used as a historical ground-truth for pre-G09 rows where
                  // weight_percent_at_scoring is NULL, preventing the current
                  // weight from being applied retroactively (FR-14).
                  attributes: { include: ['weight_percent_at_scoring', 'weighted_contribution'] },
                  include: [
                    { model: EvaluationCriterion, as: 'criterion', attributes: ['name', 'weight_percent', 'criterion_id'] },
                  ],
                },
                { model: User, as: 'evaluator', attributes: ['first_name', 'last_name'] },
              ],
            },
            {
              model: SelfAssessment,
              as: 'selfAssessment',
              include: [
                {
                  model: SelfAssessmentScore,
                  as: 'scores',
                  attributes: { include: ['weight_percent_at_scoring'] },
                  include: [
                    { model: EvaluationCriterion, as: 'criterion', attributes: ['name', 'weight_percent', 'criterion_id'] },
                  ],
                },
              ],
            },
            {
              model: PerformanceNote,
              as: 'performanceNotes',
              include: [{ model: User, as: 'recorder', attributes: ['first_name', 'last_name'] }],
            },
          ],
          order: [['day_number', 'ASC']],
        },
        { model: AttendanceRecord,    as: 'attendanceRecords',  attributes: ['status'] },
        // G42-CYCLE: use hasMany alias — select the current cycle below.
        {
          model: FinalRecommendation,
          as:    'finalRecommendations',
          order: [['cycle_number', 'ASC']],
        },
      ],
    });

    if (!period) {
      return res.status(404).json({ success: false, message: 'Probation period not found.' });
    }

    // ── G42-CYCLE: select the latest APPROVED recommendation cycle ─────────
    // A period can have multiple FinalRecommendation rows (one per cycle when
    // probation is extended).  For PDF generation we always use the highest
    // cycle_number that has been APPROVED by the Director.  A newer PENDING
    // cycle does not invalidate an older APPROVED one; the Director must
    // approve the new cycle before that period's next PDF can be generated.
    const allRecs = period.finalRecommendations || [];
    const approvedRecs = allRecs
      .filter((r) => r.approval_status === 'APPROVED')
      .sort((a, b) => b.cycle_number - a.cycle_number);
    const finalRec = approvedRecs[0] || null;

    // ── Fetch Director user (for Authorisation block) ─────────────────────
    let directorUser = null;
    if (finalRec?.director_id) {
      directorUser = await User.findByPk(finalRec.director_id, {
        attributes: ['first_name', 'last_name'],
      });
    }

    // ── Business rule: Director must have approved the recommendation ────────
    // Lecturer requirement: PDF generation is locked until the Director gives
    // final approval through the 3-stage approval workflow (FR-15, FR-16).
    if (!finalRec) {
      return res.status(403).json({
        success: false,
        message: 'The PDF evaluation report is only available after the Director has approved the final recommendation.',
      });
    }

    // ── G42-CYCLE-ISO: derive cycle boundary timestamp ───────────────────
    // Checkpoints completed AFTER the Director approved this cycle belong to
    // the next (unapproved) cycle and must be excluded from this PDF.
    // Use director_decision_at when available; fall back to generated_at so
    // legacy rows without the timestamp still work correctly.
    const cycleDecisionAt = finalRec?.director_decision_at
      ? new Date(finalRec.director_decision_at)
      : finalRec?.generated_at
        ? new Date(finalRec.generated_at)
        : null;

    // ── Fetch Development Reviews for this employee ───────────────────────
    // G42-CYCLE-ISO: apply the same cycle boundary used for checkpoints so that
    // development reviews written after the Director approved this cycle are not
    // shown in the historical PDF for that cycle.
    const empProfileId = period.employeeProfile?.profile_id;
    const devReviews = empProfileId
      ? await DevelopmentReview.findAll({
          where: {
            profile_id:  empProfileId,
            ...(cycleDecisionAt ? { created_at: { [Op.lte]: cycleDecisionAt } } : {}),
          },
          order: [['created_at', 'ASC']],
        })
      : [];

    // ── Business rule: at least one completed checkpoint ──────────────────
    const checkpoints  = [...(period.checkpoints || [])].sort((a, b) => a.day_number - b.day_number);
    // filterCheckpointsByCycle: restricts to COMPLETED checkpoints within this
    // approved cycle, preventing cycle 2 scores from appearing in a cycle 1 PDF.
    const completedCps = filterCheckpointsByCycle(checkpoints, cycleDecisionAt);

    if (completedCps.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'A PDF report can only be generated once at least one evaluation checkpoint has been completed.',
      });
    }

    // ── Collect employee metadata ─────────────────────────────────────────
    const emp          = period.employeeProfile;
    const usr          = emp?.user || {};
    const employeeName = `${usr.first_name || ''} ${usr.last_name || ''}`.trim() || 'Unknown';
    const department   = emp?.department?.name || 'N/A';
    const jobTitle     = emp?.job_title        || 'N/A';
    const managerName  = emp?.manager
      ? `${emp.manager.first_name} ${emp.manager.last_name}`
      : 'N/A';
    // finalRec was resolved above (G42-CYCLE latest APPROVED cycle selection).
    const lastCp       = completedCps[completedCps.length - 1];
    const employeeId   = `EMP-${new Date().getFullYear()}-${String(emp?.profile_id || period.period_id).padStart(3, '0')}`;

    // ── Build criteria cross-tab ─────────────────────────────────────────
    // buildCriteriaMap stores { raw_score, weight } per checkpoint so that each
    // checkpoint contributes with its own weight snapshot (G09 / FR-14).
    const criteriaMap  = buildCriteriaMap(completedCps);
    const criteriaList = Object.values(criteriaMap).sort((a, b) => b.weight - a.weight);

    // calcCriteriaWeightedScores: sets c.weightedScore using per-checkpoint weights
    // so the WEIGHTED column always matches the cumulative footer (FR-14).
    // Also sets c.lastRaw for the Manager vs Self-Assessment comparison section.
    const lastMgrScores = lastCp?.managerEvaluation?.scores || [];
    calcCriteriaWeightedScores(criteriaList, completedCps, lastMgrScores);

    // Cumulative score: average of each checkpoint's stored weighted_score — matches the
    // dashboard and evaluationController formula exactly (FR-14).
    const cpWeightedScores = completedCps.map((cp) => Number.parseFloat(cp.managerEvaluation?.weighted_score || 0));
    const cumulativeScore = cpWeightedScores.length > 0
      ? Number.parseFloat((cpWeightedScores.reduce((a, b) => a + b, 0) / cpWeightedScores.length).toFixed(2))
      : 0;

    // Average raw score per checkpoint (for table footer)
    const cpAvgRaw = completedCps.map((cp) => {
      const scores = cp.managerEvaluation?.scores || [];
      if (!scores.length) return null;
      return scores.reduce((s, sc) => s + Number.parseFloat(sc.raw_score), 0) / scores.length;
    });

    // Self-assessment lookup map for last checkpoint (by criterion_id, fallback name)
    const selfScoreMap = {};
    (lastCp?.selfAssessment?.scores || []).forEach((s) => {
      if (s.criterion_id) selfScoreMap[s.criterion_id] = Number.parseFloat(s.raw_score);
      const name = s.criterion?.name ?? `Criterion ${s.criterion_id}`;
      selfScoreMap[`n:${name}`] = Number.parseFloat(s.raw_score);
    });

    const getSelfScore = (c) =>
      selfScoreMap[c.criterion_id] ?? selfScoreMap[`n:${c.name}`] ?? null;

    // All performance notes — three-level cycle/ownership isolation (G42-CYCLE-ISO + A01-PDF):
    //   1. Outer : only notes on checkpoints within completedCps (excludes cycle-2 cps).
    //   2. Inner : filter each note's created_at against cycleDecisionAt (G42-CYCLE-ISO).
    //   3. A01-PDF: exclude notes whose profile_id !== empProfileId.
    //              Defence-in-depth: A01 blocks creation of such notes going forward;
    //              this ensures any pre-fix orphan note cannot appear in this PDF.
    const allNotes = collectNotesForPDF(completedCps, empProfileId, cycleDecisionAt);

    // ── Start PDF stream ──────────────────────────────────────────────────
    // bufferPages: true is required for doc.switchToPage() and doc.bufferedPageRange()
    // used when stamping page-number footers across all pages after content is drawn.
    const doc = new PDFDocument({ margin: MARGIN, size: 'A4', bufferPages: true });
    const filename = `probation-report-${employeeName.replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    // The report contains confidential assessment data: never cache or sniff it.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    doc.pipe(res);

    let byteCount = 0;
    doc.on('data', (chunk) => { byteCount += chunk.length; });

    const pW = doc.page.width;   // 595.28
    const pH = doc.page.height;  // 841.89
    const cW = pW - 2 * MARGIN;  // 515.28

    // =================================================================
    // HEADER — full-width navy banner
    // =================================================================
    const HEADER_H = 66;
    doc.rect(0, 0, pW, HEADER_H).fill(NAVY);

    // Logo square (accent blue)
    doc.rect(MARGIN, 16, 32, 32).fill(ACCENT);
    doc.save()
       .fillColor(WHITE).font('Helvetica-Bold').fontSize(11)
       .text('HR', MARGIN, 26, { width: 32, align: 'center' })
       .restore();

    // Brand name + subtitle
    doc.save()
       .fillColor(WHITE).font('Helvetica-Bold').fontSize(11)
       .text('HR Onboard', MARGIN + 38, 18)
       .restore();
    doc.save()
       .fillColor('#aac4e8').font('Helvetica').fontSize(7.5)
       .text('Employee Management System', MARGIN + 38, 33)
       .restore();

    // Report title (right-aligned)
    doc.save()
       .fillColor(WHITE).font('Helvetica-Bold').fontSize(13)
       .text('PROBATION EVALUATION REPORT', 0, 17, { width: pW - MARGIN, align: 'right' })
       .restore();
    doc.save()
       .fillColor('#aac4e8').font('Helvetica').fontSize(7)
       .text(`Confidential — For HR use only  ·  Generated ${fmtDate(new Date())}`, 0, 35, { width: pW - MARGIN, align: 'right' })
       .restore();

    // =================================================================
    // EMPLOYEE CARD
    // =================================================================
    const CARD_Y = HEADER_H + 10;
    const CARD_H = 74;
    doc.rect(MARGIN, CARD_Y, cW, CARD_H).fill(LIGHT_BG);

    // Avatar circle
    const AV_R  = 26;
    const AV_CX = MARGIN + 24 + AV_R;
    const AV_CY = CARD_Y + 12 + AV_R;
    doc.circle(AV_CX, AV_CY, AV_R).fill(NAVY);

    const initials = ((usr.first_name?.[0] ?? '') + (usr.last_name?.[0] ?? '')).toUpperCase() || '??';
    doc.save()
       .fillColor(WHITE).font('Helvetica-Bold').fontSize(14)
       .text(initials, AV_CX - AV_R, AV_CY - 8, { width: AV_R * 2, align: 'center' })
       .restore();

    // Employee name + role/dept/manager
    const INFO_X = AV_CX + AV_R + 12;
    const INFO_W = pW - MARGIN - INFO_X - 10;
    doc.save()
       .fillColor(DARK).font('Helvetica-Bold').fontSize(16)
       .text(employeeName, INFO_X, CARD_Y + 10, { width: INFO_W })
       .restore();
    doc.save()
       .fillColor(GREY).font('Helvetica').fontSize(8)
       .text(`${jobTitle}  ·  ${department}  ·  Reports to: ${managerName}`, INFO_X, CARD_Y + 31, { width: INFO_W })
       .restore();

    // Four data fields row
    const FIELDS = [
      { label: 'EMPLOYEE ID',   value: employeeId },
      { label: 'START DATE',    value: fmtDate(period.start_date) },
      { label: 'PROBATION END', value: fmtDate(period.end_date) },
      { label: 'CHECKPOINT',    value: lastCp?.checkpoint_label ?? 'N/A' },
    ];
    const FIELD_W = INFO_W / 4;
    FIELDS.forEach((f, i) => {
      const fx = INFO_X + i * FIELD_W;
      const fy = CARD_Y + 54;
      doc.save().fillColor(LGREY).font('Helvetica').fontSize(6.5)
         .text(f.label, fx + 8, fy).restore();
      doc.save().fillColor(DARK).font('Helvetica-Bold').fontSize(8.5);
      const fv = fitOneLine(doc, f.value, FIELD_W - 12);      // long labels must not wrap into the section below
      doc.text(fv, fx + 8, fy + 10, { width: FIELD_W - 10, lineBreak: false }).restore();
    });

    doc.y = CARD_Y + CARD_H + 8;

    // =================================================================
    // SECTION 1 — EVALUATION CRITERIA & WEIGHTED SCORES
    // =================================================================
    // Header text for every completed checkpoint (duplicate detection is global).
    const headerSpecs = checkpointHeaderLines(completedCps);

    sectionHeader(doc, '1. Evaluation Criteria & Weighted Scores');

    if (criteriaList.length === 0) {
      doc.save().fillColor(LGREY).font('Helvetica').fontSize(9)
         .text('No evaluation scores recorded.', MARGIN, doc.y).restore();
      doc.moveDown(0.6);
    } else {
      // ── Layout constants ────────────────────────────────────────────────
      // Checkpoints are shown GROUP at a time. Every completed checkpoint gets a
      // column in exactly one table; further tables continue below (or on the next
      // page) with the same criteria rows. Weighted score, progress bar and the
      // cumulative footer are always computed from ALL completed checkpoints, so
      // they are identical on every table and never depend on which group is shown.
      const GROUP    = 5;
      const CP_W     = 40;
      const CRIT_W   = 138;
      const WT_W     = 28;
      const WGT_W    = 66;
      const HDR_LINES_MAX = 3;                       // more wrapped lines than this -> short code + legend

      // Measure a checkpoint header: each helper line is measured as it will wrap
      // inside the column, so the header band can be sized from real text height.
      const measureHdr = (lines, w) => {
        doc.save().font('Helvetica-Bold');
        const parts = [];
        let total = 0, nLines = 0, broken = false;
        lines.forEach((text) => {
          let fs = 6.5;
          doc.fontSize(fs);
          const tw = doc.widthOfString(text);
          const oneWord = !/\s/.test(text.trim());
          if (tw > w && oneWord) {
            fs = Math.max(5.5, Math.floor((fs * w / tw) * 10) / 10);   // modest shrink only
            doc.fontSize(fs);
            if (doc.widthOfString(text) > w) broken = true;           // would split mid-word
          }
          const h = doc.heightOfString(text, { width: w });
          const n = Math.max(1, Math.round(h / doc.currentLineHeight(true)));
          parts.push({ text, fs, h });
          total += h;
          nLines += n;
        });
        doc.restore();
        return { parts, h: total, n: nLines, broken };
      };

      for (let g = 0; g < completedCps.length; g += GROUP) {
        const grp   = completedCps.slice(g, g + GROUP);
        const nCols = grp.length;
        const PROG_W = cW - CRIT_W - WT_W - nCols * CP_W - WGT_W;

        // Header measurement per column; over-long labels fall back to "CP<n>" + legend.
        const legend = [];
        const cols = grp.map((cp, i) => {
          const idx = g + i;
          let m = measureHdr(headerSpecs[idx], CP_W - 4);
          if (m.n > HDR_LINES_MAX || m.broken) {
            const code = `CP${idx + 1}`;
            legend.push(`${code} = ${cp.checkpoint_label || 'Checkpoint'} (day ${cp.day_number})`);
            m = measureHdr([code], CP_W - 4);
          }
          return m;
        });
        const HDR_PAD = 4;
        const hdrH = Math.max(CP_HDR_H, ...cols.map((m) => m.h + 2 * HDR_PAD));

        // Caption for multi-table layouts
        const multi = completedCps.length > GROUP;
        const CAP_H = multi ? 12 : 0;
        if (g > 0) {
          // keep a continuation table (caption + header + rows + footer) together
          const need = CAP_H + hdrH + (criteriaList.length + 1) * ROW_H + 24;
          ensureSpace(doc, Math.min(need, pH - 150));
        }
        if (multi) {
          doc.save().fillColor(LGREY).font('Helvetica').fontSize(7)
             .text((nCols === 1 ? `Checkpoint ${g + 1} of ${completedCps.length}`
                                : `Checkpoints ${g + 1}-${g + nCols} of ${completedCps.length}`) +
                   (g > 0 ? ' (continued). ' : '. ') +
                   'Weighted score and cumulative total cover all checkpoints.',
                   MARGIN, doc.y, { width: cW }).restore();
          doc.y += 3;
        }

        // Column left edges
        const CX_CRIT = MARGIN;
        const CX_WT   = CX_CRIT + CRIT_W;
        const CX_CP   = (i) => CX_WT + WT_W + i * CP_W;
        const CX_WGT  = CX_WT + WT_W + nCols * CP_W;
        const CX_PROG = CX_WGT + WGT_W;

        // Table header band (height follows the measured checkpoint headers)
        const tHdrY = doc.y;
        doc.rect(MARGIN, tHdrY, cW, hdrH).fill(DARK);

        const fixedY = tHdrY + (hdrH - 8) / 2;
        [
          { text: 'CRITERION', x: CX_CRIT + 4, w: CRIT_W - 8, align: 'left'   },
          { text: 'WT',        x: CX_WT + 2,   w: WT_W - 4,   align: 'center' },
          { text: 'WEIGHTED',  x: CX_WGT + 2,  w: WGT_W - 4,  align: 'center' },
          { text: 'PROGRESS',  x: CX_PROG + 4, w: PROG_W - 8,  align: 'left'   },
        ].forEach(({ text, x, w, align }) => {
          doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(7)
             .text(text, x, fixedY, { width: w, align, lineBreak: false }).restore();
        });

        // Checkpoint headers: labels come from each checkpoint's own name, stacked
        // using measured heights and vertically centred in the band.
        cols.forEach((m, i) => {
          let y = tHdrY + (hdrH - m.h) / 2;
          m.parts.forEach((pt) => {
            doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(pt.fs)
               .text(pt.text, CX_CP(i) + 2, y, { width: CP_W - 4, align: 'center' }).restore();
            y += pt.h;
          });
        });

        let rowY = tHdrY + hdrH;

        criteriaList.forEach((c, idx) => {
          // Page break check
          if (rowY + ROW_H + 4 > pH - 55) {
            doc.addPage();
            rowY = MARGIN;
          }
          if (idx % 2 === 1) {
            doc.rect(MARGIN, rowY, cW, ROW_H).fill('#f8fafc');
          }

          // Criterion name
          doc.save().fillColor(DARK).font('Helvetica-Bold').fontSize(8)
             .text(c.name, CX_CRIT + 4, rowY + 5, { width: CRIT_W - 8 }).restore();

          // Weight % — when the original weight cannot be established (pre-G09
          // row with NULL weight_percent_at_scoring) display "Unavail." rather
          // than the current weight (G09, FR-14).
          const wtLabel = formatWtLabel(c);
          doc.save().fillColor(c.weightUnresolvable ? '#b45309' : GREY).font('Helvetica').fontSize(8)
             .text(wtLabel, CX_WT + 2, rowY + 5, { width: WT_W - 4, align: 'center' }).restore();

          // Per-checkpoint raw score; cpScores entries are { raw_score, weight }
          // objects (G09-WEIGHT) — read .raw_score explicitly to avoid NaN/5.
          grp.forEach((cp, ci) => {
            const entry = c.cpScores[cp.checkpoint_id];
            const raw   = entry?.raw_score ?? null;
            doc.save().fillColor(DARK).font('Helvetica').fontSize(8)
               .text(raw != null ? `${fmtScore(raw)}/5` : '—', CX_CP(ci) + 2, rowY + 5, { width: CP_W - 4, align: 'center' }).restore();
          });

          // Weighted score — omit the "/weight" denominator when the original
          // weight is unresolvable (G09, FR-14).
          const wgtTxt = formatWgtText(c);
          doc.save().fillColor(DARK).font('Helvetica-Bold').fontSize(8)
             .text(wgtTxt, CX_WGT + 2, rowY + 5, { width: WGT_W - 4, align: 'center' }).restore();

          // Progress bar — skipped for unresolvable rows (G09, FR-14).
          if (shouldRenderProgressBar(c)) {
            const pct      = (c.weight > 0 && c.weightedScore != null) ? c.weightedScore / c.weight : 0;
            const barColor = pct >= 0.75 ? '#22c55e' : pct >= 0.5 ? '#3b82f6' : '#ef4444';
            progressBar(doc, CX_PROG + 4, rowY + 7, PROG_W - 8, pct, barColor);
          }

          rowY += ROW_H;
        });

        // Cumulative footer row (values are across ALL completed checkpoints)
        if (rowY + ROW_H + 2 > pH - 75) { doc.addPage(); rowY = MARGIN; }
        doc.rect(MARGIN, rowY, cW, ROW_H + 2).fill(NAVY);

        doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(7.5)
           .text('CUMULATIVE WEIGHTED SCORE', CX_CRIT + 4, rowY + 5, { width: CRIT_W - 8 }).restore();

        doc.save().fillColor('#aac4e8').font('Helvetica').fontSize(7.5)
           .text('100%', CX_WT + 2, rowY + 5, { width: WT_W - 4, align: 'center' }).restore();

        cpAvgRaw.slice(g, g + nCols).forEach((avg, ci) => {
          doc.save().fillColor('#aac4e8').font('Helvetica').fontSize(7.5)
             .text(avg != null ? fmtScore(avg) : '—', CX_CP(ci) + 2, rowY + 5, { width: CP_W - 4, align: 'center' }).restore();
        });

        doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(9)
           .text(`${fmtScore(cumulativeScore)} / 100`, CX_WGT - 16, rowY + 4, { width: WGT_W + 36, align: 'center' }).restore();

        doc.y = rowY + ROW_H + 8;

        // Legend for abbreviated checkpoint headers (full label + day number)
        if (legend.length) {
          const txt = legend.join('   |   ');
          const lh = doc.save().font('Helvetica').fontSize(6.5).heightOfString(txt, { width: cW });
          doc.restore();
          ensureSpace(doc, lh + 6);
          doc.save().fillColor(GREY).font('Helvetica').fontSize(6.5)
             .text(txt, MARGIN, doc.y, { width: cW }).restore();
          doc.y += 6;
        }
      }
    }

    // =================================================================
    // SECTION 2 — CHECKPOINT SCORE SUMMARY
    // =================================================================
    sectionHeader(doc, '2. Checkpoint Score Summary');
    ensureSpace(doc, 62);

    const cpCount  = completedCps.length;
    const CGAP     = 10;
    const cpCardW  = (cW - CGAP * (cpCount - 1)) / cpCount;
    const cpCardH  = 56;
    const cardsY   = doc.y;

    const cardLegend = [];
    completedCps.forEach((cp, i) => {
      const cx     = MARGIN + i * (cpCardW + CGAP);
      const cy     = cardsY;
      const pctVal = Number.parseFloat(cp.managerEvaluation?.weighted_score ?? 0);

      doc.rect(cx, cy, cpCardW, cpCardH).fill(CARD_BG);

      // One-line label: the checkpoint's own label (extension reviews carry their
      // day number so they stay distinct); if it cannot fit the card, use the
      // same CP<n> code as the criteria table and list it in a legend below.
      doc.save().fillColor(LGREY).font('Helvetica').fontSize(7);
      let cardLabel = headerSpecs[i].join(' ');
      if (doc.widthOfString(cardLabel) > cpCardW - 12) {
        cardLabel = `CP${i + 1}`;
        cardLegend.push(`CP${i + 1} = ${cp.checkpoint_label || 'Checkpoint'} (day ${cp.day_number})`);
      }
      doc.text(cardLabel, cx + 6, cy + 10, { width: cpCardW - 12, align: 'center', lineBreak: false }).restore();

      const pctColour = pctVal >= 75 ? GREEN : pctVal >= 50 ? AMBER : RED_C;
      doc.save().fillColor(pctColour).font('Helvetica-Bold').fontSize(18)
         .text(`${pctVal.toFixed(1)}%`, cx + 6, cy + 18, { width: cpCardW - 12, align: 'center' }).restore();

      progressBar(doc, cx + 8, cy + 38, cpCardW - 16, pctVal / 100, pctColour);

      doc.save().fillColor(LGREY).font('Helvetica').fontSize(6.5)
         .text('Target: >=75%', cx + 6, cy + 46, { width: cpCardW - 12, align: 'center' }).restore();
    });

    doc.y = cardsY + cpCardH + 8;
    if (cardLegend.length) {
      doc.save().fillColor(GREY).font('Helvetica').fontSize(6.5)
         .text(cardLegend.join('   |   '), MARGIN, doc.y - 4, { width: cW }).restore();
      doc.y += 4;
    }

    // =================================================================
    // SECTION 3 — MANAGER VS SELF-ASSESSMENT (last checkpoint)
    // =================================================================
    sectionHeader(doc, `3. Manager vs Self-Assessment (${lastCp?.checkpoint_label ?? 'Last Checkpoint'})`);

    const lastMgrComp  = lastMgrScores;
    const hasSelf      = Object.keys(selfScoreMap).length > 0;

    if (lastMgrComp.length === 0) {
      doc.save().fillColor(LGREY).font('Helvetica').fontSize(9)
         .text('No manager scores available for the final checkpoint.', MARGIN, doc.y).restore();
      doc.moveDown(0.6);
    } else {
      const C1 = MARGIN;       const W1 = 175;
      const C2 = C1 + W1;     const W2 = 92;
      const C3 = C2 + W2;     const W3 = 112;
      const C4 = C3 + W3;     const W4 = cW - W1 - W2 - W3;

      // Table header
      const t3HdrY = doc.y;
      ensureSpace(doc, HDR_H + lastMgrComp.length * ROW_H + 10);
      doc.rect(MARGIN, doc.y, cW, HDR_H - 2).fill('#f1f5f9');
      const t3Y0 = doc.y;

      [
        [C1, W1, 'CRITERION',        'left'],
        [C2, W2, 'MANAGER',          'center'],
        [C3, W3, 'SELF-ASSESSMENT',  'center'],
        [C4, W4, 'VARIANCE',         'center'],
      ].forEach(([x, w, label, align]) => {
        doc.save().fillColor(LGREY).font('Helvetica-Bold').fontSize(7)
           .text(label, x + 4, t3Y0 + 5, { width: w - 8, align }).restore();
      });

      let t3Y = t3Y0 + HDR_H - 2;

      lastMgrComp.forEach((s, idx) => {
        if (t3Y + ROW_H > pH - 75) { doc.addPage(); t3Y = MARGIN; }
        const name     = s.criterion?.name ?? `Criterion ${s.criterion_id}`;
        const mgrRaw   = Number.parseFloat(s.raw_score);
        const selfRaw  = getSelfScore({ criterion_id: s.criterion_id, name });
        const variance = selfRaw != null ? selfRaw - mgrRaw : null;
        const varTxt   = variance == null ? '—'
          : variance === 0 ? '0.0'
          : variance > 0   ? `+${fmtScore(variance)}`
          : fmtScore(variance);
        const varColour = variance == null ? GREY : variance > 0 ? '#3b82f6' : variance < 0 ? RED_C : GREEN;

        if (idx % 2 === 1) doc.rect(MARGIN, t3Y, cW, ROW_H).fill('#f8fafc');

        doc.save().fillColor(DARK).font('Helvetica-Bold').fontSize(8)
           .text(name, C1 + 4, t3Y + 5, { width: W1 - 8 }).restore();
        doc.save().fillColor(DARK).font('Helvetica').fontSize(8)
           .text(`${fmtScore(mgrRaw)}/5`, C2 + 4, t3Y + 5, { width: W2 - 8, align: 'center' }).restore();
        doc.save().fillColor(DARK).font('Helvetica').fontSize(8)
           .text(selfRaw != null ? `${fmtScore(selfRaw)}/5` : (hasSelf ? '—' : 'N/A'), C3 + 4, t3Y + 5, { width: W3 - 8, align: 'center' }).restore();
        doc.save().fillColor(varColour).font('Helvetica-Bold').fontSize(8)
           .text(varTxt, C4 + 4, t3Y + 5, { width: W4 - 8, align: 'center' }).restore();

        t3Y += ROW_H;
      });

      doc.y = t3Y + 6;
    }

 
    // =================================================================
    // SECTION 4 — PERFORMANCE NOTES
    // =================================================================
    sectionHeader(doc, '4. Performance Notes');

    if (allNotes.length === 0) {
      ensureSpace(doc, 24);
      doc.save().fillColor(LGREY).font('Helvetica').fontSize(9)
         .text('No performance notes recorded during this probation period.', MARGIN, doc.y).restore();
      doc.moveDown(0.8);
    } else {
      allNotes.forEach((note) => {
        // Height depends on whether KPI data exists
        const hasKpi = note.kpi_score != null || note.kpi_target != null || note.kpi_actual != null;
        const noteH  = hasKpi ? 52 : 36;
        ensureSpace(doc, noteH + 6);
        const noteY = doc.y;

        // Left-border accent (colour by category)
        const catColours = {
          PERFORMANCE: ACCENT,
          ATTENDANCE:  AMBER,
          CONDUCT:     RED_C,
          ACHIEVEMENT: GREEN,
          GENERAL:     GREY,
        };
        const accentC = catColours[note.note_category] || ACCENT;
        doc.rect(MARGIN, noteY, 3, noteH).fill(accentC);

        // Category chip + checkpoint label
        const catLabel = (note.note_category || 'GENERAL').replace(/_/g, ' ');
        const chipTxt  = `${catLabel}  ·  ${(note._cpLabel || 'General').toUpperCase()}`;
        doc.save().fillColor(accentC).font('Helvetica-Bold').fontSize(6.5)
           .text(chipTxt, MARGIN + 8, noteY + 2, { width: cW - 16 }).restore();

        // Recorder name + date
        const recorderName = note.recorder
          ? `${note.recorder.first_name} ${note.recorder.last_name}`
          : 'System';
        const empFlag = note.is_employee_feedback ? '  [Employee Feedback]' : '';
        doc.save().fillColor(LGREY).font('Helvetica').fontSize(6.5)
           .text(`${recorderName}${empFlag}  ·  ${fmtDate(note.created_at)}`, MARGIN + 8, noteY + 12, { width: cW - 16 }).restore();

        // Note body
        doc.save().fillColor(DARK).font('Helvetica').fontSize(8)
           .text(note.note_text || '', MARGIN + 8, noteY + 20, { width: hasKpi ? cW * 0.6 - 16 : cW - 16, ellipsis: true })
           .restore();

        // KPI data (right side, same row as note text)
        if (hasKpi) {
          const kpiX = MARGIN + cW * 0.62;
          const kpiW = cW * 0.38 - 8;
          doc.rect(kpiX, noteY + 18, kpiW, 24).fill('#f0f9ff');
          doc.save().fillColor(LGREY).font('Helvetica-Bold').fontSize(6)
             .text('KPI', kpiX + 4, noteY + 20, { width: kpiW }).restore();
          const kpiParts = [];
          if (note.kpi_score  != null) kpiParts.push(`Score: ${Number(note.kpi_score).toFixed(1)}/5`);
          if (note.kpi_target != null) kpiParts.push(`Target: ${note.kpi_target}`);
          if (note.kpi_actual != null) kpiParts.push(`Actual: ${note.kpi_actual}`);
          doc.save().fillColor(DARK).font('Helvetica').fontSize(7.5)
             .text(kpiParts.join('   '), kpiX + 4, noteY + 28, { width: kpiW }).restore();
        }

        doc.y = Math.max(doc.y, noteY + noteH) + 5;
      });
    }

    // =================================================================
    // SECTION 5 — DEVELOPMENT REVIEWS
    // =================================================================
    sectionHeader(doc, '5. Development Reviews');

    if (devReviews.length === 0) {
      ensureSpace(doc, 20);
      doc.save().fillColor(LGREY).font('Helvetica').fontSize(9)
         .text('No development reviews recorded during this probation period.', MARGIN, doc.y).restore();
      doc.moveDown(0.6);
    } else {
      devReviews.forEach((dr) => {
        ensureSpace(doc, 72);
        const drY = doc.y;
        doc.rect(MARGIN, drY, cW, 68).fill('#f8fafc');
        doc.rect(MARGIN, drY, 3, 68).fill('#6366f1');  // indigo accent

        // Date + balance rating
        const drDate = fmtDate(dr.created_at);
        const rating = dr.work_life_balance_rating || 'Not assessed';
        const ratingColour = {
          'Well Balanced':      GREEN,
          'Mostly Balanced':    '#3b82f6',
          'Somewhat Unbalanced': AMBER,
          'Very Unbalanced':    RED_C,
        }[rating] || GREY;

        doc.save().fillColor(LGREY).font('Helvetica').fontSize(6.5)
           .text(drDate, MARGIN + 8, drY + 4, { width: cW - 16 }).restore();
        doc.save().fillColor(ratingColour).font('Helvetica-Bold').fontSize(7.5)
           .text(`Work-Life Balance: ${rating}`, MARGIN + 8, drY + 13, { width: cW - 16 }).restore();

        // Three columns: Workload | Professional Balance | Actions
        const colW = (cW - 24) / 3;
        const cols = [
          { label: 'Workload Assessment', value: dr.workload_assessment },
          { label: 'Professional Balance', value: dr.professional_balance_notes },
          { label: 'Actions to Balance', value: dr.actions_to_balance },
        ];
        cols.forEach(({ label, value }, ci) => {
          const cx = MARGIN + 8 + ci * (colW + 8);
          doc.save().fillColor(LGREY).font('Helvetica-Bold').fontSize(6)
             .text(label.toUpperCase(), cx, drY + 24, { width: colW }).restore();
          doc.save().fillColor(DARK).font('Helvetica').fontSize(7)
             .text(value || '—', cx, drY + 32, { width: colW, height: 24, ellipsis: true }).restore();
        });

        // Next review date + acknowledgement
        const ackTxt = dr.employee_acknowledgement
          ? `Acknowledged by employee: ${fmtDate(dr.employee_acknowledgement_date)}`
          : 'Employee acknowledgement pending';
        const nextTxt = dr.next_review_date ? `Next review: ${fmtDate(dr.next_review_date)}` : '';
        doc.save().fillColor(LGREY).font('Helvetica').fontSize(6.5)
           .text(`${ackTxt}${nextTxt ? '   ·   ' + nextTxt : ''}`, MARGIN + 8, drY + 58, { width: cW - 16 }).restore();

        doc.y = drY + 72;
      });
    }

    // =================================================================
    // SECTION 6 — ATTENDANCE SUMMARY
    // =================================================================
    sectionHeader(doc, '6. Attendance Summary');
    {
      const attRecords = period.attendanceRecords || [];
      if (attRecords.length === 0) {
        ensureSpace(doc, 20);
        doc.save().fillColor(LGREY).font('Helvetica').fontSize(9)
           .text('No attendance records found for this probation period.', MARGIN, doc.y).restore();
        doc.moveDown(0.6);
      } else {
        // Tally each status
        const tally = {};
        attRecords.forEach(({ status }) => { tally[status] = (tally[status] || 0) + 1; });
        const total = attRecords.length;

        const ATT_ROWS = [
          { key: 'PRESENT',         label: 'Present',          colour: GREEN   },
          { key: 'ABSENT',          label: 'Absent',           colour: RED_C   },
          { key: 'LATE',            label: 'Late',             colour: AMBER   },
          { key: 'HALF_DAY',        label: 'Half Day',         colour: AMBER   },
          { key: 'SICK_LEAVE',      label: 'Sick Leave',       colour: '#3b82f6' },
          { key: 'ANNUAL_LEAVE',    label: 'Annual Leave',     colour: '#3b82f6' },
          { key: 'VACATION_LEAVE',  label: 'Vacation Leave',   colour: '#3b82f6' },
          { key: 'MATERNITY_LEAVE', label: 'Maternity Leave',  colour: '#8b5cf6' },
          { key: 'PATERNITY_LEAVE', label: 'Paternity Leave',  colour: '#8b5cf6' },
          { key: 'SPECIAL_LEAVE',   label: 'Special Leave',    colour: '#8b5cf6' },
          { key: 'PUBLIC_HOLIDAY',  label: 'Public Holiday',   colour: GREY    },
        ].filter(({ key }) => tally[key] > 0);

        ensureSpace(doc, ATT_ROWS.length * 14 + 24);
        const attY0 = doc.y;

        // Header
        doc.rect(MARGIN, attY0, cW, 13).fill(DARK);
        doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(7)
           .text('STATUS', MARGIN + 6, attY0 + 4, { width: 160 }).restore();
        doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(7)
           .text('COUNT', MARGIN + 180, attY0 + 4, { width: 60, align: 'center' }).restore();
        doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(7)
           .text('% OF TOTAL', MARGIN + 260, attY0 + 4, { width: 80, align: 'center' }).restore();
        doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(7)
           .text('BAR', MARGIN + 360, attY0 + 4, { width: cW - 360 - 6 }).restore();

        let attRowY = attY0 + 13;
        ATT_ROWS.forEach(({ key, label, colour }, idx) => {
          if (idx % 2 === 1) doc.rect(MARGIN, attRowY, cW, 13).fill('#f8fafc');
          const count = tally[key] || 0;
          const pct   = total > 0 ? (count / total) : 0;
          doc.save().fillColor(DARK).font('Helvetica').fontSize(7.5)
             .text(label, MARGIN + 6, attRowY + 3, { width: 160 }).restore();
          doc.save().fillColor(DARK).font('Helvetica-Bold').fontSize(7.5)
             .text(String(count), MARGIN + 180, attRowY + 3, { width: 60, align: 'center' }).restore();
          doc.save().fillColor(GREY).font('Helvetica').fontSize(7.5)
             .text(`${(pct * 100).toFixed(1)}%`, MARGIN + 260, attRowY + 3, { width: 80, align: 'center' }).restore();
          progressBar(doc, MARGIN + 360, attRowY + 5, cW - 366, pct, colour);
          attRowY += 13;
        });

        // Total row
        doc.rect(MARGIN, attRowY, cW, 13).fill(NAVY);
        doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(7.5)
           .text('TOTAL RECORDS', MARGIN + 6, attRowY + 3, { width: 160 }).restore();
        doc.save().fillColor(WHITE).font('Helvetica-Bold').fontSize(7.5)
           .text(String(total), MARGIN + 180, attRowY + 3, { width: 60, align: 'center' }).restore();
        doc.y = attRowY + 17;
      }
    }

    // =================================================================
    // SECTION 7 — FINAL RECOMMENDATION
    // =================================================================
    sectionHeader(doc, '7. Final Recommendation');
    ensureSpace(doc, 60);

    const recType   = finalRec?.recommendation_type ?? null;
    const bgColour  = recBgColour(recType);
    const bdColour  = recBorderColour(recType);
    const txtColour = recColour(recType);
    const recBoxY   = doc.y;

    doc.rect(MARGIN, recBoxY, cW, 56)
       .fillAndStroke(bgColour, bdColour);

    // Recommendation label
    doc.save().fillColor(txtColour).font('Helvetica-Bold').fontSize(15)
       .text(recLabel(recType), MARGIN, recBoxY + 10, { width: cW, align: 'center' }).restore();

    // Cumulative score line
    const scoreText = `Cumulative Weighted Score: ${fmtScore(cumulativeScore)} / 100`;
    doc.save().fillColor(DARK).font('Helvetica').fontSize(8.5)
       .text(scoreText, MARGIN, recBoxY + 26, { width: cW, align: 'center' }).restore();

    // Rationale (if present)
    if (finalRec?.rationale) {
      doc.save().fillColor(GREY).font('Helvetica').fontSize(7.5)
         .text(finalRec.rationale, MARGIN + 16, recBoxY + 40, { width: cW - 32, align: 'center', ellipsis: true }).restore();
    } else if (!finalRec) {
      doc.save().fillColor(LGREY).font('Helvetica').fontSize(7.5)
         .text('Recommendation pending — all checkpoints must be completed.', MARGIN, recBoxY + 40, { width: cW, align: 'center' }).restore();
    }

    doc.y = recBoxY + 64;

    // =================================================================
    // RECOMMENDATION THRESHOLD LEGEND (Section 7 continued)
    // =================================================================
    {
      const THRESHOLDS = [
        { label: '>= 75%   Confirm Employment', type: 'CONFIRM' },
        { label: '50 – 74%   Extend Probation', type: 'EXTEND'  },
        { label: '< 50%   Recommend Dismissal',      type: 'DISMISS' },
      ];
      const btnW = (cW - 12) / 3;
      let   bx   = MARGIN;
      const btnY = doc.y;
      THRESHOLDS.forEach(({ label, type }) => {
        const isActive = recType === type;
        const bg  = isActive ? recBgColour(type)    : '#f8fafc';
        const txt = isActive ? recColour(type)       : LGREY;
        const bd  = isActive ? recBorderColour(type) : BORDER;
        doc.rect(bx, btnY, btnW, 18).fillAndStroke(bg, bd);
        doc.save()
           .fillColor(txt)
           .font(isActive ? 'Helvetica-Bold' : 'Helvetica')
           .fontSize(7.5)
           .text(label, bx + 4, btnY + 5, { width: btnW - 8, align: 'center' })
           .restore();
        bx += btnW + 6;
      });
      doc.y = btnY + 22;
    }

    // =================================================================
    // SECTION 8 — AUTHORISATION & SIGNATURES
    // =================================================================
    {
      const SIG_GAP = 10;
      const sigW    = (cW - SIG_GAP * 3) / 4;   // 4 blocks now
      const PAD     = 8;

      const hrAdminName    = role === 'HR_ADMIN' ? `${first_name} ${last_name}` : 'HR Administrator';
      const directorName   = directorUser
        ? `${directorUser.first_name} ${directorUser.last_name}`
        : 'Director';
      const directorDate   = finalRec?.director_decision_at
        ? fmtDate(finalRec.director_decision_at)
        : fmtDate(new Date());

      const sigBlocks = [
        { name: managerName,   sigRole: 'Line Manager',             date: fmtDate(new Date()), pending: false, approved: true  },
        { name: hrAdminName,   sigRole: 'HR Administrator',         date: fmtDate(new Date()), pending: false, approved: true  },
        { name: directorName,  sigRole: 'Director (Final Approval)', date: directorDate,        pending: false, approved: true  },
        { name: employeeName,  sigRole: 'Employee Acknowledgement',  date: 'Date: Pending',     pending: true,  approved: false },
      ];

      // Measure each card's wrapped text so the card height follows the longest
      // name/role/date instead of a fixed 70 pt. Fonts must match those drawn below.
      const measure = (txt, font, size) => {
        doc.save();
        const h = doc.font(font).fontSize(size).heightOfString(txt, { width: sigW - 2 * PAD });
        doc.restore();
        return h;
      };
      const layouts = sigBlocks.map((b) => {
        const nameH = measure(b.name,    'Helvetica-Bold', 7.5);
        const roleH = measure(b.sigRole, 'Helvetica',      6.5);
        const dateH = measure(b.date,    b.pending ? 'Helvetica-Bold' : 'Helvetica', 6.5);
        return { nameH, roleH, dateH };
      });
      const sigH = Math.max(70, ...layouts.map((l) => 34 + l.nameH + 2 + l.roleH + 2 + l.dateH + PAD));

      // Keep the heading and the cards together: reserve heading + cards (+ gap)
      // before drawing the heading, so a page break happens before the heading
      // rather than between the heading and the cards. The reserve is measured
      // against the same bottom limit used by every other section, which stays
      // clear of the page-number footer.
      ensureSpace(doc, 38 + sigH + 8);
      sectionHeader(doc, '8. Authorisation & Signatures');
      const sigY = doc.y;

      sigBlocks.forEach(({ name, sigRole, date, pending, approved }, i) => {
        const sx = MARGIN + i * (sigW + SIG_GAP);

        // Box — green tint for approved, amber tint for pending
        const boxBg = approved ? '#f0fdf4' : '#fffbeb';
        const boxBd = approved ? '#86efac' : '#fcd34d';
        doc.rect(sx, sigY, sigW, sigH).fillAndStroke(boxBg, boxBd);

        // Approved badge (top-right corner)
        if (approved) {
          doc.rect(sx + sigW - 46, sigY + 4, 42, 10).fill('#dcfce7');
          doc.save().fillColor(GREEN).font('Helvetica-Bold').fontSize(5.5)
             .text('✓ APPROVED', sx + sigW - 46, sigY + 6, { width: 42, align: 'center' }).restore();
        }

        // Signature line
        doc.moveTo(sx + 8, sigY + 30)
           .lineTo(sx + sigW - 8, sigY + 30)
           .lineWidth(0.5).strokeColor('#cbd5e1').stroke();

        // Name (wraps), then role, then date, stacked using the measured heights
        const L = layouts[i];
        const nameY = sigY + 34;
        const roleY = nameY + L.nameH + 2;
        const dateY = roleY + L.roleH + 2;
        doc.save().fillColor(DARK).font('Helvetica-Bold').fontSize(7.5)
           .text(name, sx + 8, nameY, { width: sigW - 16 }).restore();

        // Role label
        doc.save().fillColor(GREY).font('Helvetica').fontSize(6.5)
           .text(sigRole, sx + 8, roleY, { width: sigW - 16 }).restore();

        // Date
        doc.save()
           .fillColor(pending ? AMBER : LGREY)
           .font(pending ? 'Helvetica-Bold' : 'Helvetica')
           .fontSize(6.5)
           .text(date, sx + 8, dateY, { width: sigW - 16 })
           .restore();
      });

      doc.y = sigY + sigH + 8;
    }

    // =================================================================
    // FOOTER — page numbers on all pages
    // =================================================================
    const totalPages = doc.bufferedPageRange ? doc.bufferedPageRange().count : 1;
    const range = doc.bufferedPageRange ? doc.bufferedPageRange() : { start: 0, count: 1 };
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const pg = doc.page;
      // Footer must be placed inside the usable area (maxY = page.height - MARGIN).
      // Writing past maxY causes PDFKit to auto-add a new blank page for the text.
      const footerY = pg.height - MARGIN - 20; // guaranteed below maxY (A4 maxY=801.89; footerY+lineHeight~790)
      doc.save()
         .fillColor(LGREY)
         .font('Helvetica')
         .fontSize(7)
         .text(
           `HR Onboard — Employee Onboarding & Probation Evaluation System  ·  Report generated ${fmtDate(new Date())}  ·  Confidential  ·  Page ${i - range.start + 1} of ${range.count}`,
           MARGIN,
           footerY,
           { width: pg.width - MARGIN * 2, align: 'center', lineBreak: false }
         )
         .restore();
      doc.y = MARGIN; // reset cursor so no overflow is triggered after footer stamp
    }

    // ── Finalise and stream PDF ───────────────────────────────────────────────────────────
    doc.end();
    doc.on('end', async () => {
      // Audit log: FR-18, NFR-08
      await createAuditLog({
        userId:      user_id,
        actionType:  'REPORT_GENERATED',
        description: `PDF probation report generated and delivered to the requesting HR administrator for period_id ${periodId} (${employeeName}) by ${first_name} ${last_name} [${role}]. Size: ${byteCount} bytes. (Preview and local save use the same response; the server does not record a separate download event.)`,
        ipAddress:   getIp(req),
      }).catch(() => {});

      // Record in GeneratedReport table (FR-16)
      GeneratedReport.create({
        period_id:     Number.parseInt(periodId, 10),
        generated_by:  user_id,
        generated_at:  new Date(),
      }).catch(() => {});
    });

  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ message: 'Failed to generate PDF report.', error: err.message });
    }
  }
};

// =============================================================================
// collectNotesForPDF
// Pure helper: collect performance notes from a set of completed checkpoints,
// applying three isolation layers before they enter the PDF.
//
//   completedCps    — EvaluationCheckpoint instances (each with .performanceNotes)
//   empProfileId    — numeric profile_id of the employee whose PDF is being built
//   cycleDecisionAt — Date|null: Director approval timestamp for cycle boundary
//
// Exported for unit testing (FR-12, FR-16, NFR-02, NFR-03, A01-PDF).
// =============================================================================
function collectNotesForPDF(completedCps, empProfileId, cycleDecisionAt) {
  return completedCps.flatMap((cp) =>
    (cp.performanceNotes || [])
      // Layer 2 — time boundary (G42-CYCLE-ISO)
      .filter((n) => !cycleDecisionAt || new Date(n.created_at) <= cycleDecisionAt)
      // Layer 3 — ownership guard (A01-PDF)
      .filter((n) => Number(n.profile_id) === Number(empProfileId))
      .map((n) => ({ ...n.toJSON ? n.toJSON() : n, _cpLabel: cp.checkpoint_label }))
  );
}

module.exports = { generateReport, collectNotesForPDF };
