-- Rollback for 20261209_salary_bands.sql. NOT APPLIED. Drops only the three new salary tables
-- (and with them any bands, references and settings). Existing tables are untouched.
DROP TABLE IF EXISTS salary_band_references;
DROP TABLE IF EXISTS salary_bands;
DROP TABLE IF EXISTS salary_policy_settings;
