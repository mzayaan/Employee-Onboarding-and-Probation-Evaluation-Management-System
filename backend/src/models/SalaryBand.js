// =============================================================================
// src/models/SalaryBand.js
// Table: salary_bands
//
// Company salary band per job title, versioned by effective_from. Only rows with
// status = 'APPROVED' are ever used for enforcement; rows are loaded as 'PROPOSED'.
// PRB 2026 (public sector) is a REFERENCE for a band, never a statutory minimum or
// private-sector pay; the evidence lives in SalaryBandReference.
//
// FR-04 | NFR-02, NFR-08 | Objective 1
// =============================================================================
const { DataTypes } = require('sequelize');
const sequelize     = require('../config/database');

const SalaryBand = sequelize.define('SalaryBand', {
  band_id:              { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  job_title:            { type: DataTypes.STRING(150), allowNull: false },
  job_title_normalised: { type: DataTypes.STRING(150), allowNull: false },
  band_min_mur:         { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  band_max_mur:         { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  effective_from:       { type: DataTypes.DATEONLY, allowNull: false },
  effective_to:         { type: DataTypes.DATEONLY, allowNull: true },
  status:               { type: DataTypes.ENUM('PROPOSED', 'APPROVED', 'RETIRED'), allowNull: false, defaultValue: 'PROPOSED' },
  mapping_class:        { type: DataTypes.ENUM('DIRECT', 'APPROXIMATE', 'WEAK', 'COMPANY_SET'), allowNull: false },
  prb_scale_key:        { type: DataTypes.STRING(10), allowNull: true },
  approved_by:          { type: DataTypes.INTEGER, allowNull: true },
  approved_at:          { type: DataTypes.DATE, allowNull: true },
}, {
  tableName:   'salary_bands',
  timestamps:  true,
  createdAt:   'created_at',
  updatedAt:   'updated_at',
});

module.exports = SalaryBand;
