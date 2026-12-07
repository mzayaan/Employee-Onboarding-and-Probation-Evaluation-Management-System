// =============================================================================
// src/lib/probationOptions.js
// Probation-duration options for NEW employees (R4).
// New selections: 3, 6 or 12 calendar months. 1- and 2-month probation remains
// readable on historical records but cannot be chosen for a new employee.
// Mirrors backend utils/probationOptions.js.
// =============================================================================

export const PROBATION_DURATION_OPTIONS = [
  { value: '3',  label: '3 Months'  },
  { value: '6',  label: '6 Months'  },
  { value: '12', label: '12 Months' },
]

// Evaluation checkpoint month offsets. 1 and 2 are retained only so that a
// historical record can still be previewed; they are not offered for selection.
export const CHECKPOINT_MATRIX = { 1: [1], 2: [1, 2], 3: [1, 2, 3], 6: [2, 4, 6], 12: [3, 6, 9, 12] }

export const DEFAULT_PROBATION_MONTHS = '3'
