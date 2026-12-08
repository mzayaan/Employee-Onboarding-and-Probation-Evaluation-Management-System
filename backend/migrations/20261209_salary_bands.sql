-- =============================================================================
-- Migration: 20261209_salary_bands.sql                              (NOT APPLIED)
-- Purpose: additive tables for company job-title salary bands, their PRB 2026 reference evidence,
--          and the single-row company-band policy settings.
-- Safety : creates new tables only. No existing table, row, salary, contract or seed is read or changed.
-- Default: company-band enforcement is OFF (salary_policy_settings.enforcement_from IS NULL), unmapped
--          title and ceiling policies WARN, clearing a salary is ALLOWed. Only status = 'APPROVED' bands
--          are used by validation; the data file 20261209_salary_bands_proposed_data.sql loads PROPOSED rows.
-- The configured minimum salary (system_configs.min_salary_mur) is a separate rule and is not touched.
-- Convention: plain SQL, run manually, rollback file alongside (see 20261118_*.sql).
-- Order: 1) this file  2) 20261209_audit_action_type_salary.sql  3) 20261209_salary_bands_proposed_data.sql (optional)
-- =============================================================================

CREATE TABLE IF NOT EXISTS salary_bands (
  band_id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  job_title            VARCHAR(150) NOT NULL,                -- display form as shown to HR
  job_title_normalised VARCHAR(150) NOT NULL,                -- trim + collapse spaces + lower case
  band_min_mur         DECIMAL(10,2) NOT NULL,
  band_max_mur         DECIMAL(10,2) NOT NULL,
  effective_from       DATE NOT NULL,
  effective_to         DATE NULL,
  status               ENUM('PROPOSED','APPROVED','RETIRED') NOT NULL DEFAULT 'PROPOSED',
  mapping_class        ENUM('DIRECT','APPROXIMATE','WEAK','COMPANY_SET') NOT NULL,
  prb_scale_key        VARCHAR(10) NULL,
  approved_by          INT NULL,                             -- users.user_id of the approving SYSTEM_ADMIN
  approved_at          DATETIME NULL,
  created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (band_id),
  UNIQUE KEY uq_salary_band_title_from (job_title_normalised, effective_from),
  KEY ix_salary_band_lookup (job_title_normalised, status, effective_from),
  CONSTRAINT ck_salary_band_range CHECK (band_min_mur > 0 AND band_max_mur >= band_min_mur)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Evidence kept separate from the company band so the PRB reference is never mistaken for company policy.
CREATE TABLE IF NOT EXISTS salary_band_references (
  reference_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  band_id         INT UNSIGNED NOT NULL,
  prb_file        VARCHAR(40)  NOT NULL,                     -- e.g. mtpa.pdf
  source_url      VARCHAR(255) NOT NULL,                     -- direct prb.govmu.org URL of the PDF
  prb_grade       VARCHAR(255) NOT NULL,
  prb_code        VARCHAR(40)  NULL,
  printed_page    INT NOT NULL,
  pdf_page        INT NOT NULL,                              -- printed page minus the file's first printed page plus 1
  scale_text      TEXT NOT NULL,                             -- exact printed scale with increments
  qualification   TEXT NULL,                                 -- PRB-printed text only; NULL = not stated
  conditional_progression TEXT NULL,                         -- progression above the printed maximum; NOT part of band_max_mur
  PRIMARY KEY (reference_id),
  KEY ix_salary_ref_band (band_id),
  CONSTRAINT fk_salary_ref_band FOREIGN KEY (band_id) REFERENCES salary_bands (band_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Single-row policy table. SystemConfig stays single-purpose (min_salary_mur).
CREATE TABLE IF NOT EXISTS salary_policy_settings (
  setting_id            TINYINT UNSIGNED NOT NULL DEFAULT 1,
  enforcement_from      DATE NULL,                           -- NULL = enforcement off
  unmapped_title_policy ENUM('BLOCK','WARN') NOT NULL DEFAULT 'WARN',
  ceiling_policy        ENUM('HARD','WARN')  NOT NULL DEFAULT 'WARN',
  clear_policy          ENUM('ALLOW','BLOCK') NOT NULL DEFAULT 'ALLOW',  -- explicit null/'' salary on update
  updated_by            INT NULL,
  updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_id),
  CONSTRAINT ck_salary_policy_single CHECK (setting_id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO salary_policy_settings (setting_id) VALUES (1);

-- Audit events use audit_logs.action_type (ENUM). The four SALARY_* values are added by the separate
-- migration 20261209_audit_action_type_salary.sql, which should be applied before the feature is used.
