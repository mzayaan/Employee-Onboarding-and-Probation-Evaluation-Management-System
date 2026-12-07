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
