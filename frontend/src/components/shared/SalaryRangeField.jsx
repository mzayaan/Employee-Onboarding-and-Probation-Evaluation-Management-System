// =============================================================================
// src/components/shared/SalaryRangeField.jsx
// Monthly salary control for HR: a numeric input and, when an approved company band applies, a range
// slider bounded by the band's minimum and maximum (MUR). Both edit the same draft value.
//
//  * Nothing is rounded or clamped: the typed text is the draft. Malformed input, more than two
//    decimals, values below the configured minimum and values outside the band are flagged on BOTH controls.
//  * Existing out-of-band salaries stay visible and are explained, not rewritten.
//  * The band is labelled "Company salary band — PRB 2026 reference". It is a company reference built
//    from the PRB 2026 public-sector scale, not a statutory private-sector scale.
//  * The server remains the authority on every write.
//
// FR-04 | Objective 1
// =============================================================================
import { useEffect } from 'react'
import { Loader2, AlertTriangle } from 'lucide-react'
import SalaryGuidance from '@/components/shared/SalaryGuidance'
import { useSalaryBandSelection, usableBand } from '@/hooks/useSalaryBandSelection'
import { judgeSalary, sliderPosition, centsToInput, parseSalaryText, toCents } from '@/lib/salaryRange'

const mur = (n) => `Rs ${Number(n).toLocaleString('en-MU')}`
const INPUT_BASE = 'w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2'
const OK_CLS = 'border-slate-200 focus:border-blue-400 focus:ring-blue-100'
const BAD_CLS = 'border-red-400 focus:border-red-500 focus:ring-red-100'

const UNAVAILABLE = {
  NONE: 'No company salary band exists for this job title yet, so there is no range to select. Enter the salary manually.',
  AWAITING_APPROVAL: 'A band has been proposed for this job title but a System Administrator has not approved it, so it is not used. Enter the salary manually.',
  EXPIRED: 'The approved band for this job title has expired for the reference date, so it is not used. Enter the salary manually.',
  NOT_YET_EFFECTIVE: 'The approved band for this job title is not yet in effect on the reference date, so it is not used. Enter the salary manually.',
  RETIRED: 'The band for this job title has been retired, so it is not used. Enter the salary manually.',
  NOT_INSTALLED: 'Company salary bands are not installed in this database yet. Enter the salary manually.',
}

const PROBLEM = {
  MALFORMED: () => 'Enter a valid amount in rupees, for example 25000 or 25000.50.',
  PRECISION: () => 'Use at most two decimal places. The amount is not rounded for you.',
  BELOW_CONFIGURED: (ctx) => `This is below the configured minimum salary of ${mur(ctx.configured)}.`,
  BELOW_BAND: (ctx) => `This is below the band minimum of ${mur(ctx.band.min)}.`,
  ABOVE_BAND: (ctx) => `This is above the band maximum of ${mur(ctx.band.max)}.`,
}

export default function SalaryRangeField({
  id, value, setValue, jobTitle, date, storedTitle, storedSalary, onBlockingChange, inputClassName, debounceMs,
}) {
  const sel = useSalaryBandSelection({ jobTitle, date, storedTitle, storedSalary, value, setValue, debounceMs })
  const { lookup, note, blocking } = sel
  // Tell the page whether Save must wait (a different title's band is still loading).
  useEffect(() => {
    if (onBlockingChange) onBlockingChange(blocking)
    return () => { if (onBlockingChange) onBlockingChange(false) }
  }, [blocking, onBlockingChange])

  const data = lookup.data
  const band = lookup.status === 'ready' ? usableBand(data) : null
  const configured = data?.configured_minimum?.value ?? null
  const verdict = judgeSalary(value, band, configured)
  const stored = parseSalaryText(storedSalary === null || storedSalary === undefined ? '' : String(Number(storedSalary)))
  const typed = parseSalaryText(value)
  const isStoredValue = storedTitle !== undefined && stored.state === 'OK' && typed.state === 'OK' && stored.cents === typed.cents
  const outOfBand = verdict.state === 'BELOW_BAND' || verdict.state === 'ABOVE_BAND' || verdict.state === 'BELOW_CONFIGURED'
  // An existing recorded salary that is out of band is explained (amber), not treated as new bad input.
  const legacy = outOfBand && isStoredValue
  const invalid = ['MALFORMED', 'PRECISION'].includes(verdict.state) || (outOfBand && !legacy)
  const problem = PROBLEM[verdict.state]
    ? PROBLEM[verdict.state]({ band, configured }) : null
  const fixed = band && toCents(band.min) === toCents(band.max)
  const conflict = data?.minimum_conflict
  const msgId = `${id}-status`

  return (
    <div data-testid="salary-range-field">
      <input
        id={id} type="number" min="0" step="0.01" inputMode="decimal"
        value={value} onChange={(e) => setValue(e.target.value)}
        aria-invalid={invalid || legacy ? 'true' : 'false'} aria-describedby={msgId}
        className={inputClassName ? `${inputClassName} ${invalid ? 'border-red-400' : ''}` : `${INPUT_BASE} ${invalid ? BAD_CLS : OK_CLS}`}
      />

      {band && !fixed && !conflict && (
        <div className="mt-2" data-testid="salary-slider-block">
          <input
            type="range" aria-label="Salary within company band"
            min={band.min} max={band.max} step="0.01"
            value={sliderPosition(value, band)}
            onChange={(e) => setValue(centsToInput(Math.round(Number(e.target.value) * 100)))}
            aria-invalid={invalid || legacy ? 'true' : 'false'} aria-describedby={msgId}
            className={`w-full ${invalid ? 'accent-red-500' : legacy ? 'accent-amber-500' : 'accent-blue-600'}`}
          />
          <div className="flex justify-between text-xs text-slate-500">
            <span data-testid="band-min">{mur(band.min)}</span><span data-testid="band-max">{mur(band.max)}</span>
          </div>
        </div>
      )}
      {band && fixed && (
        <p className="mt-2 text-xs text-slate-600" data-testid="salary-fixed">
          Fixed company salary for this job title: <strong>{mur(band.min)}</strong> (the band minimum and maximum are equal, so there is no range to slide).
        </p>
      )}

      <div id={msgId} className="mt-1 space-y-1 text-xs" aria-live="polite">
        {lookup.status === 'loading' && (
          <p className="flex items-center gap-1 text-slate-500" data-testid="salary-band-loading">
            <Loader2 className="h-3 w-3 animate-spin" /> Loading the company salary band for this job title…
            {blocking && ' Saving is paused until it has loaded.'}
          </p>
        )}
        {lookup.status === 'error' && (
          <p className="text-amber-700" data-testid="salary-band-error">
            The company salary band could not be loaded. The salary is left as it is and can still be edited; the server checks it when you save.{' '}
            <button type="button" className="underline" onClick={lookup.retry}>Try again</button>
          </p>
        )}
        {lookup.status === 'ready' && !band && !conflict && (
          <p className="text-slate-600" data-testid="salary-band-unavailable">{UNAVAILABLE[data.availability] || UNAVAILABLE.NONE}</p>
        )}
        {conflict && (
          <p className="flex items-start gap-1 text-amber-700" data-testid="salary-band-conflict">
            <AlertTriangle className="mt-0.5 h-3 w-3 flex-shrink-0" />
            The sourced band ({mur(conflict.band_min_mur)} – {mur(conflict.band_max_mur)}) conflicts with the configured minimum salary of {mur(conflict.configured_minimum)}.
            No salary was filled in and no figure was changed. Enter the salary manually, or have the band or the configured minimum reviewed.
          </p>
        )}
        {note?.kind === 'AUTO' && (
          <p className="text-blue-700" data-testid="salary-auto-note">
            Salary set to the minimum of the {note.title} band. Review it before saving.
          </p>
        )}
        {note?.kind === 'RESTORED' && <p className="text-slate-600">Salary restored to the recorded value for this job title.</p>}
        {note?.kind === 'CLEARED_AUTO' && <p className="text-slate-600">The salary suggested for the previous job title was removed because this one has no usable band.</p>}
        {legacy && (
          <p className="text-amber-700" data-testid="salary-legacy-note">
            The recorded salary is outside this band. It is kept as recorded and is only checked if you change the job title or the salary.
          </p>
        )}
        {invalid && problem && <p className="text-red-600" role="alert" data-testid="salary-invalid">{problem}</p>}
      </div>

      {lookup.status === 'ready' && <SalaryGuidance jobTitle={jobTitle} data={data} />}
    </div>
  )
}
