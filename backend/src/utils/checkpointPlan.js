// =============================================================================
// src/utils/checkpointPlan.js
// Calendar-month checkpoint schedule, identical to the one employeeController builds when it
// creates an employee (CHECKPOINT_MATRIX, addCalendarMonths, "Month N Review" / "Month N Final
// Checkpoint", day_number = N * 30 as an approximate display/sorting value).
// Used by the demonstration seed and its correction script; a route-level test compares this
// output with what the production create-employee endpoint writes. FR-11 | Objective 2
// =============================================================================
const { addCalendarMonths } = require('./probationOptions');

const CHECKPOINT_MATRIX = Object.freeze({ 1: [1], 2: [1, 2], 3: [1, 2, 3], 6: [2, 4, 6], 12: [3, 6, 9, 12] });

/** [{ checkpoint_label, day_number, due_date }] for a start date ('YYYY-MM-DD') and 3/6/12 months. */
function buildCheckpointPlan(startDate, probationMonths) {
  const offsets = CHECKPOINT_MATRIX[probationMonths];
  if (!offsets) throw new Error(`Unsupported probation duration: ${probationMonths}`);
  return offsets.map((monthOffset, idx) => ({
    checkpoint_label: idx === offsets.length - 1 ? `Month ${monthOffset} Final Checkpoint` : `Month ${monthOffset} Review`,
    day_number: monthOffset * 30,
    due_date: addCalendarMonths(String(startDate).slice(0, 10), monthOffset),
  }));
}

module.exports = { buildCheckpointPlan, CHECKPOINT_MATRIX };
