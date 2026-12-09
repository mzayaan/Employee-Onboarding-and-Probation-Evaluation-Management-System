// =============================================================================
// src/tests/workSchedule.unit.test.js
// Schedule arithmetic and fallbacks for config/workSchedulePolicy.js.
//   weekly hours = working days x (daily attendance hours - unpaid breaks)
// The schedule is company policy (D04.2 as approved), never presented as statutory.
// FR-04, FR-12 | Objective 1
// =============================================================================
const P = require('../config/workSchedulePolicy');

// Independent restatement of the approved D04.2 table: [weekly hours, start, finish, unpaid break minutes]
const APPROVED = [
  [10, '09:00', '11:00', 0], [15, '09:00', '12:00', 0], [20, '09:00', '13:00', 0],
  [25, '09:00', '15:00', 60], [30, '09:00', '16:00', 60], [35, '09:00', '17:00', 60],
  [40, '08:30', '17:30', 60], [45, '08:00', '18:00', 60],
];
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

describe('Approved schedule table', () => {
  test('TC-WS-001 exactly the eight weekly-hours options exist, in order', () => {
    expect(P.HOURS_OPTIONS).toEqual([10, 15, 20, 25, 30, 35, 40, 45]);
    expect(P.SCHEDULES).toHaveLength(8);
  });
  test.each(APPROVED)('TC-WS-002 %i h: start, finish and unpaid break match the approved table', (h, start, finish, brk) => {
    const s = P.scheduleForHours(h);
    expect(s.start).toBe(start);
    expect(s.finish).toBe(finish);
    expect(s.unpaid_break_minutes).toBe(brk);
    expect(s.working_days).toEqual(['MON', 'TUE', 'WED', 'THU', 'FRI']);
  });
  test.each(APPROVED)('TC-WS-003 %i h: weekly hours = 5 days x (attendance - unpaid break), computed independently', (h, start, finish, brk) => {
    const attendance = mins(finish) - mins(start);
    expect((5 * (attendance - brk)) / 60).toBe(h);
    const s = P.scheduleForHours(h);
    expect(s.weekly_work_minutes).toBe(h * 60);
    expect(P.checkArithmetic(s)).toBe(true);
  });
  test('TC-WS-004 the supervisor example: Mon-Fri 09:00-17:00 with a 1 h unpaid break is 35 h, not 40 h', () => {
    const s = P.buildSchedule({ weekly_hours: 35, start: '09:00', finish: '17:00' });
    expect(s.weekly_work_minutes / 60).toBe(35);
    expect(P.scheduleForHours(40).start).not.toBe('09:00');   // 40 h needs 08:30-17:30
    expect(P.checkArithmetic({ ...s, weekly_hours: 40 })).toBe(false);
  });
  test('TC-WS-005 the unpaid 12:00-13:00 meal break applies only to days longer than 4 hours', () => {
    [10, 15, 20].forEach((h) => expect(P.scheduleForHours(h).breaks).toEqual([]));
    [25, 30, 35, 40, 45].forEach((h) => {
      const b = P.scheduleForHours(h).breaks;
      expect(b).toHaveLength(1);
      expect(b[0]).toMatchObject({ start: '12:00', end: '13:00', minutes: 60, paid: false });
    });
  });
  test('TC-WS-006 a row that breaks the identity is detected', () => {
    const s = P.buildSchedule({ weekly_hours: 40, start: '09:00', finish: '17:00' }); // really 35 h
    expect(P.checkArithmetic(s)).toBe(false);
  });
  test('TC-WS-007 the policy note says company policy, not statutory', () => {
    expect(P.POLICY_NOTE).toMatch(/company/i);
    expect(P.POLICY_NOTE).toMatch(/not a statutory requirement/i);
    expect(JSON.stringify(P.catalogue())).not.toMatch(/Workers' Rights Act|WRA/);
  });
});

describe('Lookup and honest fallbacks', () => {
  test('TC-WS-010 DECIMAL strings and numbers resolve to the same schedule', () => {
    for (const v of [40, '40', '40.0', ' 40 ']) expect(P.scheduleForHours(v)).toBe(P.scheduleForHours(40));
  });
  test('TC-WS-011 missing hours (null, undefined, blank, non-numeric) have no schedule and say so', () => {
    for (const v of [null, undefined, '', '   ', 'abc', NaN, {}, true, 0, -5]) {
      expect(P.scheduleForHours(v)).toBeNull();
      expect(P.describeSchedule(v)).toMatch(/No weekly working hours recorded/);
    }
  });
  test('TC-WS-012 legacy hours that are not an option (37.5, 48, 5) show "needs configuration", never an invented schedule', () => {
    for (const v of [37.5, '37.5', 48, 5, 41]) {
      expect(P.isSupportedHours(v)).toBe(false);
      expect(P.scheduleForHours(v)).toBeNull();
      expect(P.describeSchedule(v)).toMatch(/not one of the company schedule options.*needs configuration/);
    }
  });
  test('TC-WS-013 describeSchedule text for supported options', () => {
    expect(P.describeSchedule(40)).toBe('Mon-Fri, 08:30-17:30, 60 min unpaid meal break (12:00-13:00), 40 h per week');
    expect(P.describeSchedule('20.0')).toBe('Mon-Fri, 09:00-13:00, no scheduled break, 20 h per week');
  });
  test('TC-WS-014 the catalogue lists every option once and carries derived minutes for display', () => {
    const c = P.catalogue();
    expect(c.schedules.map((s) => s.weekly_hours)).toEqual(P.HOURS_OPTIONS);
    c.schedules.forEach((s) => expect(5 * (s.attendance_minutes - s.unpaid_break_minutes)).toBe(s.weekly_hours * 60));
    expect(c.working_days.map((d) => d.code)).toEqual(['MON', 'TUE', 'WED', 'THU', 'FRI']);
  });
  test('TC-WS-015 exported schedules are frozen: no caller can change a row at run time', () => {
    expect(Object.isFrozen(P.SCHEDULES)).toBe(true);
    expect(Object.isFrozen(P.scheduleForHours(40))).toBe(true);
    expect(Reflect.set(P.scheduleForHours(40), 'start', '10:00')).toBe(false);
    expect(P.scheduleForHours(40).start).toBe('08:30');
  });
});
