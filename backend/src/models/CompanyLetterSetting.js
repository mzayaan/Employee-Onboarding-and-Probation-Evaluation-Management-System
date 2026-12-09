// =============================================================================
// src/models/CompanyLetterSetting.js
// Table: company_letter_settings (single row, setting_id = 1)
//
// Legal company identity and authorised signatory printed on employee confirmation letters.
// No values are seeded. Every required value must be entered by a SYSTEM_ADMIN; until then
// issuance is blocked with an actionable message (see confirmationLetterService).
// =============================================================================
const { DataTypes } = require('sequelize');
const sequelize     = require('../config/database');

const CompanyLetterSetting = sequelize.define('CompanyLetterSetting', {
  setting_id:          { type: DataTypes.TINYINT.UNSIGNED, primaryKey: true, defaultValue: 1 },
  legal_name:          { type: DataTypes.STRING(200), allowNull: true },
  registered_address:  { type: DataTypes.STRING(500), allowNull: true },
  registration_number: { type: DataTypes.STRING(60),  allowNull: true },
  signatory_name:      { type: DataTypes.STRING(150), allowNull: true },
  signatory_title:     { type: DataTypes.STRING(150), allowNull: true },
  updated_by:          { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName:  'company_letter_settings',
  timestamps: true,
  createdAt:  false,
  updatedAt:  'updated_at',
});

module.exports = CompanyLetterSetting;
