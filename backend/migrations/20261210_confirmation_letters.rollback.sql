-- Rollback for 20261210_confirmation_letters.sql. NOT APPLIED.
-- Issued letters are employment records: this refuses to drop confirmation_letters while any row exists.
-- Export or archive them first. company_letter_settings holds configuration only and is dropped.
SET @n := (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'confirmation_letters');
SET @rows := IF(@n = 0, 0, (SELECT COUNT(*) FROM confirmation_letters));
SET @ddl := IF(@rows = 0, 'DROP TABLE IF EXISTS confirmation_letters', 'SELECT ''Rollback refused: issued letters exist; archive them first'' AS notice');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
DROP TABLE IF EXISTS company_letter_settings;
