'use strict';
// =============================================================================
// src/config/workSchedulePolicy.js
// Single source of truth for the fixed company working schedule that belongs to
// each weekly-working-hours option.
//
// Authoritative data: EmployeeProfile.weekly_working_hours (DECIMAL(4,1)). The
// schedule is DERIVED from it on every read and is never stored per employee, so
// two screens can never show different hours for the same person. Contracts carry
// no working-hours field. Nothing here changes Full-Time/Part-Time handling:
// work_schedule_type stays a separate stored value and no threshold is applied.
//
// This is COMPANY POLICY, not a statutory requirement. The Workers' Rights Act 2019
// is not used to justify any row; see docs. Tea breaks are not scheduled or deducted.
//
// Identity of a row:   weekly_hours = working days x (attendance - unpaid break)
//   attendance = finish - start;  the meal break (12:00-13:00, unpaid) applies to
//   every day whose attendance exceeds 4 hours. The table is checked when this
//   module loads, so an inconsistent edit fails fast instead of reaching a screen.
//
// FR-04, FR-12 | NFR-07 | Objective 1
// =============================================================================

const WORKING_DAYS = Object.freeze(['MON', 'TUE', 'WED', 'THU', 'FRI']);
const DAY_NAMES = Object.freeze({ MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday' });

const MEAL_BREAK = Object.freeze({ start: '12:00', end: '13:00', minutes: 60, paid: false, label: 'meal break' });
const MEAL_BREAK_THRESHOLD_MINUTES = 4 * 60; // a day longer than this has the meal break

const POLICY_NOTE =
  'Company working-time schedule. It is a company choice for each weekly-hours option, not a statutory requirement.';

// The only per-option inputs: weekly hours, start and finish. Everything else is derived.
const SOURCE_ROWS = [
  { weekly_hours: 10, start: '09:00', finish: '11:00' },
  { weekly_hours: 15, start: '09:00', finish: '12:00' },
  { weekly_hours: 20, start: '09:00', finish: '13:00' },
  { weekly_hours: 25, start: '09:00', finish: '15:00' },
  { weekly_hours: 30, start: '09:00', finish: '16:00' },
  { weekly_hours: 35, start: '09:00', finish: '17:00' },
  { weekly_hours: 40, start: '08:30', finish: '17:30' },
  { weekly_hours: 45, start: '08:00', finish: '18:00' },
];

const toMinutes = (hhmm) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm));
  if (!m) throw new Error(`workSchedulePolicy: invalid time "${hhmm}"`);
  return Number(m[1]) * 60 + Number(m[2]);
};
const formatHours = (minutes) => {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')} min`;
};

/** Derive one schedule (days, start, finish, break, daily/weekly work) from its source row. */
function buildSchedule({ weekly_hours, start, finish }) {
  const attendance = toMinutes(finish) - toMinutes(start);
  if (attendance <= 0) throw new Error(`workSchedulePolicy: ${weekly_hours} h row finishes before it starts`);
  const hasBreak = attendance > MEAL_BREAK_THRESHOLD_MINUTES;
  const unpaid = hasBreak && !MEAL_BREAK.paid ? MEAL_BREAK.minutes : 0;
  const workPerDay = attendance - unpaid;
  const days = WORKING_DAYS.length;
  return Object.freeze({
    weekly_hours,
    working_days: WORKING_DAYS,
    start,
    finish,
    breaks: Object.freeze(hasBreak ? [Object.freeze({ ...MEAL_BREAK })] : []),
    attendance_minutes: attendance,
    unpaid_break_minutes: unpaid,
    work_minutes_per_day: workPerDay,
    weekly_work_minutes: workPerDay * days,
    arithmetic: `${days} days x (${formatHours(attendance)} - ${unpaid ? formatHours(unpaid) : '0 h'} unpaid break) = ${formatHours(workPerDay * days)}`,
  });
}

/** weekly hours must equal days x (attendance - unpaid breaks); also exposed for tests. */
function checkArithmetic(schedule) {
  return schedule.working_days.length * (schedule.attendance_minutes - schedule.unpaid_break_minutes) === schedule.weekly_hours * 60
    && schedule.weekly_work_minutes === schedule.weekly_hours * 60;
}

const SCHEDULES = Object.freeze(SOURCE_ROWS.map(buildSchedule));
SCHEDULES.forEach((s) => {
  if (!checkArithmetic(s)) {
    throw new Error(`workSchedulePolicy: ${s.weekly_hours} h option does not equal days x (attendance - unpaid break): ${s.arithmetic}`);
  }
});
const BY_HOURS = new Map(SCHEDULES.map((s) => [s.weekly_hours, s]));
const HOURS_OPTIONS = Object.freeze(SCHEDULES.map((s) => s.weekly_hours));

/**
 * Normalise a stored/submitted weekly-hours value (number, "40", "40.0") to a Number, or null when it is
 * blank or not a finite positive number. Does not decide whether the value is a supported option.
 */
function normaliseHours(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const isSupportedHours = (value) => BY_HOURS.has(normaliseHours(value));

/** The fixed schedule for a weekly-hours value, or null (no value, or not one of the options). */
const scheduleForHours = (value) => BY_HOURS.get(normaliseHours(value)) || null;

const hhmm = (t) => t;
/** "Mon-Fri, 08:30-17:30, 60 min unpaid meal break (12:00-13:00), 40 h per week" or an honest unavailable text. */
function describeSchedule(value) {
  const n = normaliseHours(value);
  if (n === null) return 'No weekly working hours recorded.';
  const s = BY_HOURS.get(n);
  if (!s) return `${n} hours per week is not one of the company schedule options: no schedule is defined (needs configuration).`;
  const brk = s.breaks.length
    ? `${s.breaks[0].minutes} min unpaid ${s.breaks[0].label} (${hhmm(s.breaks[0].start)}-${hhmm(s.breaks[0].end)})`
    : 'no scheduled break';
  return `Mon-Fri, ${s.start}-${s.finish}, ${brk}, ${s.weekly_hours} h per week`;
}

/** Public catalogue served by GET /api/work-schedules (read-only; the frontend renders from this). */
const catalogue = () => ({
  working_days: WORKING_DAYS.map((code) => ({ code, name: DAY_NAMES[code] })),
  schedules: SCHEDULES.map((s) => ({
    weekly_hours: s.weekly_hours,
    working_days: s.working_days,
    start: s.start,
    finish: s.finish,
    breaks: s.breaks.map((b) => ({ start: b.start, end: b.end, minutes: b.minutes, paid: b.paid, label: b.label })),
    attendance_minutes: s.attendance_minutes,
    unpaid_break_minutes: s.unpaid_break_minutes,
    work_minutes_per_day: s.work_minutes_per_day,
    weekly_work_minutes: s.weekly_work_minutes,
    arithmetic: s.arithmetic,
  })),
  policy_note: POLICY_NOTE,
});

module.exports = {
  WORKING_DAYS, MEAL_BREAK, POLICY_NOTE, SCHEDULES, HOURS_OPTIONS,
  normaliseHours, isSupportedHours, scheduleForHours, describeSchedule, checkArithmetic, buildSchedule, catalogue,
};
