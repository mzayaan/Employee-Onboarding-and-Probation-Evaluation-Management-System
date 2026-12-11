-- =============================================================================
-- Migration data: 20261211_salary_bands_weak_candidates_proposed.sql   (NOT APPLIED until run manually)
--
-- Adds 12 company titles that previously had no band as PROPOSED, WEAK mappings. Nothing here is approved,
-- nothing is enforced, and no figure is new: each band copies the range, scale key and PRB references of an
-- EXISTING PROPOSED band that already cites the documented candidate scale (see the Unresolved sheet of
-- salary-approval/Salary_Band_Approval_Table.xlsx).
--
--   title                  documented candidate scale (copied from donor band)
--   Payroll Officer        K66  Accounts Officer          34,160-55,950   (donor: Accounts Officer)
--   QA Engineer            K53  IT Analyst                38,215-77,750   (donor: DevOps Engineer)
--   UI/UX Designer         K33  Graphic Designer          31,365-60,600   (donor: Graphic Designer)
--   Brand Executive        K34  Digital Marketing Officer 41,080-77,750   (donor: Digital Marketing Specialist)
--   Key Account Executive  K39  Marketing and Sales Exec. 37,290-77,750   (donor: Marketing Executive)
--   Operations Officer     K54  Administrative Officer    37,290-77,750   (donor: Administrative Officer)
--   Operations Executive   K54  as above                  37,290-77,750
--   Process Coordinator    K54  as above                  37,290-77,750
--   Project Coordinator    K54  as above                  37,290-77,750
--   PMO Officer            K54  as above                  37,290-77,750
--   Inventory Controller   K08  Procurement and Supply Officer 34,160-58,850 (donor: Procurement Officer)
--   Distribution Officer   K46  Clearing and Forwarding Officer 28,865-55,950 (donor: Logistics Officer)
--
-- Limitations preserved: these are WEAK mappings. PRB 2026 prints no grade with these titles; the scale is the
-- nearest duty-based comparator. It is a public-sector reference, not a statutory minimum or private-sector pay.
-- Conditional progression stays in salary_band_references.conditional_progression and is never in band_max_mur.
--
-- Prerequisites: 20261209_salary_bands.sql and 20261209_salary_bands_proposed_data.sql applied.
-- Idempotent: bands use INSERT IGNORE on uq_salary_band_title_from; references are inserted only when the same
-- (band, prb_file, printed_page) is absent. A missing donor inserts nothing (the statements are plain SELECTs).
-- Run manually, once, after review, with a utf8mb4 client connection (the explicit collations below fail on a
-- cp850/latin1 console default):  mysql --default-character-set=utf8mb4 --database=<db> --execute="source <this file>"
-- Do not use --force.
-- =============================================================================

INSERT IGNORE INTO salary_bands
  (job_title, job_title_normalised, band_min_mur, band_max_mur, effective_from, status, mapping_class, prb_scale_key)
SELECT m.title, LOWER(m.title), d.band_min_mur, d.band_max_mur, '2026-01-01', 'PROPOSED', 'WEAK', d.prb_scale_key
FROM (
  SELECT 'Payroll Officer' AS title, 'accounts officer' AS donor
  UNION ALL SELECT 'QA Engineer', 'devops engineer'
  UNION ALL SELECT 'UI/UX Designer', 'graphic designer'
  UNION ALL SELECT 'Brand Executive', 'digital marketing specialist'
  UNION ALL SELECT 'Key Account Executive', 'marketing executive'
  UNION ALL SELECT 'Operations Officer', 'administrative officer'
  UNION ALL SELECT 'Operations Executive', 'administrative officer'
  UNION ALL SELECT 'Process Coordinator', 'administrative officer'
  UNION ALL SELECT 'Project Coordinator', 'administrative officer'
  UNION ALL SELECT 'PMO Officer', 'administrative officer'
  UNION ALL SELECT 'Inventory Controller', 'procurement officer'
  UNION ALL SELECT 'Distribution Officer', 'logistics officer'
) m
JOIN salary_bands d
  ON d.job_title_normalised COLLATE utf8mb4_unicode_ci = m.donor COLLATE utf8mb4_unicode_ci
 AND d.effective_from = '2026-01-01' AND d.status IN ('PROPOSED', 'APPROVED');

INSERT INTO salary_band_references
  (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT nb.band_id, r.prb_file, r.source_url, r.prb_grade, r.prb_code, r.printed_page, r.pdf_page, r.scale_text, r.qualification, r.conditional_progression
FROM (
  SELECT 'Payroll Officer' AS title, 'accounts officer' AS donor
  UNION ALL SELECT 'QA Engineer', 'devops engineer'
  UNION ALL SELECT 'UI/UX Designer', 'graphic designer'
  UNION ALL SELECT 'Brand Executive', 'digital marketing specialist'
  UNION ALL SELECT 'Key Account Executive', 'marketing executive'
  UNION ALL SELECT 'Operations Officer', 'administrative officer'
  UNION ALL SELECT 'Operations Executive', 'administrative officer'
  UNION ALL SELECT 'Process Coordinator', 'administrative officer'
  UNION ALL SELECT 'Project Coordinator', 'administrative officer'
  UNION ALL SELECT 'PMO Officer', 'administrative officer'
  UNION ALL SELECT 'Inventory Controller', 'procurement officer'
  UNION ALL SELECT 'Distribution Officer', 'logistics officer'
) m
JOIN salary_bands nb ON nb.job_title_normalised COLLATE utf8mb4_unicode_ci = LOWER(m.title) COLLATE utf8mb4_unicode_ci
                    AND nb.effective_from = '2026-01-01' AND nb.mapping_class = 'WEAK'
JOIN salary_bands d  ON d.job_title_normalised COLLATE utf8mb4_unicode_ci = m.donor COLLATE utf8mb4_unicode_ci
                    AND d.effective_from = '2026-01-01'
JOIN salary_band_references r ON r.band_id = d.band_id
WHERE NOT EXISTS (
  SELECT 1 FROM salary_band_references x
  WHERE x.band_id = nb.band_id AND x.prb_file = r.prb_file AND x.printed_page = r.printed_page
);
