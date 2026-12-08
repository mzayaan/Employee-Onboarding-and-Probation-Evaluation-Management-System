// =============================================================================
// src/middleware/validateSalaryPolicy.js
// Validates the RESULTING salary of a write on the three salary write paths.
// Replaces validateSalary on these routes (validateSalary.js is left unchanged).
//
//   create   POST /api/employees                 field salary_monthly, reference max(today, start_date)
//   update   PUT  /api/employees/:id/profile     field salary_monthly, reference today
//   contract POST /api/contracts                 field basic_salary_mur, reference today
//
// Two separate policies (see services/salaryBandService.js):
//   1. configured minimum (SystemConfig): always applied to a salary being written;
//   2. company bands: applied only when salary_policy_settings.enforcement_from is
//      set and reached. Enforcement is OFF by default.
//
// Unchanged behaviour kept from validateSalary: a malformed or negative value is
// rejected; an absent/null/'' salary on create is optional; a SystemConfig read
// failure returns 500; no SystemConfig row skips the minimum check. On the contract
// route a missing salary is left to createContract's own required-field guard.
// On update, an edit that changes neither title nor salary is not evaluated.
//
// What is validated is exactly what is persisted. The middleware writes the canonical values
// back to req.body: a salary becomes a number (at most 2 decimals) or null for an explicit clear,
// and a supplied job_title on update is trimmed; a blank one is rejected (400), never validated
// as the old title and then saved empty.
//
// Consistency under concurrent edits: after reading the stored record the middleware sets
// req.salaryBasis (update: stored title and salary; contract: the employee's title). The
// controller re-reads that row under a row lock inside its transaction and returns 409 if it no
// longer matches, so a check made against an old title can never authorise a write to a new one.
//
// Fail closed: when company-band enforcement is active and the band table cannot be read, the
// request is refused (503 for a missing table, 500 otherwise) and nothing is written. Before the
// tables are installed enforcement is off, so minimum-only operation is unchanged.
//
// Warnings (unmapped title, ceiling) are added to a successful JSON response as
// salary_warnings; they never block.
//
// FR-04 | NFR-02, NFR-08 | Objective 1
// =============================================================================
const { EmployeeProfile } = require('../models');
const service = require('../services/salaryBandService');
const store   = require('../services/salaryPolicyContext');

const validateSalaryPolicy = (path, { fieldName = 'salary_monthly', referenceDateField } = {}) => async (req, res, next) => {
  const body = req.body || {};
  const canon = service.canonicaliseSalary(body, fieldName);
  if (canon.error) return res.status(400).json({ success: false, message: canon.error });
  const intent = canon.intent;

  // Canonical values are written back so the controller persists exactly what is validated here.
  if (req.body) {
    if (intent === 'SET') req.body[fieldName] = canon.value;
    else if (intent === 'CLEAR') req.body[fieldName] = null;
  }
  if (path === 'update' && body.job_title !== undefined) {
    if (typeof body.job_title !== 'string' || body.job_title.trim() === '') {
      return res.status(400).json({ success: false, message: 'job_title must not be blank.' });
    }
    req.body.job_title = body.job_title.trim();
  }

  try {
    const today = new Date().toISOString().slice(0, 10);
    const incoming = {};
    if (intent !== 'KEEP') incoming.salary = canon.value;

    let existing = null;
    let bandsApply = true;

    if (path === 'update') {
      const titleGiven = body.job_title !== undefined;      // blank was rejected above
      if (intent === 'KEEP' && !titleGiven) return next(); // unrelated edit: nothing to evaluate
      const profile = await EmployeeProfile.findByPk(req.params.id, { attributes: ['job_title', 'salary_monthly'] });
      if (!profile) return next();                          // controller returns 404
      existing = { title: profile.job_title, salary: profile.salary_monthly };
      req.salaryBasis = { job_title: profile.job_title, salary_monthly: profile.salary_monthly };
      incoming.title = req.body.job_title;
    } else if (path === 'create') {
      if (intent !== 'SET') return next();                  // salary optional on creation
      incoming.title = body.job_title;
    } else if (path === 'contract') {
      if (intent !== 'SET') return next();                  // required-field guard is in createContract
      const profile = body.profile_id
        ? await EmployeeProfile.findByPk(body.profile_id, { attributes: ['job_title'] })
        : null;
      if (profile) { incoming.title = profile.job_title; req.salaryBasis = { job_title: profile.job_title }; } else bandsApply = false;
    } else {
      throw new Error(`validateSalaryPolicy: unknown path "${path}"`);
    }

    const referenceDate = service.referenceDateFor(path, {
      today, startDate: referenceDateField ? body[referenceDateField] : undefined,
    });
    const minimum  = await store.loadMinimum(referenceDate);
    const settings = bandsApply ? await store.loadSettings() : null;
    const resultingTitle = incoming.title !== undefined && String(incoming.title || '').trim() !== ''
      ? incoming.title : (existing ? existing.title : undefined);
    // Bands are required whenever enforcement is active, so a read failure is not tolerated here.
    const bands = settings && service.enforcementActive(settings, referenceDate)
      ? await store.loadBands(resultingTitle, referenceDate) : [];

    const decision = service.decide({ path, existing, incoming, today, startDate: referenceDateField ? body[referenceDateField] : undefined,
      minimum, bands, settings, fieldName });

    if (!decision.ok) {
      return res.status(400).json({ success: false, code: decision.code, message: decision.message });
    }
    if (decision.warnings && decision.warnings.length) {
      req.salaryWarnings = decision.warnings;
      const json = res.json.bind(res);
      res.json = (payload) => {
        if (payload && typeof payload === 'object' && payload.success === true && res.statusCode < 300) {
          return json({ ...payload, salary_warnings: decision.warnings });
        }
        return json(payload);
      };
    }
  } catch (err) {
    console.error('[validateSalaryPolicy] Failed to evaluate salary policy:', err.message);
    if (store.isMissingTable(err)) {
      return res.status(503).json({
        success: false,
        message: 'Salary band enforcement is active but the salary band table cannot be read. No changes were saved.',
      });
    }
    return res.status(500).json({
      success: false,
      message: 'Salary validation is temporarily unavailable due to a configuration read error.',
    });
  }
  return next();
};

module.exports = validateSalaryPolicy;
