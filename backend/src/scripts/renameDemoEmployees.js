// =============================================================================
// src/scripts/renameDemoEmployees.js
//
// One-off, transactional display-name correction for the six fictional demonstration employees created
// by seedDemoDirectorPending.js. It updates ONLY users.first_name and users.last_name for the six
// accounts identified by their stable @example.test e-mail addresses. No row is inserted or deleted and
// no profile, contract, checkpoint, score, recommendation or credential is touched.
//
//   node src/scripts/renameDemoEmployees.js --confirm-db=<database> [--log=<file.json>]
//
// Preconditions, checked for every target BEFORE any write; any mismatch aborts the whole run:
//   * exactly one user exists per e-mail (missing or ambiguous aborts);
//   * the user's recommendation exists, has the expected type (CONFIRM/EXTEND/DISMISS) and is still
//     PENDING_DIRECTOR with no director decision;
//   * the current name is either the original ("Demo ...") or already the target name (then skipped).
// Recommendations are read FOR UPDATE and held until commit. One transaction; on any error it is rolled
// back, the failing step is printed and nothing is retried.
// =============================================================================
const fs = require('fs');

const TARGETS = [
  { email: 'demo.confirm.one@example.test', from: ['Demo', 'ConfirmOne'], to: ['Adam', 'Joomun'],     rec: 'CONFIRM' },
  { email: 'demo.confirm.two@example.test', from: ['Demo', 'ConfirmTwo'], to: ['Priya', 'Seebun'],    rec: 'CONFIRM' },
  { email: 'demo.extend.one@example.test',  from: ['Demo', 'ExtendOne'],  to: ['Lucas', 'Morel'],     rec: 'EXTEND' },
  { email: 'demo.extend.two@example.test',  from: ['Demo', 'ExtendTwo'],  to: ['Aisha', 'Dookhee'],   rec: 'EXTEND' },
  { email: 'demo.dismiss.one@example.test', from: ['Demo', 'DismissOne'], to: ['Kevin', 'Chetty'],    rec: 'DISMISS' },
  { email: 'demo.dismiss.two@example.test', from: ['Demo', 'DismissTwo'], to: ['Sarah', 'Hossen'],    rec: 'DISMISS' },
];

/** Core. `sequelize` and `models` are injected for testing. Resolves with a before/after log; rejects with `.log`. */
async function renameDemoEmployees({ sequelize, models, targets = TARGETS }) {
  const { User, EmployeeProfile, ProbationPeriod, FinalRecommendation } = models;
  const log = { database: sequelize.config?.database ?? null, ran_at: new Date().toISOString(), targets: [] };
  const t = await sequelize.transaction();
  let step = 'start';
  try {
    const plan = [];
    for (const tg of targets) {
      step = `${tg.email}: identify`;
      const users = await User.findAll({ where: { email: tg.email }, transaction: t });
      if (users.length === 0) throw new Error(`${tg.email}: user not found`);
      if (users.length > 1) throw new Error(`${tg.email}: ambiguous, ${users.length} users share this e-mail`);
      const user = users[0];
      const profile = await EmployeeProfile.findOne({ where: { user_id: user.user_id }, transaction: t });
      const period = profile && await ProbationPeriod.findOne({ where: { profile_id: profile.profile_id }, transaction: t });
      if (!profile || !period) throw new Error(`${tg.email}: profile or probation period not found`);
      step = `${tg.email}: lock recommendation`;
      const rec = await FinalRecommendation.findOne({ where: { period_id: period.period_id }, transaction: t, lock: t.LOCK.UPDATE });
      if (!rec) throw new Error(`${tg.email}: recommendation not found`);
      if (rec.recommendation_type !== tg.rec) throw new Error(`${tg.email}: recommendation is ${rec.recommendation_type}, expected ${tg.rec}`);
      if (rec.approval_status !== 'PENDING_DIRECTOR' || rec.director_id || rec.director_decision_at) {
        throw new Error(`${tg.email}: recommendation is not Director-pending (status ${rec.approval_status}); aborting without changes`);
      }
      const cur = [user.first_name, user.last_name];
      const isOld = cur[0] === tg.from[0] && cur[1] === tg.from[1];
      const isNew = cur[0] === tg.to[0] && cur[1] === tg.to[1];
      if (!isOld && !isNew) throw new Error(`${tg.email}: unexpected current name "${cur.join(' ')}"; aborting without changes`);
      plan.push({ tg, user, profile, rec, isNew, cur });
    }

    for (const p of plan) {
      step = `${p.tg.email}: update`;
      const entry = { user_id: p.user.user_id, profile_id: p.profile.profile_id, rec_id: p.rec.rec_id, email: p.tg.email,
        recommendation_type: p.rec.recommendation_type, approval_status: p.rec.approval_status,
        before: p.cur.join(' '), after: p.tg.to.join(' ') };
      if (p.isNew) entry.result = 'already renamed; skipped';
      else {
        await p.user.update({ first_name: p.tg.to[0], last_name: p.tg.to[1] }, { transaction: t, fields: ['first_name', 'last_name'] });
        entry.result = 'renamed';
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
    const log = await renameDemoEmployees({ sequelize, models });
    const text = JSON.stringify(log, null, 2);
    if (arg('log')) fs.writeFileSync(arg('log'), text);
    console.log(text);
    await sequelize.close();
  } catch (e) {
    console.error(`RENAME FAILED at "${e.step}" (transaction rolled back, nothing retried): ${e.message}`);
    if (arg('log') && e.log) fs.writeFileSync(arg('log'), JSON.stringify(e.log, null, 2));
    await sequelize.close();
    process.exit(1);
  }
}

if (require.main === module) main().catch((e) => { console.error('UNEXPECTED:', e.message); process.exit(1); });

module.exports = { renameDemoEmployees, TARGETS };
