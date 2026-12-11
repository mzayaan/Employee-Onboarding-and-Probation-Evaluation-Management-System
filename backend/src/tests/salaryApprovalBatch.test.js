// Salary configuration batch: reviewed-approval manifest, approval runner safety, and the additive weak-band migration.
// No database. The runner is exercised against a fake local HTTP API.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const MANIFEST = path.join(__dirname, '../scripts/data/salary_approval_manifest_2026.json');
const RUNNER = path.join(__dirname, '../scripts/approveReviewedSalaryBands.js');
const MIGRATION = path.join(__dirname, '../../migrations/20261211_salary_bands_weak_candidates_proposed.sql');
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).bands;

describe('reviewed approval manifest', () => {
  test('TC-SAB-001 holds exactly 8 DIRECT and 52 APPROXIMATE bands, no WEAK, no duplicate title', () => {
    expect(manifest).toHaveLength(60);
    expect(manifest.filter((m) => m.class === 'DIRECT')).toHaveLength(8);
    expect(manifest.filter((m) => m.class === 'APPROXIMATE')).toHaveLength(52);
    expect(manifest.some((m) => m.class === 'WEAK')).toBe(false);
    expect(new Set(manifest.map((m) => m.title)).size).toBe(60);
    expect(manifest.every((m) => m.effective_from === '2026-01-01')).toBe(true);
  });
  test('TC-SAB-002 Junior Software Engineer is first, APPROXIMATE, 32,615 to 71,700', () => {
    expect(manifest[0]).toMatchObject({ title: 'Junior Software Engineer', class: 'APPROXIMATE', min: 32615, max: 71700, scale_key: 'K19' });
  });
});

// ---- fake API -------------------------------------------------------------------------------
function fakeApi({ bands, failOnApproveId = null, dropOnApproveId = null, truncateOnApproveId = null, nullDataOnApproveId = null, role = 'SYSTEM_ADMIN' }) {
  const approved = [];
  const attempts = [];
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const send = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
      if (req.url === '/api/auth/login') return send(200, { token: 't', user: { user_id: 2, role } });
      if (req.url.startsWith('/api/salary-bands?status=PROPOSED')) return send(200, { data: bands });
      const m = req.url.match(/^\/api\/salary-bands\/(\d+)\/approve$/);
      if (m) {
        attempts.push(Number(m[1]));
        if (Number(m[1]) === dropOnApproveId) { req.socket.destroy(); return; }   // connection dropped, no response
        if (Number(m[1]) === truncateOnApproveId) {   // approval APPLIED, then 200 headers + incomplete JSON body, then disconnect
          approved.push(Number(m[1]));
          res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': '200' });
          res.write('{"data":{"approved_by":2,"appro', () => req.socket.destroy()); return;
        }
        if (Number(m[1]) === nullDataOnApproveId) { approved.push(Number(m[1])); return send(200, { data: null }); }   // APPLIED, empty confirmation
        if (Number(m[1]) === failOnApproveId) return send(409, { message: 'Only a PROPOSED band can be approved.' });
        approved.push(Number(m[1])); return send(200, { data: { approved_by: 2, approved_at: '2026-12-11T10:00:00Z' } });
      }
      return send(404, {});
    });
  });
  return { server, approved, attempts };
}
const liveBands = (over = (b) => b) => manifest.map((m, i) => over({
  band_id: i + 1, job_title: m.title, band_min_mur: String(m.min), band_max_mur: String(m.max), mapping_class: m.class,
  prb_scale_key: m.scale_key, effective_from: m.effective_from, references: [{ prb_file: 'x' }],
}));
const runRunner = (port, extra = [], role) => new Promise((resolve) => {
  const p = spawn(process.execPath, [RUNNER, `--base=http://127.0.0.1:${port}`, '--email=admin@example.test', ...extra],
    { env: { ...process.env, APPROVER_PASSWORD: 'unit-test-only' } });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => resolve({ code, out }));
});
const os = require('os');
const tmpLog = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sab-')), 'run.json');
const withApi = async (cfg, fn) => {
  const api = fakeApi(cfg); await new Promise((r) => api.server.listen(0, '127.0.0.1', r));
  try { return await fn(api, api.server.address().port); } finally { await new Promise((r) => api.server.close(r)); }
};

describe('approval runner', () => {
  test('TC-SAB-010 dry run verifies all 60 and approves none', async () => {
    await withApi({ bands: liveBands() }, async (api, port) => {
      const r = await runRunner(port, ['--dry-run']);
      expect(r.code).toBe(0); expect(r.out).toMatch(/60 bands verified/); expect(api.approved).toHaveLength(0);
    });
  }, 20000);
  test('TC-SAB-011 approves all 60 through the API, one at a time, and reports the actor', async () => {
    await withApi({ bands: liveBands() }, async (api, port) => {
      const r = await runRunner(port);
      expect(r.code).toBe(0); expect(api.approved).toHaveLength(60); expect(r.out).toMatch(/Approved 60 bands as user 2/);
    });
  }, 20000);
  test('TC-SAB-012 a live band that differs from the reviewed manifest blocks EVERYTHING (nothing approved)', async () => {
    await withApi({ bands: liveBands((b) => (b.job_title === 'Accountant' ? { ...b, band_max_mur: '86751' } : b)) }, async (api, port) => {
      const r = await runRunner(port);
      expect(r.code).toBe(1); expect(r.out).toMatch(/Accountant.*differs from the reviewed manifest/); expect(api.approved).toHaveLength(0);
    });
  }, 20000);
  test('TC-SAB-013 a missing band blocks everything', async () => {
    await withApi({ bands: liveBands().slice(1) }, async (api, port) => {
      const r = await runRunner(port);
      expect(r.code).toBe(1); expect(r.out).toMatch(/Junior Software Engineer: expected exactly one/); expect(api.approved).toHaveLength(0);
    });
  }, 20000);
  test('TC-SAB-014 the first API error stops the run: no skipping, no retry', async () => {
    await withApi({ bands: liveBands(), failOnApproveId: 5 }, async (api, port) => {
      const r = await runRunner(port);
      expect(r.code).toBe(1); expect(r.out).toMatch(/STOPPED at .* HTTP 409/); expect(api.approved).toEqual([1, 2, 3, 4]);
    });
  }, 20000);
  test('TC-SAB-014b HTTP-error behaviour is unchanged: the log records the HTTP status and message, no transport fields', async () => {
    const log = tmpLog();
    await withApi({ bands: liveBands(), failOnApproveId: 5 }, async (api, port) => {
      const r = await runRunner(port, [`--log=${log}`]);
      const j = JSON.parse(fs.readFileSync(log, 'utf8'));
      expect(r.code).toBe(1); expect(j.approved).toHaveLength(4);
      expect(j.failed).toMatchObject({ band_id: 5, title: manifest[4].title, http_status: 409 });
      expect(j.failed.transport_error).toBeUndefined(); expect(j.failed.outcome).toBeUndefined();
    });
  }, 20000);
  test('TC-SAB-017 four approvals then a dropped connection on the fifth: confirmed progress persisted, the uncertain band and transport error recorded, one attempt only', async () => {
    const log = tmpLog();
    await withApi({ bands: liveBands(), dropOnApproveId: 5 }, async (api, port) => {
      const r = await runRunner(port, [`--log=${log}`]);
      expect(r.code).toBe(1);
      expect(fs.existsSync(log)).toBe(true);
      const j = JSON.parse(fs.readFileSync(log, 'utf8'));
      expect(j.approved.map((a) => a.band_id)).toEqual([1, 2, 3, 4]);              // only confirmed approvals
      expect(j.failed).toMatchObject({ band_id: 5, title: manifest[4].title, outcome: 'UNCERTAIN' });
      expect(String(j.failed.transport_error)).toMatch(/\S/);                      // the transport error is recorded
      expect(j.failed.http_status).toBeUndefined();                                 // no HTTP response was received
      expect(j.finished_at).toBeTruthy();
      expect(api.attempts.filter((id) => id === 5)).toHaveLength(1);                // never retried
      expect(api.attempts).toEqual([1, 2, 3, 4, 5]);                                // never continued
      expect(r.out).toMatch(/UNCERTAIN/i); expect(r.out).toMatch(/verify/i);
      expect(r.out).not.toMatch(/^FAILED:/m);                                        // reported as a controlled stop, not a bare crash
    });
  }, 20000);
  test('TC-SAB-019a HTTP 200 headers then an incomplete body then disconnect: UNCERTAIN with the HTTP status and the body-read error, 4 confirmed kept, no retry, no band 6', async () => {
    const log = tmpLog();
    await withApi({ bands: liveBands(), truncateOnApproveId: 5 }, async (api, port) => {
      const r = await runRunner(port, [`--log=${log}`]);
      expect(r.code).toBe(1);
      const j = JSON.parse(fs.readFileSync(log, 'utf8'));
      expect(j.failed).not.toBeNull();
      expect(j.approved.map((a) => a.band_id)).toEqual([1, 2, 3, 4]);
      expect(j.failed).toMatchObject({ band_id: 5, title: manifest[4].title, outcome: 'UNCERTAIN', http_status: 200 });
      expect(String(j.failed.response_error)).toMatch(/\S/);
      expect(j.failed.transport_error).toBeUndefined();
      expect(String(j.failed.reconciliation)).toMatch(/audit/i);
      expect(j.finished_at).toBeTruthy();
      expect(api.attempts).toEqual([1, 2, 3, 4, 5]);                       // no retry of 5, band 6 never attempted
      expect(r.out).toMatch(/UNCERTAIN/); expect(r.out).not.toMatch(/^FAILED:/m);
    });
  }, 20000);
  test('TC-SAB-019b HTTP 200 with data:null: UNCERTAIN with a confirmation error, 4 confirmed kept, not logged as approved, no retry, no band 6', async () => {
    const log = tmpLog();
    await withApi({ bands: liveBands(), nullDataOnApproveId: 5 }, async (api, port) => {
      const r = await runRunner(port, [`--log=${log}`]);
      expect(r.code).toBe(1);
      const j = JSON.parse(fs.readFileSync(log, 'utf8'));
      expect(j.failed).not.toBeNull();
      expect(j.approved.map((a) => a.band_id)).toEqual([1, 2, 3, 4]);      // band 5 is NOT recorded as confirmed
      expect(j.failed).toMatchObject({ band_id: 5, outcome: 'UNCERTAIN', http_status: 200 });
      expect(String(j.failed.response_error)).toMatch(/confirmation/i);
      expect(String(j.failed.reconciliation)).toMatch(/audit/i);
      expect(j.finished_at).toBeTruthy();
      expect(api.attempts).toEqual([1, 2, 3, 4, 5]);
      expect(r.out).toMatch(/UNCERTAIN/); expect(r.out).not.toMatch(/^FAILED:/m);
    });
  }, 20000);
  test('TC-SAB-018 confirmed approvals are written to the log as they happen (not only at the end)', () => {
    const src = fs.readFileSync(RUNNER, 'utf8');
    expect(src).toMatch(/log\.approved\.push\([^\n]*\n\s*save\(\)/);
  });
  test('TC-SAB-015 refuses to run unless the signed-in role is SYSTEM_ADMIN', async () => {
    await withApi({ bands: liveBands(), role: 'HR_ADMIN' }, async (api, port) => {
      const r = await runRunner(port);
      expect(r.code).toBe(1); expect(r.out).toMatch(/not SYSTEM_ADMIN/); expect(api.approved).toHaveLength(0);
    });
  }, 20000);
  test('TC-SAB-016 the runner never writes to the database or to enforcement settings', () => {
    const src = fs.readFileSync(RUNNER, 'utf8');
    expect(src).not.toMatch(/require\(['"]\.\.\/models|sequelize|UPDATE\s+salary|INSERT\s+INTO|enforcement_from\s*:/i);
    expect(src).not.toMatch(/\/settings/);
  });
});

describe('weak-candidate migration (static)', () => {
  const sql = fs.readFileSync(MIGRATION, 'utf8');
  const titles = ['Payroll Officer', 'QA Engineer', 'UI/UX Designer', 'Brand Executive', 'Key Account Executive', 'Operations Officer',
    'Operations Executive', 'Process Coordinator', 'Project Coordinator', 'PMO Officer', 'Inventory Controller', 'Distribution Officer'];
  test('TC-SAB-020 adds exactly the twelve titles, PROPOSED and WEAK, copying amounts from donor bands (no literal figures)', () => {
    titles.forEach((t) => expect(sql).toContain(`'${t}'`));
    expect((sql.match(/UNION ALL SELECT/g) || []).length / 2).toBe(11); // 12 rows per list, listed twice
    expect(sql).toMatch(/'PROPOSED', 'WEAK'/);
    expect(sql).not.toMatch(/'APPROVED'\s*,\s*'WEAK'/);
    expect(sql).not.toMatch(/INSERT[^;]*VALUES/i);
  });
  test('TC-SAB-021 does not touch enforcement, existing bands, employees or contracts', () => {
    expect(sql).not.toMatch(/salary_policy_settings|employee_profiles|contracts|UPDATE\s|DELETE\s|DROP\s|TRUNCATE/i);
  });
});
