-- =============================================================================
-- Migration: 20261210_confirmation_letters.sql                       (NOT APPLIED)
-- Purpose : additive tables for the employee-facing employment confirmation letter.
--   company_letter_settings : single row (setting_id = 1) holding the legal company identity and the
--                             authorised signatory printed on letters. NO VALUES ARE SEEDED: nothing is
--                             invented. Issuance is blocked until a SYSTEM_ADMIN completes it.
--   confirmation_letters    : one ISSUED letter per Director-approved CONFIRM recommendation.
--                             snapshot_json is the immutable record of what the letter says.
-- Safety  : creates new tables only. No existing table, row, salary, contract, schedule or seed is read or changed.
-- Idempotency: UNIQUE (rec_id) means a repeated or concurrent issue request cannot create a second letter.
-- Immutability: the application never UPDATEs or DELETEs a letter (model hooks refuse it) and verifies
--   snapshot_hash on every PDF render. A database trigger is deliberately not included (needs TRIGGER privilege).
-- Convention: plain SQL, run manually, rollback file alongside. Order: this file, then
--   20261210_audit_action_type_confirmation_letters.sql (independent).
-- FR-15, FR-16, FR-18 | NFR-02, NFR-03, NFR-08 | Objectives 1 and 3
-- =============================================================================

CREATE TABLE IF NOT EXISTS company_letter_settings (
  setting_id          TINYINT UNSIGNED NOT NULL DEFAULT 1,
  legal_name          VARCHAR(200) NULL,
  registered_address  VARCHAR(500) NULL,
  registration_number VARCHAR(60)  NULL,            -- optional
  signatory_name      VARCHAR(150) NULL,
  signatory_title     VARCHAR(150) NULL,
  updated_by          INT NULL,                     -- users.user_id (SYSTEM_ADMIN)
  updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_id),
  CONSTRAINT chk_company_letter_settings_single CHECK (setting_id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS confirmation_letters (
  letter_id         INT NOT NULL AUTO_INCREMENT,
  rec_id            INT NOT NULL,                   -- final_recommendations.rec_id (APPROVED + CONFIRM)
  period_id         INT NOT NULL,                   -- probation_periods.period_id
  profile_id        INT NOT NULL,                   -- employee_profiles.profile_id
  employee_user_id  INT NOT NULL,                   -- users.user_id of the employee (ownership key)
  contract_id       INT NOT NULL,                   -- contracts.contract_id (salary source)
  reference_no      VARCHAR(40) NOT NULL,           -- CL-<year>-<rec_id padded>
  confirmation_date DATE NOT NULL,                  -- Director approval date, Mauritius time
  snapshot_json     JSON NOT NULL,                  -- allowlisted letter content, never edited
  snapshot_hash     CHAR(64) NOT NULL,              -- SHA-256 of the canonical snapshot
  warnings_acknowledged JSON NULL,                  -- warning codes HR acknowledged at issue
  issued_by         INT NOT NULL,                   -- users.user_id (HR_ADMIN)
  issued_at         DATETIME NOT NULL,              -- server time at issue (UTC)
  PRIMARY KEY (letter_id),
  UNIQUE KEY uq_confirmation_letter_rec (rec_id),
  UNIQUE KEY uq_confirmation_letter_reference (reference_no),
  KEY idx_confirmation_letter_employee (employee_user_id),
  KEY idx_confirmation_letter_profile (profile_id),
  CONSTRAINT fk_cl_rec      FOREIGN KEY (rec_id)           REFERENCES final_recommendations (rec_id)  ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cl_period   FOREIGN KEY (period_id)        REFERENCES probation_periods (period_id)   ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cl_profile  FOREIGN KEY (profile_id)       REFERENCES employee_profiles (profile_id)  ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cl_user     FOREIGN KEY (employee_user_id) REFERENCES users (user_id)                 ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cl_contract FOREIGN KEY (contract_id)      REFERENCES contracts (contract_id)         ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_cl_issuer   FOREIGN KEY (issued_by)        REFERENCES users (user_id)                 ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
