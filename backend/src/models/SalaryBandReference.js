// =============================================================================
// src/models/SalaryBandReference.js
// Table: salary_band_references
//
// PRB evidence for a band, kept apart from the company band so the public-sector
// reference is never mistaken for company policy. conditional_progression records
// progression above the printed maximum and is NOT part of band_max_mur.
// =============================================================================
const { DataTypes } = require('sequelize');
const sequelize     = require('../config/database');

const SalaryBandReference = sequelize.define('SalaryBandReference', {
  reference_id:  { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  band_id:       { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  prb_file:      { type: DataTypes.STRING(40),  allowNull: false },
  source_url:    { type: DataTypes.STRING(255), allowNull: false },
  prb_grade:     { type: DataTypes.STRING(255), allowNull: false },
  prb_code:      { type: DataTypes.STRING(40),  allowNull: true },
  printed_page:  { type: DataTypes.INTEGER, allowNull: false },
  pdf_page:      { type: DataTypes.INTEGER, allowNull: false },
  scale_text:    { type: DataTypes.TEXT, allowNull: false },
  qualification: { type: DataTypes.TEXT, allowNull: true },
  conditional_progression: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName:  'salary_band_references',
  timestamps: false,
});

module.exports = SalaryBandReference;
