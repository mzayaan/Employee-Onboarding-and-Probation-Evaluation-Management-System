-- =============================================================================
-- Migration: 20261210_audit_action_type_confirmation_letters.sql      (NOT APPLIED)
--
-- Adds four values to the audit_logs.action_type ENUM, matching backend/src/models/AuditLog.js:
--   CONFIRMATION_LETTER_PREVIEWED, CONFIRMATION_LETTER_ISSUED, CONFIRMATION_LETTER_DOWNLOADED, COMPANY_LETTER_SETTINGS_UPDATED
--
-- createAuditLog() swallows insert errors, so until this is applied the confirmation-letter audit rows
-- would be lost silently (the letters themselves are unaffected).
--
-- PRESERVES EVERY LIVE VALUE: reads the live column definition from information_schema, appends only the
-- values that are missing and keeps the live nullability (same method as 20261209_audit_action_type_salary.sql).
-- Re-running is a no-op. Optional preview: run the four SET statements, then SELECT @col_type, @new_type, @ddl;
-- Do NOT run PREPARE or EXECUTE for a preview. Take a backup first (the ALTER rebuilds audit_logs).
-- FR-18 | NFR-02, NFR-08 | Objectives 1 and 3
-- =============================================================================

SET @col_type := (SELECT COLUMN_TYPE FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'action_type');
SET @nullable := (SELECT IS_NULLABLE FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'action_type');
SET @new_type := IF(@col_type LIKE 'enum(%)',
  CONCAT(LEFT(@col_type, CHAR_LENGTH(@col_type) - 1),
    IF(LOCATE('''CONFIRMATION_LETTER_PREVIEWED''', @col_type) = 0, ',''CONFIRMATION_LETTER_PREVIEWED''', ''),
    IF(LOCATE('''CONFIRMATION_LETTER_ISSUED''', @col_type) = 0, ',''CONFIRMATION_LETTER_ISSUED''', ''),
    IF(LOCATE('''CONFIRMATION_LETTER_DOWNLOADED''', @col_type) = 0, ',''CONFIRMATION_LETTER_DOWNLOADED''', ''),
    IF(LOCATE('''COMPANY_LETTER_SETTINGS_UPDATED''', @col_type) = 0, ',''COMPANY_LETTER_SETTINGS_UPDATED''', ''),
    ')'),
  NULL);
SET @ddl := IF(@new_type IS NULL,
  'SELECT ''audit_logs.action_type not found or not an ENUM: nothing changed'' AS notice',
  CONCAT('ALTER TABLE audit_logs MODIFY COLUMN action_type ', @new_type,
         IF(@nullable = 'NO', ' NOT NULL', ' NULL')));
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
