// =============================================================================
// src/routes/salaryBandRoutes.js
// Base path: /api/salary-bands
//
// GET  /guidance        HR_ADMIN, SYSTEM_ADMIN   approved band + configured minimum for a title
// GET  /settings        SYSTEM_ADMIN             company-band policy settings
// PUT  /settings        SYSTEM_ADMIN             enforcement date and policies (audited)
// GET  /                SYSTEM_ADMIN             list bands with PRB references
// POST /                SYSTEM_ADMIN             create a PROPOSED band (audited)
// POST /:id/approve     SYSTEM_ADMIN             PROPOSED -> APPROVED (audited)
// POST /:id/retire      SYSTEM_ADMIN             -> RETIRED (audited)
//
// FR-04, FR-18 | NFR-03
// =============================================================================
const express      = require('express');
const router       = express.Router();
const authenticate = require('../middleware/authenticate');
const authorize    = require('../middleware/authorize');
const c            = require('../controllers/salaryBandController');

router.use(authenticate);

router.get('/guidance',     authorize('HR_ADMIN', 'SYSTEM_ADMIN'), c.getGuidance);
router.get('/settings',     authorize('SYSTEM_ADMIN'), c.getSettings);
router.put('/settings',     authorize('SYSTEM_ADMIN'), c.updateSettings);
router.get('/',             authorize('SYSTEM_ADMIN'), c.listBands);
router.post('/',            authorize('SYSTEM_ADMIN'), c.createBand);
router.post('/:id/approve', authorize('SYSTEM_ADMIN'), c.approveBand);
router.post('/:id/retire',  authorize('SYSTEM_ADMIN'), c.retireBand);

module.exports = router;
