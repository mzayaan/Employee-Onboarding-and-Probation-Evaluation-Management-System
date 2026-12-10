// =============================================================================
// src/hooks/useSalaryBandSelection.js
// Loads the approved company salary band for a job title and, only when HR DELIBERATELY changes the
// title, resets the draft salary to that band's minimum.
//
//  * Lookup identity: a sequence number is advanced on every title/date change and on unmount, so a delayed
//    response for an earlier title can never replace the current title's band, status or error.
//  * Status is derived against the current title: while the settled data belongs to a different title the
//    hook reports "loading" immediately, so an obsolete auto-selected salary cannot be saved meanwhile.
//  * Existing employees (storedTitle given): the draft starts untouched. Nothing is applied on load or refresh.
//    Returning to the stored title restores the stored salary rather than a band minimum.
//  * A band that is not AVAILABLE (missing, proposed, expired, future, retired) or that conflicts with the
//    configured minimum never pre-fills a salary. Figures are never clamped or changed.
//
// FR-04 | Objective 1
// =============================================================================
import { useEffect, useRef, useState } from 'react'
import { getSalaryGuidance } from '@/api/salaryBandApi'
import { titleKey, toCents, centsToInput } from '@/lib/salaryRange'
import { salaryToInput } from '@/lib/salaryEdit'

export function useSalaryBandLookup(jobTitle, date, debounceMs = 400) {
  const key = titleKey(jobTitle)
  const [settled, setSettled] = useState({ key: '', date: undefined, status: 'idle', data: null })
  const [attempt, setAttempt] = useState(0)
  const seq = useRef(0)

  useEffect(() => {
    const mine = ++seq.current
    if (!key) return undefined
    const t = setTimeout(() => {
      getSalaryGuidance(String(jobTitle).trim(), date)
        .then((d) => { if (seq.current === mine) setSettled({ key, date, status: 'ready', data: d }) })
        .catch(() => { if (seq.current === mine) setSettled({ key, date, status: 'error', data: null }) })
    }, debounceMs)
    return () => clearTimeout(t)
    // jobTitle is represented by its normalised key: whitespace-only edits do not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, date, attempt, debounceMs])

  useEffect(() => () => { seq.current += 1 }, [])

  if (!key) return { key: '', date, status: 'idle', data: null, retry: () => setAttempt((n) => n + 1) }
  const current = settled.key === key && settled.date === date
  return {
    key,
    date,
    status: current ? settled.status : 'loading',
    data: current ? settled.data : null,
    retry: () => { setSettled({ key: '', date: undefined, status: 'idle', data: null }); setAttempt((n) => n + 1) },
  }
}

/** True when the response carries a usable approved band: AVAILABLE and consistent with the configured minimum. */
export const usableBand = (data) =>
  !!(data && data.availability === 'AVAILABLE' && data.band && !data.minimum_conflict)
    ? { min: Number(data.band.band_min_mur), max: Number(data.band.band_max_mur) }
    : null

export function useSalaryBandSelection({ jobTitle, date, storedTitle, storedSalary, value, setValue, debounceMs = 400 }) {
  const isEdit = storedTitle !== undefined
  const storedKey = isEdit ? titleKey(storedTitle) : null
  const lookup = useSalaryBandLookup(jobTitle, date, debounceMs)
  const ctxOf = (key, d) => (key ? `${key}|${d ?? ''}` : '')
  // The applied context is title AND reference date. A change of either is a new context to resolve.
  const appliedCtx = useRef(isEdit ? ctxOf(storedKey, date) : '')
  const appliedKey = useRef(isEdit ? storedKey : '')
  const autoValue = useRef(null)        // the value this hook last filled in automatically
  const pendingIntent = useRef(false)   // a lookup failed before an auto-fill for the current context could happen
  const touched = useRef(false)         // HR has entered or cleared the salary since this title/date selection (survives loading, failure and retry)
  const selectedKey = useRef(lookup.key)
  const lastHookValue = useRef(value)   // what the hook itself last wrote, so HR edits can be told apart
  const valueRef = useRef(value)
  valueRef.current = value
  const [note, setNote] = useState(null)
  const [, bump] = useState(0)   // the refs above are not state: bump so `blocking` is recomputed when they change

  const write = (v) => { lastHookValue.current = v; setValue(v) }

  // Any value that did not come from this hook is an HR edit (typing, slider, or an explicit clear).
  useEffect(() => { if (value !== lastHookValue.current) touched.current = true }, [value])

  // The salary-edit intent starts when HR selects a title, NOT when its response settles: the flag is reset here
  // and nowhere else, so an amount entered or cleared while the lookup is loading or failed is still honoured later.
  useEffect(() => {
    if (lookup.key !== selectedKey.current) { selectedKey.current = lookup.key; touched.current = false; pendingIntent.current = false }
  }, [lookup.key])

  useEffect(() => {
    const { key, status, data } = lookup
    const ctx = ctxOf(key, lookup.date)
    // Untouched: HR has not entered or cleared anything since selecting this title, and the draft is empty, the
    // value this hook filled, or (existing employee) the original stored value.
    const untouched = () => !touched.current && (valueRef.current === '' || valueRef.current === autoValue.current
      || (isEdit && valueRef.current === salaryToInput(storedSalary)))
    const dropAuto = () => {
      if (!isEdit && autoValue.current !== null && valueRef.current === autoValue.current) { write(''); setNote({ kind: 'CLEARED_AUTO' }) } else setNote((n) => (n && n.kind === 'CLEARED_AUTO' ? n : null))
      autoValue.current = null
    }
    const fill = (band) => {
      const v = centsToInput(toCents(band.min))
      autoValue.current = v; pendingIntent.current = false
      write(v)
      setNote({ kind: 'AUTO', title: data.band.job_title })
    }
    if (!key) {
      if (appliedCtx.current !== '') { appliedCtx.current = ''; appliedKey.current = ''; pendingIntent.current = false; dropAuto(); bump((n) => n + 1) }
      return
    }
    if (status === 'loading' || status === 'idle') return
    const band = status === 'ready' ? usableBand(data) : null
    const titleChanged = key !== appliedKey.current
    const contextChanged = ctx !== appliedCtx.current

    if (contextChanged) {
      appliedCtx.current = ctx; appliedKey.current = key
      bump((n) => n + 1)
      if (titleChanged) {
        // Deliberate title change.
        if (isEdit && key === storedKey) {
          autoValue.current = null; pendingIntent.current = false
          if (!touched.current) { write(salaryToInput(storedSalary)); setNote({ kind: 'RESTORED' }) }
          return
        }
        // A deliberate title change applies the band minimum unless HR has entered or cleared the salary since selecting it.
        if (band) { if (!touched.current) fill(band); else { pendingIntent.current = false; setNote(null) } return }
        pendingIntent.current = status === 'error'    // remember the intent when the lookup failed, not when there is simply no band
        dropAuto()
        return
      }
      // Same title, new reference date: refresh only an untouched automatic (or empty, never-edited) salary.
      if (isEdit && key === storedKey) { pendingIntent.current = false; return }
      if (band) { if (untouched()) fill(band); else pendingIntent.current = false; return }
      if (status === 'error') { pendingIntent.current = true; return }
      pendingIntent.current = false; dropAuto(); return
    }

    // Same context re-settled, typically a successful retry after a failure: complete the pending intent.
    if (pendingIntent.current && status === 'ready') {
      if (band && untouched()) fill(band); else pendingIntent.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookup.status, lookup.key, lookup.date, lookup.data])

  const pending = lookup.key !== '' && lookup.status === 'loading' && ctxOf(lookup.key, lookup.date) !== appliedCtx.current
  return { lookup, note, blocking: pending, storedKey }
}
