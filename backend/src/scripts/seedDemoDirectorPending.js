// =============================================================================
// src/scripts/seedDemoDirectorPending.js
//
// ADDITIVE, repeat-safe demonstration seed: exactly six fictional employees (stable @example.test emails) whose
// probation recommendations are waiting at the Director-pending stage
// (2 CONFIRM, 2 EXTEND, 2 DISMISS).
//
//   node src/scripts/seedDemoDirectorPending.js --confirm-db=<database name>
//
// Safety:
//   * Never truncates, deletes or updates any existing row. Inserts only.
//   * Repeat-safe: an employee whose demonstration email already exists is skipped
//     entirely, so an already-approved recommendation is never reset.
//   * One transaction: any error rolls everything back; nothing is retried.
//   * Does not load the mailer or notification service: no email or SMS is sent.
//   * The target database is chosen by DB_NAME (environment, then .env). The script
//     refuses to run unless --confirm-db equals the database it would write to.
//   * Scores, weighted contributions, cumulative score and the recommendation type
//     come from the production helpers (utils/scoringHelpers) using the live,
//     active criteria and their current weights (frozen into each score row).
//
// FR-10..FR-15, FR-04 | Objectives 1-3
// =============================================================================
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });

const bcrypt = require('bcrypt');
const sequelize = require('../config/database');
const {
  User, Department, EmployeeProfile, EvaluationCriterion, ProbationPeriod, EvaluationCheckpoint,
  ManagerEvaluation, EvaluationScore, SelfAssessment, SelfAssessmentScore, FinalRecommendation, Contract,
} = require('../models');
const { calcContribution, deriveRecommendation } = require('../utils/scoringHelpers');
const { addCalendarMonths } = require('../utils/probationOptions');
const { buildCheckpointPlan } = require('../utils/checkpointPlan');
const workSchedulePolicy = require('../config/workSchedulePolicy');

const DAY = 86_400_000;
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * DAY);

// Raw 1-5 scores per checkpoint (30/60/90 days) in criterion order. The recommendation type is
// derived from them, then checked against the intended type; a mismatch aborts the run.
const DEMO = [
  { key: 'C1', email: 'demo.confirm.one@example.test',   first: 'Adam',  last: 'Joomun',      gender: 'Female', dept: 'Information Technology', title: 'Junior Software Engineer', salary: 36000, hours: 40, sched: 'Full-Time', empType: 'Permanent',
    contract: { type: 'PROBATIONARY', ref: 'DEMO/2026/C1' }, want: 'CONFIRM', scores: [[5,5,4,4,5],[4,5,4,5,5],[5,5,5,4,5]] },
  { key: 'C2', email: 'demo.confirm.two@example.test',   first: 'Priya',  last: 'Seebun',      gender: 'Male',   dept: 'Finance',                title: 'Receptionist',             salary: 26000, hours: 30, sched: 'Part-Time', empType: 'Fixed-Term / Contract',
    contract: { type: 'FIXED_TERM', ref: 'DEMO/2026/C2', endMonthsAhead: 18 }, want: 'CONFIRM', scores: [[4,4,4,4,4],[4,4,4,4,4],[4,4,4,4,4]] },
  { key: 'E1', email: 'demo.extend.one@example.test',    first: 'Lucas',  last: 'Morel',       gender: 'Female', dept: 'Operations',             title: 'Receptionist',             salary: 25000, hours: 40, sched: 'Full-Time', empType: 'Permanent',
    contract: { type: 'PROBATIONARY', ref: 'DEMO/2026/E1' }, want: 'EXTEND', scores: [[3,3,3,3,3],[3,3,3,3,3],[3,3,3,3,3]] },
  { key: 'E2', email: 'demo.extend.two@example.test',    first: 'Aisha',  last: 'Dookhee',     gender: 'Male',   dept: 'Marketing',              title: 'Call Centre Agent',        salary: 24500, hours: 40, sched: 'Full-Time', empType: 'Permanent',
    contract: { type: 'PROBATIONARY', ref: 'DEMO/2026/E2' }, want: 'EXTEND', scores: [[3,4,3,3,4],[3,3,3,3,3],[4,3,3,3,3]] },
  { key: 'D1', email: 'demo.dismiss.one@example.test',   first: 'Kevin',  last: 'Chetty',      gender: 'Male',   dept: 'Information Technology', title: 'Junior Software Engineer', salary: 34000, hours: 40, sched: 'Full-Time', empType: 'Permanent',
    contract: { type: 'PROBATIONARY', ref: 'DEMO/2026/D1' }, want: 'DISMISS', scores: [[2,2,2,2,2],[2,2,2,2,2],[2,2,2,2,2]] },
  { key: 'D2', email: 'demo.dismiss.two@example.test',   first: 'Sarah',  last: 'Hossen',      gender: 'Female', dept: 'Finance',                title: 'Receptionist',             salary: 25500, hours: 40, sched: 'Full-Time', empType: 'Permanent',
    contract: { type: 'PROBATIONARY', ref: 'DEMO/2026/D2' }, want: 'DISMISS', scores: [[1,2,2,2,1],[2,2,2,1,2],[2,1,2,2,2]] },
];

const JUSTIFICATION = {
  CONFIRM: 'Synthetic demonstration record. Performance met or exceeded expectations at all three checkpoints; confirmation is recommended.',
  EXTEND: 'Synthetic demonstration record. Performance was acceptable but below the confirmation level; an extension is recommended.',
  DISMISS: 'Synthetic demonstration record. Performance was below the required level at all three checkpoints.',
};

function arg(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
}

async function main() {
  const dbName = sequelize.config.database;
  if (arg('confirm-db') !== dbName) {
    throw new Error(`Refusing to run: pass --confirm-db=${dbName} to confirm the target database.`);
  }
  console.log(`Target database: ${dbName}`);
  await sequelize.authenticate();

  const hr = await User.findOne({ where: { role: 'HR_ADMIN', is_active: true }, order: [['user_id', 'ASC']] });
  if (!hr) throw new Error('No active HR_ADMIN user exists.');
  const criteria = await EvaluationCriterion.findAll({ where: { is_active: true }, order: [['criterion_id', 'ASC']] });
  const totalWeight = criteria.reduce((s, c) => s + Number(c.weight_percent), 0);
  if (criteria.length !== 5 || Math.abs(totalWeight - 100) > 0.01) {
    throw new Error(`Expected five active criteria totalling 100%; found ${criteria.length} totalling ${totalWeight}.`);
  }
  const passwordHash = await bcrypt.hash('Password123!', 12);

  const t = await sequelize.transaction();
  const report = { created: [], skipped: [] };
  try {
    for (const d of DEMO) {
      if (await User.findOne({ where: { email: d.email }, transaction: t })) { report.skipped.push(d.email); continue; }

      const dept = await Department.findOne({ where: { name: d.dept }, transaction: t });
      if (!dept || !dept.manager_id) throw new Error(`Department "${d.dept}" or its manager was not found.`);
      const manager = await User.findOne({ where: { user_id: dept.manager_id, role: 'LINE_MANAGER', is_active: true }, transaction: t });
      if (!manager) throw new Error(`Department "${d.dept}" has no active line manager.`);
      if (!workSchedulePolicy.isSupportedHours(d.hours)) throw new Error(`${d.hours} hours is not a company schedule option.`);

      // Timeline: a 3-month probation that ended recently; 30/60/90-day checkpoints all completed.
      const start = iso(daysAgo(100));
      const end = addCalendarMonths(start, 3);

      // Production scoring: per-checkpoint weighted score, cumulative = mean, type from deriveRecommendation.
      const weighted = d.scores.map((raws) => Number.parseFloat(
        raws.reduce((s, raw, i) => s + calcContribution(raw, criteria[i].weight_percent), 0).toFixed(2)));
      const cumulative = Number.parseFloat((weighted.reduce((a, b) => a + b, 0) / weighted.length).toFixed(2));
      const type = deriveRecommendation(cumulative);
      if (type !== d.want) throw new Error(`${d.key}: scores give ${type} (${cumulative}), expected ${d.want}.`);

      const user = await User.create({ email: d.email, password_hash: passwordHash, role: 'NEW_EMPLOYEE',
        first_name: d.first, last_name: d.last, is_active: true }, { transaction: t });
      const profile = await EmployeeProfile.create({
        user_id: user.user_id, department_id: dept.department_id, manager_id: manager.user_id, job_title: d.title,
        gender: d.gender, start_date: start, probation_end_date: end, employment_status: 'PROBATION', evaluation_status: 'PROBATION',
        employment_type: d.empType, work_schedule_type: d.sched, weekly_working_hours: d.hours, work_location: 'Head Office - Port Louis',
        salary_monthly: d.salary, onboarding_status: 'COMPLETED', country: 'Mauritius',
        phone: '+230 5000 0000', nationality: 'Mauritian',
      }, { transaction: t });
      const period = await ProbationPeriod.create({ profile_id: profile.profile_id, start_date: start, end_date: end, status: 'ACTIVE',
        final_recommendation: type, cumulative_score: cumulative, notes: undefined }, { transaction: t });

      const signedDay = iso(daysAgo(105));
      await Contract.create({
        profile_id: profile.profile_id, contract_reference: d.contract.ref, contract_type: d.contract.type, probation_duration_months: 3,
        probation_clause_included: true, basic_salary_mur: d.salary, notice_period_days: 14,
        signed_at: signedDay, signed_at_ts: new Date(`${signedDay}T08:00:00Z`), signature_string: `${d.first} ${d.last}`,
        contract_end_date: d.contract.endMonthsAhead ? addCalendarMonths(iso(new Date()), d.contract.endMonthsAhead) : null,
      }, { transaction: t });

      const plan = buildCheckpointPlan(start, 3);   // production calendar-month schedule and labels
      for (let k = 0; k < plan.length; k += 1) {
        const completedAt = new Date(`${plan[k].due_date}T12:00:00Z`);
        const cp = await EvaluationCheckpoint.create({ period_id: period.period_id, ...plan[k],
          status: 'COMPLETED', completed_at: completedAt }, { transaction: t });
        const ev = await ManagerEvaluation.create({ checkpoint_id: cp.checkpoint_id, evaluated_by: manager.user_id,
          attendance_days_present: 20, attendance_days_absent: 0, late_arrivals: 0, weighted_score: weighted[k], submitted_at: completedAt }, { transaction: t });
        await EvaluationScore.bulkCreate(d.scores[k].map((raw, i) => ({
          eval_id: ev.eval_id, criterion_id: criteria[i].criterion_id, raw_score: raw,
          weight_percent_at_scoring: criteria[i].weight_percent, name_at_scoring: criteria[i].name,
          weighted_contribution: calcContribution(raw, criteria[i].weight_percent),
        })), { transaction: t });
        // Employee self-assessment (production rule: one per checkpoint, same weights, own score)
        const selfRaw = d.scores[k].map((r) => Math.min(5, r + (k % 2)));
        const selfScore = Number.parseFloat(selfRaw.reduce((s, raw, i) => s + calcContribution(raw, criteria[i].weight_percent), 0).toFixed(2));
        const sa = await SelfAssessment.create({ checkpoint_id: cp.checkpoint_id, employee_profile_id: profile.profile_id,
          self_reflection_notes: 'Synthetic demonstration self-assessment.', self_score: selfScore, submitted_at: completedAt }, { transaction: t });
        await SelfAssessmentScore.bulkCreate(selfRaw.map((raw, i) => ({
          assessment_id: sa.assessment_id, criterion_id: criteria[i].criterion_id, raw_score: raw,
          weight_percent_at_scoring: criteria[i].weight_percent, name_at_scoring: criteria[i].name,
          weighted_contribution: calcContribution(raw, criteria[i].weight_percent),
        })), { transaction: t });
      }

      const now = new Date();
      await FinalRecommendation.create({
        period_id: period.period_id, cycle_number: 1, recommendation_type: type, cumulative_score: cumulative,
        approval_status: 'PENDING_DIRECTOR', rejection_count: 0, revision_count: 0,
        submitted_by: manager.user_id, generated_by: manager.user_id, justification: JUSTIFICATION[type], generated_at: now,
        endorsed_by: hr.user_id, endorsed_at: now, hr_endorsement_notes: 'Synthetic demonstration endorsement.', submitted_to_director_at: now,
      }, { transaction: t });

      report.created.push({ email: d.email, type, cumulative, profile_id: profile.profile_id, period_id: period.period_id });
    }
    await t.commit();
  } catch (e) {
    await t.rollback();
    throw e;
  }
  console.log(JSON.stringify(report, null, 2));
  await sequelize.close();
}

main().catch(async (e) => {
  console.error('SEED FAILED (transaction rolled back, nothing retried):', e.message);
  try { await sequelize.close(); } catch (_) { /* ignore */ }
  process.exit(1);
});
