// =============================================================================
// src/lib/salaryEdit.js
// HR profile edit: how the salary input becomes (or does not become) a request field.
// The API distinguishes three intents, so the form must too:
//   unchanged -> key omitted       (stored salary kept; unrelated edits to legacy records stay valid)
//   changed   -> key = the number  (replaces the stored salary)
//   emptied   -> key = null        (explicit clear; only when a salary was stored)
// FR-04 | Objective 1
// =============================================================================

const storedNumber = (stored) =>
  stored === null || stored === undefined || String(stored).trim() === '' ? null : Number(stored)

const cents = (n) => Math.round(n * 100)

/** Stored value (DECIMAL arrives as "10000.00") -> text for the input. */
export const salaryToInput = (stored) => {
  const n = storedNumber(stored)
  return n === null || Number.isNaN(n) ? '' : String(n)
}

/** Fields to merge into the PUT payload: {} (omit), { salary_monthly: n } or { salary_monthly: null }. */
export const salaryPayload = (input, stored) => {
  const was = storedNumber(stored)
  const text = String(input ?? '').trim()
  if (text === '') return was === null ? {} : { salary_monthly: null }
  const n = Number(text)
  if (!Number.isFinite(n)) return { salary_monthly: text } // let the server reject it with its own message
  // Compare in whole cents (DECIMAL(10,2)): "20000.5" in the input equals the stored "20000.50".
  return was !== null && cents(n) === cents(was) ? {} : { salary_monthly: n }
}
