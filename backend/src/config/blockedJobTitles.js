// =============================================================================
// src/config/blockedJobTitles.js
//
// Job titles that must not be ASSIGNED to employees for now. Applies to:
//   * creating an employee with the title, and
//   * changing an existing employee's title FROM another title TO the blocked title.
// It never touches an existing holder: an employee who already has the title keeps it and can save
// unrelated edits (the title is unchanged). It does not change salary bands, contracts or stored salaries.
//
// This list is mirrored for early feedback in frontend/src/lib/blockedJobTitles.js; a test checks both stay identical.
// The server (middleware/blockJobTitle.js) is the authority: the forms are convenience only.
// =============================================================================
const BLOCKED_JOB_TITLES = [
  { title: 'Creative Director',
    reason: 'This job title is not available for new assignments.' },
  { title: 'Production Supervisor',
    reason: 'This job title is temporarily unavailable for new assignments until its scope and salary band are agreed.' },
];

// Same normalisation as salary bands: trim, collapse spaces, lower case.
const normaliseTitle = (t) => String(t === undefined || t === null ? '' : t).trim().replace(/\s+/g, ' ').toLowerCase();

const blockedEntry = (title) => {
  const n = normaliseTitle(title);
  return n ? BLOCKED_JOB_TITLES.find((b) => normaliseTitle(b.title) === n) || null : null;
};

module.exports = { BLOCKED_JOB_TITLES, blockedEntry, normaliseTitle };
