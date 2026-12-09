// =============================================================================
// src/models/ConfirmationLetter.js
// Table: confirmation_letters
//
// An ISSUED employee confirmation letter. A row exists only after explicit issuance (previews are never
// stored). snapshot_json is the allowlisted content; the letter PDF is always rendered from it, so later
// profile, contract, schedule or company-setting changes cannot alter an issued letter. Rows are immutable:
// the hooks below refuse any update or delete made through the application.
// =============================================================================
const { DataTypes } = require('sequelize');
const sequelize     = require('../config/database');

const immutable = () => { throw new Error('Issued confirmation letters are immutable.'); };

const ConfirmationLetter = sequelize.define('ConfirmationLetter', {
  letter_id:         { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  rec_id:            { type: DataTypes.INTEGER, allowNull: false, unique: true },
  period_id:         { type: DataTypes.INTEGER, allowNull: false },
  profile_id:        { type: DataTypes.INTEGER, allowNull: false },
  employee_user_id:  { type: DataTypes.INTEGER, allowNull: false },
  contract_id:       { type: DataTypes.INTEGER, allowNull: false },
  reference_no:      { type: DataTypes.STRING(40), allowNull: false, unique: true },
  confirmation_date: { type: DataTypes.DATEONLY, allowNull: false },
  snapshot_json:     { type: DataTypes.JSON, allowNull: false },
  snapshot_hash:     { type: DataTypes.CHAR(64), allowNull: false },
  warnings_acknowledged: { type: DataTypes.JSON, allowNull: true },
  issued_by:         { type: DataTypes.INTEGER, allowNull: false },
  issued_at:         { type: DataTypes.DATE, allowNull: false },
}, {
  tableName:  'confirmation_letters',
  timestamps: false,
  // Immutable: any update or delete made through the application is refused. Declared as define() options
  // so the model loads unchanged under test doubles of the Sequelize instance.
  hooks: {
    beforeUpdate: immutable,
    beforeDestroy: immutable,
    beforeBulkUpdate: immutable,
    beforeBulkDestroy: immutable,
  },
});

module.exports = ConfirmationLetter;
