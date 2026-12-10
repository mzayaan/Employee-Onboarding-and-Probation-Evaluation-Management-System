'use strict';
// =============================================================================
// src/services/salaryPolicyContext.js
// Database loaders for salaryBandService. Read-only.
//
// If the salary band tables have not been created yet (the migration is applied
// manually), loadSettings reports defaults, which means company-band enforcement is
// off. loadBands treats a missing table as "no bands" only when the caller passes
// tolerateMissingTable (enforcement off). With enforcement active the error is
// rethrown so the write fails closed. Any other database error is always rethrown. The configured minimum is read from SystemConfig as before and is
// never affected by the band tables.
// =============================================================================
const { Op } = require('sequelize');
const { SystemConfig, SalaryBand, SalaryBandReference, SalaryPolicySetting } = require('../models');
const { normaliseTitle } = require('./salaryBandService');

const DEFAULT_SETTINGS = Object.freeze({
  enforcement_from: null, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN', clear_policy: 'ALLOW',
});

function isMissingTable(err) {
  const code = err && (err.original?.code || err.parent?.code || err.code);
  return code === 'ER_NO_SUCH_TABLE' || /doesn't exist/i.test(String(err && err.message));
}

/** Configured minimum in force on referenceDate, or null when no SystemConfig row applies. */
async function loadMinimum(referenceDate) {
  const config = await SystemConfig.findOne({
    where: { effective_date: { [Op.lte]: referenceDate } },
    order: [['effective_date', 'DESC']],
  });
  if (!config) return null;
  return { value: Number(config.min_salary_mur), effective_date: config.effective_date };
}

/** Policy settings; defaults (enforcement off) when the table or row does not exist. */
async function loadSettings() {
  try {
    const row = await SalaryPolicySetting.findOne({ where: { setting_id: 1 } });
    if (!row) return { ...DEFAULT_SETTINGS };
    return {
      enforcement_from: row.enforcement_from || null,
      unmapped_title_policy: row.unmapped_title_policy,
      ceiling_policy: row.ceiling_policy,
      clear_policy: row.clear_policy,
      updated_at: row.updated_at,
    };
  } catch (err) {
    if (isMissingTable(err)) return { ...DEFAULT_SETTINGS };
    throw err;
  }
}

/** APPROVED bands for a title that cover referenceDate (the service picks the latest). */
async function loadBands(title, referenceDate, { withReferences = false, tolerateMissingTable = false } = {}) {
  try {
    const rows = await SalaryBand.findAll({
      where: {
        job_title_normalised: normaliseTitle(title),
        status: 'APPROVED',
        effective_from: { [Op.lte]: referenceDate },
        [Op.or]: [{ effective_to: null }, { effective_to: { [Op.gt]: referenceDate } }],
      },
      order: [['effective_from', 'DESC']],
      ...(withReferences ? { include: [{ model: SalaryBandReference, as: 'references' }] } : {}),
    });
    return rows.map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : r));
  } catch (err) {
    // Only a caller that knows enforcement is off may treat a missing table as "no bands".
    // When enforcement is active the bands are required, so the error must reach the caller.
    if (tolerateMissingTable && isMissingTable(err)) return [];
    throw err;
  }
}

/**
 * Every band row for a title whatever its status or dates, with references. Used only for guidance, so
 * HR can be told WHY no band applies (awaiting approval, expired, not yet effective, retired).
 * Returns { rows, tableMissing }. A missing table is reported, not thrown, only when tolerateMissingTable.
 */
async function loadAllBandsForTitle(title, { tolerateMissingTable = false } = {}) {
  try {
    const rows = await SalaryBand.findAll({
      where: { job_title_normalised: normaliseTitle(title) },
      order: [['effective_from', 'DESC']],
      include: [{ model: SalaryBandReference, as: 'references' }],
    });
    return { rows: rows.map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : r)), tableMissing: false };
  } catch (err) {
    if (tolerateMissingTable && isMissingTable(err)) return { rows: [], tableMissing: true };
    throw err;
  }
}

module.exports = { DEFAULT_SETTINGS, isMissingTable, loadMinimum, loadSettings, loadBands, loadAllBandsForTitle };
