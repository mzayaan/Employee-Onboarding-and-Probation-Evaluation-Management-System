// =============================================================================
// src/lib/textFieldEdit.js
// HR profile edit: how employment_type, work_schedule_type and work_location become (or do not
// become) request fields. Same intent rules as lib/salaryEdit.js and lib/weeklyHoursEdit.js, so an
// unrelated edit can never overwrite a value another HR user saved after this form was opened:
//   unchanged -> key omitted        (including unchanged legacy values)
//   changed   -> key = the new text (trimmed)
//   cleared   -> key = null         (only when a value was stored)
//   blank and nothing stored -> omitted
// FR-04, FR-12 | Objective 1
// =============================================================================

/** Fields to merge into the PUT payload: {}, { [field]: text } or { [field]: null }. */
export const textFieldPayload = (field, input, stored) => {
  const was = String(stored ?? '').trim()
  const now = String(input ?? '').trim()
  if (now === was) return {}
  return { [field]: now === '' ? null : now }
}

export const CLASSIFICATION_FIELDS = Object.freeze(['employment_type', 'work_schedule_type', 'work_location'])

/** Payload fragment for all three classification fields. */
export const classificationPayload = (form, stored) =>
  CLASSIFICATION_FIELDS.reduce((acc, f) => Object.assign(acc, textFieldPayload(f, form?.[f], stored?.[f])), {})
