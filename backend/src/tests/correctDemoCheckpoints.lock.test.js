// =============================================================================
// src/tests/correctDemoCheckpoints.lock.test.js
//
// Controlled-interleaving regression for scripts/correctDemoCheckpoints.js. The Director approval
// workflow reads the recommendation FOR UPDATE; the repair must do the same and hold the lock through
// validation and repair, otherwise an approval can commit between the Director-pending check and the
// writes and the repair would then change already-approved checkpoint history.
//   * approval wins first          -> repair aborts, nothing written;
//   * repair holds the lock first  -> a concurrent approval waits until the repair has committed.
// In-memory world with a real row-lock queue; no database. (Live evidence is on an isolated copy.)
// =============================================================================
const { repairDemoCheckpoints } = require('../scripts/correctDemoCheckpoints');

const EMAIL = 'demo.confirm.one@example.test';
const tick = () => new Promise((r) => setImmediate(r));

function makeWorld(initialStatus = 'PENDING_DIRECTOR') {
  const events = [];
  let held = null;
  const queue = [];
  const acquire = async (owner) => {
    while (held && held !== owner) await new Promise((r) => queue.push(r));
    held = owner;
  };
  const release = (owner) => { if (held === owner) { held = null; const next = queue.shift(); if (next) next(); } };

  const rec = { rec_id: 1, period_id: 11, approval_status: initialStatus, director_id: initialStatus === 'APPROVED' ? 3 : null, director_decision_at: null };
  const mkCp = (id, label, day_number, due_date) => {
    const cp = { checkpoint_id: id, checkpoint_label: label, day_number, due_date, status: 'COMPLETED', completed_at: new Date(`${due_date}T12:00:00Z`) };
    cp.update = async (patch) => { await tick(); events.push(`cp-update:${id}`); Object.assign(cp, patch); };
    return cp;
  };
  const cps = [mkCp(1, '30-Day Review', 30, '2026-10-01'), mkCp(2, '60-Day Review', 60, '2026-10-31'), mkCp(3, '90-Day Review', 90, '2026-11-30')];
  const tx = {
    LOCK: { UPDATE: 'UPDATE' },
    commit: async () => { events.push('repair-commit'); release(tx); },
    rollback: async () => { events.push('repair-rollback'); release(tx); },
  };
  const world = { events, rec, cps, onRecRead: null, approval: null };
  const sequelize = {
    config: { database: 'fake' },
    QueryTypes: { SELECT: 'SELECT' },
    transaction: async () => tx,
    query: async () => { await tick(); return [{ n: 0 }]; },
  };
  const models = {
    User: { findOne: async () => { await tick(); return { user_id: 18 }; } },
    EmployeeProfile: { findOne: async () => { await tick(); return { profile_id: 16, start_date: '2026-09-01' }; } },
    ProbationPeriod: { findOne: async () => { await tick(); return { period_id: 11 }; } },
    FinalRecommendation: {
      findOne: async (opts) => {
        await tick();
        if (opts.lock) await acquire(opts.transaction);          // an unlocked read takes no lock
        events.push(opts.lock ? 'rec-read-locked' : 'rec-read-unlocked');
        const snapshot = { ...rec };
        if (world.onRecRead) world.onRecRead();
        return snapshot;
      },
    },
    EvaluationCheckpoint: { findAll: async () => { await tick(); return cps; } },
    ManagerEvaluation: { findOne: async () => { await tick(); return null; } },
    SelfAssessment: { findOne: async () => { await tick(); return null; } },
  };
  // The Director approval workflow: takes the same row lock, then commits the approval.
  world.approve = async () => {
    const dtx = {};
    await acquire(dtx);
    await tick();
    rec.approval_status = 'APPROVED'; rec.director_id = 3;
    events.push('approve-commit');
    release(dtx);
  };
  return { world, sequelize, models };
}

describe('correctDemoCheckpoints: recommendation row lock', () => {
  test('TC-DCC-LOCK-001 approval wins first: repair aborts without changing any checkpoint', async () => {
    const { world, sequelize, models } = makeWorld('APPROVED');
    await expect(repairDemoCheckpoints({ sequelize, models, emails: [EMAIL] })).rejects.toThrow(/not Director-pending.*aborting without changes/);
    expect(world.events.filter((e) => e.startsWith('cp-update'))).toEqual([]);
    expect(world.events).toContain('repair-rollback');
    expect(world.cps.map((c) => c.checkpoint_label)).toEqual(['30-Day Review', '60-Day Review', '90-Day Review']);
    expect(world.cps.map((c) => c.due_date)).toEqual(['2026-10-01', '2026-10-31', '2026-11-30']);
  });

  test('TC-DCC-LOCK-002 the recommendation is read FOR UPDATE', async () => {
    const { world, sequelize, models } = makeWorld();
    await repairDemoCheckpoints({ sequelize, models, emails: [EMAIL] });
    expect(world.events).toContain('rec-read-locked');
    expect(world.events).not.toContain('rec-read-unlocked');
  });

  test('TC-DCC-LOCK-003 repair holds the lock first: a concurrent approval waits until the repair has committed', async () => {
    const { world, sequelize, models } = makeWorld();
    world.onRecRead = () => { world.onRecRead = null; world.approval = world.approve(); };   // Director clicks Approve right after the read
    const log = await repairDemoCheckpoints({ sequelize, models, emails: [EMAIL] });
    await world.approval;
    const at = (name) => world.events.indexOf(name);
    expect(log.targets[0].checkpoints).toHaveLength(3);
    expect(at('repair-commit')).toBeGreaterThan(-1);
    expect(at('approve-commit')).toBeGreaterThan(at('repair-commit'));                        // approval waited
    expect(world.events.filter((e) => e.startsWith('cp-update'))).toHaveLength(3);
    expect(world.events.lastIndexOf('cp-update:3')).toBeLessThan(at('approve-commit'));      // all repair writes finished first
    expect(world.cps.map((c) => c.checkpoint_label)).toEqual(['Month 1 Review', 'Month 2 Review', 'Month 3 Final Checkpoint']);
    expect(world.rec.approval_status).toBe('APPROVED');                                       // approval then completed normally
  });
});
