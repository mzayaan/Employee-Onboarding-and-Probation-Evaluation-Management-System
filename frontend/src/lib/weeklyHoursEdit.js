// =============================================================================
// src/lib/weeklyHoursEdit.js
// HR profile edit: how the weekly-hours select becomes (or does not become) a request field.
// Same intent rules as lib/salaryEdit.js, so an unrelated edit can never overwrite hours that
// another HR user changed after this form was opened:
//   unchanged -> key omitted        (stored value kept, including legacy values such as 37.5)
//   changed   -> key = the number
//   cleared   -> key = null         (only when a value was stored)
//   blank and nothing stored -> omitted
// FR-04, FR-12 | Objective 1
// =============================================================================
import { hoursToNumber } from '@/lib/workSchedule'

/** Stored value (DECIMAL arrives as "40.0") -> select value ("40"); blank when none. */
export const weeklyHoursToInput = (stored) => {
  const n = hoursToNumber(stored)
  return n === null ? '' : String(n)
}

/** Fields to merge into the PUT payload: {} (omit), { weekly_working_hours: n } or { weekly_working_hours: null }. */
export const weeklyHoursPayload = (input, stored) => {
  const was = hoursToNumber(stored)
  const text = String(input ?? '').trim()
  if (text === '') return was === null ? {} : { weekly_working_hours: null }
  const n = Number(text)
  if (!Number.isFinite(n)) return { weekly_working_hours: text } // let the server reject it with its own message
  return was !== null && n === was ? {} : { weekly_working_hours: n }
}
