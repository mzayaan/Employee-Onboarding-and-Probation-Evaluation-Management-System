// =============================================================================
// src/routes/workScheduleRoutes.js
// Base path: /api/work-schedules
// GET /   any authenticated role   the fixed company schedule for each weekly-hours option (read-only)
// FR-04, FR-12 | Objective 1
// =============================================================================
const express      = require('express');
const router       = express.Router();
const authenticate = require('../middleware/authenticate');
const { listWorkSchedules } = require('../controllers/workScheduleController');

router.get('/', authenticate, listWorkSchedules);

module.exports = router;
