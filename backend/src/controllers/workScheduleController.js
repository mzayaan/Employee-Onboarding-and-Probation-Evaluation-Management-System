// =============================================================================
// src/controllers/workScheduleController.js
// Read-only catalogue of the fixed company schedule for each weekly-hours option.
// There is deliberately no create/update: times and breaks cannot be set per employee.
// FR-04, FR-12 | Objective 1
// =============================================================================
const policy = require('../config/workSchedulePolicy');

const listWorkSchedules = (req, res) => res.json({ success: true, data: policy.catalogue() });

module.exports = { listWorkSchedules };
