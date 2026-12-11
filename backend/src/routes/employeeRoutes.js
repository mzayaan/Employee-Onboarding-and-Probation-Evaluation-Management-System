// =============================================================================
// src/routes/employeeRoutes.js
// FR-01, FR-04 | NFR-02, NFR-03
// Updated: validateNIC and validateProbationDuration injected on POST /
//          to enforce Mauritian NIC format and WRA 2019 probation duration
//          selection (3, 6 or 12 calendar months) at the API layer.
// =============================================================================

const express      = require('express');
const router       = express.Router();
const authenticate = require('../middleware/authenticate');
const authorize    = require('../middleware/authorize');
const validateNIC      = require('../middleware/validateNIC');
const { validateProbationDuration } = require('../middleware/validateProbationBoundary');
const validateSalaryPolicy = require('../middleware/validateSalaryPolicy');
const uploadImage      = require('../middleware/uploadImage');
const blockJobTitle    = require('../middleware/blockJobTitle');
const {
  createEmployee,
  listEmployees,
  getEmployee,
  updateEmployeeProfile,
  updateMyProfile,
  updateMyAvatar,
  toggleUserStatus,
  listManagers,
  listAllUsers,
  getLeaveBalance,
} = require('../controllers/employeeController');

router.use(authenticate);

// GET  /api/employees/all-users — SYSTEM_ADMIN only: list every user (FR-01 / NFR-03)
// Must be declared before /:id to avoid being swallowed by the param route.
router.get('/all-users', authorize('SYSTEM_ADMIN'), listAllUsers);

// GET  /api/employees/managers  — HR only (must be before /:id)
router.get('/managers', authorize('HR_ADMIN'), listManagers);

// POST /api/employees           — HR only
// A02 fix: uploadImage (Multer) runs first so req.body is populated for
//          multipart/form-data requests before validators read it.
// validateNIC: checks Mauritian NIC format (FR-04 / NFR-02)
// validateProbationDuration: new probation must be 3, 6 or 12 calendar months (FR-11)
// validateSalaryPolicy: malformed/negative/below-configured-minimum salary (A03) and, once enabled,
// company salary bands. Validates the resulting record.
// referenceDateField: 'start_date' — apply whichever minimum is effective on or before
// the employee's start date, so a future minimum that takes effect before employment
// begins is correctly enforced at creation time (A03 effective-date policy).
router.post('/', authorize('HR_ADMIN'), uploadImage.single('profile_image'), blockJobTitle('create'), validateNIC, validateProbationDuration, validateSalaryPolicy('create', { fieldName: 'salary_monthly', referenceDateField: 'start_date' }), createEmployee);

// GET  /api/employees           — HR, Manager, and Director (Director needs the employee list for approval context)
router.get('/', authorize('HR_ADMIN', 'LINE_MANAGER', 'DIRECTOR'), listEmployees);

// PATCH /api/employees/me/profile — NEW_EMPLOYEE self-service (Spec s.4.4)
// Must be declared BEFORE /:id to avoid being consumed by the param route.
router.patch('/me/profile', authorize('NEW_EMPLOYEE'), updateMyProfile);

// GET /api/employees/me/leave-balance — NEW_EMPLOYEE: own WRA leave balance (FR-04 extended | WRA 2019 s.45–47)
// Must be declared BEFORE /:id to avoid being consumed by the param route.
router.get('/me/leave-balance', authorize('NEW_EMPLOYEE'), getLeaveBalance);

// PATCH /api/employees/me/avatar — self-service profile image upload (Spec s.4.1)
// Open to any role that has an EmployeeProfile (NEW_EMPLOYEE, LINE_MANAGER, HR_ADMIN, DIRECTOR).
router.patch(
  '/me/avatar',
  authorize('NEW_EMPLOYEE', 'LINE_MANAGER', 'HR_ADMIN', 'DIRECTOR'),
  uploadImage.single('profile_image'),
  updateMyAvatar
);

// GET  /api/employees/:id       — HR, Manager, Employee (own profile only), Director (for approval review)
router.get('/:id', authorize('HR_ADMIN', 'LINE_MANAGER', 'NEW_EMPLOYEE', 'DIRECTOR'), getEmployee);

// PUT  /api/employees/:id/profile — HR only
// validateSalaryPolicy('update'): validates the resulting record, including job-title-only changes;
// unrelated edits to unchanged legacy records are not evaluated.
router.put('/:id/profile', authorize('HR_ADMIN'), blockJobTitle('update'), validateSalaryPolicy('update'), updateEmployeeProfile);

// GET /api/employees/:profileId/leave-balance — HR_ADMIN, LINE_MANAGER, DIRECTOR
// Declared after /:id — Express matches the more specific path first because
// /:profileId/leave-balance has an additional segment.
router.get('/:profileId/leave-balance', authorize('HR_ADMIN', 'LINE_MANAGER', 'DIRECTOR'), getLeaveBalance);

// PATCH /api/employees/:userId/status — HR or SYSTEM_ADMIN (FR-01)
router.patch('/:userId/status', authorize('HR_ADMIN', 'SYSTEM_ADMIN'), toggleUserStatus);


module.exports = router;
