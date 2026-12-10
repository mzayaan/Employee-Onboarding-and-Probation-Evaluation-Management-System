// Approved SYNTHETIC bands for isolated tests only. These are not company data and are never loaded into a database.
const ref = { prb_file: 'synthetic.pdf', source_url: 'https://example.test/synthetic.pdf', prb_grade: 'Synthetic Comparator (TEST 1)',
  prb_code: 'T1', printed_page: 1, conditional_progression: 'Rs 99,999 on a condition (not part of the band)' }
const NOTE = 'PRB 2026 is a public-sector pay reference. It is not a statutory minimum or a private-sector pay rule.'
export const BANDS = {
  'test clerk': { job_title: 'Test Clerk', min: 20000, max: 30000, cls: 'DIRECT' },
  'test wide': { job_title: 'Test Wide', min: 29215.5, max: 50100.25, cls: 'APPROXIMATE' },
  'test fixed': { job_title: 'Test Fixed', min: 25000.5, max: 25000.5, cls: 'COMPANY_SET' },
  'test low': { job_title: 'Test Low', min: 15000, max: 40000, cls: 'WEAK' },          // minimum below the configured 17,745
  'test tiny': { job_title: 'Test Tiny', min: 9000, max: 12000, cls: 'WEAK' },         // maximum below the configured 17,745
}
export const UNAVAILABLE = {
  'test proposed': 'AWAITING_APPROVAL', 'test expired': 'EXPIRED', 'test future': 'NOT_YET_EFFECTIVE',
  'test retired': 'RETIRED', 'test none': 'NONE',
}
const CONFIGURED = 17745
export const guidanceFor = (title, over = {}) => {
  const key = String(title).trim().replace(/\s+/g, ' ').toLowerCase()
  const base = {
    job_title: title, reference_date: '2026-12-09',
    configured_minimum: { value: CONFIGURED, effective_date: '2026-01-01' },
    enforcement: { active: false, enforcement_from: null, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN' },
    availability: 'NONE', minimum_conflict: null, band: null,
  }
  const b = BANDS[key]
  if (b) {
    const conflict = b.max < CONFIGURED ? 'MAX_BELOW_CONFIGURED' : b.min < CONFIGURED ? 'MIN_BELOW_CONFIGURED' : null
    return { ...base, availability: 'AVAILABLE',
      minimum_conflict: conflict ? { kind: conflict, band_min_mur: b.min, band_max_mur: b.max, configured_minimum: CONFIGURED } : null,
      band: { band_id: 1, job_title: b.job_title, band_min_mur: b.min, band_max_mur: b.max, effective_from: '2026-01-01', effective_to: null,
        mapping_class: b.cls, references: [ref], reference_note: NOTE }, ...over }
  }
  return { ...base, availability: UNAVAILABLE[key] || 'NONE', ...over }
}
