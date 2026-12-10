// =============================================================================
// src/config/employmentClassification.js
//
// Supported values for EmployeeProfile.employment_type and work_schedule_type.
// These mirror the model ENUMs (models/EmployeeProfile.js); a unit test fails if
// they drift apart. HR forms, the update API and tests use this single list.
// No Full-Time/Part-Time hours threshold is defined here or applied anywhere.
// =============================================================================
const EMPLOYMENT_TYPES = Object.freeze([
  'Permanent',
  'Fixed-Term / Contract',
  'Temporary / Agency',
  'Casual',
  'Independent Contractor / Consultant',
]);
const WORK_SCHEDULE_TYPES = Object.freeze(['Full-Time', 'Part-Time']);

module.exports = { EMPLOYMENT_TYPES, WORK_SCHEDULE_TYPES };
