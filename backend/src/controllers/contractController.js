// =============================================================================
// src/controllers/contractController.js
// Handles employment contract creation, retrieval, and digital signing.
//
// The no-probation-clause rule is applied via the enforceProbationClause
// middleware mounted in contractRoutes.js on the POST / route.
//
// FR-04 (extended) | NFR-02, NFR-03, NFR-08 | Objective 1
// =============================================================================

const { sequelize, Contract, EmployeeProfile, User, ProbationPeriod, EvaluationCheckpoint } = require('../models');
const { createAuditLog } = require('../utils/auditLogger');
const { Op, Transaction } = require('sequelize');
const { normaliseTitle } = require('../services/salaryBandService');
const { LEGACY_PROBATION_MONTHS, SELECTABLE_PROBATION_MONTHS } = require('../utils/probationOptions');

// Durations (months) the system can interpret: includes the historical 1- and
// 2-month records, which must stay readable and usable for duration inference.
// New selections are limited to SELECTABLE_PROBATION_MONTHS (3, 6, 12); that is
// enforced below only when no probation period exists yet for the employee.
const ALLOWED_PROBATION_MONTHS = new Set(LEGACY_PROBATION_MONTHS);

// Checkpoint month-offset arrays for each supported duration.
// Mirrors the CHECKPOINT_MATRIX in employeeController.js.
// Used to identify the original probation duration from stored checkpoint day_numbers.
// day_number = monthOffset * 30 for every checkpoint in the original schedule.
const CHECKPOINT_MATRIX = {
  1:  [1],
  2:  [1, 2],
  3:  [1, 2, 3],
  6:  [2, 4, 6],
  12: [3, 6, 9, 12],
};

// =============================================================================
// HELPERS — calendar-month arithmetic
// =============================================================================

/**
 * addCalendarMonths
 * Returns the YYYY-MM-DD string exactly `months` calendar months after
 * `baseDateStr`.  Month-end overflow is clamped to the last day of the target
 * month (e.g. 2026-01-31 + 1 month → 2026-02-28).
 * Never approximates by dividing days by 30.
 */
function addCalendarMonths(baseDateStr, months) {
  const [year, monthNum, day] = baseDateStr.split('-').map(Number);
  const totalMonths  = (monthNum - 1) + months;
  const targetYear   = year + Math.floor(totalMonths / 12);
  const targetMonth  = totalMonths % 12; // 0-based
  const daysInTarget = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay    = Math.min(day, daysInTarget);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/**
 * deriveProbationMonths
 * Determines which supported duration in ALLOWED_PROBATION_MONTHS (if any)
 * maps startDateStr to endDateStr via calendar-month arithmetic.
 * Returns the matching months value, or null when none matches (e.g. extended
 * period whose end_date was shifted by an approved extension).
 */
function deriveProbationMonths(startDateStr, endDateStr) {
  for (const months of ALLOWED_PROBATION_MONTHS) {
    if (addCalendarMonths(startDateStr, months) === endDateStr) return months;
  }
  return null;
}

/**
 * deriveOriginalDurationFromCheckpoints
 * Infers the original probation duration in months by:
 *   1. Fetching ALL evaluation checkpoints for the period.
 *   2. Separating Extension Review checkpoints (added by the extend workflow)
 *      from the original ones (created at registration).
 *   3. Reverse-mapping the original day_numbers to a CHECKPOINT_MATRIX entry.
 *   4. Cross-checking against the period's start/end dates when no extension
 *      has occurred — a mismatch signals that the checkpoint schedule and the
 *      period dates are inconsistent (e.g. an employee was created with an
 *      explicit end date that does not match the calendar-month offset implied
 *      by the assigned checkpoint schedule).  In that case we cannot safely
 *      resolve the established duration and return null.
 *
 * When an Extension Review checkpoint IS present, step 4 is skipped: the root
 * period's end_date has been mutated by approveRecommendation(EXTEND) and will
 * not align to the original calendar-month boundary.
 *
 * Returns the matching months value, or null when the duration cannot be
 * determined (empty set, no CHECKPOINT_MATRIX match, or inconsistent data).
 *
 * @param {number} periodId     - The root period's primary key.
 * @param {string} startDateStr - The period's start_date ('YYYY-MM-DD').
 * @param {string} endDateStr   - The period's current end_date ('YYYY-MM-DD').
 */
async function deriveOriginalDurationFromCheckpoints(periodId, startDateStr, endDateStr) {
  // Fetch ALL checkpoints so we can detect whether an extension has occurred.
  const allCheckpoints = await EvaluationCheckpoint.findAll({
    where:      { period_id: periodId },
    attributes: ['day_number', 'checkpoint_label'],
  });

  if (!allCheckpoints.length) return null;

  const hasExtension = allCheckpoints.some(
    (c) => c.checkpoint_label === 'Extension Review'
  );
  const originals = allCheckpoints.filter(
    (c) => c.checkpoint_label !== 'Extension Review'
  );

  if (!originals.length) return null;

  // ── Legacy label guard ──────────────────────────────────────────────────
  // The legacy day-offset path in createEmployee assigns labels of the form
  // "Day-N Review" (e.g. "Day-30 Review") and defaults to {30, 60, 90}
  // regardless of the actual probation length.  These day_numbers match
  // CHECKPOINT_MATRIX[3] even for a 6-month period, so they cannot be used
  // to establish the original duration.  Reject them whether or not an
  // Extension Review checkpoint is present: extending a legacy-scheduled
  // period does not make the original duration knowable from checkpoints alone.
  const LEGACY_DAY_LABEL_RE = /^Day-\d+ Review$/;
  if (originals.some((c) => LEGACY_DAY_LABEL_RE.test(c.checkpoint_label))) return null;

  const observedDays = new Set(originals.map((c) => c.day_number));

  let matchedMonths = null;
  for (const [months, offsets] of Object.entries(CHECKPOINT_MATRIX)) {
    const expectedDays = new Set(offsets.map((o) => o * 30));
    if (expectedDays.size !== observedDays.size) continue;

    let allMatch = true;
    for (const d of expectedDays) {
      if (!observedDays.has(d)) { allMatch = false; break; }
    }
    if (allMatch) { matchedMonths = Number(months); break; }
  }

  if (matchedMonths === null) return null;

  // ── Date cross-check (only when the period has never been extended) ───────
  // Without an extension, the root period's end_date must align exactly with the
  // checkpoint-derived duration.  If it does not (e.g. the employee was created
  // with an explicit end date that diverges from the standard calendar-month
  // boundary implied by the checkpoint schedule), the data is inconsistent and
  // we cannot safely resolve the established duration.
  if (!hasExtension) {
    const D_dates = deriveProbationMonths(startDateStr, endDateStr);
    if (D_dates !== matchedMonths) return null;
  }

  return matchedMonths;
}

/** Strict YYYY-MM-DD date format check. */
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// =============================================================================
// GET /api/contracts/mine  (NEW_EMPLOYEE)
// Returns the contract linked to the authenticated employee's profile.
// =============================================================================
const getMyContract = async (req, res) => {
  try {
    const profile = await EmployeeProfile.findOne({
      where: { user_id: req.user.user_id },
    });

    if (!profile) {
      return res.status(404).json({ success: false, message: 'Employee profile not found.' });
    }

    const contract = await Contract.findOne({
      where: { profile_id: profile.profile_id },
    });

    if (!contract) {
      return res.status(404).json({ success: false, message: 'No contract linked to your profile yet.' });
    }

    return res.json({ success: true, data: contract });
  } catch (err) {
    console.error('[contractController.getMyContract]', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve contract.' });
  }
};

// =============================================================================
// GET /api/contracts/profile/:profileId  (HR_ADMIN)
// Returns the contract for a given employee profile (HR review).
// =============================================================================
const getContractByProfile = async (req, res) => {
  try {
    const { profileId } = req.params;

    const contract = await Contract.findOne({
      where: { profile_id: profileId },
      include: [
        {
          model: EmployeeProfile,
          as: 'employeeProfile',
          include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name', 'email'] }],
        },
      ],
    });

    if (!contract) {
      return res.status(404).json({ success: false, message: 'No contract found for this profile.' });
    }

    return res.json({ success: true, data: contract });
  } catch (err) {
    console.error('[contractController.getContractByProfile]', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve contract.' });
  }
};

// =============================================================================
// POST /api/contracts  (HR_ADMIN)
// Creates a new contract record for an employee profile.
// enforceProbationClause middleware runs before this handler and sets
// req.skipCheckpointGeneration when probation_clause_included = false.
// =============================================================================
const createContract = async (req, res) => {
  try {
    const {
      profile_id,
      contract_reference,
      contract_type,
      probation_duration_months,
      probation_clause_included: rawClause,
      basic_salary_mur,
      notice_period_days,
      cloudinary_url,
      contract_end_date,
    } = req.body;

    // ── Required fields ───────────────────────────────────────────────────────
    if (!profile_id || !contract_type || !basic_salary_mur) {
      return res.status(400).json({
        success: false,
        message: 'profile_id, contract_type and basic_salary_mur are required.',
      });
    }

    // ── G07 Area 1: Normalise probation_clause_included to a strict boolean ──
    // Accept boolean false, the string 'false', or the integer 0 as "no clause".
    const clauseIncluded = !(rawClause === false || rawClause === 'false' || rawClause === 0);

    // ── G07 Area 2: Probation-duration consistency ────────────────────────────
    // Only validate when a probation clause is included; a no-probation contract
    // has no meaningful duration.
    const durMonths = probation_duration_months != null
      ? Number(probation_duration_months)
      : null;

    // effectiveDurMonths is the value persisted in the Contract record and used
    // for the conflict check.  Initialised to durMonths ?? 3 (default for a new
    // employee with no prior probation history); overridden below when an
    // existing root period is found and its original duration is established from
    // checkpoint history.
    let effectiveDurMonths = durMonths ?? 3;

    if (clauseIncluded) {
      if (durMonths !== null) {
        // Reject fractional / non-integer values explicitly
        if (!Number.isInteger(durMonths)) {
          return res.status(400).json({
            success: false,
            message: `probation_duration_months must be a whole number, received: ${probation_duration_months}.`,
          });
        }
        // Reject negative values
        if (durMonths < 0) {
          return res.status(400).json({
            success: false,
            message: `probation_duration_months must not be negative, received: ${durMonths}.`,
          });
        }
        // Reject values not in the agreed set
        if (!ALLOWED_PROBATION_MONTHS.has(durMonths)) {
          return res.status(400).json({
            success: false,
            message: `probation_duration_months must be one of: ${[...ALLOWED_PROBATION_MONTHS].sort((a, b) => a - b).join(', ')}. Received: ${durMonths}.`,
          });
        }
      }

      // ── G07 Area 2 (revised): Duration conflict guard ─────────────────────
      //
      // The root period's current end_date is unreliable after an approved EXTEND
      // recommendation mutates it in place (+90 days), so we cannot use
      // deriveProbationMonths(start, end) to infer the original configuration.
      //
      // Instead we query the original evaluation checkpoints created at
      // registration (excluding 'Extension Review' checkpoints added by the
      // extend workflow) and reverse-map their day_numbers to a CHECKPOINT_MATRIX
      // entry.  The resulting months value is the authoritative established
      // duration and is used for both the conflict check and persistence.
      //
      // When durMonths is omitted the established duration fills that role,
      // preventing the Contract record from silently defaulting to 3 months when
      // a different schedule was configured.
      //
      // When the original duration cannot be determined (e.g. a legacy custom
      // schedule whose day_numbers match no CHECKPOINT_MATRIX entry, or an empty
      // checkpoint set) the request is rejected with a clear error rather than
      // silently allowed — the system cannot safely validate without this anchor.
      const rootPeriod = await ProbationPeriod.findOne({
        where: {
          profile_id,
          parent_period_id: null,
          status: { [Op.not]: 'CANCELLED' },
        },
        attributes: ['period_id', 'start_date', 'end_date'],
      });

      if (rootPeriod) {
        const establishedMonths = await deriveOriginalDurationFromCheckpoints(
          rootPeriod.period_id,
          rootPeriod.start_date,
          rootPeriod.end_date
        );

        if (establishedMonths === null) {
          return res.status(409).json({
            success: false,
            message: 'The original probation duration for this employee cannot be determined from the existing evaluation schedule. Please review the employee record before creating a contract.',
          });
        }

        if (durMonths !== null && durMonths !== establishedMonths) {
          return res.status(409).json({
            success: false,
            message: 'probation_duration_months cannot be changed once a probation period has been established for this employee.',
          });
        }

        // Always use the established duration — even when durMonths was supplied
        // and matches — so the contract record reflects the actual configuration
        // rather than the submitted value.
        effectiveDurMonths = establishedMonths;
      }
      // No root period: the duration is a NEW selection, so only 3, 6 or 12 months
      // are accepted. Legacy 1- and 2-month values are valid only when they match
      // an already established period (handled above).
      if (!rootPeriod && durMonths !== null && !SELECTABLE_PROBATION_MONTHS.includes(durMonths)) {
        return res.status(400).json({
          success: false,
          message: `probation_duration_months must be one of: ${SELECTABLE_PROBATION_MONTHS.join(', ')} for a new probation selection. Received: ${durMonths}.`,
        });
      }
      // If no root period: effectiveDurMonths retains durMonths ?? 3 (new employee).
    }

    // ── G07 Area 3: Fixed-term contract_end_date ──────────────────────────────
    if (contract_type === 'FIXED_TERM') {
      if (!contract_end_date) {
        return res.status(400).json({
          success: false,
          message: 'contract_end_date is required for FIXED_TERM contracts.',
        });
      }

      // Validate that the value is a real YYYY-MM-DD calendar date.
      // A plain string comparison would silently accept values such as
      // "not-a-date" or the impossible "2027-02-30" (which JavaScript's
      // Date constructor rolls over to 2027-03-02).
      if (!ISO_DATE_RE.test(contract_end_date)) {
        return res.status(400).json({
          success: false,
          message: 'contract_end_date must be in YYYY-MM-DD format.',
        });
      }
      // Append an explicit UTC offset so parsing is timezone-independent.
      const parsedEndDate = new Date(contract_end_date + 'T00:00:00.000Z');
      if (
        isNaN(parsedEndDate.getTime()) ||
        parsedEndDate.toISOString().slice(0, 10) !== contract_end_date
      ) {
        // The ISO roundtrip catches roll-overs like 2027-02-30 → 2027-03-02.
        return res.status(400).json({
          success: false,
          message: 'contract_end_date is not a valid calendar date.',
        });
      }

      // Validate that the expiry is strictly after the employee's start date.
      const profile = await EmployeeProfile.findByPk(profile_id, {
        attributes: ['start_date'],
      });
      if (profile?.start_date) {
        const parsedStartDate = new Date(profile.start_date + 'T00:00:00.000Z');
        if (parsedEndDate <= parsedStartDate) {
          return res.status(400).json({
            success: false,
            message: `contract_end_date (${contract_end_date}) must be after the employee's start date (${profile.start_date}).`,
          });
        }
      }
    }

    // ── Duplicate guard ───────────────────────────────────────────────────────
    const existing = await Contract.findOne({ where: { profile_id } });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'A contract already exists for this employee. Use PATCH to update it.',
      });
    }

    // ── G07 Area 4: Atomic transaction ───────────────────────────────────────
    // Contract creation + profile/period/checkpoint updates all share one
    // transaction so a mid-write failure cannot leave the DB in a partial state.
    const contract = await sequelize.transaction(async (t) => {
      // Salary-policy guard: validateSalaryPolicy checked basic_salary_mur against the employee's job
      // title as read before this transaction. Lock the profile row and refuse (409) if the title has
      // changed since, so the validation and the insert refer to the same record.
      if (req.salaryBasis) {
        const locked = await EmployeeProfile.findByPk(profile_id, {
          attributes: ['profile_id', 'job_title'], transaction: t, lock: Transaction.LOCK.UPDATE,
        });
        if (!locked || normaliseTitle(locked.job_title) !== normaliseTitle(req.salaryBasis.job_title)) {
          const conflict = new Error('Employee record changed while the contract salary was being validated.');
          conflict.salaryRecordChanged = true;
          throw conflict;
        }
      }
      const created = await Contract.create({
        profile_id,
        contract_reference:        contract_reference || null,
        contract_type,
        probation_duration_months: effectiveDurMonths,
        probation_clause_included: clauseIncluded,
        basic_salary_mur,
        notice_period_days:        notice_period_days ?? 14,
        cloudinary_url:            cloudinary_url || null,
        contract_end_date:         contract_end_date || null,
        created_at:                new Date(),
      }, { transaction: t });

      // ── G07 Area 1 (continued): No-probation reconciliation ───────────────
      // When the contract has no probation clause the employee is PERMANENT from
      // day one (company rule).  Any ACTIVE or EXTENDED probation period created
      // at employee-registration time must be cancelled; its pending checkpoints
      // are cancelled too.  DISMISSED is intentionally NOT used here — the employee
      // is not being dismissed, their probation is simply voided by the contract.
      if (!clauseIncluded) {
        // Cancel all ACTIVE / EXTENDED probation periods for this profile
        const periodsToCancel = await ProbationPeriod.findAll({
          where: { profile_id, status: { [Op.in]: ['ACTIVE', 'EXTENDED'] } },
          attributes: ['period_id'],
          transaction: t,
        });

        if (periodsToCancel.length > 0) {
          const periodIds = periodsToCancel.map((p) => p.period_id);

          await ProbationPeriod.update(
            { status: 'CANCELLED', updated_at: new Date() },
            { where: { period_id: { [Op.in]: periodIds } }, transaction: t }
          );

          // Cancel any PENDING or OVERDUE checkpoints linked to those periods.
          // COMPLETED checkpoints (and their scores) are intentionally preserved
          // for audit and historical reporting purposes.
          await EvaluationCheckpoint.update(
            { status: 'CANCELLED' },
            {
              where: {
                period_id: { [Op.in]: periodIds },
                status:    { [Op.in]: ['PENDING', 'OVERDUE'] },
              },
              transaction: t,
            }
          );
        }

        // Set employment_status to PERMANENT (also set by enforceProbationClause
        // middleware on req.body, but that only affects the body — the profile
        // record must be updated explicitly here, inside the transaction).
        await EmployeeProfile.update(
          { employment_status: 'PERMANENT' },
          { where: { profile_id }, transaction: t }
        );
      }

      return created;
    });

    await createAuditLog({
      userId:      req.user.user_id,
      actionType:  'CREATE_CONTRACT',
      description: `Contract created for profile_id ${profile_id} by HR user ${req.user.user_id}. Probation clause included: ${clauseIncluded}. Contract type: ${contract_type}.`,
    });

    return res.status(201).json({ success: true, message: 'Contract created.', data: contract });
  } catch (err) {
    if (err && err.salaryRecordChanged) {
      return res.status(409).json({
        success: false,
        code: 'SALARY_RECORD_CHANGED',
        message: 'The employee record changed while the contract salary was being validated. Reload the profile and try again.',
      });
    }
    console.error('[contractController.createContract]', err);
    return res.status(500).json({ success: false, message: 'Failed to create contract.' });
  }
};

// =============================================================================
// PATCH /api/contracts/:contractId/sign  (NEW_EMPLOYEE)
// Records the employee's digital signature and sets signed_at to today.
//
// Security model (G06):
//   D1 — Signing date is always server-controlled (new Date()).
//        Any client-supplied signature_timestamp is silently ignored for
//        backward compatibility with existing frontend payloads that send it.
//   D2 — Signature string is validated against the employee's stored name.
//        Acceptable forms (case-insensitive, whitespace-normalised):
//          "First Last"
//          "First Middle Last"  (when middle_name is non-null)
//        Max 500 characters (matches signature_string column length).
//   D3 — Atomic concurrency guard: Contract.update() with
//        WHERE signed_at IS NULL; 0 rows updated → 409 (already signed
//        by a concurrent request).
//   D4 — typeof check: signature_string must be a string.
//   D5 — Length check: empty / whitespace-only / > 500 chars rejected.
//
// Precise signing instant: captured in updated_at (DataTypes.DATE = DATETIME)
// on the contract row and in created_at of the SIGN_CONTRACT audit log entry.
// signed_at remains DATEONLY (calendar date) — no migration required.
// =============================================================================
const signContract = async (req, res) => {
  try {
    const { contractId } = req.params;
    const { signature_string } = req.body;
    // signature_timestamp from body is intentionally ignored (D1 — server controls time)

    // ── D4: type guard ────────────────────────────────────────────────────────
    if (typeof signature_string !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'signature_string must be a string.',
      });
    }

    // ── D5: content / length guard ────────────────────────────────────────────
    const trimmedSig = signature_string.trim();
    if (!trimmedSig) {
      return res.status(400).json({
        success: false,
        message: 'signature_string is required and must not be blank.',
      });
    }
    if (trimmedSig.length > 500) {
      return res.status(400).json({
        success: false,
        message: 'signature_string must not exceed 500 characters.',
      });
    }

    // ── Ownership: load profile from server-side user_id only ─────────────────
    const profile = await EmployeeProfile.findOne({
      where: { user_id: req.user.user_id },
    });

    if (!profile) {
      return res.status(403).json({
        success: false,
        message: 'No employee profile found for this account.',
      });
    }

    const contract = await Contract.findByPk(contractId);
    if (!contract) {
      return res.status(404).json({ success: false, message: 'Contract not found.' });
    }

    if (profile.profile_id !== contract.profile_id) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to sign this contract.',
      });
    }

    // ── D2: name validation ───────────────────────────────────────────────────
    // Acceptable: "First Last" or "First Middle Last" (when middle_name non-null)
    // Matching: case-insensitive, internal whitespace normalised to single space.
    const user = await User.findByPk(req.user.user_id);
    if (!user) {
      return res.status(403).json({ success: false, message: 'Signing user record not found.' });
    }

    const normalise = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
    const normalSig = normalise(trimmedSig);

    const firstLast = normalise(`${user.first_name} ${user.last_name}`);
    const firstMiddleLast = user.middle_name
      ? normalise(`${user.first_name} ${user.middle_name} ${user.last_name}`)
      : null;

    const nameMatches = normalSig === firstLast ||
      (firstMiddleLast !== null && normalSig === firstMiddleLast);

    if (!nameMatches) {
      return res.status(400).json({
        success: false,
        message: 'Signature does not match your registered name. Please type your full name as it appears on your account.',
      });
    }

    // ── D1: server-controlled signing date ────────────────────────────────────
    const now          = new Date();
    const signingDate  = now.toISOString().slice(0, 10); // YYYY-MM-DD for DATEONLY column

    // Capture client IP for audit record.
    // req.ip correctness depends on the TRUST_PROXY env var (see app.js, G06-D7).
    // When TRUST_PROXY is unset (default), req.ip = socket.remoteAddress — safe
    // for direct/local access.  When TRUST_PROXY=1 is set for a proxied
    // deployment, Express derives req.ip from XFF after stripping the trusted
    // proxy hop, preventing XFF header forgery from reaching this value.
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';

    // ── D3: atomic concurrency guard ──────────────────────────────────────────
    // WHERE signed_at IS NULL ensures only one concurrent request can win.
    const [rowsAffected] = await Contract.update(
      {
        signed_at:        signingDate,
        signed_at_ts:     now,       // precise UTC instant — requires signed_at_ts migration
        signature_string: trimmedSig,
        updated_at:       now,
      },
      {
        where: { contract_id: contractId, signed_at: null },
      },
    );

    if (rowsAffected === 0) {
      return res.status(409).json({
        success: false,
        message: 'This contract has already been signed.',
      });
    }

    await createAuditLog({
      userId:      req.user.user_id,
      actionType:  'SIGN_CONTRACT',
      description: `Contract ${contractId} signed digitally. Signature: "${trimmedSig}". Client IP: ${clientIp}. Signed date: ${signingDate}.`,
      ipAddress:   clientIp,
    });

    return res.json({
      success: true,
      message: 'Contract signed successfully.',
      data:    { contract_id: contract.contract_id, signed_at: signingDate },
    });
  } catch (err) {
    console.error('[contractController.signContract]', err);
    return res.status(500).json({ success: false, message: 'Failed to record signature.' });
  }
};

module.exports = { getMyContract, getContractByProfile, createContract, signContract };
