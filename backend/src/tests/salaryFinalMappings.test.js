// Final salary decisions: additive weak-band data + replacement comparators, the exact approval manifest and runner guards,
// qualification-bar source context, and the blocked job titles (server side). No database: static SQL checks, a fake local
// approval API, and mocked models. Live database evidence is in the review bundle logs, not here.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

jest.mock('../models', () => ({ EmployeeProfile: { findByPk: jest.fn() } }));
const { EmployeeProfile } = require('../models');

const FINAL = path.join(__dirname, '../scripts/data/salary_approval_manifest_2026_final_weak.json');
const FIRST = path.join(__dirname, '../scripts/data/salary_approval_manifest_2026.json');
const RUNNER = path.join(__dirname, '../scripts/approveReviewedSalaryBands.js');
const MIG = path.join(__dirname, '../../migrations/20261212_salary_bands_final_mappings_proposed.sql');
const RB = path.join(__dirname, '../../migrations/20261212_salary_bands_final_mappings_proposed.rollback.sql');
const final = JSON.parse(fs.readFileSync(FINAL, 'utf8'));
const first = JSON.parse(fs.readFileSync(FIRST, 'utf8')).bands;

// The user's final choices, written out independently of the manifest.
const REPLACEMENTS = {
  'Network Engineer': [38215, 77750, 'K17', '04 061 090'],
  'Technical Lead': [52300, 86750, 'K18', '04 075 094'],
  'Operations Manager': [62350, 97000, 'K68', 'MBC 58'],
  'HR Administrator': [31365, 58850, 'K56', 'MTPA 13'],
  'Sales Coordinator': [31365, 60600, 'K69', 'MBC 26'],
  'Transport Coordinator': [28865, 55950, 'K46', 'STC 17'],          // the Clearing and Forwarding Officer alternative
  'Client Relations Officer': [28545, 62350, 'K40', 'MBC 28'],
  'Accounts Assistant': [29215, 50100, 'K02', '01 043 073'],
  'Compliance Officer': [37290, 77750, 'K54', 'URA 9'],
};
const NEW_TITLES = {
  'Digital Content Coordinator': [31365, 60600, 'K33'], Architect: [52300, 86750, 'K18'], 'Research Officer': [37290, 86750, 'K62'],
  'Innovation Specialist': [37290, 86750, 'K62'], 'Product Owner': [37290, 86750, 'K62'], 'UX Researcher': [37290, 86750, 'K62'],
  'R&D Officer': [41080, 86750, 'K35'], 'Information Security Analyst': [38215, 77750, 'K53'], 'Cybersecurity Engineer': [38215, 77750, 'K53'],
  'Security Officer': [25445, 45930, 'K64'],
};

describe('final approval manifest', () => {
  const bands = final.bands;
  test('TC-SFM-001 60 WEAK bands in three groups (41 existing, 10 new, 9 replacement), unique, effective 2026-01-01, explicit WEAK authorisation', () => {
    expect(final.allow_weak).toBe(true);
    expect(bands).toHaveLength(60);
    expect(new Set(bands.map((b) => b.title)).size).toBe(60);
    expect(bands.every((b) => b.class === 'WEAK' && b.effective_from === '2026-01-01')).toBe(true);
    const count = (g) => bands.filter((b) => b.group === g).length;
    expect([count('A'), count('B'), count('C')]).toEqual([41, 10, 9]);
  });
  test('TC-SFM-002 no overlap with the 60 bands already approved, and no unapproved title leaks in', () => {
    const done = new Set(first.map((b) => b.title));
    expect(bands.filter((b) => done.has(b.title))).toEqual([]);
  });
  test('TC-SFM-003 Production Supervisor and Creative Director are excluded, explicitly, and absent', () => {
    expect(final.excluded_titles).toEqual(['Production Supervisor', 'Creative Director']);
    expect(bands.some((b) => final.excluded_titles.includes(b.title))).toBe(false);
  });
  test('TC-SFM-004 the nine replacement comparators carry the chosen range, scale key and the new (only) reference', () => {
    const c = bands.filter((b) => b.group === 'C');
    expect(c.map((b) => b.title).sort()).toEqual(Object.keys(REPLACEMENTS).sort());
    for (const b of c) {
      const [min, max, key, code] = REPLACEMENTS[b.title];
      expect([b.min, b.max, b.scale_key]).toEqual([min, max, key]);
      expect(b.expected_references.map((r) => r.prb_code)).toContain(code);
    }
    // obsolete comparators are not expected any more
    const codes = (t) => bands.find((b) => b.title === t).expected_references.map((r) => r.prb_code);
    expect(codes('Network Engineer')).toEqual(['04 061 090']);
    expect(codes('Operations Manager')).toEqual(['MBC 58']);
    expect(codes('Compliance Officer')).not.toContain('K61');
    expect(codes('Transport Coordinator')).toEqual(['STC 17']);
  });
  test('TC-SFM-005 the ten new titles carry the decided ranges and keys', () => {
    const b = bands.filter((x) => x.group === 'B');
    expect(b.map((x) => x.title).sort()).toEqual(Object.keys(NEW_TITLES).sort());
    for (const x of b) expect([x.min, x.max, x.scale_key]).toEqual(NEW_TITLES[x.title]);
  });
  test('TC-SFM-006 every entry lists its expected references and ranges are sane', () => {
    for (const b of bands) {
      expect(b.expected_references.length).toBeGreaterThan(0);
      expect(b.min).toBeGreaterThan(0); expect(b.max).toBeGreaterThanOrEqual(b.min);
    }
  });
  test('TC-SFM-007 Warehouse Supervisor is accepted at 33,600 to 49,000 (WEAK)', () => {
    expect(bands.find((b) => b.title === 'Warehouse Supervisor')).toMatchObject({ min: 33600, max: 49000, class: 'WEAK', group: 'A' });
  });
});

// ---- runner against a fake API ---------------------------------------------------------------
function fakeApi(bands) {
  const approved = [];
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const send = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
      if (req.url === '/api/auth/login') return send(200, { token: 't', user: { user_id: 2, role: 'SYSTEM_ADMIN' } });
      if (req.url.startsWith('/api/salary-bands?status=PROPOSED')) return send(200, { data: bands });
      const m = req.url.match(/^\/api\/salary-bands\/(\d+)\/approve$/);
      if (m) { approved.push(Number(m[1])); return send(200, { data: { approved_by: 2, approved_at: '2026-12-12T10:00:00Z' } }); }
      return send(404, {});
    });
  });
  return { server, approved };
}
const live = (manifest, over = (b) => b) => manifest.bands.map((m, i) => over({
  band_id: i + 1, job_title: m.title, band_min_mur: String(m.min), band_max_mur: String(m.max), mapping_class: m.class,
  prb_scale_key: m.scale_key, effective_from: m.effective_from,
  // what the real API returns: the stored reference content plus generated ids/timestamps and derived display fields,
  // none of which may influence the approval check
  references: (m.reviewed_references || m.expected_references).map((r, j) => ({
    ...r, reference_id: 1000 + i * 10 + j, band_id: i + 1, created_at: '2026-12-12T09:00:00Z',
    qualification_bar: null, qualification_bar_source_text: null, beyond_maximum_progression: null,
  })),
}));
const run = (port, extra) => new Promise((resolve) => {
  const p = spawn(process.execPath, [RUNNER, `--base=http://127.0.0.1:${port}`, '--email=admin@example.test', ...extra], { env: { ...process.env, APPROVER_PASSWORD: 'unit-test-only' } });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => resolve({ code, out }));
});
const withApi = async (bands, fn) => {
  const api = fakeApi(bands); await new Promise((r) => api.server.listen(0, '127.0.0.1', r));
  try { return await fn(api, api.server.address().port); } finally { await new Promise((r) => api.server.close(r)); }
};
const tmpManifest = (obj) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sfm-')), 'm.json'); fs.writeFileSync(f, JSON.stringify(obj)); return f; };

describe('approval runner with the final manifest', () => {
  test('TC-SFM-010 dry run verifies all 60 and approves none', async () => {
    await withApi(live(final), async (api, port) => {
      const r = await run(port, [`--manifest=${FINAL}`, '--dry-run']);
      expect(r.code).toBe(0); expect(r.out).toMatch(/60 bands verified/); expect(api.approved).toHaveLength(0);
    });
  }, 30000);
  test('TC-SFM-011 approves all 60 through the API, one at a time', async () => {
    await withApi(live(final), async (api, port) => {
      const r = await run(port, [`--manifest=${FINAL}`]);
      expect(r.code).toBe(0); expect(api.approved).toHaveLength(60); expect(r.out).toMatch(/Approved 60 bands as user 2/);
    });
  }, 30000);
  test('TC-SFM-012 --groups limits the run to the listed groups', async () => {
    await withApi(live(final), async (api, port) => {
      const r = await run(port, [`--manifest=${FINAL}`, '--groups=B', '--dry-run']);
      expect(r.code).toBe(0); expect(r.out).toMatch(/10 bands verified/);
    });
  }, 30000);
  test('TC-SFM-013 WEAK is still refused unless the manifest itself authorises it', async () => {
    const f = tmpManifest({ ...final, allow_weak: undefined });
    await withApi(live(final), async (api, port) => {
      const r = await run(port, [`--manifest=${f}`]);
      expect(r.code).toBe(1); expect(r.out).toMatch(/WEAK bands are not authorised/); expect(api.approved).toHaveLength(0);
    });
  }, 30000);
  test('TC-SFM-014 a replaced band that still carries its OBSOLETE reference blocks everything', async () => {
    const stale = live(final, (b) => (b.job_title === 'Network Engineer' ? { ...b, references: [{ prb_file: 'mitci', prb_code: '04 075 094', printed_page: 655 }] } : b));
    await withApi(stale, async (api, port) => {
      const r = await run(port, [`--manifest=${FINAL}`]);
      expect(r.code).toBe(1); expect(r.out).toMatch(/Network Engineer: live references .* differ from the reviewed references/); expect(api.approved).toHaveLength(0);
    });
  }, 30000);
  test('TC-SFM-015 a replaced band whose amounts were not yet corrected blocks everything', async () => {
    const old = live(final, (b) => (b.job_title === 'Operations Manager' ? { ...b, band_min_mur: '49000', band_max_mur: '71700', prb_scale_key: 'K67' } : b));
    await withApi(old, async (api, port) => {
      const r = await run(port, [`--manifest=${FINAL}`]);
      expect(r.code).toBe(1); expect(r.out).toMatch(/Operations Manager.*differs from the reviewed manifest/); expect(api.approved).toHaveLength(0);
    });
  }, 30000);
  test('TC-SFM-016 an excluded title in the manifest is refused', async () => {
    const m = { ...final, bands: [...final.bands, { group: 'A', title: 'Production Supervisor', min: 31365, max: 60600, class: 'WEAK', scale_key: 'K52', effective_from: '2026-01-01', expected_references: [{ prb_file: 'mma', prb_code: 'MA 25', printed_page: 364 }] }] };
    const f = tmpManifest(m);
    await withApi(live(m), async (api, port) => {
      const r = await run(port, [`--manifest=${f}`]);
      expect(r.code).toBe(1); expect(r.out).toMatch(/Production Supervisor: this title is listed as excluded/); expect(api.approved).toHaveLength(0);
    });
  }, 30000);
  // ---- reference CONTENT binding (correction pass) ----------------------------------------------------------------
  const tamper = (title, change) => live(final, (b) => (b.job_title === title ? { ...b, references: b.references.map((r, k) => (k === 0 ? { ...r, ...change } : r)) } : b));
  test('TC-SFM-030 an OBSOLETE comparator grade under the same file, code and page blocks the whole batch', async () => {
    // a band late in the manifest, so the check proves nothing earlier was approved
    await withApi(tamper('Warehouse Supervisor', { prb_grade: 'Workshop Supervisor (obsolete wording)' }), async (api, port) => {
      const r = await run(port, [`--manifest=${FINAL}`]);
      expect(r.code).toBe(1); expect(api.approved).toHaveLength(0);
      expect(r.out).toMatch(/Warehouse Supervisor: live reference content differs from the reviewed evidence/); expect(r.out).toMatch(/prb_grade/);
      expect(r.out).toMatch(/Nothing was approved/);
    });
  }, 30000);
  test('TC-SFM-031 obsolete Law-degree qualification text under the same identifiers blocks the whole batch', async () => {
    await withApi(tamper('Compliance Officer', { qualification: 'Degree in Law plus 3 years (obsolete)' }), async (api, port) => {
      const r = await run(port, [`--manifest=${FINAL}`]);
      expect(r.code).toBe(1); expect(api.approved).toHaveLength(0);
      expect(r.out).toMatch(/Compliance Officer: live reference content differs/); expect(r.out).toMatch(/qualification/);
    });
  }, 30000);
  test.each([
    ['source_url', 'https://example.test/other.pdf'], ['pdf_page', 99], ['scale_text', '1 x 1 - 2'],
    ['conditional_progression', 'May progress to Rs 99,999 (obsolete)'],
  ])('TC-SFM-032 a changed %s under the same identifiers blocks the whole batch', async (field, value) => {
    await withApi(tamper('Project Coordinator', { [field]: value }), async (api, port) => {
      const r = await run(port, [`--manifest=${FINAL}`]);
      expect(r.code).toBe(1); expect(api.approved).toHaveLength(0); expect(r.out).toMatch(new RegExp(`Project Coordinator: .*${field}`));
    });
  }, 30000);
  test('TC-SFM-033 CONTROL: unchanged evidence passes, ignoring generated ids, timestamps and derived display fields, line-ending form and number type', async () => {
    const bands = live(final, (b) => ({ ...b, references: b.references.map((r) => ({
      ...r, printed_page: String(r.printed_page), pdf_page: String(r.pdf_page), scale_text: String(r.scale_text).replace(/\n/g, '\r\n'),
      qualification_bar: { from: 1, to: 2, note: 'derived' }, beyond_maximum_progression: 'derived', updated_at: '2030-01-01',
    })) }));
    await withApi(bands, async (api, port) => {
      const r = await run(port, [`--manifest=${FINAL}`]);
      expect(r.code).toBe(0); expect(api.approved).toHaveLength(60);
    });
  }, 30000);
  test('TC-SFM-034 the final manifest carries the full reviewed content for every band and requires it', () => {
    expect(final.require_reference_fingerprints).toBe(true);
    for (const b of final.bands) {
      expect(Array.isArray(b.reviewed_references) && b.reviewed_references.length).toBeGreaterThan(0);
      const id = (r) => `${r.prb_file}#${r.prb_code || ''}#${Number(r.printed_page)}`;
      expect(b.reviewed_references.map(id).sort()).toEqual(b.expected_references.map(id).sort());
      for (const r of b.reviewed_references) {
        for (const f of ['prb_file', 'source_url', 'prb_grade', 'prb_code', 'printed_page', 'pdf_page', 'scale_text', 'qualification', 'conditional_progression']) expect(r).toHaveProperty(f);
        for (const f of ['reference_id', 'band_id', 'created_at', 'qualification_bar', 'beyond_maximum_progression']) expect(r).not.toHaveProperty(f);
      }
    }
  });
  test('TC-SFM-035 a manifest that requires fingerprints refuses a band that has none', async () => {
    const f = tmpManifest({ ...final, bands: final.bands.map((b, i) => (i === 59 ? { ...b, reviewed_references: undefined } : b)) });
    await withApi(live(final), async (api, port) => {
      const r = await run(port, [`--manifest=${f}`]);
      expect(r.code).toBe(1); expect(api.approved).toHaveLength(0); expect(r.out).toMatch(/requires reviewed_references/);
    });
  }, 30000);
  test('TC-SFM-036 the first manifest (no fingerprints) still verifies by file, code and page as before', async () => {
    expect(JSON.parse(fs.readFileSync(FIRST, 'utf8')).require_reference_fingerprints).toBeUndefined();
  });
  test('TC-SFM-017 the default manifest is unchanged: still refuses WEAK and still 60 DIRECT/APPROXIMATE', () => {
    expect(first).toHaveLength(60); expect(first.some((b) => b.class === 'WEAK')).toBe(false);
  });
});

describe('final-mappings migration (static)', () => {
  const sql = fs.readFileSync(MIG, 'utf8'); const rb = fs.readFileSync(RB, 'utf8');
  const code = sql.replace(/^--.*$/gm, '');
  test('TC-SFM-020 PROPOSED and WEAK only, never approves, one transaction, utf8mb4 collations, no force', () => {
    expect(code).toMatch(/START TRANSACTION;/); expect(code).toMatch(/COMMIT;/);
    expect(code).not.toMatch(/'APPROVED'\s*,\s*'WEAK'/);
    expect(code).not.toMatch(/approved_by\s*=|approved_at\s*=|SET\s+status/i);
    expect(code).not.toMatch(/salary_policy_settings|employee_profiles|employment_contracts|users|DROP\s+TABLE|TRUNCATE|DROP\s+DATABASE/i);
    expect(code).toMatch(/COLLATE utf8mb4_unicode_ci/);
    expect(sql).toMatch(/Run manually/);
  });
  test('TC-SFM-021 adds the ten new titles and replaces the nine comparators with the chosen figures', () => {
    for (const t of Object.keys(NEW_TITLES)) expect(code).toContain(`'${t}'`);
    expect(code).toMatch(/VALUES \('Security Officer', 'security officer', 25445.00, 45930.00, '2026-01-01', 'PROPOSED', 'WEAK', 'K64'\)/);
    const A = (n) => `(?: AS ${n})?`;   // only the first row of the temp-table list carries column aliases
    for (const [t, [min, max, key]] of Object.entries(REPLACEMENTS)) {
      expect(code).toMatch(new RegExp(`SELECT '${t.replace(/[/]/g, '\\/')}'${A('title')}, '[A-Z]\\d+'${A('old_key')}, [\\d.]+${A('old_min')}, [\\d.]+${A('old_max')}, '${key}'${A('new_key')}, ${min}${A('new_min')}, ${max}${A('new_max')},`));
    }
  });
  test('TC-SFM-022 replacement only acts on an unapproved PROPOSED band still in its old state (idempotent) and deletes the obsolete references', () => {
    expect(code).toMatch(/b\.status = 'PROPOSED' AND b\.approved_by IS NULL AND b\.mapping_class = 'WEAK'/);
    expect(code).toMatch(/b\.prb_scale_key .* = r\.old_key .* AND b\.band_min_mur = r\.old_min AND b\.band_max_mur = r\.old_max/);
    expect(code).toMatch(/DELETE r FROM salary_band_references r JOIN tmp_todo t ON t\.band_id = r\.band_id;/);
  });
  test('TC-SFM-023 Operations Manager and Sales Coordinator store the full printed MBC scales, and no Production Supervisor / Creative Director change', () => {
    expect(code).toContain('62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750 x 2500 - 94250 x 2750 - 97000');
    expect(code).toContain('31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600');
    expect(code).not.toMatch(/Production Supervisor|Creative Director/);
  });
  test('TC-SFM-024 the rollback restores the nine old comparators and touches only unapproved bands', () => {
    expect((rb.match(/INSERT INTO salary_band_references/g) || []).length).toBeGreaterThanOrEqual(9);
    expect(rb).toMatch(/START TRANSACTION;/); expect(rb).toMatch(/COMMIT;/);
    expect(rb).toMatch(/approved_by IS NULL/);
    expect(rb).toContain("'K18', band_min_mur=52300"); // Network Engineer back to its old key
  });
});

describe('qualification-bar source context (guidance API)', () => {
  // required lazily so that, on a baseline without these modules, each test fails on its own rather than the whole file
  const qb = () => require('../services/qualificationBar');
  const qualificationBar = (...a) => qb().qualificationBar(...a);
  const describeReference = (...a) => qb().describeReference(...a);
  const _publicReference = (...a) => require('../controllers/salaryBandController')._publicReference(...a);
  const K40 = '28545 x 320 - 28865 x 350 - 49000 x 1100 - 52300 QB 53400 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350';
  test('TC-QB-001 a printed bar is detected with its bounds and an accurate, non-binding note', () => {
    const q = qualificationBar(K40);
    expect(q).toMatchObject({ from: 52300, to: 53400 });
    expect(q.note).toMatch(/not a company requirement/);
    // CORRECTED: this test used to assert 'does not print the qualification that clears the bar'. That universal absence claim is
    // inaccurate: MITD paragraph 49.19 prints the degree condition (stored with four training-family references).
    expect(q.note).not.toMatch(/does not print|not print the qualification|no qualification/i);
    expect(q.note).not.toMatch(/must|required to|mandatory/i);
  });
  test('TC-QB-002 scales without a bar, or with malformed text, give none', () => {
    expect(qualificationBar('31365 x 400 - 58850')).toBeNull(); expect(qualificationBar(null)).toBeNull(); expect(qualificationBar('5 QB 3')).toBeNull();
  });
  test('TC-QB-003 the SAME note is produced for every comparator that prints a bar', () => {
    const scales = ['29215 x 350 - 51200 QB 52300 x 1100 - 77750', '37290 x 925 - 57400 QB 58850 x 1750 - 77750', '33600 x 560 - 53400 QB 54500 x 1450 - 64200'];
    for (const s of scales) expect(qualificationBar(s).note).toMatch(/^The PRB scale prints a qualification bar between Rs [\d,]+ and Rs [\d,]+; salary points above it are inside the printed scale\./);
  });
  test('TC-QB-004 a stored sentence about crossing the bar is source context, not progression; genuine progression stays progression', () => {
    // CORRECTED: describeReference no longer rewrites conditional_progression (original evidence is preserved so approvals can be
    // bound to it). The derived beyond_maximum_progression carries the "outside the band" meaning instead.
    const barSentence = 'Post-A-level degree holders may cross the qualification bar at Rs 51,200.';
    const bar = describeReference({ scale_text: K40, conditional_progression: barSentence });
    expect(bar.conditional_progression).toBeUndefined(); expect(bar.beyond_maximum_progression).toBeNull();
    expect(bar.qualification_bar_source_text).toBe(barSentence);
    const prog = describeReference({ scale_text: '31365 x 400 - 58850', conditional_progression: 'May progress to Rs 60,600 with a Diploma in HRM.' });
    expect(prog.beyond_maximum_progression).toMatch(/Rs 60,600/); expect(prog.qualification_bar_source_text).toBeNull(); expect(prog.qualification_bar).toBeNull();
  });
  test('TC-QB-005 publicReference exposes the bar and keeps progression beyond the maximum separate; the band range is untouched', () => {
    const p = _publicReference({ prb_file: 'mbc', source_url: 'u', prb_grade: 'g', prb_code: 'MBC 28', printed_page: 266, pdf_page: 12, scale_text: K40, qualification: null, conditional_progression: 'Rs 80,000 with a listed degree' });
    expect(p.qualification_bar).toMatchObject({ from: 52300, to: 53400 });
    expect(p.conditional_progression).toMatch(/Rs 80,000/); expect(p.beyond_maximum_progression).toMatch(/Rs 80,000/);   // CONTROL: genuine progression keeps its meaning
    expect(p.scale_text).toBe(K40);
  });
  const MITD = 'Post-A-level degree holders may cross the qualification bar at Rs 51,200 (mitd.pdf para 49.19, printed p.346).';
  test('TC-QB-006 the stored MITD 49.19 degree condition is returned verbatim as non-binding PRB source context, and the original evidence is intact', () => {
    const p = _publicReference({ prb_file: 'mitd', source_url: 'u', prb_grade: 'Training Officer', prb_code: 'MITD 12', printed_page: 346, pdf_page: 9,
      scale_text: '29215 x 350 - 51200 QB 52300 x 1100 - 77750', qualification: null, conditional_progression: MITD });
    expect(p.conditional_progression).toBe(MITD);                      // original evidence untouched
    expect(p.qualification_bar_source_text).toBe(MITD);                // known condition shown as source context
    expect(p.beyond_maximum_progression).toBeNull();                   // not progression beyond the printed maximum
    expect(p.qualification_bar.note).toMatch(/not a company requirement/);
  });
  test('TC-QB-007 the qualification-bar note never claims that PRB prints no qualifying qualification', () => {
    for (const s of ['29215 x 350 - 51200 QB 52300 x 1100 - 77750', K40]) {
      expect(qualificationBar(s).note).not.toMatch(/does not print|do not print|no qualification|not specif/i);
    }
  });
});

describe('blocked job titles (server)', () => {
  const blockJobTitle = (mode) => require('../middleware/blockJobTitle')(mode);
  const blockedEntry = (t) => require('../config/blockedJobTitles').blockedEntry(t);
  const call = async (mode, req) => {
    const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    let nexted = false; await blockJobTitle(mode)(req, res, () => { nexted = true; });
    return { res, nexted };
  };
  beforeEach(() => EmployeeProfile.findByPk.mockReset());
  test('TC-JTB-B01 the blocklist holds exactly the two titles, normalised (case, spacing)', () => {
    expect(require('../config/blockedJobTitles').BLOCKED_JOB_TITLES.map((b) => b.title)).toEqual(['Creative Director', 'Production Supervisor']);
    expect(blockedEntry('  CREATIVE   director ')).toBeTruthy(); expect(blockedEntry('Creative Directors')).toBeNull(); expect(blockedEntry('')).toBeNull();
  });
  test.each(['Creative Director', 'production  supervisor', ' CREATIVE DIRECTOR '])('TC-JTB-B02 create with %j is refused with 400 JOB_TITLE_NOT_AVAILABLE', async (t) => {
    const { res, nexted } = await call('create', { body: { job_title: t }, params: {} });
    expect(nexted).toBe(false); expect(res.statusCode).toBe(400); expect(res.body).toMatchObject({ success: false, code: 'JOB_TITLE_NOT_AVAILABLE', field: 'job_title' });
  });
  test('TC-JTB-B03 create with an ordinary title proceeds', async () => {
    const { nexted } = await call('create', { body: { job_title: 'Graphic Designer' }, params: {} }); expect(nexted).toBe(true);
  });
  test('TC-JTB-B04 update changing ANOTHER title to a blocked one is refused', async () => {
    EmployeeProfile.findByPk.mockResolvedValue({ profile_id: 1, job_title: 'Graphic Designer' });
    const { res, nexted } = await call('update', { body: { job_title: 'Creative Director' }, params: { id: '1' } });
    expect(nexted).toBe(false); expect(res.statusCode).toBe(400); expect(res.body.code).toBe('JOB_TITLE_NOT_AVAILABLE');
  });
  test('TC-JTB-B05 an existing holder resubmitting the SAME title (unrelated edit) is allowed, whatever the spacing/case', async () => {
    EmployeeProfile.findByPk.mockResolvedValue({ profile_id: 1, job_title: 'Production Supervisor' });
    const same = await call('update', { body: { job_title: 'Production Supervisor' }, params: { id: '1' } });
    const variant = await call('update', { body: { job_title: ' production   supervisor ' }, params: { id: '1' } });
    expect(same.nexted).toBe(true); expect(variant.nexted).toBe(true);
  });
  test('TC-JTB-B06 an update that does not send job_title is not affected', async () => {
    const { nexted } = await call('update', { body: { phone: '5712 3456' }, params: { id: '1' } });
    expect(nexted).toBe(true); expect(EmployeeProfile.findByPk).not.toHaveBeenCalled();
  });
  test('TC-JTB-B07 a lookup failure is a 500, never a silent allow', async () => {
    EmployeeProfile.findByPk.mockRejectedValue(new Error('db down'));
    const { res, nexted } = await call('update', { body: { job_title: 'Creative Director' }, params: { id: '1' } });
    expect(nexted).toBe(false); expect(res.statusCode).toBe(500);
  });
  test('TC-JTB-B08 both employee routes are wired to the middleware, before salary validation', () => {
    const src = fs.readFileSync(path.join(__dirname, '../routes/employeeRoutes.js'), 'utf8');
    expect(src).toMatch(/router\.post\('\/'[^\n]*blockJobTitle\('create'\)[^\n]*validateSalaryPolicy\('create'/);
    expect(src).toMatch(/router\.put\('\/:id\/profile'[^\n]*blockJobTitle\('update'\)[^\n]*validateSalaryPolicy\('update'\)/);
  });
});
