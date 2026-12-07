// =============================================================================
// src/middleware/validateProbationBoundary.js
// Probation guards — two independent validators.
//
//  1. validateProbationDuration
//     Validates the probation fields of a new employee request. New probation
//     records may be 3, 6 or 12 calendar months. Month-based input
//     (probation_duration_months) and explicit-date input (probation_end_date)
//     follow the same calendar-month rule from utils/probationOptions.js:
//     an explicit end date must equal start_date + 3, 6 or 12 calendar months,
//     and must agree with probation_duration_months when both are sent.
//     No day-count limit is used. Historical 1- and 2-month records are not
//     affected: this guard only runs when a new employee is created.
//
//  2. enforceProbationClause
//     If a contract is submitted with probation_clause_included = false, the
//     employee is treated as PERMANENT from day one: this middleware sets
//     req.body.employment_status = 'PERMANENT' and
//     req.skipCheckpointGeneration = true.
//
// Usage:
//   router.post('/', authenticate, authorize('HR_ADMIN'), validateNIC, validateProbationDuration, createEmployee);
//   router.post('/contracts', authenticate, authorize('HR_ADMIN'), enforceProbationClause, createContract);
//
// NFR-02 | FR-04 (extended) | FR-11
// =============================================================================

const { validateNewProbationSelection } = require('../utils/probationOptions');

const validateProbationDuration = (req, res, next) => {
  // Only NEW_EMPLOYEE accounts receive a probation period.
  const role = req.body && req.body.role;
  if (role && role !== 'NEW_EMPLOYEE') return next();

  const message = validateNewProbationSelection(req.body || {});
  if (message) {
    return res.status(400).json({ success: false, message });
  }
  next();
};

/**
 * enforceProbationClause
 *
 * A contract without a probation clause means the employee is PERMANENT from
 * day one (company rule implemented in the service layer).
 *
 * When probation_clause_included === false (or the string 'false'):
 *   - Forces req.body.employment_status = 'PERMANENT'
 *   - Sets req.skipCheckpointGeneration = true
 *     (the employee creation service must check this flag before creating
 *      30/60/90-day evaluation checkpoints)
 */
const enforceProbationClause = (req, res, next) => {
  const clauseIncluded = req.body.probation_clause_included;

  // Normalise: accept boolean false or the string 'false'
  const isExcluded =
    clauseIncluded === false ||
    clauseIncluded === 'false' ||
    clauseIncluded === 0;

  if (isExcluded) {
    req.body.employment_status   = 'PERMANENT';
    req.skipCheckpointGeneration = true;
  }

  next();
};

module.exports = { validateProbationDuration, enforceProbationClause };
