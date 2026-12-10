// =============================================================================
// src/scripts/correctDemoCheckpoints.js
//
// One-off, transactional correction for the six synthetic demonstration employees created by
// seedDemoDirectorPending.js before it used the production checkpoint schedule. It changes only
// checkpoint label / due date / completed_at (and the matching manager-evaluation and
// self-assessment submitted_at so the chronology stays consistent) for those six identified
// employees. Scores, weight snapshots, recommendations, contracts and every other record are left alone.
//
//   node src/scripts/correctDemoCheckpoints.js --confirm-db=<database> [--log=<file.json>]
//
// Preconditions, checked per target BEFORE any write; any mismatch aborts the whole run:
//   * the target user exists with an @example.test address from the fixed list of six;
//   * its recommendation is still PENDING_DIRECTOR with no director decision;
//   * no confirmation letter exists for it;
//   * its checkpoints are exactly the six-employee seed's original three COMPLETED rows
//     ("30/60/90-Day Review") or already match the production plan (then that target is skipped).
// The recommendation row is read FOR UPDATE and the lock is held through validation and repair, the
// same discipline as the Director approval workflow, so an approval cannot slip in between the check
// and the writes. One transaction; on any error it is rolled back, the failing step is printed,
// nothing is retried.
// =============================================================================
const fs = require('fs');
const { buildCheckpointPlan } = require('../utils/checkpointPlan');

const EMAILS = [
  'demo.confirm.one@example.test', 'demo.confirm.two@example.test',
  'demo.extend.one@example.test', 'demo.extend.two@example.test',
  'demo.dismiss.one@example.test', 'demo.dismiss.two@example.test',
];
const OLD_LABELS = ['30-Day Review', '60-Day Review', '90-Day Review'];
const day = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/**
 * Core repair. `sequelize` and `models` are injected so a test can drive it with controlled interleaving.
 * Resolves with the before/after log; on any problem rolls back, then rejects with an Error carrying `.log`.
 */
async function repairDemoCheckpoints({ sequelize, models, emails = EMAILS }) {
  const { User, EmployeeProfile, ProbationPeriod, EvaluationCheckpoint, ManagerEvaluation, SelfAssessment, FinalRecommendation } = models;
  const log = { database: sequelize.config?.database ?? null, ran_at: new Date().toISOString(), targets: [] };
  const t = await sequelize.transaction();
  let step = 'start';
  try {
    for (const email of emails) {
      step = `${email}: load`;
      const user = await User.findOne({ where: { email }, transaction: t });
      if (!user) throw new Error(`${email}: user not found`);
      const profile = await EmployeeProfile.findOne({ where: { user_id: user.user_id }, transaction: t });
      const period = profile && await ProbationPeriod.findOne({ where: { profile_id: profile.profile_id }, transaction: t });
      if (!profile || !period) throw new Error(`${email}: profile or probation period not found`);

      // Row lock held until commit/rollback: a Director approval must wait for this repair, or have
      // already committed (then the check below aborts).
      step = `${email}: lock recommendation`;
      const rec = await FinalRecommendation.findOne({ where: { period_id: period.period_id }, transaction: t, lock: t.LOCK.UPDATE });
      if (!rec) throw new Error(`${email}: recommendation not found`);
      if (rec.approval_status !== 'PENDING_DIRECTOR' || rec.director_id || rec.director_decision_at) {
        throw new Error(`${email}: recommendation is not Director-pending (status ${rec.approval_status}); aborting without changes`);
      }
      const [{ n }] = await sequelize.query('SELECT COUNT(*) AS n FROM confirmation_letters WHERE rec_id = ?',
        { replacements: [rec.rec_id], type: sequelize.QueryTypes.SELECT, transaction: t });
      if (Number(n) !== 0) throw new Error(`${email}: a confirmation letter already exists; aborting without changes`);

      const cps = await EvaluationCheckpoint.findAll({ where: { period_id: period.period_id }, order: [['day_number', 'ASC']], transaction: t });
      const plan = buildCheckpointPlan(day(profile.start_date), 3);
      if (cps.length !== 3) throw new Error(`${email}: expected 3 checkpoints, found ${cps.length}`);
      const already = cps.every((c, i) => c.checkpoint_label === plan[i].checkpoint_label && day(c.due_date) === plan[i].due_date);
      if (already) { log.targets.push({ email, result: 'already matches production plan; skipped' }); continue; }
      if (!cps.every((c, i) => c.checkpoint_label === OLD_LABELS[i] && c.status === 'COMPLETED')) {
        throw new Error(`${email}: checkpoints are not the original seeded rows; aborting without changes`);
      }

      const entry = { email, profile_id: profile.profile_id, period_id: period.period_id, rec_id: rec.rec_id, checkpoints: [] };
      for (let i = 0; i < 3; i += 1) {
        const c = cps[i];
        step = `${email}: checkpoint ${c.checkpoint_id}`;
        const completedAt = new Date(`${plan[i].due_date}T12:00:00Z`);
        const me = await ManagerEvaluation.findOne({ where: { checkpoint_id: c.checkpoint_id }, transaction: t });
        const sa = await SelfAssessment.findOne({ where: { checkpoint_id: c.checkpoint_id }, transaction: t });
        const before = { label: c.checkpoint_label, day_number: c.day_number, due_date: day(c.due_date), completed_at: c.completed_at,
          manager_submitted_at: me?.submitted_at ?? null, self_submitted_at: sa?.submitted_at ?? null };
        await c.update({ checkpoint_label: plan[i].checkpoint_label, day_number: plan[i].day_number, due_date: plan[i].due_date, completed_at: completedAt }, { transaction: t });
        if (me) await me.update({ submitted_at: completedAt }, { transaction: t });
        if (sa) await sa.update({ submitted_at: completedAt }, { transaction: t });
        entry.checkpoints.push({ checkpoint_id: c.checkpoint_id, before,
          after: { label: plan[i].checkpoint_label, day_number: plan[i].day_number, due_date: plan[i].due_date, completed_at: completedAt,
            manager_submitted_at: me ? completedAt : null, self_submitted_at: sa ? completedAt : null } });
      }
      log.targets.push(entry);
    }
    step = 'commit';
    await t.commit();
    return log;
  } catch (e) {
    try { await t.rollback(); } catch (_) { /* already closed */ }
    log.failed = { step, error: e.message };
    e.log = log;
    e.step = step;
    throw e;
  }
}

async function main() {
  require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
  const sequelize = require('../config/database');
  const models = require('../models');
  const arg = (n) => { const h = process.argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null; };
  const dbName = sequelize.config.database;
  if (arg('confirm-db') !== dbName) throw new Error(`Refusing to run: pass --confirm-db=${dbName} to confirm the target database.`);
  console.log(`Target database: ${dbName}`);
  await sequelize.authenticate();
  try {
    const log = await repairDemoCheckpoints({ sequelize, models });
    const text = JSON.stringify(log, null, 2);
    if (arg('log')) fs.writeFileSync(arg('log'), text);
    console.log(text);
    await sequelize.close();
  } catch (e) {
    console.error(`CORRECTION FAILED at "${e.step}" (transaction rolled back, nothing retried): ${e.message}`);
    if (arg('log') && e.log) fs.writeFileSync(arg('log'), JSON.stringify(e.log, null, 2));
    await sequelize.close();
    process.exit(1);
  }
}

if (require.main === module) main().catch((e) => { console.error('UNEXPECTED:', e.message); process.exit(1); });

module.exports = { repairDemoCheckpoints, EMAILS };
