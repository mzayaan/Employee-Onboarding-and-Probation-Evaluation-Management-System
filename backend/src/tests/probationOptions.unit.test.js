// =============================================================================
// src/tests/probationOptions.unit.test.js
// R4 — pure unit tests for utils/probationOptions.js
// =============================================================================

const {
  SELECTABLE_PROBATION_MONTHS,
  LEGACY_PROBATION_MONTHS,
  addCalendarMonths,
  isSelectableProbationMonths,
  matchProbationMonths,
  validateNewProbationSelection,
} = require('../utils/probationOptions');

describe('probationOptions — constants', () => {
  test('TC-R4-U-001: new selections are exactly 3, 6, 12', () => {
    expect([...SELECTABLE_PROBATION_MONTHS]).toEqual([3, 6, 12]);
  });
  test('TC-R4-U-002: legacy set still includes 1 and 2 for historical records', () => {
    expect([...LEGACY_PROBATION_MONTHS]).toEqual([1, 2, 3, 6, 12]);
  });
  test('TC-R4-U-003: isSelectableProbationMonths accepts 3/6/12 only', () => {
    expect([3, 6, 12, '3', '12'].every(isSelectableProbationMonths)).toBe(true);
    expect([1, 2, 4, 7, 0, -3, 3.5, 'x', null, undefined].some(isSelectableProbationMonths)).toBe(false);
  });
});

describe('probationOptions — calendar-month arithmetic', () => {
  test.each([
    ['2026-01-31', 1, '2026-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2026-08-31', 6, '2027-02-28'],
    ['2026-11-15', 3, '2027-02-15'],
    ['2026-12-31', 12, '2027-12-31'],
  ])('TC-R4-U-004: %s + %i months = %s', (start, months, expected) => {
    expect(addCalendarMonths(start, months)).toBe(expected);
  });

  test('TC-R4-U-005: a 12-month period is 365 days and is valid (no day-count cap)', () => {
    expect(matchProbationMonths('2026-06-01', '2027-06-01')).toBe(12);
    expect(matchProbationMonths('2026-06-01', '2027-06-02')).toBeNull();
  });

  test('TC-R4-U-006: matchProbationMonths ignores a time suffix and rejects bad input', () => {
    expect(matchProbationMonths('2026-01-01', '2026-07-01T00:00:00.000Z')).toBe(6);
    expect(matchProbationMonths('bad', '2026-07-01')).toBeNull();
    expect(matchProbationMonths(undefined, undefined)).toBeNull();
  });

  test('TC-R4-U-007: legacy candidates can still identify a stored 1- or 2-month period', () => {
    expect(matchProbationMonths('2026-01-01', '2026-02-01', LEGACY_PROBATION_MONTHS)).toBe(1);
    expect(matchProbationMonths('2026-01-01', '2026-03-01', LEGACY_PROBATION_MONTHS)).toBe(2);
    expect(matchProbationMonths('2026-01-01', '2026-02-01')).toBeNull();
  });
});

describe('probationOptions — validateNewProbationSelection', () => {
  test('TC-R4-U-008: valid month selections return null', () => {
    expect(validateNewProbationSelection({ start_date: '2026-01-01', probation_duration_months: 6 })).toBeNull();
  });
  test('TC-R4-U-009: month and date forms agree', () => {
    expect(validateNewProbationSelection({ start_date: '2026-01-01', probation_end_date: '2026-04-01' })).toBeNull();
    expect(validateNewProbationSelection({ start_date: '2026-01-01', probation_end_date: '2026-04-02' })).toMatch(/3, 6, 12/);
  });
  test('TC-R4-U-010: 1 and 2 months rejected', () => {
    expect(validateNewProbationSelection({ start_date: '2026-01-01', probation_duration_months: 1 })).toMatch(/3, 6, 12/);
    expect(validateNewProbationSelection({ start_date: '2026-01-01', probation_duration_months: 2 })).toMatch(/3, 6, 12/);
  });
  test('TC-R4-U-011: message contains no statutory claim', () => {
    const msg = validateNewProbationSelection({ start_date: '2026-01-01', probation_end_date: '2026-05-05' });
    expect(msg).not.toMatch(/WRA|statutory|s\.13|184/i);
  });
});
