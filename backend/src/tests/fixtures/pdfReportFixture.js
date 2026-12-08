// =============================================================================
// Synthetic fixture for PDF layout tests and sample generation.
// Pure data: no database, no real people. Shapes mirror what the report
// controller loads through Sequelize (ProbationPeriod with its includes).
// =============================================================================

const CRITERIA = [
  { criterion_id: 1, name: 'Job Performance', weight_percent: 40 },
  { criterion_id: 2, name: 'Attendance',      weight_percent: 20 },
  { criterion_id: 3, name: 'Teamwork',        weight_percent: 40 },
];

const wsum = (raws) => CRITERIA.reduce((s, c, i) => s + (raws[i] / 5) * c.weight_percent, 0);

/**
 * @param {object} o
 * @param {Array<{label:string, day:number, raws:number[]}>} o.checkpoints
 * @param {number} [o.notes]            performance notes on the last checkpoint
 * @param {string} [o.noteText]
 * @param {object} [o.names]            first/last for employee, manager, director
 * @param {string} [o.jobTitle]
 */
function buildPeriod({
  checkpoints = [
    { label: 'Month 1 Review', day: 30, raws: [4, 5, 4] },
    { label: 'Month 2 Review', day: 60, raws: [5, 5, 4] },
  ],
  notes = 1,
  noteText = 'Led the release checklist unprompted.',
  names = {},
  jobTitle = 'Software Engineer',
} = {}) {
  const n = {
    employee: ['Ann', 'Lee'], manager: ['Mia', 'Grant'], director: ['Dora', 'Director'], ...names,
  };
  const profileId = 1;
  const cps = checkpoints.map((c, k) => ({
    checkpoint_id: 100 + k, day_number: c.day, checkpoint_label: c.label,
    status: 'COMPLETED', completed_at: `2026-0${Math.min(9, k + 2)}-10T09:00:00Z`,
    managerEvaluation: {
      weighted_score: wsum(c.raws),
      evaluator: { first_name: n.manager[0], last_name: n.manager[1] },
      scores: CRITERIA.map((cr, i) => ({
        raw_score: c.raws[i], criterion_id: cr.criterion_id, criterion: cr,
        weight_percent_at_scoring: cr.weight_percent,
        weighted_contribution: (c.raws[i] / 5) * cr.weight_percent,
      })),
    },
    selfAssessment: {
      scores: CRITERIA.map((cr, i) => ({
        criterion_id: cr.criterion_id, raw_score: Math.min(5, c.raws[i] + 1), criterion: cr,
        weight_percent_at_scoring: cr.weight_percent,
      })),
    },
    performanceNotes: k === checkpoints.length - 1
      ? Array.from({ length: notes }, (_, i) => ({
          profile_id: profileId, note_text: `${noteText} (${i + 1})`, note_category: 'GENERAL',
          created_at: '2026-03-02T09:00:00Z', recorder: { first_name: n.manager[0], last_name: n.manager[1] },
        }))
      : [],
  }));
  const avg = checkpoints.reduce((s, c) => s + wsum(c.raws), 0) / checkpoints.length;
  return {
    period_id: 1, start_date: '2026-01-05', end_date: '2026-07-05', status: 'ACTIVE',
    employeeProfile: {
      profile_id: profileId, job_title: jobTitle,
      user: { first_name: n.employee[0], last_name: n.employee[1], email: 'synthetic@example.test' },
      department: { name: 'Information Technology' },
      manager: { first_name: n.manager[0], last_name: n.manager[1] },
    },
    checkpoints: cps,
    attendanceRecords: [{ status: 'PRESENT' }, { status: 'PRESENT' }, { status: 'LATE' }],
    finalRecommendations: [{
      rec_id: 1, approval_status: 'APPROVED', cycle_number: 1, recommendation_type: 'CONFIRM',
      cumulative_score: avg, director_id: 90,
      director_decision_at: '2026-12-20T09:00:00Z', generated_at: '2026-12-10T09:00:00Z',
      director_reason: 'Approved after review.',
    }],
    _director: { first_name: n.director[0], last_name: n.director[1] },
  };
}

module.exports = { buildPeriod, CRITERIA };
