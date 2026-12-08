// =============================================================================
// src/utils/probationOptions.js
// Single source of truth for probation-duration rules.
//
//   SELECTABLE_PROBATION_MONTHS  durations HR may choose for NEW probation
//                                records (3, 6 or 12 calendar months).
//   LEGACY_PROBATION_MONTHS      durations that may already exist on historical
//                                records (adds 1 and 2). Used only to read and
//                                interpret stored data, never to accept a new
//                                selection.
//
// Probation length is always expressed in calendar months. End dates are
// calculated with addCalendarMonths(); no day-count threshold is used.
//
// FR-04 | FR-11 | Objective 2
// =============================================================================

const SELECTABLE_PROBATION_MONTHS = Object.freeze([3, 6, 12]);
const LEGACY_PROBATION_MONTHS     = Object.freeze([1, 2, 3, 6, 12]);

const ISO_DATE_PREFIX = /^(\d{4})-(\d{2})-(\d{2})/;

/** Returns 'YYYY-MM-DD' when value starts with an ISO date, otherwise null. */
function toIsoDate(value) {
  if (typeof value !== 'string') return null;
  const m = ISO_DATE_PREFIX.exec(value.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * Adds calendar months to 'YYYY-MM-DD', clamping month-end overflow
 * (2026-08-31 + 6 months = 2027-02-28).
 */
function addCalendarMonths(baseDateStr, months) {
  const [year, monthNum, day] = baseDateStr.split('-').map(Number);
  const totalMonths  = (monthNum - 1) + months;
  const targetYear   = year + Math.floor(totalMonths / 12);
  const targetMonth  = totalMonths % 12;
  const daysInTarget = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay    = Math.min(day, daysInTarget);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/** True when value is a whole number that may be chosen for a new record. */
function isSelectableProbationMonths(value) {
  const n = Number(value);
  return Number.isInteger(n) && SELECTABLE_PROBATION_MONTHS.includes(n);
}

/**
 * Returns the month count in `candidates` whose calendar-month end date equals
 * endDate for the given startDate, or null when none matches / dates invalid.
 */
function matchProbationMonths(startDate, endDate, candidates = SELECTABLE_PROBATION_MONTHS) {
  const start = toIsoDate(startDate);
  const end   = toIsoDate(endDate);
  if (!start || !end) return null;
  for (const months of candidates) {
    if (addCalendarMonths(start, months) === end) return months;
  }
  return null;
}

/**
 * Validates the probation fields of a NEW record. Returns an error message
 * string, or null when valid. Month-based and explicit-end-date input go
 * through the same calendar-month rule.
 */
function validateNewProbationSelection({ start_date, probation_end_date, probation_duration_months }) {
  const hasMonths = probation_duration_months !== undefined && probation_duration_months !== null && probation_duration_months !== '';
  const hasEnd    = probation_end_date !== undefined && probation_end_date !== null && probation_end_date !== '';
  const allowed   = SELECTABLE_PROBATION_MONTHS.join(', ');

  if (hasMonths && !isSelectableProbationMonths(probation_duration_months)) {
    return `probation_duration_months must be one of: ${allowed}.`;
  }

  if (hasEnd) {
    const start = toIsoDate(start_date);
    const end   = toIsoDate(probation_end_date);
    if (!start || !end) return null; // malformed dates are reported by the caller's date validation
    if (end <= start) return 'probation_end_date must be after start_date.';
    const matched = matchProbationMonths(start, end);
    if (matched === null) {
      return `probation_end_date must be exactly ${allowed} calendar months after start_date.`;
    }
    if (hasMonths && matched !== Number(probation_duration_months)) {
      return 'probation_end_date does not match probation_duration_months.';
    }
  }
  return null;
}

module.exports = {
  SELECTABLE_PROBATION_MONTHS,
  LEGACY_PROBATION_MONTHS,
  toIsoDate,
  addCalendarMonths,
  isSelectableProbationMonths,
  matchProbationMonths,
  validateNewProbationSelection,
};
