// =============================================================================
// src/models/SalaryPolicySetting.js
// Table: salary_policy_settings (single row, setting_id = 1)
//
// Company-band enforcement settings. enforcement_from NULL = company-band
// enforcement is OFF (the default). The configured minimum salary
// (SystemConfig.min_salary_mur) is a separate rule and is NOT controlled here.
// =============================================================================
const { DataTypes } = require('sequelize');
const sequelize     = require('../config/database');

const SalaryPolicySetting = sequelize.define('SalaryPolicySetting', {
  setting_id:            { type: DataTypes.TINYINT.UNSIGNED, primaryKey: true, defaultValue: 1 },
  enforcement_from:      { type: DataTypes.DATEONLY, allowNull: true },
  unmapped_title_policy: { type: DataTypes.ENUM('BLOCK', 'WARN'),  allowNull: false, defaultValue: 'WARN' },
  ceiling_policy:        { type: DataTypes.ENUM('HARD', 'WARN'),   allowNull: false, defaultValue: 'WARN' },
  clear_policy:          { type: DataTypes.ENUM('ALLOW', 'BLOCK'), allowNull: false, defaultValue: 'ALLOW' },
  updated_by:            { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName:  'salary_policy_settings',
  timestamps: true,
  createdAt:  false,
  updatedAt:  'updated_at',
});

module.exports = SalaryPolicySetting;
