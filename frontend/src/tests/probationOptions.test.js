// R4 — frontend probation options: only 3, 6, 12 are selectable for new employees.
import { describe, it, expect } from 'vitest'
import { PROBATION_DURATION_OPTIONS, CHECKPOINT_MATRIX, DEFAULT_PROBATION_MONTHS } from '@/lib/probationOptions'

describe('probation options (R4)', () => {
  it('offers exactly 3, 6 and 12 months', () => {
    expect(PROBATION_DURATION_OPTIONS.map((o) => o.value)).toEqual(['3', '6', '12'])
  })

  it('does not offer 1 or 2 months', () => {
    const values = PROBATION_DURATION_OPTIONS.map((o) => o.value)
    expect(values).not.toContain('1')
    expect(values).not.toContain('2')
  })

  it('defaults to a selectable value', () => {
    expect(PROBATION_DURATION_OPTIONS.map((o) => o.value)).toContain(DEFAULT_PROBATION_MONTHS)
  })

  it('every selectable option has a checkpoint schedule ending at its own duration', () => {
    for (const o of PROBATION_DURATION_OPTIONS) {
      const offsets = CHECKPOINT_MATRIX[Number(o.value)]
      expect(offsets[offsets.length - 1]).toBe(Number(o.value))
    }
  })

  it('keeps the legacy 1- and 2-month schedules so historical records can still be interpreted', () => {
    expect(CHECKPOINT_MATRIX[1]).toEqual([1])
    expect(CHECKPOINT_MATRIX[2]).toEqual([1, 2])
  })
})

import { contractProbationChoice, deriveProbationMonths } from '@/lib/probationOptions'

describe('contract form probation choice (R4)', () => {
  const period = (start, end, extra = {}) => ({ period_id: 1, start_date: start, end_date: end, status: 'ACTIVE', ...extra })

  it('offers a 3/6/12 selection when the employee has no probation period', () => {
    expect(contractProbationChoice([])).toEqual({ mode: 'new', months: null })
    expect(contractProbationChoice(undefined)).toEqual({ mode: 'new', months: null })
    expect(contractProbationChoice([period('2026-01-01', '2026-02-01', { status: 'CANCELLED' })]).mode).toBe('new')
  })

  it.each([[3, '2026-06-01', '2026-09-01'], [6, '2026-06-01', '2026-12-01'], [12, '2026-06-01', '2027-06-01']])(
    'keeps the established %i-month duration read-only',
    (months, start, end) => {
      expect(contractProbationChoice([period(start, end)])).toEqual({ mode: 'established', months })
    })

  it.each([[1, '2025-01-01', '2025-02-01'], [2, '2025-01-01', '2025-03-01']])(
    'preserves a historical %i-month period instead of forcing a replacement',
    (months, start, end) => {
      expect(contractProbationChoice([period(start, end)])).toEqual({ mode: 'established', months })
    })

  it('does not infer a duration for an extended period; the server derives it', () => {
    expect(contractProbationChoice([period('2026-06-01', '2026-11-30', { status: 'EXTENDED' })]))
      .toEqual({ mode: 'inherit', months: null })
  })

  it('does not read an extension-mutated end date as the original duration (3-month period extended to 6 months of dates)', () => {
    expect(contractProbationChoice([period('2025-10-01', '2026-04-01', { status: 'EXTENDED' })]))
      .toEqual({ mode: 'inherit', months: null })
    expect(contractProbationChoice([period('2025-10-01', '2026-04-01', { status: 'CONFIRMED' })]).mode).toBe('inherit')
  })

  it('handles month-end clamping and ISO date-times', () => {
    expect(deriveProbationMonths('2027-08-31T00:00:00.000Z', '2028-02-29')).toBe(6)
    expect(deriveProbationMonths('2026-06-01', '2026-06-02')).toBeNull()
  })
})
