// =============================================================================
// src/services/referenceFingerprint.js
//
// Canonical content of a reviewed PRB reference, used to bind a salary-band approval to the evidence that was actually
// reviewed. File, code and printed page alone are not enough: the grade text, the printed scale or a qualification
// sentence can be replaced under the same identifiers.
//
// Substantive fields (all compared): prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text,
// qualification, conditional_progression. Generated values (reference_id, band_id, timestamps) and the fields the API
// derives for display (qualification_bar, qualification_bar_source_text, beyond_maximum_progression) are never compared.
// conditional_progression is compared exactly as stored, so a qualification-bar sentence is original evidence too.
// =============================================================================
const crypto = require('crypto');

const FIELDS = ['prb_file', 'source_url', 'prb_grade', 'prb_code', 'printed_page', 'pdf_page', 'scale_text', 'qualification', 'conditional_progression'];
const NUMERIC = new Set(['printed_page', 'pdf_page']);

const norm = (field, v) => {
  if (v === undefined || v === null) return null;
  if (NUMERIC.has(field)) { const n = Number(v); return Number.isFinite(n) ? n : String(v); }
  const s = String(v).replace(/\r\n?/g, '\n');
  return s === '' ? null : s;
};

/** The canonical content object: only substantive fields, normalised, in a fixed order. */
const canonicalReference = (r) => { const o = {}; for (const f of FIELDS) o[f] = norm(f, r ? r[f] : null); return o; };
const canonicalJson = (r) => JSON.stringify(FIELDS.map((f) => canonicalReference(r)[f]));
const fingerprint = (r) => crypto.createHash('sha256').update(canonicalJson(r)).digest('hex');
const identity = (r) => `${r.prb_file}#${r.prb_code || ''}#${Number(r.printed_page)}`;

/** Names the substantive fields that differ between a reviewed and a live reference. */
const differingFields = (reviewed, live) => {
  const a = canonicalReference(reviewed); const b = canonicalReference(live);
  return FIELDS.filter((f) => a[f] !== b[f]);
};

/**
 * Compares the live references of a band with the reviewed ones.
 * Returns null when they are identical in substance, otherwise a readable description of what differs.
 */
const compareReferenceSets = (reviewedRefs, liveRefs) => {
  const rev = reviewedRefs.map((r) => ({ r, fp: fingerprint(r) })).sort((x, y) => x.fp.localeCompare(y.fp));
  const liv = liveRefs.map((r) => ({ r, fp: fingerprint(r) })).sort((x, y) => x.fp.localeCompare(y.fp));
  if (rev.length === liv.length && rev.every((x, i) => x.fp === liv[i].fp)) return null;
  const problems = [];
  const unmatchedLive = liv.filter((l) => !rev.some((x) => x.fp === l.fp));
  const unmatchedRev = rev.filter((x) => !liv.some((l) => l.fp === x.fp));
  for (const x of unmatchedRev) {
    const sameId = unmatchedLive.find((l) => identity(l.r) === identity(x.r));
    if (sameId) problems.push(`${identity(x.r)}: substantive content changed (${differingFields(x.r, sameId.r).join(', ')})`);
    else problems.push(`${identity(x.r)}: reviewed reference is missing from the live band`);
  }
  for (const l of unmatchedLive) {
    if (!unmatchedRev.some((x) => identity(x.r) === identity(l.r))) problems.push(`${identity(l.r)}: live reference was not reviewed`);
  }
  if (!problems.length) problems.push(`reference count differs (reviewed ${rev.length}, live ${liv.length})`);
  return problems.join('; ');
};

module.exports = { FIELDS, canonicalReference, canonicalJson, fingerprint, identity, differingFields, compareReferenceSets };
