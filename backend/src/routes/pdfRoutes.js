// =============================================================================
// src/routes/pdfRoutes.js
// PDF evaluation report generation.
// Base path: /api/reports
// FR-15, FR-16 | NFR-02, NFR-03 | Objective 3
// =============================================================================

const express      = require('express');
const { generateReport } = require('../controllers/pdfController');
const authenticate = require('../middleware/authenticate');
const authorize    = require('../middleware/authorize');

const router = express.Router();

// GET /api/reports/period/:periodId
// Generates and streams the internal PDF evaluation report for a probation period.
// HR_ADMIN ONLY (R6). Line managers, Directors, system administrators and employees
// are denied server-side. The same response is used for the in-app preview and for
// saving the file. Requires a Director-APPROVED recommendation and at least one
// COMPLETED evaluation checkpoint (FR-16 business rules).
router.get(
  '/period/:periodId',
  authenticate,
  authorize('HR_ADMIN'),
  generateReport
);

module.exports = router;
