// =============================================================================
// src/lib/workSchedule.js
// Pure helpers over the catalogue returned by GET /api/work-schedules. No schedule data lives here.
//
// States for a weekly-hours value (never an invented schedule):
//   ok          the hours are one of the company options: schedule shown
//   missing     no weekly hours recorded
//   unsupported hours recorded but not one of the options (legacy/odd record): needs configuration
// FR-04, FR-12 | Objective 1
// =============================================================================

/** Number for a stored/entered value ("40", "40.0", 40) or null when blank/invalid. */
export const hoursToNumber = (value) => {
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (String(value).trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** { state, hours, schedule } for a weekly-hours value against the catalogue. */
export const resolveSchedule = (catalogue, value) => {
  const hours = hoursToNumber(value)
  if (hours === null) return { state: 'missing', hours: null, schedule: null }
  const schedule = (catalogue?.schedules || []).find((s) => s.weekly_hours === hours) || null
  return schedule ? { state: 'ok', hours, schedule } : { state: 'unsupported', hours, schedule: null }
}

const DAY_ORDER = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
const SHORT = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' }

/** "Mon-Fri" for a consecutive run, otherwise a comma list. */
export const formatDays = (codes = []) => {
  const idx = codes.map((c) => DAY_ORDER.indexOf(c)).filter((i) => i >= 0).sort((a, b) => a - b)
  if (idx.length === 0) return ''
  const consecutive = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1)
  return consecutive && idx.length > 1 ? `${SHORT[DAY_ORDER[idx[0]]]}-${SHORT[DAY_ORDER[idx[idx.length - 1]]]}` : idx.map((i) => SHORT[DAY_ORDER[i]]).join(', ')
}

export const formatMinutes = (minutes) => {
  const h = Math.floor(minutes / 60), m = minutes % 60
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')} min`
}

/** "60 min unpaid meal break (12:00-13:00)" lines, or "No scheduled break". */
export const formatBreaks = (schedule) =>
  schedule.breaks?.length
    ? schedule.breaks.map((b) => `${b.minutes} min ${b.paid ? 'paid' : 'unpaid'} ${b.label} (${b.start}-${b.end})`)
    : ['No scheduled break']

/** Option list for a select, straight from the catalogue. */
export const hoursOptions = (catalogue) =>
  (catalogue?.schedules || []).map((s) => ({ value: String(s.weekly_hours), label: `${s.weekly_hours} hours / week` }))
