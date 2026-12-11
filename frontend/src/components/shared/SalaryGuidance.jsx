// =============================================================================
// src/components/shared/SalaryGuidance.jsx
// Read-only salary guidance for HR next to a job title / salary field.
//
// Shows the configured minimum salary (a separate rule that always applies) and,
// when a System Administrator has APPROVED a company band for the title, its limits.
// PRB 2026 evidence is labelled as a public-sector reference. Conditional PRB
// progression is listed separately and is NOT part of the band limits.
// Fails quietly: the server remains the authority on every write.
//
// FR-04 | Objective 1
// =============================================================================
import { useEffect, useState } from 'react'
import { Info } from 'lucide-react'
import { getSalaryGuidance } from '@/api/salaryBandApi'

const mur = (n) => `Rs ${Number(n).toLocaleString('en-MU')}`

// Progression BEYOND the printed maximum. The API keeps conditional_progression exactly as stored (original evidence) and
// derives beyond_maximum_progression, which is empty when the stored text only describes crossing a printed qualification bar.
const beyondMaximum = (r) => (r.beyond_maximum_progression !== undefined ? r.beyond_maximum_progression : r.conditional_progression)

export default function SalaryGuidance({ jobTitle, date, data: supplied }) {
  const [fetched, setData] = useState(null)
  const data = supplied !== undefined ? supplied : fetched

  useEffect(() => {
    if (supplied !== undefined) return undefined   // the parent already loaded it: no second request
    const title = (jobTitle || '').trim()
    if (!title) { setData(null); return undefined }
    let cancelled = false
    const t = setTimeout(() => {
      getSalaryGuidance(title, date)
        .then((d) => { if (!cancelled) setData(d) })
        .catch(() => { if (!cancelled) setData(null) })
    }, 400)
    return () => { cancelled = true; clearTimeout(t) }
  }, [jobTitle, date, supplied])

  if (!data) return null
  const { configured_minimum: min, enforcement, band } = data

  return (
    <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600" data-testid="salary-guidance">
      <div className="flex items-start gap-2">
        <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
        <div className="space-y-1">
          {min && (
            <p>
              Configured minimum salary: <strong>{mur(min.value)}</strong> per month (effective {min.effective_date}).
            </p>
          )}
          {band ? (
            <>
              <p>
                Company salary band — PRB 2026 reference for {band.job_title}: <strong>{mur(band.band_min_mur)} – {mur(band.band_max_mur)}</strong>
                {' '}(from {band.effective_from}).
                {enforcement.active
                  ? ' Salaries outside this band are checked when saved.'
                  : ' Guidance only: band checks are not switched on.'}
              </p>
              {band.references.map((r) => (
                <p key={`${r.prb_file}-${r.printed_page}`} className="text-slate-500">
                  Reference: {r.prb_grade}{r.prb_code ? ` (${r.prb_code})` : ''}, printed p.{r.printed_page}
                  {r.source_url && (<> — <a className="underline" href={r.source_url} target="_blank" rel="noreferrer">PRB report</a></>)}
                  {r.qualification_bar && (
                    <><br /><span data-testid="qualification-bar-note">PRB source context: {r.qualification_bar.note}</span></>
                  )}
                  {r.qualification_bar_source_text && (<><br />PRB source context: {r.qualification_bar_source_text}</>)}
                  {r.qualification_bar && !r.qualification_bar_source_text && (
                    <><br /><span data-testid="qualification-bar-condition-unrecorded">No condition for crossing the bar is recorded in the reviewed evidence for this reference.</span></>
                  )}
                  {beyondMaximum(r) && (<><br />Progression outside the band: {beyondMaximum(r)}</>)}
                </p>
              ))}
              <p className="text-slate-500" data-testid="band-mapping">
                {band.mapping_class === 'DIRECT'
                  ? 'Exact match: the PRB 2026 scale carries this job title.'
                  : band.mapping_class === 'COMPANY_SET'
                    ? 'Set by the company rather than taken from a PRB scale.'
                    : `Company approximation: the comparator above is the nearest PRB grade (${String(band.mapping_class || 'unclassified').toLowerCase()} match); role equivalence has not been verified.`}
              </p>
              <p className="text-slate-400">{band.reference_note}</p>
            </>
          ) : (
            <p>
              No approved company band for this job title.
              {enforcement.active && enforcement.unmapped_title_policy === 'BLOCK' ? ' Saving a salary for it is blocked until one is added.' : ''}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
