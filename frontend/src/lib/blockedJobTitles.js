// Job titles that cannot be ASSIGNED for now (new employees, or changing from another title).
// Existing holders keep the title and can save unrelated edits. Mirrors backend/src/config/blockedJobTitles.js
// (a test keeps both identical); the server is the authority, this gives early feedback on the forms.
export const BLOCKED_JOB_TITLES = [
  { title: 'Creative Director',
    reason: 'This job title is not available for new assignments.' },
  { title: 'Production Supervisor',
    reason: 'This job title is temporarily unavailable for new assignments until its scope and salary band are agreed.' },
]

export const normaliseTitle = (t) => String(t ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

/** The blocked entry for a typed title, or null. Case and spacing do not matter, so custom entry cannot bypass it. */
export const blockedEntry = (title) => {
  const n = normaliseTitle(title)
  return n ? BLOCKED_JOB_TITLES.find((b) => normaliseTitle(b.title) === n) || null : null
}

/** Reason to refuse `title`, or '' when allowed. `storedTitle` (edit form) lets an existing holder keep their title. */
export const blockedTitleMessage = (title, storedTitle = '') => {
  const e = blockedEntry(title)
  if (!e) return ''
  if (storedTitle && normaliseTitle(storedTitle) === normaliseTitle(title)) return ''
  return e.reason
}
