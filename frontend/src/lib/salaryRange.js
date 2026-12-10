// =============================================================================
// src/lib/salaryRange.js
// Pure helpers for the salary range control. Money is handled in whole cents and parsed from
// the typed text, so nothing is ever rounded or clamped on the user's behalf (DECIMAL(10,2)).
// FR-04 | Objective 1
// =============================================================================

export const titleKey = (t) => String(t ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

/** Band figure (number or numeric string) -> whole cents. Band figures are whole rupees or two-decimal values. */
export const toCents = (n) => Math.round(Number(n) * 100)

/** Whole cents -> input text with at most two decimals and no trailing zeros ("29215.5", "41080"). */
export const centsToInput = (cents) => {
  const whole = Math.trunc(cents / 100)
  const rest = Math.abs(cents % 100)
  if (rest === 0) return String(whole)
  return `${whole}.${String(rest).padStart(2, '0').replace(/0$/, '')}`
}

/** Parse typed text. { state:'EMPTY' } | { state:'MALFORMED' } | { state:'PRECISION' } | { state:'OK', cents }. */
export const parseSalaryText = (text) => {
  const t = String(text ?? '').trim()
  if (t === '') return { state: 'EMPTY' }
  if (!/^\d+(\.\d+)?$/.test(t)) return { state: 'MALFORMED' }
  const [whole, frac = ''] = t.split('.')
  if (frac.length > 2) return { state: 'PRECISION' }
  return { state: 'OK', cents: Number(whole) * 100 + Number(frac.padEnd(2, '0') || 0) }
}

/**
 * Judge the typed salary. `band` is { min, max } in MUR only when a usable approved band applies; otherwise null.
 * state: EMPTY | MALFORMED | PRECISION | BELOW_CONFIGURED | BELOW_BAND | ABOVE_BAND | OK
 */
export const judgeSalary = (text, band, configuredMinimum) => {
  const p = parseSalaryText(text)
  if (p.state !== 'OK') return { state: p.state }
  if (configuredMinimum !== null && configuredMinimum !== undefined && p.cents < toCents(configuredMinimum)) return { state: 'BELOW_CONFIGURED', cents: p.cents }
  if (band) {
    if (p.cents < toCents(band.min)) return { state: 'BELOW_BAND', cents: p.cents }
    if (p.cents > toCents(band.max)) return { state: 'ABOVE_BAND', cents: p.cents }
  }
  return { state: 'OK', cents: p.cents }
}

/** Slider position for display only: the typed value pulled to the band ends. Never written back to the draft. */
export const sliderPosition = (text, band) => {
  const p = parseSalaryText(text)
  const lo = toCents(band.min); const hi = toCents(band.max)
  const c = p.state === 'OK' ? Math.min(Math.max(p.cents, lo), hi) : lo
  return c / 100
}

/**
 * Reference date for guidance on the CREATE form. Mirrors the backend rule for creation
 * (salaryBandService.referenceDateFor): max(today, start date), where a start date counts only
 * when it is a valid future YYYY-MM-DD. A past, blank or malformed start date means today.
 * The generic guidance endpoint still accepts historical dates; only the create form uses this.
 */
export const createGuidanceDate = (startDate, today = new Date().toISOString().slice(0, 10)) => {
  const valid = typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDate)
    && !Number.isNaN(Date.parse(`${startDate}T00:00:00Z`)) && new Date(`${startDate}T00:00:00Z`).toISOString().slice(0, 10) === startDate
  return valid && startDate > today ? startDate : today
}
