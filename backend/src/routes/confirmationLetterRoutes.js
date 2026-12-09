// =============================================================================
// src/routes/confirmationLetterRoutes.js
// Employee-facing confirmation letter. Base path: /api/confirmation-letters
// Separate from /api/reports (the internal evaluation report, HR_ADMIN only).
//
// GET  /settings                  HR_ADMIN, SYSTEM_ADMIN  company letter details + what is missing
// PUT  /settings                  SYSTEM_ADMIN            set legal name, address, authorised signatory
// GET  /mine                      NEW_EMPLOYEE            the employee's own issued letters
// GET  /                          HR_ADMIN                issued letters (optional ?profile_id=)
// GET  /eligibility/:recId        HR_ADMIN                can a letter be issued, and why not
// GET  /preview/:recId            HR_ADMIN                watermarked draft PDF; nothing is stored
// POST /issue/:recId              HR_ADMIN                explicit issuance (idempotent)
// GET  /:letterId/pdf             HR_ADMIN, NEW_EMPLOYEE  issued letter PDF; employees only their own
// FR-15, FR-16, FR-18 | NFR-02, NFR-03 | Objectives 1 and 3
// =============================================================================
const express      = require('express');
const router       = express.Router();
const authenticate = require('../middleware/authenticate');
const authorize    = require('../middleware/authorize');
const c            = require('../controllers/confirmationLetterController');

router.get('/settings', authenticate, authorize('HR_ADMIN', 'SYSTEM_ADMIN'), c.getSettings);
router.put('/settings', authenticate, authorize('SYSTEM_ADMIN'), c.updateSettings);
router.get('/mine', authenticate, authorize('NEW_EMPLOYEE'), c.listMine);
router.get('/eligibility/:recId(\\d+)', authenticate, authorize('HR_ADMIN'), c.getEligibility);
router.get('/preview/:recId(\\d+)', authenticate, authorize('HR_ADMIN'), c.previewLetter);
router.post('/issue/:recId(\\d+)', authenticate, authorize('HR_ADMIN'), c.issueLetter);
router.get('/:letterId(\\d+)/pdf', authenticate, authorize('HR_ADMIN', 'NEW_EMPLOYEE'), c.downloadLetter);
router.get('/', authenticate, authorize('HR_ADMIN'), c.listLetters);

module.exports = router;
