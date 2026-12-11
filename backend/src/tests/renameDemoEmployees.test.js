// =============================================================================
// src/tests/renameDemoEmployees.test.js
//
// Unit tests for scripts/renameDemoEmployees.js and the seed names. In-memory fakes, no database
// (live evidence is gathered separately on an isolated copy and then on the normal database).
// =============================================================================
const { renameDemoEmployees, TARGETS } = require('../scripts/renameDemoEmployees');

function world({ mutate } = {}) {
  const events = [];
  const users = TARGETS.map((t, i) => ({
    user_id: 18 + i, email: t.email, first_name: t.from[0], last_name: t.from[1], password_hash: 'x',
    update: async function (patch, opts) { events.push(['user-update', this.email, Object.keys(patch), opts.fields]); Object.assign(this, patch); },
  }));
  const recs = TARGETS.map((t, i) => ({ rec_id: 2 + i, period_id: 11 + i, recommendation_type: t.rec, approval_status: 'PENDING_DIRECTOR', director_id: null, director_decision_at: null }));
  if (mutate) mutate({ users, recs });
  const tx = { LOCK: { UPDATE: 'UPDATE' }, commit: async () => events.push(['commit']), rollback: async () => events.push(['rollback']) };
  const sequelize = { config: { database: 'fake' }, transaction: async () => tx };
  const models = {
    User: { findAll: async ({ where }) => users.filter((u) => u.email === where.email) },
    EmployeeProfile: { findOne: async ({ where }) => ({ profile_id: where.user_id - 2 }) },
    ProbationPeriod: { findOne: async ({ where }) => ({ period_id: where.profile_id - 5 }) },
    FinalRecommendation: { findOne: async ({ where, lock }) => { events.push(['rec-read', lock === 'UPDATE']); return recs.find((r) => r.period_id === where.period_id) || null; } },
  };
  return { users, recs, events, sequelize, models };
}

describe('renameDemoEmployees', () => {
  test('TC-DEMO-NAME-001 renames exactly the six accounts, names only, in one transaction', async () => {
    const w = world();
    const log = await renameDemoEmployees(w);
    expect(log.targets).toHaveLength(6);
    expect(w.users.map((u) => `${u.first_name} ${u.last_name}`)).toEqual(
      ['Adam Joomun', 'Priya Seebun', 'Lucas Morel', 'Aisha Dookhee', 'Kevin Chetty', 'Sarah Hossen']);
    const updates = w.events.filter((e) => e[0] === 'user-update');
    expect(updates).toHaveLength(6);
    updates.forEach((u) => { expect(u[2].sort()).toEqual(['first_name', 'last_name']); expect(u[3]).toEqual(['first_name', 'last_name']); });
    expect(w.events.filter((e) => e[0] === 'commit')).toHaveLength(1);
    expect(w.events.some((e) => e[0] === 'rollback')).toBe(false);
    w.users.forEach((u) => expect(u.password_hash).toBe('x'));
  });

  test('TC-DEMO-NAME-002 reads recommendations with a row lock', async () => {
    const w = world();
    await renameDemoEmployees(w);
    expect(w.events.filter((e) => e[0] === 'rec-read').every((e) => e[1] === true)).toBe(true);
  });

  test('TC-DEMO-NAME-003 is idempotent: a second run changes nothing', async () => {
    const w = world();
    await renameDemoEmployees(w);
    w.events.length = 0;
    const log = await renameDemoEmployees(w);
    expect(log.targets.every((t) => t.result === 'already renamed; skipped')).toBe(true);
    expect(w.events.filter((e) => e[0] === 'user-update')).toHaveLength(0);
  });

  test.each([
    ['missing account', ({ users }) => users.splice(2, 1), /user not found/],
    ['ambiguous e-mail', ({ users }) => users.push({ ...users[0] }), /ambiguous/],
    ['recommendation type mismatch', ({ recs }) => { recs[3].recommendation_type = 'DISMISS'; }, /expected EXTEND/],
    ['already approved', ({ recs }) => { recs[0].approval_status = 'APPROVED'; recs[0].director_id = 3; }, /not Director-pending/],
    ['unexpected current name', ({ users }) => { users[4].first_name = 'Someone'; }, /unexpected current name/],
  ])('TC-DEMO-NAME-004 aborts with no writes: %s', async (_n, mutate, re) => {
    const w = world({ mutate });
    await expect(renameDemoEmployees(w)).rejects.toThrow(re);
    expect(w.events.filter((e) => e[0] === 'user-update')).toHaveLength(0);
    expect(w.events.some((e) => e[0] === 'rollback')).toBe(true);
    expect(w.events.some((e) => e[0] === 'commit')).toBe(false);
  });
});

describe('seedDemoDirectorPending names', () => {
  test('TC-DEMO-NAME-005 seed source uses the same names and e-mails as the rename mapping', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../scripts/seedDemoDirectorPending.js'), 'utf8');
    TARGETS.forEach((t) => {
      const line = src.split('\n').find((l) => l.includes(`'${t.email}'`));
      expect(line).toBeTruthy();
      expect(line).toContain(`first: '${t.to[0]}'`);
      expect(line).toContain(`last: '${t.to[1]}'`);
    });
    expect(src).not.toMatch(/first: 'Demo'/);
  });
});
