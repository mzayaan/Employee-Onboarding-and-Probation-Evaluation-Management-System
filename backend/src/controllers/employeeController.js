// =============================================================================
// src/controllers/employeeController.js
// Employee profile management — create, list, get, update, toggle status
// FR-01, FR-04, FR-21 | NFR-02, NFR-03 | Objective 1
// Updated: accepts gender/nationality/salary_monthly; auto-creates LeaveBalance;
//          adds DIRECTOR to allowedRoles; adds onboarding completion helper
// =============================================================================

const bcrypt    = require('bcrypt');
const { Readable } = require('stream');
const cloudinaryPkg = require('cloudinary').v2;
const { sequelize, User, EmployeeProfile, Department, ProbationPeriod, EvaluationCheckpoint, LeaveBalance, OnboardingDocument, TaskAssignment, DocumentType, Contract } = require('../models');
const { Op, Transaction } = require('sequelize');
const salaryService = require('../services/salaryBandService');
const { blockedEntry, normaliseTitle: normaliseBlockedTitle } = require('../config/blockedJobTitles');
const workSchedulePolicy = require('../config/workSchedulePolicy');
const { EMPLOYMENT_TYPES, WORK_SCHEDULE_TYPES } = require('../config/employmentClassification');

const WEEKLY_HOURS_UNSUPPORTED = {
  success: false,
  code: 'WEEKLY_HOURS_UNSUPPORTED',
  message: `weekly_working_hours must be one of the company schedule options: ${workSchedulePolicy.HOURS_OPTIONS.join(', ')}.`,
};
const { createAuditLog }                                    = require('../utils/auditLogger');
const { validatePasswordStrength }                          = require('../utils/passwordValidator');
const { sendWelcomeEmail, sendManagerAssignmentEmail }      = require('../utils/mailer');
const { generateSecurePassword }                            = require('../utils/generatePassword');
const { addCalendarMonths, validateNewProbationSelection, matchProbationMonths, toIsoDate } = require('../utils/probationOptions');

// NFR-03 / NFR-08 — Fields that must not be exposed to LINE_MANAGER or DIRECTOR.
// HR_ADMIN and the employee themselves retain full access.
// Also includes passport_number and bank_name for completeness.
const SENSITIVE_FIELDS = [
  'nic_number',
  'tax_account_number',
  'bank_account_number',
  'bank_name',
  'passport_number',
  'salary_monthly',
  'previous_salary_monthly',
];

// Checkpoint month-offset matrix for every probation duration the system can
// interpret. New records may only use 3, 6 and 12 (SELECTABLE_PROBATION_MONTHS in
// utils/probationOptions.js); the 1- and 2-month entries are retained solely so
// that historical records created earlier remain readable.
// Source: Spec s.1.4 — proposed company evaluation policy.
const CHECKPOINT_MATRIX = {
  1:  [1],
  2:  [1, 2],
  3:  [1, 2, 3],
  6:  [2, 4, 6],
  12: [3, 6, 9, 12],
};

// =============================================================================
// HELPER: buildLeaveBalance
// Creates a LeaveBalance record for the given profile and calendar year.
// Called inside the create-employee transaction for new employees.
// WRA 2019: Annual Leave s.45, Sick Leave s.46, Vacation Leave s.47
// =============================================================================
const buildLeaveBalance = (profileId, year, salaryMonthly) => {
  const VACATION_SALARY_THRESHOLD = 50000; // MUR — WRA 2019 s.47
  const vacationEligible = salaryMonthly != null && Number.parseFloat(salaryMonthly) <= VACATION_SALARY_THRESHOLD;

  return {
    profile_id:              profileId,
    year,
    annual_leave_entitled:   22.0,   // WRA 2019 s.45
    annual_leave_used:       0.0,
    sick_leave_entitled:     15.0,   // WRA 2019 s.46
    sick_leave_used:         0.0,
    sick_leave_accumulated:  0.0,
    vacation_leave_eligible: vacationEligible,
    vacation_leave_entitled: vacationEligible ? 6.0 : 0.0, // 30 days / 5 years = 6/year
    vacation_leave_used:     0.0,
  };
};

// =============================================================================
// HELPER: checkOnboardingCompletion
// Checks whether ALL required documents are approved AND all tasks are completed
// for a given profile. If so, sets onboarding_status = 'COMPLETED'.
// Called after document verification and task completion updates.
// Returns true if status was just set to COMPLETED, false otherwise.
// =============================================================================
const checkOnboardingCompletion = async (profileId, transaction = null) => {
  try {
    const opts = transaction ? { transaction } : {};

    // Block completion only while a document is awaiting HR review (PENDING).
    // A REJECTED document that has already been replaced by an APPROVED re-upload
    // must not block completion — the per-required-type check below (lines ~115-130)
    // already enforces that every required type has at least one APPROVED submission.
    // Including REJECTED in this count would permanently block completion for any
    // employee whose initial upload was rejected and then re-uploaded successfully.
    const pending = await OnboardingDocument.count({
      where: { profile_id: profileId, status: 'PENDING' },
      ...opts,
    });
    if (pending > 0) return false;

    // There must be at least one approved document (guard against new employee with no docs yet)
    const approvedCount = await OnboardingDocument.count({
      where: { profile_id: profileId, status: 'APPROVED' },
      ...opts,
    });
    if (approvedCount === 0) return false;

    // G01-FIX: Every required document type must have at least one APPROVED submission.
    // Without this check an employee could skip a required document type entirely and
    // still be marked as onboarding-complete as long as they had no PENDING/REJECTED docs.
    const requiredTypes = await DocumentType.findAll({
      where: { is_required: true },
      attributes: ['type_id'],
      ...opts,
    });

    for (const docType of requiredTypes) {
      const approvedForType = await OnboardingDocument.count({
        where: {
          profile_id:       profileId,
          document_type_id: docType.type_id,
          status:           'APPROVED',
        },
        ...opts,
      });
      if (approvedForType === 0) return false;
    }

    // All assigned tasks must be COMPLETED (model ENUM: 'TODO', 'IN_PROGRESS', 'COMPLETED')
    const incompleteTasks = await TaskAssignment.count({
      where: { profile_id: profileId, status: ['TODO', 'IN_PROGRESS'] },
      ...opts,
    });
    if (incompleteTasks > 0) return false;

    // All conditions met — mark onboarding as completed
    await EmployeeProfile.update(
      { onboarding_status: 'COMPLETED', updated_at: new Date() },
      { where: { profile_id: profileId }, ...opts }
    );

    return true;
  } catch (err) {
    console.error('[checkOnboardingCompletion] Error:', err.message);
    return false;
  }
};

const getIp = (req) =>
  req.ip || req.socket?.remoteAddress || 'unknown'; // honours app trust proxy setting (G06)

// =============================================================================
// POST /api/employees
// HR creates a new user account + employee profile + probation period atomically.
// FR-01, FR-04, FR-21 | NFR-02, NFR-03
// =============================================================================
const createEmployee = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const {
      // User account fields
      email,
      password,                    // Optional — auto-generated if absent (spec s.3.2)
      role,
      first_name,
      middle_name,                 // Spec s.2.5 — optional middle name
      last_name,
      // Profile fields
      job_title,
      department_id,
      manager_id,
      phone,
      start_date,
      probation_end_date,          // Explicit override — OR calculated from probation_duration_months
      // Block 3 — FR-21 / lecturer requirements
      gender,                      // REQUIRED for NEW_EMPLOYEE: 'Male' | 'Female'
      nationality,                 // Optional: string
      salary_monthly,              // Optional: MUR — Vacation Leave threshold (WRA 2019 s.47)
      // Spec s.1.4 — calendar-month checkpoint duration for NEW records (3 | 6 | 12).
      // Auto-calculates probation_end_date and the checkpoint schedule.
      probation_duration_months,
      // Custom day-offset schedules are no longer accepted for new employees.
      checkpoint_days,
      // Spec s.2.3 — new profile fields (all optional)
      date_of_birth,
      employment_type,
      work_schedule_type,
      weekly_working_hours,
      work_location,
      evaluation_status,
      employment_history_summary,
      salary_scale_tier,
      next_line_of_promotion,
      profile_image_url,
      identity_type,               // 'NIC' (default) or alternative ID document type
      // Spec s.2.3.1 — extended profile fields
      address_line_1,
      address_line_2,
      locality,
      district,
      country,
      postal_code,
      id_document_type,
      nic_number,
      passport_number,
      work_permit_details,
      work_authorisation_expiry,
      contract_end_date,
      personal_email,
      // Emergency contact
      emergency_contact_name,
      emergency_contact_relationship,
      emergency_contact_phone,
      // Education & previous employment
      highest_qualification,
      field_of_study,
      educational_institution,
      previous_job_title,
      previous_company_name,
      previous_salary_monthly,
      reporting_notes,
    } = req.body;

    // ── Validation ─────────────────────────────────────────────────────────
    const missing = [];
    if (!email)      missing.push('email');
    if (!password)   missing.push('password');
    if (!role)       missing.push('role');
    if (!first_name) missing.push('first_name');
    if (!last_name)  missing.push('last_name');
    if (!job_title)  missing.push('job_title');
    if (!start_date) missing.push('start_date');

    // gender is required for new employees; probation scheduling is validated later
    if (role === 'NEW_EMPLOYEE') {
      if (!gender) missing.push('gender');
      // probation_end_date OR probation_duration_months must be supplied — validated after role check
    }

    if (missing.length) {
      await t.rollback();
      return res.status(400).json({
        success: false,
        message: `Missing required fields: ${missing.join(', ')}.`,
      });
    }

    // Validate gender value
    if (gender && !['Male', 'Female'].includes(gender)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'gender must be "Male" or "Female".' });
    }

    // Weekly hours must be one of the company schedule options (each has one fixed schedule). Optional on the
    // API as before; a supplied value that is not an option is refused. Start/finish/break keys are never read.
    if (weekly_working_hours !== undefined && weekly_working_hours !== null && String(weekly_working_hours).trim() !== ''
        && !workSchedulePolicy.isSupportedHours(weekly_working_hours)) {
      await t.rollback();
      return res.status(400).json(WEEKLY_HOURS_UNSUPPORTED);
    }

    // FR-01: HR can create accounts for all roles including DIRECTOR.
    // SYSTEM_ADMIN is included so that additional SYSTEM_ADMIN accounts can be provisioned.
    const allowedRoles = ['NEW_EMPLOYEE', 'LINE_MANAGER', 'HR_ADMIN', 'SYSTEM_ADMIN', 'DIRECTOR'];
    if (!allowedRoles.includes(role)) {
      await t.rollback();
      return res.status(400).json({
        success: false,
        message: `Role must be one of: ${allowedRoles.join(', ')}.`,
      });
    }

    // ── Spec s.3.1: HR_ADMIN uniqueness guard ─────────────────────────────
    // At most one active HR_ADMIN is permitted at any time.
    // MySQL has no partial unique indexes, so we enforce this via a
    // transaction-level count check with 409 Conflict on violation.
    if (role === 'HR_ADMIN') {
      const existingHRAdminCount = await User.count({
        where: { role: 'HR_ADMIN', is_active: true },
        transaction: t,
      });
      if (existingHRAdminCount >= 1) {
        await t.rollback();
        return res.status(409).json({
          success:  false,
          message:  'An active HR_ADMIN account already exists. ' +
                    'Only one active HR_ADMIN is permitted at a time. ' +
                    'Deactivate the existing HR_ADMIN before creating a new one.',
        });
      }
    }

    // ── Spec s.3.2: Auto-generate password if not supplied ────────────────
    // If the caller omits 'password', a cryptographically secure 12-character
    // password is generated and sent to the new user via welcome email.
    // If 'password' is supplied explicitly, it is validated for strength.
    let plainTextPassword;
    let passwordWasAutoGenerated = false;

    if (!password) {
      plainTextPassword       = generateSecurePassword();
      passwordWasAutoGenerated = true;
    } else {
      const pwCheck = validatePasswordStrength(password);
      if (!pwCheck.valid) {
        await t.rollback();
        return res.status(400).json({ success: false, message: pwCheck.message });
      }
      plainTextPassword = password;
    }

    // ── Spec s.3.4: Future date guard for new probation commencement ───────
    // start_date must be on or after today (Mauritius timezone UTC+4).
    // Historical/imported employees can be created by SYSTEM_ADMIN with a
    // bypass flag: req.body.allow_historical_start === 'true'.
    if (role === 'NEW_EMPLOYEE' && start_date) {
      const nowUtc4    = new Date(Date.now() + 4 * 60 * 60 * 1000);
      const todayMU    = new Date(
        Date.UTC(nowUtc4.getUTCFullYear(), nowUtc4.getUTCMonth(), nowUtc4.getUTCDate()),
      );
      const startDateObj = new Date(start_date + 'T00:00:00Z');
      const allowHistorical = req.body.allow_historical_start === 'true'
        && req.user.role === 'SYSTEM_ADMIN';

      if (startDateObj < todayMU && !allowHistorical) {
        await t.rollback();
        return res.status(400).json({
          success: false,
          message:
            'Probation start date must be today or a future date. ' +
            'To import a historical employee record, a SYSTEM_ADMIN may set ' +
            'allow_historical_start=true in the request.',
        });
      }
    }

    // Date validation — only required for NEW_EMPLOYEE
    if (role === 'NEW_EMPLOYEE') {
      const startD = new Date(start_date);
      if (Number.isNaN(startD.getTime())) {
        await t.rollback();
        return res.status(400).json({ success: false, message: 'Invalid start_date format.' });
      }

      // ── Spec s.1.4: Calendar-month checkpoint matrix ───────────────────
      // New probation records are 3, 6 or 12 calendar months. The duration may be
      // sent as probation_duration_months or implied by an explicit
      // probation_end_date; both are checked with the same calendar-month rule
      // (utils/probationOptions.js). The end date is always recalculated from the
      // start date so it cannot drift from the checkpoint schedule.
      if (Array.isArray(checkpoint_days) ? checkpoint_days.length > 0 : checkpoint_days != null) {
        await t.rollback();
        return res.status(400).json({
          success: false,
          message: 'checkpoint_days is no longer supported. Checkpoints are generated from the probation duration (3, 6 or 12 months).',
        });
      }

      const selectionError = validateNewProbationSelection({ start_date, probation_end_date, probation_duration_months });
      if (selectionError) {
        await t.rollback();
        return res.status(400).json({ success: false, message: selectionError });
      }

      let resolvedMonths = null;
      if (probation_duration_months != null && probation_duration_months !== '') {
        resolvedMonths = parseInt(probation_duration_months, 10);
      } else if (probation_end_date) {
        resolvedMonths = matchProbationMonths(start_date, probation_end_date);
      }
      const resolvedEndDate = resolvedMonths ? addCalendarMonths(String(start_date).slice(0, 10), resolvedMonths) : null;

      if (!resolvedEndDate) {
        await t.rollback();
        return res.status(400).json({
          success: false,
          message: 'probation_duration_months (3, 6 or 12) is required for NEW_EMPLOYEE.',
        });
      }

      const endD = new Date(resolvedEndDate);
      if (endD <= startD) {
        await t.rollback();
        return res.status(400).json({
          success: false,
          message: 'Probation end date must be after the start date.',
        });
      }

      // Persist the resolved end date so the create call and
      // the ProbationPeriod both use the same value.
      req._resolvedProbationEndDate = resolvedEndDate;
      req._resolvedProbationMonths  = resolvedMonths;
    }

    // ── Check email uniqueness ─────────────────────────────────────────────
    const existingUser = await User.findOne({
      where: { email: email.toLowerCase().trim() },
      transaction: t,
    });
    if (existingUser) {
      await t.rollback();
      return res.status(409).json({ success: false, message: 'A user with this email already exists.' });
    }

    // ── Create User ────────────────────────────────────────────────────────
    // plainTextPassword was resolved above (auto-generated or validated from body).
    const password_hash = await bcrypt.hash(plainTextPassword, 12);
    const newUser = await User.create({
      email:      email.toLowerCase().trim(),
      password_hash,
      role,
      first_name: first_name.trim(),
      last_name:  last_name.trim(),
      is_active:  true,
    }, { transaction: t });

    // ── Upload profile image to Cloudinary (if provided via multipart) ────
    let resolvedProfileImageUrl = profile_image_url || null;
    if (req.file) {
      try {
        const uploadResult = await new Promise((resolve, reject) => {
          const stream = cloudinaryPkg.uploader.upload_stream(
            {
              folder:        'profile-images',
              resource_type: 'image',
              access_mode:   'public',
            },
            (err, res) => (err ? reject(err) : resolve(res))
          );
          const readable = new Readable();
          readable.push(req.file.buffer);
          readable.push(null);
          readable.pipe(stream);
        });
        resolvedProfileImageUrl = uploadResult.secure_url;
      } catch (imgErr) {
        // Non-fatal: profile image upload failure should not abort employee creation
        console.error('Profile image upload failed:', imgErr.message);
      }
    }

    // ── Create EmployeeProfile ─────────────────────────────────────────────
    const resolvedProbEnd = req._resolvedProbationEndDate || probation_end_date || null;

    const profile = await EmployeeProfile.create({
      user_id:            newUser.user_id,
      department_id:      department_id  || null,
      manager_id:         manager_id     || null,
      job_title:          job_title.trim(),
      phone:              phone?.trim()  || null,
      start_date,
      probation_end_date: resolvedProbEnd,
      gender:             gender              || null,
      nationality:        nationality?.trim() || null,
      salary_monthly:     salary_monthly      || null,
      employment_status:  'PROBATION',
      onboarding_status:  'IN_PROGRESS',
      // Spec s.2.3 — new nullable columns
      date_of_birth:               date_of_birth               || null,
      employment_type:             employment_type              || null,
      work_schedule_type:          work_schedule_type           || null,
      weekly_working_hours:        workSchedulePolicy.normaliseHours(weekly_working_hours),
      work_location:               work_location?.trim()        || null,
      evaluation_status:           evaluation_status            || (role === 'NEW_EMPLOYEE' ? 'PROBATION' : null),
      employment_history_summary:  employment_history_summary   || null,
      salary_scale_tier:           salary_scale_tier            || null,
      next_line_of_promotion:      next_line_of_promotion       || null,
      profile_image_url:           resolvedProfileImageUrl,
      // Spec s.2.3.1 — extended profile fields
      middle_name:                 middle_name?.trim()           || null,
      personal_email:              personal_email?.trim()        || null,
      // Address
      address_line_1:              address_line_1?.trim()        || null,
      address_line_2:              address_line_2?.trim()        || null,
      locality:                    locality?.trim()              || null,
      district:                    district?.trim()              || null,
      country:                     country?.trim()               || null,
      postal_code:                 postal_code?.trim()           || null,
      // Identity document
      id_document_type:            id_document_type              || null,
      nic_number:                  nic_number?.trim()            || null,
      passport_number:             passport_number?.trim()       || null,
      // Work permit
      work_permit_details:         work_permit_details?.trim()   || null,
      work_authorisation_expiry:   work_authorisation_expiry     || null,
      // Contract
      contract_end_date:           contract_end_date             || null,
      // Emergency contact
      emergency_contact_name:         emergency_contact_name?.trim()         || null,
      emergency_contact_relationship: emergency_contact_relationship?.trim() || null,
      emergency_contact_phone:        emergency_contact_phone?.trim()        || null,
      // Education & previous employment
      highest_qualification:       highest_qualification?.trim()   || null,
      field_of_study:              field_of_study?.trim()          || null,
      educational_institution:     educational_institution?.trim() || null,
      previous_job_title:          previous_job_title?.trim()      || null,
      previous_company_name:       previous_company_name?.trim()   || null,
      previous_salary_monthly:     previous_salary_monthly         || null,
      reporting_notes:             reporting_notes?.trim()         || null,
    }, { transaction: t });

    // ── Create LeaveBalance for current year (FR-21 / WRA 2019) ───────────
    // Only new employees who are going through onboarding get a leave balance.
    // Managers and admins being granted system access do not need one at creation.
    if (role === 'NEW_EMPLOYEE') {
      const currentYear = new Date().getFullYear();
      await LeaveBalance.create(
        buildLeaveBalance(profile.profile_id, currentYear, salary_monthly),
        { transaction: t }
      );
    }

    // ── Probation period + evaluation checkpoints — NEW_EMPLOYEE only ─────
    // Line Managers and HR Admins are existing staff members who need system
    // access. They are not probationary employees and must not be assigned a
    // probation period or evaluation checkpoints. (FR-11, FR-14)
    //
    // capturedCheckpoints is declared here so it is accessible after commit
    // for the manager assignment email (FR-11 / Task #31).
    let capturedCheckpoints = [];

    if (role === 'NEW_EMPLOYEE') {
      const probation = await ProbationPeriod.create({
        profile_id: profile.profile_id,
        start_date,
        end_date:   resolvedProbEnd,
        status:     'ACTIVE',
      }, { transaction: t });

      // ── Build evaluation checkpoint schedule (FR-11) ────────────────────
      // Spec s.1.4: calendar-month offsets for the resolved duration (3, 6 or 12).
      const monthOffsets  = CHECKPOINT_MATRIX[req._resolvedProbationMonths];
      const checkpointRows = monthOffsets.map((monthOffset, idx) => {
        const isLast  = idx === monthOffsets.length - 1;
        const dueDate = addCalendarMonths(String(start_date).slice(0, 10), monthOffset);
        const label   = isLast
          ? `Month ${monthOffset} Final Checkpoint`
          : `Month ${monthOffset} Review`;
        return {
          period_id:        probation.period_id,
          checkpoint_label: label,
          day_number:       monthOffset * 30, // approximate day number for display/sorting
          due_date:         dueDate,
          status:           'PENDING',
        };
      });

      await EvaluationCheckpoint.bulkCreate(checkpointRows, { transaction: t });

      // Capture for post-commit manager email
      capturedCheckpoints = checkpointRows;
    }

    await t.commit();

    // ── Post-commit email notifications (fire-and-forget — non-critical) ───
    if (role === 'NEW_EMPLOYEE') {
      // FR-09 / Task #30: Welcome email includes the temporary password so the
      // employee knows their initial credentials and is prompted to change them.
      // plainTextPassword is in memory only — never logged or stored.
      sendWelcomeEmail({
        to:                newUser.email,
        firstName:         newUser.first_name,
        temporaryPassword: plainTextPassword,
        wasAutoGenerated:  passwordWasAutoGenerated,
      }).catch(() => {});

      // G2-FIX FR-09: In-app welcome notification for the new employee.
      const { createNotification: _notifEmployee } = require('../services/notificationService');
      _notifEmployee({
        userId:  newUser.user_id,
        type:    'ACCOUNT_CREATED',
        message: `Welcome to HR Onboard, ${newUser.first_name}! Your account is ready. Please upload your required onboarding documents and complete any assigned tasks.`,
        relatedEntityType: null,
        relatedEntityId:   null,
      }).catch(() => {});

      // FR-11 / Task #31: Notify the assigned line manager about their new team
      // member and the evaluation checkpoint schedule.
      if (manager_id) {
        User.findByPk(manager_id, { attributes: ['user_id', 'email', 'first_name'] })
          .then((mgr) => {
            if (!mgr) return;

            // Email notification
            if (capturedCheckpoints.length > 0) {
              sendManagerAssignmentEmail({
                to:               mgr.email,
                managerFirstName: mgr.first_name,
                employeeFullName: `${newUser.first_name} ${newUser.last_name}`,
                jobTitle:         job_title,
                startDate:        start_date,
                checkpoints:      capturedCheckpoints.map((cp) => ({
                  label:    cp.checkpoint_label,
                  due_date: cp.due_date,
                })),
              }).catch(() => {});
            }

            // G3-FIX FR-11: In-app notification for the manager.
            const { createNotification: _notifMgr } = require('../services/notificationService');
            _notifMgr({
              userId:            mgr.user_id,
              type:              'EMPLOYEE_ASSIGNED',
              message:           `A new employee, ${newUser.first_name} ${newUser.last_name} (${job_title}), has been assigned to your team. ${capturedCheckpoints.length} evaluation checkpoint(s) have been scheduled.`,
              relatedEntityType: 'profile',
              relatedEntityId:   profile.profile_id,
            }).catch(() => {});
          })
          .catch(() => {});
      }
    }

    // ── Audit log ──────────────────────────────────────────────────────────
    await createAuditLog({
      userId:      req.user.user_id,
      actionType:  'EMPLOYEE_CREATED',
      description: `HR created employee account for ${newUser.email} (${role}).`,
      ipAddress:   getIp(req),
    });

    return res.status(201).json({
      success: true,
      message: 'Employee account and profile created successfully.',
      data: {
        user_id:    newUser.user_id,
        email:      newUser.email,
        role:       newUser.role,
        first_name: newUser.first_name,
        last_name:  newUser.last_name,
        profile_id: profile.profile_id,
      },
    });
  } catch (error) {
    await t.rollback();
    console.error('[employeeController.createEmployee]', error.message);
    return res.status(500).json({ success: false, message: 'Failed to create employee.' });
  }
};

// =============================================================================
// GET /api/employees
// Returns all employees (users with profiles) — HR and Manager.
// Managers only see employees assigned to them.
// FR-04 | NFR-03
// =============================================================================
const listEmployees = async (req, res) => {
  try {
    const { role, user_id } = req.user;

    // Line managers see only their assigned employees
    const profileWhere = role === 'LINE_MANAGER' ? { manager_id: user_id } : {};

    const profiles = await EmployeeProfile.findAll({
      where: profileWhere,
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['user_id', 'email', 'role', 'first_name', 'last_name', 'is_active', 'created_at'],
          // Only return NEW_EMPLOYEE accounts — managers have EmployeeProfiles too
          // (for dept auto-select) but must not appear in the employee list.
          where: { role: 'NEW_EMPLOYEE' },
          required: true,
        },
        {
          model: Department,
          as: 'department',
          attributes: ['department_id', 'name'],
        },
        {
          model: User,
          as: 'manager',
          attributes: ['user_id', 'first_name', 'last_name', 'email'],
        },
        {
          model: ProbationPeriod,
          as: 'probationPeriods',
          attributes: ['period_id', 'start_date', 'end_date', 'status'],
          required: false,
        },
      ],
      order: [['created_at', 'DESC']],
    });

    // NFR-03 / NFR-08: Strip sensitive identity and financial fields before
    // returning the list to LINE_MANAGER or DIRECTOR.
    const responseData =
      role === 'LINE_MANAGER' || role === 'DIRECTOR'
        ? profiles.map((p) => {
            const obj = p.toJSON();
            SENSITIVE_FIELDS.forEach((f) => delete obj[f]);
            return obj;
          })
        : profiles;

    return res.status(200).json({ success: true, data: responseData });
  } catch (error) {
    console.error('[employeeController.listEmployees]', error.message);
    return res.status(500).json({ success: false, message: 'Failed to retrieve employees.' });
  }
};

// =============================================================================
// GET /api/employees/:id
// Returns a single employee profile with full detail.
// Employees can access their own profile. Managers only their assigned employees.
// FR-04 | NFR-03
// =============================================================================
const getEmployee = async (req, res) => {
  try {
    const { id } = req.params;           // profile_id
    const { role, user_id } = req.user;

    const profile = await EmployeeProfile.findByPk(id, {
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['user_id', 'email', 'role', 'first_name', 'last_name', 'is_active', 'last_login_at', 'created_at'],
        },
        {
          model: Department,
          as: 'department',
          attributes: ['department_id', 'name'],
        },
        {
          model: User,
          as: 'manager',
          attributes: ['user_id', 'first_name', 'last_name', 'email'],
        },
        {
          model: ProbationPeriod,
          as: 'probationPeriods',
          attributes: ['period_id', 'start_date', 'end_date', 'status'],
          required: false,
        },
      ],
    });

    if (!profile) {
      return res.status(404).json({ success: false, message: 'Employee profile not found.' });
    }

    // Access control (NFR-03)
    if (role === 'NEW_EMPLOYEE' && profile.user_id !== user_id) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    if (role === 'LINE_MANAGER' && profile.manager_id !== user_id) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    // NFR-03 / NFR-08: Strip sensitive identity and financial fields before
    // returning to LINE_MANAGER or DIRECTOR. HR_ADMIN and the employee themselves retain full access.
    if (role === 'LINE_MANAGER' || role === 'DIRECTOR') {
      const profileData = profile.toJSON();
      SENSITIVE_FIELDS.forEach((field) => delete profileData[field]);
      return res.status(200).json({ success: true, data: profileData });
    }

    return res.status(200).json({ success: true, data: profile });
  } catch (error) {
    console.error('[employeeController.getEmployee]', error.message);
    return res.status(500).json({ success: false, message: 'Failed to retrieve employee.' });
  }
};

// =============================================================================
// checkProbationDateChange (R4 write-path guard for PUT /:id/profile)
//
// The generic profile endpoint must not reschedule probation. Rules:
//   - Values that are not changing are never re-validated (historical records,
//     including legacy 1-/2-month and odd imported dates, stay untouched).
//   - Chronology is always checked on the resulting dates, extended or not:
//     the probation end date must be after the start date.
//   - Once a probation period exists for the profile (including an extended
//     one), start/end dates cannot be changed here. The period dates and its
//     evaluation checkpoints are generated together at registration, and the
//     only legitimate change afterwards is the Director-approved extension, so
//     editing the profile copy would leave them inconsistent.
//   - A profile with no probation period (nothing to keep consistent) may still
//     only carry a 3-, 6- or 12-month end date; a legacy 1-/2-month record keeps
//     its own legacy duration.
// Returns { status, message } on rejection, or null when the edit is allowed.
// =============================================================================
async function checkProbationDateChange(profileId, profile, { start_date, probation_end_date }) {
  if (start_date === undefined && probation_end_date === undefined) return null;

  const norm     = (v) => (v === undefined || v === null || v === '' ? null : toIsoDate(String(v)));
  const curStart = norm(profile.start_date);
  const curEnd   = norm(profile.probation_end_date);
  const newStart = start_date          !== undefined ? norm(start_date)          : curStart;
  const newEnd   = probation_end_date  !== undefined ? norm(probation_end_date)  : curEnd;

  if (newStart === curStart && newEnd === curEnd) return null;

  // A supplied but unparseable date is not a valid selection.
  if ((start_date !== undefined && start_date !== null && start_date !== '' && !newStart) ||
      (probation_end_date !== undefined && probation_end_date !== null && probation_end_date !== '' && !newEnd)) {
    return { status: 400, message: 'start_date and probation_end_date must be valid YYYY-MM-DD dates.' };
  }

  // Chronology of the resulting dates (applies to extended records as well).
  if (newStart && newEnd && newEnd <= newStart) {
    return { status: 400, message: 'Probation end date must be after the start date.' };
  }

  // Existing probation period (or an approved extension): no rescheduling here.
  const period = await ProbationPeriod.findOne({
    where: { profile_id: profileId, parent_period_id: null, status: { [Op.not]: 'CANCELLED' } },
  });
  const hasSchedule = !!period || profile.employment_status === 'EXTENDED';
  if (!hasSchedule) return validateUnscheduledEnd({ curStart, curEnd, newStart, newEnd });
  return {
    status: 409,
    message: 'Probation dates cannot be changed through the profile once a probation period exists. '
      + 'The evaluation schedule is fixed at registration and is only extended through Director approval.',
  };
}

// Profiles with no probation period: end date must still follow the R4 rule.
function validateUnscheduledEnd({ curStart, curEnd, newStart, newEnd }) {
  if (newEnd === null) {
    return curEnd === null ? null : { status: 400, message: 'probation_end_date cannot be cleared.' };
  }
  if (newStart === null) {
    return { status: 400, message: 'start_date is required to validate probation_end_date.' };
  }
  if (matchProbationMonths(newStart, newEnd) !== null) return null;

  // A historical 1-/2-month record may keep its own legacy duration.
  const legacy = curStart && curEnd ? matchProbationMonths(curStart, curEnd, [1, 2]) : null;
  if (legacy !== null && matchProbationMonths(newStart, newEnd, [legacy]) !== null) return null;

  return {
    status:  400,
    message: 'probation_end_date must be exactly 3, 6, 12 calendar months after start_date.',
  };
}

// =============================================================================
// PUT /api/employees/:id/profile
// Updates an employee's profile fields. HR_ADMIN only.
// FR-04, FR-21
// =============================================================================
const updateEmployeeProfile = async (req, res) => {
  // validateSalaryPolicy sets req.salaryBasis (the stored title/salary it validated against) whenever
  // a salary or title edit was evaluated. In that case the write runs in a transaction that locks the
  // profile row and refuses (409) if the row no longer matches what was validated. Edits that were
  // not evaluated (for example a phone change) take the original, non-transactional path.
  let tx = null;
  let txClosed = false;
  const closeTx = async (how) => {
    if (tx && !txClosed) { txClosed = true; await tx[how](); }
  };
  try {
    const { id } = req.params;
    const {
      job_title,
      department_id,
      manager_id,
      phone,
      start_date,
      probation_end_date,
      onboarding_status,
      // New fields
      gender,
      nationality,
      salary_monthly,
      weekly_working_hours,
      employment_type,
      work_schedule_type,
      work_location,
      // employment_status is intentionally excluded: it may only be changed by the
      // Director-approval workflow (approveRecommendation in directorController).
      // Accepting it here would allow HR to bypass the approval chain (G03-FIX).
    } = req.body;

    // A blocked job title (config/blockedJobTitles) also opens the transaction, so the exclusion is re-checked against the
    // CURRENT locked row: the middleware's check used an earlier, unlocked read and another HR user may have changed the title since.
    const incomingBlocked = job_title !== undefined && job_title !== null ? blockedEntry(job_title) : null;
    if (req.salaryBasis || incomingBlocked) tx = await sequelize.transaction();
    const profile = tx
      ? await EmployeeProfile.findByPk(id, { transaction: tx, lock: Transaction.LOCK.UPDATE })
      : await EmployeeProfile.findByPk(id);
    if (!profile) {
      await closeTx('rollback');
      return res.status(404).json({ success: false, message: 'Employee profile not found.' });
    }

    // Blocked titles can be KEPT by a genuine existing holder but never newly assigned or written back over another title.
    if (incomingBlocked && normaliseBlockedTitle(profile.job_title) !== normaliseBlockedTitle(job_title)) {
      await closeTx('rollback');
      return res.status(409).json({
        success: false,
        code: 'JOB_TITLE_NOT_AVAILABLE',
        field: 'job_title',
        message: incomingBlocked.reason,
      });
    }

    if (tx) {
      const basis = req.salaryBasis;
      const sameTitle = salaryService.normaliseTitle(profile.job_title) === salaryService.normaliseTitle(basis.job_title);
      const a = profile.salary_monthly, b = basis.salary_monthly;
      const aNull = a === null || a === undefined, bNull = b === null || b === undefined;
      const sameSalary = aNull || bNull ? aNull === bNull : salaryService.sameAmount(a, b);
      if (!sameTitle || !sameSalary) {
        await closeTx('rollback');
        return res.status(409).json({
          success: false,
          code: 'SALARY_RECORD_CHANGED',
          message: 'The employee record changed while your update was being validated. Reload the profile and try again.',
        });
      }
    }

    // Validate dates if both are supplied
    if (start_date && probation_end_date) {
      const s = new Date(start_date);
      const e = new Date(probation_end_date);
      if (e <= s) {
        await closeTx('rollback');
        return res.status(400).json({
          success: false,
          message: 'Probation end date must be after the start date.',
        });
      }
    }

    // R4: an explicit date edit must not bypass the 3/6/12-month rule.
    const dateIssue = await checkProbationDateChange(id, profile, { start_date, probation_end_date });
    if (dateIssue) {
      await closeTx('rollback');
      return res.status(dateIssue.status).json({ success: false, message: dateIssue.message });
    }

    // Validate gender if supplied (must match EmployeeProfile ENUM)
    const VALID_GENDERS = ['Male', 'Female'];
    if (gender !== undefined && !VALID_GENDERS.includes(gender)) {
      await closeTx('rollback');
      return res.status(400).json({ success: false, message: 'gender must be Male or Female.' });
    }

    // Weekly hours: undefined leaves the stored value alone; blank clears it; a changed value must be one of the
    // company schedule options. An unchanged legacy value (for example 37.5) is accepted so unrelated edits still
    // work, and no start/finish/break key is read from the request.
    let nextWeeklyHours;
    if (weekly_working_hours !== undefined) {
      const blank = weekly_working_hours === null || (typeof weekly_working_hours === 'string' && weekly_working_hours.trim() === '');
      if (blank) {
        nextWeeklyHours = null;
      } else {
        const n = workSchedulePolicy.normaliseHours(weekly_working_hours);
        if (n === null) {
          await closeTx('rollback');
          return res.status(400).json({ success: false, message: 'weekly_working_hours must be a valid number of hours.' });
        }
        if (n !== workSchedulePolicy.normaliseHours(profile.weekly_working_hours) && !workSchedulePolicy.isSupportedHours(n)) {
          await closeTx('rollback');
          return res.status(400).json(WEEKLY_HOURS_UNSUPPORTED);
        }
        nextWeeklyHours = n;
      }
    }

    // employment_type / work_schedule_type / work_location: undefined leaves the stored value alone, blank clears it,
    // anything else must be a value the model supports. Unsupported values are rejected, never ignored.
    const blankOrNull = (v) => v === null || (typeof v === 'string' && v.trim() === '');
    const enumValues = (field) => (field === 'employment_type' ? EMPLOYMENT_TYPES : WORK_SCHEDULE_TYPES);
    const rejectEnum = async (field, label, allowed) => {
      await closeTx('rollback');
      return res.status(400).json({
        success: false,
        code: 'UNSUPPORTED_VALUE',
        field,
        message: `${label} must be one of: ${allowed.join(', ')}.`,
      });
    };
    let nextEmploymentType, nextScheduleType, nextWorkLocation;
    // An unchanged stored value (even a legacy one) is accepted so unrelated edits still save.
    if (employment_type !== undefined && employment_type !== profile.employment_type) {
      if (blankOrNull(employment_type)) nextEmploymentType = null;
      else {
        const allowed = enumValues('employment_type');
        if (!allowed.includes(employment_type)) return rejectEnum('employment_type', 'Employment type', allowed);
        nextEmploymentType = employment_type;
      }
      // Signed-contract consistency: a signed FIXED_TERM or PERMANENT contract fixes the category.
      if (nextEmploymentType !== undefined && nextEmploymentType !== profile.employment_type && Contract?.findOne) {
        const signed = await Contract.findOne({
          where: { profile_id: id, signed_at: { [Op.ne]: null } },
          order: [['signed_at', 'DESC']],
          ...(tx ? { transaction: tx } : {}),
        });
        // The signed contract's actual term decides: a real end date or a FIXED_TERM type means
        // fixed-term whatever the contract_type label says; a PERMANENT contract means Permanent.
        const hasEndDate = !!signed?.contract_end_date;
        const required = (signed?.contract_type === 'FIXED_TERM' || hasEndDate) ? 'Fixed-Term / Contract'
          : signed?.contract_type === 'PERMANENT' ? 'Permanent' : null;
        if (required && nextEmploymentType !== required) {
          await closeTx('rollback');
          const why = hasEndDate ? `ends on ${String(signed.contract_end_date).slice(0, 10)} (fixed-term)` : (signed.contract_type === 'FIXED_TERM' ? 'is fixed-term' : 'is permanent');
          return res.status(409).json({
            success: false,
            code: 'EMPLOYMENT_TYPE_CONTRACT_CONFLICT',
            message: `The signed contract ${why}, so employment type must remain "${required}". The contract is not changed.`,
          });
        }
      }
    }
    if (work_schedule_type !== undefined && work_schedule_type !== profile.work_schedule_type) {
      if (blankOrNull(work_schedule_type)) nextScheduleType = null;
      else {
        const allowed = enumValues('work_schedule_type');
        if (!allowed.includes(work_schedule_type)) return rejectEnum('work_schedule_type', 'Work schedule type', allowed);
        nextScheduleType = work_schedule_type;
      }
    }
    if (work_location !== undefined) {
      if (blankOrNull(work_location)) nextWorkLocation = null;
      else if (typeof work_location !== 'string' || work_location.trim().length > 150) {
        await closeTx('rollback');
        return res.status(400).json({ success: false, code: 'UNSUPPORTED_VALUE', field: 'work_location', message: 'Work location must be text of at most 150 characters.' });
      } else nextWorkLocation = work_location.trim();
    }

    // Use explicit undefined checks so that intentional null values (e.g.
    // unsetting a manager) are preserved instead of falling back to the
    // existing value. The ?? operator would swallow null and prevent clearing.
    const profilePatch = {
      job_title:          job_title         !== undefined ? job_title?.trim()       : profile.job_title,
      department_id:      department_id     !== undefined ? department_id            : profile.department_id,
      manager_id:         manager_id        !== undefined ? manager_id               : profile.manager_id,
      phone:              phone             !== undefined ? phone?.trim()            : profile.phone,
      start_date:         start_date        !== undefined ? start_date               : profile.start_date,
      probation_end_date: probation_end_date !== undefined ? probation_end_date      : profile.probation_end_date,
      onboarding_status:  onboarding_status !== undefined ? onboarding_status        : profile.onboarding_status,
      // New fields (Block 1 / lecturer requirements)
      gender:             gender            !== undefined ? gender                   : profile.gender,
      nationality:        nationality       !== undefined ? nationality?.trim()      : profile.nationality,
      salary_monthly:     salary_monthly    !== undefined ? salary_monthly           : profile.salary_monthly,
      ...(nextWeeklyHours !== undefined ? { weekly_working_hours: nextWeeklyHours } : {}),
      ...(nextEmploymentType !== undefined ? { employment_type: nextEmploymentType } : {}),
      ...(nextScheduleType !== undefined ? { work_schedule_type: nextScheduleType } : {}),
      ...(nextWorkLocation !== undefined ? { work_location: nextWorkLocation } : {}),
      updated_at:         new Date(),
    };
    await (tx ? profile.update(profilePatch, { transaction: tx }) : profile.update(profilePatch));

    // If salary_monthly changed, re-evaluate vacation leave eligibility for the
    // current year's LeaveBalance (WRA 2019 s.47 threshold: MUR 50,000/month).
    if (salary_monthly !== undefined && profile.user_id) {
      const currentYear = new Date().getFullYear();
      const leaveBalance = await LeaveBalance.findOne({
        where: { profile_id: id, year: currentYear },
        ...(tx ? { transaction: tx } : {}),
      });
      if (leaveBalance) {
        const VACATION_THRESHOLD = 50000;
        const newSalary = Number.parseFloat(salary_monthly);
        const nowEligible = !Number.isNaN(newSalary) && newSalary <= VACATION_THRESHOLD;
        const leaveValues = {
          vacation_leave_eligible: nowEligible,
          vacation_leave_entitled: nowEligible ? 6.0 : 0.0,
        };
        await (tx ? leaveBalance.update(leaveValues, { transaction: tx }) : leaveBalance.update(leaveValues));
      }
    }

    // Keep ProbationPeriod.end_date in sync with EmployeeProfile.probation_end_date.
    // The HR dashboard reads days-left from ProbationPeriod, so both tables must
    // reflect the same value whenever a probation end date change is saved.
    if (probation_end_date !== undefined) {
      const probationRecord = await ProbationPeriod.findOne({ where: { profile_id: id }, ...(tx ? { transaction: tx } : {}) });
      if (probationRecord) {
        const endValues = { end_date: probation_end_date };
        await (tx ? probationRecord.update(endValues, { transaction: tx }) : probationRecord.update(endValues));
      }
    }

    await closeTx('commit');

    await createAuditLog({
      userId:      req.user.user_id,
      actionType:  'EMPLOYEE_UPDATED',
      description: `Profile ID ${id} updated by HR.`,
      ipAddress:   getIp(req),
    });

    return res.status(200).json({ success: true, message: 'Profile updated.', data: profile });
  } catch (error) {
    console.error('[employeeController.updateEmployeeProfile]', error.message);
    try { await closeTx('rollback'); } catch (_) { /* nothing further to undo */ }
    return res.status(500).json({ success: false, message: 'Failed to update profile.' });
  }
};

// =============================================================================
// PATCH /api/employees/me/avatar
// Self-service profile image upload. Available to any role that has an
// EmployeeProfile (NEW_EMPLOYEE, LINE_MANAGER, HR_ADMIN, DIRECTOR).
// Image is streamed to Cloudinary; profile_image_url is updated in DB.
// AppShell reads this URL for the top-nav consolidated profile block.
// Spec s.4.1 | FR-04 | NFR-02
// =============================================================================
const updateMyAvatar = async (req, res) => {
  try {
    const { user_id } = req.user;

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No image file provided.' });
    }

    const profile = await EmployeeProfile.findOne({ where: { user_id } });
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Employee profile not found.' });
    }

    // Stream buffer to Cloudinary
    const uploadResult = await new Promise((resolve, reject) => {
      const stream = cloudinaryPkg.uploader.upload_stream(
        { folder: 'profile-images', resource_type: 'image', access_mode: 'public' },
        (err, result) => (err ? reject(err) : resolve(result))
      );
      const readable = new Readable();
      readable.push(req.file.buffer);
      readable.push(null);
      readable.pipe(stream);
    });

    await profile.update({ profile_image_url: uploadResult.secure_url });

    await createAuditLog({
      userId:      user_id,
      actionType:  'PROFILE_IMAGE_UPDATED',
      description: `User (user_id ${user_id}) updated their profile image.`,
      ipAddress:   getIp(req),
    });

    return res.status(200).json({
      success:           true,
      message:           'Profile image updated successfully.',
      profile_image_url: uploadResult.secure_url,
    });
  } catch (error) {
    console.error('[employeeController.updateMyAvatar]', error.message);
    return res.status(500).json({ success: false, message: 'Failed to update profile image.' });
  }
};

// =============================================================================
// PATCH /api/employees/me/profile
// Employee self-service: update only the fields the employee is permitted to
// provide — personal contact details, emergency contact, education, and
// previous job title. HR-locked fields (job title, department, salary, etc.)
// are intentionally excluded.
// Spec s.4.4 | FR-04 | NFR-03
// =============================================================================
const updateMyProfile = async (req, res) => {
  try {
    const { user_id } = req.user;

    const profile = await EmployeeProfile.findOne({ where: { user_id } });
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Employee profile not found.' });
    }

    const {
      personal_email,
      emergency_contact_name,
      emergency_contact_relationship,
      emergency_contact_phone,
      highest_qualification,
      field_of_study,
      educational_institution,
      previous_job_title,
    } = req.body;

    // Validate personal_email format if supplied
    if (personal_email !== undefined && personal_email !== null && personal_email !== '') {
      const emailRe = /^[\w.%+\-]+@[\w.\-]+\.[a-zA-Z]{2,}$/;
      if (!emailRe.test(personal_email)) {
        return res.status(400).json({ success: false, message: 'Invalid personal email address.' });
      }
      // Must differ from work email
      const user = await User.findByPk(user_id, { attributes: ['email'] });
      if (user && personal_email.toLowerCase() === user.email.toLowerCase()) {
        return res.status(400).json({
          success: false,
          message: 'Personal email must differ from your work email.',
        });
      }
    }

    await profile.update({
      personal_email:                 personal_email                 !== undefined ? (personal_email || null)                 : profile.personal_email,
      emergency_contact_name:         emergency_contact_name         !== undefined ? (emergency_contact_name || null)         : profile.emergency_contact_name,
      emergency_contact_relationship: emergency_contact_relationship !== undefined ? (emergency_contact_relationship || null) : profile.emergency_contact_relationship,
      emergency_contact_phone:        emergency_contact_phone        !== undefined ? (emergency_contact_phone || null)        : profile.emergency_contact_phone,
      highest_qualification:          highest_qualification          !== undefined ? (highest_qualification || null)          : profile.highest_qualification,
      field_of_study:                 field_of_study                 !== undefined ? (field_of_study || null)                 : profile.field_of_study,
      educational_institution:        educational_institution        !== undefined ? (educational_institution || null)        : profile.educational_institution,
      previous_job_title:             previous_job_title             !== undefined ? (previous_job_title || null)             : profile.previous_job_title,
      updated_at:                     new Date(),
    });

    await createAuditLog({
      userId:      user_id,
      actionType:  'EMPLOYEE_SELF_UPDATE',
      description: `Employee (user_id ${user_id}) updated their own profile details.`,
      ipAddress:   getIp(req),
    });

    return res.status(200).json({ success: true, message: 'Profile updated successfully.', data: profile });
  } catch (error) {
    console.error('[employeeController.updateMyProfile]', error.message);
    return res.status(500).json({ success: false, message: 'Failed to update profile.' });
  }
};

// =
// =============================================================================
// PATCH /api/employees/:id/toggle-status
// HR Admin activates or deactivates a user account.
// FR-01, FR-18 | NFR-03
// =============================================================================
const toggleUserStatus = async (req, res) => {
  try {
    const id = req.params.userId ?? req.params.id;

    const user = await User.findByPk(id, { attributes: ['user_id', 'is_active', 'role', 'first_name', 'last_name'] });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Prevent deactivating SYSTEM_ADMIN accounts
    if (user.role === 'SYSTEM_ADMIN') {
      return res.status(403).json({ success: false, message: 'System Administrator accounts cannot be deactivated.' });
    }

    const newStatus = !user.is_active;
    await user.update({ is_active: newStatus });

    const { createAuditLog } = require('../utils/auditLogger');
    await createAuditLog({
      userId:      req.user.user_id,
      actionType:  newStatus ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      description: `User ${user.first_name} ${user.last_name} (ID: ${id}) ${newStatus ? 'activated' : 'deactivated'} by HR.`,
      ipAddress:   req.ip || req.socket?.remoteAddress || 'unknown', // honours app trust proxy setting (G06)
    });

    return res.json({
      success: true,
      message: `User account ${newStatus ? 'activated' : 'deactivated'} successfully.`,
      data: { user_id: user.user_id, is_active: newStatus },
    });
  } catch (error) {
    console.error('[employeeController.toggleUserStatus]', error.message);
    return res.status(500).json({ success: false, message: 'Failed to toggle user status.' });
  }
};

// =============================================================================
// GET /api/employees/managers
// Returns all active LINE_MANAGER and HR_ADMIN accounts — used when creating
// employee profiles. HR_ADMIN is included so HR staff can be assigned to the
// HR Admin as their reporting manager.
// FR-04 | NFR-03
// =============================================================================
const listManagers = async (req, res) => {
  try {
    const managers = await User.findAll({
      where: { role: { [Op.in]: ['LINE_MANAGER', 'HR_ADMIN'] }, is_active: true },
      attributes: ['user_id', 'first_name', 'last_name', 'email', 'role'],
      // Spec s.4.2: include department_id and job_title so the frontend can
      // cascade the manager dropdown by selected department and show job titles.
      include: [
        {
          model: EmployeeProfile,
          as: 'employeeProfile',
          attributes: ['department_id', 'job_title'],
          required: false,
        },
      ],
      order: [['first_name', 'ASC'], ['last_name', 'ASC']],
    });

    return res.json({ success: true, data: managers });
  } catch (error) {
    console.error('[employeeController.listManagers]', error.message);
    return res.status(500).json({ success: false, message: 'Failed to retrieve managers.' });
  }
};

// =============================================================================
// GET /api/employees/all-users
// SYSTEM_ADMIN: list every user in the system for the User Management page.
// FR-01 | NFR-03
// =============================================================================
const listAllUsers = async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: ['user_id', 'first_name', 'last_name', 'email', 'role', 'is_active', 'last_login_at', 'created_at'],
      order: [['created_at', 'DESC']],
    });

    return res.json({ success: true, data: users });
  } catch (error) {
    console.error('[employeeController.listAllUsers]', error.message);
    return res.status(500).json({ success: false, message: 'Failed to retrieve users.' });
  }
};


// =============================================================================
// GET /api/employees/me/leave-balance       — NEW_EMPLOYEE (own record)
// GET /api/employees/:profileId/leave-balance — HR_ADMIN, LINE_MANAGER
//
// Returns the LeaveBalance record for the specified employee and the current
// calendar year. If a record for the current year does not yet exist (e.g. the
// employee was onboarded in a previous year and no year-end rollover has been
// run), it falls back to the most recent year available.
//
// FR-04 (extended) | WRA 2019 s.45–47 | NFR-03
// =============================================================================
async function getLeaveBalance(req, res) {
  try {
    const { user_id, role } = req.user;
    let targetProfileId;

    if (req.params.profileId) {
      // HR / Manager path: :profileId supplied in URL
      targetProfileId = Number(req.params.profileId);
    } else {
      // Self-service path: /me/leave-balance — resolve profile_id from user_id
      const profile = await EmployeeProfile.findOne({
        where: { user_id },
        attributes: ['profile_id'],
      });
      if (!profile) {
        return res.status(404).json({ success: false, message: 'No employee profile found for this account.' });
      }
      targetProfileId = profile.profile_id;
    }

    if (!targetProfileId) {
      return res.status(400).json({ success: false, message: 'Profile ID could not be determined.' });
    }

    // NEW_EMPLOYEE is restricted to the /me/ route by authorize() on the router,
    // so targetProfileId is already their own profile — no extra check needed here.

    const currentYear = new Date().getFullYear();

    // Try current year first; fall back to most recent available year
    let balance = await LeaveBalance.findOne({
      where: { profile_id: targetProfileId, year: currentYear },
    });

    if (!balance) {
      balance = await LeaveBalance.findOne({
        where: { profile_id: targetProfileId },
        order: [['year', 'DESC']],
      });
    }

    if (!balance) {
      return res.status(404).json({ success: false, message: 'No leave balance record found for this employee.' });
    }

    return res.json({ success: true, data: balance });
  } catch (err) {
    console.error('[getLeaveBalance]', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve leave balance.' });
  }
}

// =============================================================================
// EXPORTS
// =============================================================================

module.exports = {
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
  // Exported so documentController and taskController can trigger auto-completion
  checkOnboardingCompletion,
  // Exported so directorController can apply the same DPA-2017 field filtering
  // to nested EmployeeProfile objects returned through recommendation endpoints.
  SENSITIVE_FIELDS,
};
