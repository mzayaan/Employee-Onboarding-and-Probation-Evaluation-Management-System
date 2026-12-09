-- Rollback for 20261210_audit_action_type_confirmation_letters.sql. NOT APPLIED.
-- Removes the four values from the LIVE ENUM, keeping every other live value. Refuses (changes nothing) if
-- any audit_logs row already uses one of them; audit rows must not be deleted to roll back.

SET @col_type := (SELECT COLUMN_TYPE FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'action_type');
SET @nullable := (SELECT IS_NULLABLE FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'action_type');
SET @in_use := (SELECT COUNT(*) FROM audit_logs WHERE action_type IN ('CONFIRMATION_LETTER_PREVIEWED', 'CONFIRMATION_LETTER_ISSUED', 'CONFIRMATION_LETTER_DOWNLOADED', 'COMPANY_LETTER_SETTINGS_UPDATED'));
SET @new_type := IF(@col_type LIKE 'enum(%)' AND @in_use = 0, REPLACE(REPLACE(REPLACE(REPLACE(@col_type, ',''CONFIRMATION_LETTER_PREVIEWED''', ''), ',''CONFIRMATION_LETTER_ISSUED''', ''), ',''CONFIRMATION_LETTER_DOWNLOADED''', ''), ',''COMPANY_LETTER_SETTINGS_UPDATED''', ''), NULL);
SET @ddl := IF(@new_type IS NULL,
  'SELECT ''Rollback refused: column missing, not an ENUM, or confirmation-letter audit rows exist'' AS notice',
  CONCAT('ALTER TABLE audit_logs MODIFY COLUMN action_type ', @new_type,
         IF(@nullable = 'NO', ' NOT NULL', ' NULL')));
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
