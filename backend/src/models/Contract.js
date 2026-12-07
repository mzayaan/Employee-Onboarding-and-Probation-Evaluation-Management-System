// =============================================================================
// src/models/Contract.js
// Table: contracts
// Stores employment contract metadata, including the probation clause.
//
// Key business rule (company policy):
//   If probation_clause_included = false, employment_status must be set
//   to PERMANENT immediately and evaluation checkpoints must be blocked.
//   This is enforced in the employee creation service / controller layer.
//
// FR-04 (extended) | NFR-08 | Objective 1
// =============================================================================

const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Contract = sequelize.define('Contract', {
  contract_id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  profile_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    unique: true,
    comment: 'FK to employee_profiles — one contract record per employee',
  },
  contract_reference: {
    type: DataTypes.STRING(100),
    allowNull: true,
    unique: true,
    comment: 'Internal contract reference number, e.g. CORP/2026/042',
  },
  contract_type: {
    type: DataTypes.ENUM('PROBATIONARY', 'FIXED_TERM', 'PERMANENT'),
    allowNull: false,
    comment: 'PROBATIONARY = employee on probation period; FIXED_TERM = specified end date; PERMANENT = confirmed open-ended employment',
  },
  probation_duration_months: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 3,
    comment: 'Configured probation length in months. validateProbationBoundary middleware accepts 3, 6 or 12 months for new selections; 1 and 2 months remain readable on historical records.',
  },
  probation_clause_included: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
    comment: 'Company rule: if false, employee is PERMANENT from day one — service layer must set employment_status = PERMANENT and block checkpoint generation.',
  },
  basic_salary_mur: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    comment: 'Gross basic monthly salary in MUR as stated in the contract.',
  },
  notice_period_days: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 14,
    comment: 'Contractual notice period in calendar days.',
  },
  signed_at: {
    type: DataTypes.DATEONLY,
    allowNull: true,
    comment: 'Calendar date the employee signed the contract — null until signed.',
  },
  signed_at_ts: {
    type: DataTypes.DATE,
    allowNull: true,
    comment: 'Precise UTC datetime of digital signing (G06). NULL until signed. Requires 20261117_g06_add_signed_at_ts_to_contracts.sql migration to be applied first.',
  },
  signature_string: {
    type: DataTypes.STRING(500),
    allowNull: true,
    comment: 'The typed/drawn signature string captured at signing time. Stored for audit and verification.',
  },
  // Spec s.2.6 — contract end date (conditional on FIXED_TERM)
  contract_end_date: {
    type:      DataTypes.DATEONLY,
    allowNull: true,
    comment:   'Fixed-term contract end date. Required when contract_type = FIXED_TERM. Triggers 30-day advance-warning notification (spec s.2.6). Validated in service layer.',
  },
  cloudinary_url: {
    type: DataTypes.STRING(500),
    allowNull: true,
    comment: 'Cloudinary URL of the signed contract PDF, if uploaded.',
  },
  created_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
  updated_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'contracts',
  timestamps: false,
});

module.exports = Contract;
