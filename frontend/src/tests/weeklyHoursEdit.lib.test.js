// lib/weeklyHoursEdit: omitted vs changed vs cleared weekly hours (same intent rules as lib/salaryEdit).
// FR-04, FR-12 | Objective 1
import { describe, it, expect } from 'vitest'
import { weeklyHoursToInput, weeklyHoursPayload } from '@/lib/weeklyHoursEdit'

describe('lib/weeklyHoursEdit', () => {
  it('TC-WS-F90: stored DECIMAL strings initialise the input as an option value; null/blank give ""', () => {
    expect(weeklyHoursToInput('40.0')).toBe('40')
    expect(weeklyHoursToInput(35)).toBe('35')
    expect(weeklyHoursToInput('37.5')).toBe('37.5')
    for (const v of [null, undefined, '', '  ']) expect(weeklyHoursToInput(v)).toBe('')
  })
  it('TC-WS-F91: unchanged is omitted, including "40" vs stored "40.0" and legacy 37.5', () => {
    expect(weeklyHoursPayload('40', '40.0')).toEqual({})
    expect(weeklyHoursPayload('40', 40)).toEqual({})
    expect(weeklyHoursPayload('37.5', '37.5')).toEqual({})
  })
  it('TC-WS-F92: a changed value is sent as a number', () => {
    expect(weeklyHoursPayload('35', '40.0')).toEqual({ weekly_working_hours: 35 })
    expect(weeklyHoursPayload('35', null)).toEqual({ weekly_working_hours: 35 })
    expect(weeklyHoursPayload('45', '37.5')).toEqual({ weekly_working_hours: 45 })
  })
  it('TC-WS-F93: emptying a stored value sends null; blank with nothing stored is omitted', () => {
    expect(weeklyHoursPayload('', '40.0')).toEqual({ weekly_working_hours: null })
    expect(weeklyHoursPayload('  ', 40)).toEqual({ weekly_working_hours: null })
    for (const stored of [null, undefined, '', '  ']) expect(weeklyHoursPayload('', stored)).toEqual({})
  })
  it('TC-WS-F94: a non-numeric input is passed through so the server rejects it with its own message', () => {
    expect(weeklyHoursPayload('abc', '40.0')).toEqual({ weekly_working_hours: 'abc' })
  })
})
