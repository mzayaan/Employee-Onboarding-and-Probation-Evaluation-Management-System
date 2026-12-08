// =============================================================================
// src/lib/probationOptions.js
// Probation-duration options for NEW employees (R4).
// New selections: 3, 6 or 12 calendar months. 1- and 2-month probation remains
// readable on historical records but cannot be chosen for a new employee.
// Mirrors backend utils/probationOptions.js.
// =============================================================================

export const PROBATION_DURATION_OPTIONS = [
  { value: '3',  label: '3 Months'  },
  { value: '6',  label: '6 Months'  },
  { value: '12', label: '12 Months' },
]

// Evaluation checkpoint month offsets. 1 and 2 are retained only so that a
// historical record can still be previewed; they are not offered for selection.
export const CHECKPOINT_MATRIX = { 1: [1], 2: [1, 2], 3: [1, 2, 3], 6: [2, 4, 6], 12: [3, 6, 9, 12] }

export const DEFAULT_PROBATION_MONTHS = '3'

// ── Contract form: which duration control applies (R4) ───────────────────────
// Months that may already exist on historical records (adds 1 and 2).
const LEGACY_MONTHS = [1, 2, 3, 6, 12]

/** Adds calendar months to 'YYYY-MM-DD', clamping month-end overflow. */
export function addCalendarMonths(baseDateStr, months) {
  const [year, monthNum, day] = String(baseDateStr).slice(0, 10).split('-').map(Number)
  const total  = (monthNum - 1) + months
  const ty     = year + Math.floor(total / 12)
  const tm     = total % 12
  const dim    = new Date(ty, tm + 1, 0).getDate()
  return `${ty}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(day, dim)).padStart(2, '0')}`
}

/** Months (1, 2, 3, 6 or 12) that map start to end exactly, else null. */
export function deriveProbationMonths(startDate, endDate) {
  if (!startDate || !endDate) return null
  const start = String(startDate).slice(0, 10)
  const end   = String(endDate).slice(0, 10)
  return LEGACY_MONTHS.find((m) => addCalendarMonths(start, m) === end) ?? null
}

/**
 * Decides how the contract form treats probation duration.
 *   'new'         no probation period yet: choose 3, 6 or 12.
 *   'established' an unextended (ACTIVE) period whose duration is readable,
 *                 including a historical 1-/2-month period: shown read-only,
 *                 never replaced by a 3/6/12 choice.
 *   'inherit'     any other period (extended, confirmed, completed...): its end
 *                 date may have been moved by an approved extension, so the
 *                 duration is NOT inferred from the dates here.
 * For 'established' and 'inherit' the form sends no duration: the server derives
 * the original duration from the evaluation schedule.
 */
export function contractProbationChoice(probationPeriods) {
  const live = (probationPeriods ?? []).filter((p) => p.status !== 'CANCELLED')
  if (live.length === 0) return { mode: 'new', months: null }
  const root = [...live].sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)))[0]
  if (root.status !== 'ACTIVE') return { mode: 'inherit', months: null }
  const months = deriveProbationMonths(root.start_date, root.end_date)
  return months === null ? { mode: 'inherit', months: null } : { mode: 'established', months }
}
