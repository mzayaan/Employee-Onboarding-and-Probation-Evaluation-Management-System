-- =============================================================================
-- Migration: 20261209_audit_action_type_salary.sql                  (NOT APPLIED)
--
-- Adds four values to the audit_logs.action_type ENUM, matching backend/src/models/AuditLog.js:
--   SALARY_BAND_CREATED, SALARY_BAND_APPROVED, SALARY_BAND_RETIRED, SALARY_POLICY_UPDATED
--
-- The column is action_type (there is no "action" column). createAuditLog() swallows insert errors,
-- so until this is applied the salary band audit rows for these four events would be lost silently.
--
-- PRESERVES EVERY LIVE VALUE. MODIFY COLUMN replaces the whole ENUM list, so instead of repeating a
-- fixed list (which would drop any value the live table has but a file lacks, for example from an
-- earlier hand-applied migration), this script reads the LIVE column definition from
-- information_schema, appends only the four values that are missing, and keeps the live nullability.
-- Existing values keep their positions, so stored rows are unaffected. Re-running is a no-op
-- (it appends nothing, and the ALTER leaves the definition unchanged).
--
-- Before running:
--   1. Optional preview: run all four SET statements (@col_type, @nullable, @new_type, @ddl), then
--      SELECT @col_type, @new_type, @ddl;   Do NOT run PREPARE or EXECUTE for a preview: they run the ALTER.
--   2. Take a backup (an ALTER on audit_logs rebuilds the table).
-- Run after 20261209_salary_bands.sql (order does not matter technically). MySQL 5.7+/8.x.
-- FR-18 | NFR-02, NFR-08 | Objective 1
-- =============================================================================

SET @col_type := (SELECT COLUMN_TYPE FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'action_type');
SET @nullable := (SELECT IS_NULLABLE FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'action_type');
SET @new_type := IF(@col_type LIKE 'enum(%)',
  CONCAT(LEFT(@col_type, CHAR_LENGTH(@col_type) - 1),
    IF(LOCATE('''SALARY_BAND_CREATED''', @col_type) = 0, ',''SALARY_BAND_CREATED''', ''),
    IF(LOCATE('''SALARY_BAND_APPROVED''', @col_type) = 0, ',''SALARY_BAND_APPROVED''', ''),
    IF(LOCATE('''SALARY_BAND_RETIRED''', @col_type) = 0, ',''SALARY_BAND_RETIRED''', ''),
    IF(LOCATE('''SALARY_POLICY_UPDATED''', @col_type) = 0, ',''SALARY_POLICY_UPDATED''', ''),
    ')'),
  NULL);
SET @ddl := IF(@new_type IS NULL,
  'SELECT ''audit_logs.action_type not found or not an ENUM: nothing changed'' AS notice',
  CONCAT('ALTER TABLE audit_logs MODIFY COLUMN action_type ', @new_type,
         IF(@nullable = 'NO', ' NOT NULL', ' NULL')));
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
