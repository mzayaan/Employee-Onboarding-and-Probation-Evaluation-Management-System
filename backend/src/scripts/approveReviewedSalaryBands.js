// =============================================================================
// src/scripts/approveReviewedSalaryBands.js
//
// Approves the reviewed salary bands THROUGH THE EXISTING SYSTEM_ADMIN API (POST /api/salary-bands/:id/approve),
// so the real actor, approval time and a SALARY_BAND_APPROVED audit entry are written by the application itself.
// It never touches the database directly and never sets an approver id.
//
//   node src/scripts/approveReviewedSalaryBands.js --base=http://localhost:5056 --email=<system admin e-mail> \
//        [--manifest=<json>] [--dry-run] [--log=<file.json>]
//   The SYSTEM_ADMIN password is read from the APPROVER_PASSWORD environment variable (never printed or logged).
//
// Safety:
//   * every manifest entry must exist as exactly one PROPOSED band with identical title, minimum, maximum,
//     mapping class, scale key and effective date, and no entry may be WEAK unless the manifest itself declares
//     "allow_weak": true (the user's explicit authorisation for that manifest); otherwise NOTHING is approved;
//   * when an entry lists expected_references, the band's live references must match them exactly (file, code, printed page),
//     so a replaced comparator can never be approved while its obsolete evidence is still attached;
//   * when an entry lists reviewed_references (the full canonical content), approval is bound to that CONTENT, not only to
//     file/code/page: grade, source URL, PDF page, printed scale, qualification and progression text must be unchanged
//     (generated ids and timestamps are ignored). A manifest that sets "require_reference_fingerprints": true must provide
//     it for every entry. Any difference stops the WHOLE batch before the first approval, naming the band and the fields;
//   * titles listed in the manifest's excluded_titles must not appear among the bands to approve;
//   * --groups=A,B approves only the entries whose group is listed (default: every entry);
//   * bands are approved one at a time, in manifest order; the first non-200 response stops the run
//     (no retry, no skipping) and the log shows exactly which were approved before it;
//   * confirmed approvals are written to --log after each one; a dropped connection (no HTTP response) is recorded as
//     outcome UNCERTAIN with the transport error, because the server may have applied that approval. The same applies
//     to a 200 whose body cannot be read or whose confirmation (data.approved_by / approved_at) is missing: UNCERTAIN, with the HTTP status;
//   * "Enforcement from" is never sent; salary_policy_settings is not read or written.
// =============================================================================
const fs = require('fs');
const path = require('path');
const { compareReferenceSets } = require('../services/referenceFingerprint');

const arg = (n) => { const h = process.argv.find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null; };
const flag = (n) => process.argv.includes(`--${n}`);

// Returns { status, json }. A body that arrives intact but is not JSON gives json = null (callers validate what they need).
// A body that cannot be READ (disconnect mid-body) is propagated as an error carrying httpStatus, EXCEPT on a non-200
// response: an HTTP error is already a definite answer, so an unreadable error body keeps the existing json = null behaviour.
async function call(base, token, method, url, body) {
  const res = await fetch(`${base}${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let text = '';
  try { text = await res.text(); } catch (err) {
    if (res.status !== 200) return { status: res.status, json: null };
    err.httpStatus = res.status; err.phase = 'response-body-read'; throw err;
  }
  let json = null; try { json = JSON.parse(text); } catch (_) { /* intact but not JSON */ }
  return { status: res.status, json };
}

const RECONCILE = 'The approval may or may not have been applied. Before any rerun, check this band\'s status and its SALARY_BAND_APPROVED audit row, and reconcile the progress log with the database.';
const errText = (err) => {
  const cause = err && err.cause ? `${err.cause.code || err.cause.name || ''} ${err.cause.message || ''}`.trim() : '';
  return [err && err.message, cause].filter(Boolean).join(': ') || 'unknown error';
};

async function main() {
  const base = arg('base'); const email = arg('email'); const password = process.env.APPROVER_PASSWORD;
  if (!base || !email || !password) throw new Error('Usage: --base=<url> --email=<system admin> with APPROVER_PASSWORD set.');
  const manifest = JSON.parse(fs.readFileSync(arg('manifest') || path.join(__dirname, 'data', 'salary_approval_manifest_2026.json'), 'utf8'));
  const only = arg('groups') ? arg('groups').split(',').map((x) => x.trim()).filter(Boolean) : null;
  const entries = only ? manifest.bands.filter((m) => only.includes(m.group)) : manifest.bands;
  const excluded = new Set((manifest.excluded_titles || []).map((t) => String(t).trim().toLowerCase()));
  const log = { base, approver_email: email, started_at: new Date().toISOString(), dry_run: flag('dry-run'), approved: [], failed: null };
  const save = () => { if (arg('log')) fs.writeFileSync(arg('log'), JSON.stringify(log, null, 2)); };

  const login = await call(base, null, 'POST', '/api/auth/login', { email, password });
  const token = login.json?.token || login.json?.data?.token;
  if (login.status !== 200 || !token) throw new Error(`Login failed (HTTP ${login.status}).`);
  const me = login.json?.user || login.json?.data?.user || {};
  if ((me.role || '') !== 'SYSTEM_ADMIN') throw new Error(`Refusing to run: signed-in role is ${me.role || 'unknown'}, not SYSTEM_ADMIN.`);
  log.approver_user_id = me.user_id ?? null;

  const list = await call(base, token, 'GET', '/api/salary-bands?status=PROPOSED');
  if (list.status !== 200) throw new Error(`Could not list bands (HTTP ${list.status}).`);
  const byTitle = new Map();
  for (const b of list.json.data) { const k = b.job_title; byTitle.set(k, [...(byTitle.get(k) || []), b]); }

  // Verify everything BEFORE approving anything.
  const plan = [];
  for (const m of entries) {
    if (excluded.has(String(m.title).trim().toLowerCase())) throw new Error(`${m.title}: this title is listed as excluded in the manifest and cannot be approved.`);
    if (m.class === 'WEAK' && manifest.allow_weak !== true) throw new Error(`${m.title}: WEAK bands are not authorised in this batch.`);
    const hits = (byTitle.get(m.title) || []).filter((b) => String(b.effective_from).slice(0, 10) === m.effective_from);
    if (hits.length !== 1) throw new Error(`${m.title}: expected exactly one PROPOSED band effective ${m.effective_from}, found ${hits.length}.`);
    const b = hits[0];
    if (Number(b.band_min_mur) !== m.min || Number(b.band_max_mur) !== m.max || b.mapping_class !== m.class || b.prb_scale_key !== m.scale_key) {
      throw new Error(`${m.title}: live band (${b.band_min_mur}-${b.band_max_mur} ${b.mapping_class} ${b.prb_scale_key}) differs from the reviewed manifest.`);
    }
    if (!Array.isArray(b.references) || b.references.length === 0) throw new Error(`${m.title}: band has no PRB reference.`);
    if (Array.isArray(m.expected_references)) {
      const key = (r) => `${r.prb_file}#${r.prb_code || ''}#${Number(r.printed_page)}`;
      const live = b.references.map(key).sort(); const want = m.expected_references.map(key).sort();
      if (live.length !== want.length || live.some((k, i) => k !== want[i])) {
        throw new Error(`${m.title}: live references (${live.join('; ')}) differ from the reviewed references (${want.join('; ')}); obsolete or missing evidence.`);
      }
    }
    if (manifest.require_reference_fingerprints === true && !Array.isArray(m.reviewed_references)) {
      throw new Error(`${m.title}: the manifest requires reviewed_references (canonical reference content) for every band.`);
    }
    if (Array.isArray(m.reviewed_references)) {
      const diff = compareReferenceSets(m.reviewed_references, b.references);
      if (diff) throw new Error(`${m.title}: live reference content differs from the reviewed evidence: ${diff}. Nothing was approved.`);
    }
    plan.push({ m, id: b.band_id });
  }
  log.verified = plan.length;
  if (flag('dry-run')) { log.finished_at = new Date().toISOString(); save(); console.log(`DRY RUN OK: ${plan.length} bands verified, none approved.`); return; }

  for (const p of plan) {
    let r;
    try {
      r = await call(base, token, 'POST', `/api/salary-bands/${p.id}/approve`, {});
      if (r.status === 200) {
        // The success confirmation must be well formed INSIDE the guarded path: an unreadable or empty body is not a confirmation.
        const d = r.json && r.json.data;
        if (!d || typeof d !== 'object' || d.approved_by == null || !d.approved_at) {
          const e = new Error('Approval confirmation missing or malformed in a 200 response (expected data.approved_by and data.approved_at).');
          e.httpStatus = 200; e.phase = 'confirmation'; throw e;
        }
      }
    } catch (err) {
      // The server MAY have applied the approval. Whether no response arrived at all, or the response was unreadable
      // or unconfirmed, this band is UNCERTAIN: record it, stop, never retry, never continue to the next band.
      const received = err && err.httpStatus;
      log.failed = {
        band_id: p.id, title: p.m.title, outcome: 'UNCERTAIN',
        ...(received ? { http_status: received, response_phase: err.phase, response_error: errText(err) } : { transport_error: errText(err) }),
        note: RECONCILE, reconciliation: RECONCILE,
      };
      log.finished_at = new Date().toISOString(); save();
      const what = received ? `HTTP ${received} received but ${err.phase} failed: ${errText(err)}` : `no response received (${errText(err)})`;
      console.error(`STOPPED at "${p.m.title}" (band ${p.id}): outcome UNCERTAIN, ${what}. ${log.approved.length} approvals confirmed before the stop; nothing retried. Verify band ${p.id} (status and audit row) before rerunning.`);
      process.exit(1);
    }
    if (r.status !== 200) {
      log.failed = { band_id: p.id, title: p.m.title, http_status: r.status, message: r.json?.message || null };
      log.finished_at = new Date().toISOString(); save();
      console.error(`STOPPED at "${p.m.title}" (band ${p.id}): HTTP ${r.status} ${r.json?.message || ''}. ${log.approved.length} approved before the stop; nothing retried.`);
      process.exit(1);
    }
    log.approved.push({ band_id: p.id, title: p.m.title, approved_by: r.json.data.approved_by, approved_at: r.json.data.approved_at });
    save();   // persist confirmed progress after every approval
  }
  log.finished_at = new Date().toISOString(); save();
  console.log(`Approved ${log.approved.length} bands as user ${log.approver_user_id}.`);
}
main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
