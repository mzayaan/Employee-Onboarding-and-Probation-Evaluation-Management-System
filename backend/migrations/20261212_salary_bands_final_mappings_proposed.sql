-- =============================================================================
-- Migration data: 20261212_salary_bands_final_mappings_proposed.sql   (NOT APPLIED until run manually)
--
-- Implements the user's final salary decisions as PROPOSED data only. NOTHING here is approved, no band is enforced,
-- no stored salary or contract is touched, and no existing APPROVED band is read-modified.
--
-- PART 1  Adds 10 titles as PROPOSED, WEAK bands (ranges, scale keys and references copied from an existing donor
--         band, except Security Officer, which is written from the printed PRB text):
--   Digital Content Coordinator   31,365-60,600  K33  (donor Content Creator)
--   Architect (software)          52,300-86,750  K18  (donor Senior Software Engineer; valid ONLY for software/systems architects)
--   Research Officer              37,290-86,750  K62  (donor Financial Analyst)
--   Innovation Specialist         37,290-86,750  K62
--   Product Owner                 37,290-86,750  K62
--   UX Researcher                 37,290-86,750  K62
--   R&D Officer                   41,080-86,750  K35  (donor Business Development Officer)
--   Information Security Analyst  38,215-77,750  K53  (donor DevOps Engineer; IT Analyst scale)
--   Cybersecurity Engineer        38,215-77,750  K53
--   Security Officer (physical)   25,445-45,930  K64  (MBC 10 Security Officer (Shift), mbc.pdf printed p.265, PDF p.11)
--
-- PART 2  Replaces the comparator of 9 EXISTING bands that are still PROPOSED and unapproved. The amounts, scale key AND
--         references are replaced together, and the old references are deleted (no obsolete evidence is kept):
--   Network Engineer          52,300-86,750 K18 -> 38,215-77,750 K17  Systems Analyst (04 061 090)
--   Technical Lead            62,350-110,000 K21 -> 52,300-86,750 K18 Senior Systems Analyst / Network and Systems Infrastructure Analyst (04 075 094)
--   Operations Manager        49,000-71,700 K67 -> 62,350-97,000 K68  MBC 58 Administrative Manager group (mbc.pdf p.270)
--   HR Administrator          46,900-77,750 K11 -> 31,365-58,850 K56  Human Resource Officer / Senior (parastatal)
--   Sales Coordinator         34,160-60,600 K44 -> 31,365-60,600 K69  MBC 26 Administrative Assistant (mbc.pdf p.266)
--   Transport Coordinator     31,765-49,000 K50 -> 28,865-55,950 K46  Clearing and Forwarding Officer (STC 17)
--   Client Relations Officer  39,140-77,750 K41 -> 28,545-62,350 K40  Customer Care Officer / Senior (Shift) (MBC 28)
--   Accounts Assistant        33,600-64,200 K06 -> 29,215-50,100 K02  Assistant Financial Operations Officer (01 043 073)
--   Compliance Officer        37,290-77,750 K61 -> 37,290-77,750 K54  Administrative Officer (URA 9 and MBC 42 / MITD 28)
-- K68 and K69 are new internal scale labels (the register stops at K67). Their printed scales are stored in full.
--
-- All of these stay WEAK: PRB 2026 prints no grade with these titles, so each scale is the nearest duty-based comparator,
-- a public-sector reference and not a statutory minimum. PRB qualification bars inside a scale are stored as printed scale
-- text and shown as source context; they are not company rules. Conditional progression beyond a printed maximum stays in
-- salary_band_references.conditional_progression and never enters band_max_mur.
-- Production Supervisor (still PROPOSED, unapproved) and Creative Director (no band) are not touched.
--
-- Prerequisites: 20261209_salary_bands.sql, 20261209_salary_bands_proposed_data.sql, 20261211_salary_bands_weak_candidates_proposed.sql.
-- Idempotent: PART 1 uses INSERT IGNORE on uq_salary_band_title_from and inserts references only into bands with none;
-- PART 2 acts only on a band that is still PROPOSED, unapproved and still holds the OLD scale key/min/max, so a rerun
-- changes nothing. Everything runs in ONE transaction: an error rolls back all of it (run WITHOUT --force).
-- Run manually, once, after review:  mysql --default-character-set=utf8mb4 --database=<db> --execute="source <this file>"
-- =============================================================================

START TRANSACTION;

-- PART 1a: new PROPOSED WEAK bands copied from donor ranges
INSERT IGNORE INTO salary_bands
  (job_title, job_title_normalised, band_min_mur, band_max_mur, effective_from, status, mapping_class, prb_scale_key)
SELECT m.title, LOWER(m.title), d.band_min_mur, d.band_max_mur, '2026-01-01', 'PROPOSED', 'WEAK', d.prb_scale_key
FROM (
  SELECT 'Digital Content Coordinator' AS title, 'content creator' AS donor
  UNION ALL SELECT 'Architect', 'senior software engineer'
  UNION ALL SELECT 'Research Officer', 'financial analyst'
  UNION ALL SELECT 'Innovation Specialist', 'financial analyst'
  UNION ALL SELECT 'Product Owner', 'financial analyst'
  UNION ALL SELECT 'UX Researcher', 'financial analyst'
  UNION ALL SELECT 'R&D Officer', 'business development officer'
  UNION ALL SELECT 'Information Security Analyst', 'devops engineer'
  UNION ALL SELECT 'Cybersecurity Engineer', 'devops engineer'
) m
JOIN salary_bands d
  ON d.job_title_normalised COLLATE utf8mb4_unicode_ci = m.donor COLLATE utf8mb4_unicode_ci
 AND d.effective_from = '2026-01-01' AND d.status IN ('PROPOSED', 'APPROVED');

-- PART 1b: Security Officer (physical security) written from the printed PRB text
INSERT IGNORE INTO salary_bands
  (job_title, job_title_normalised, band_min_mur, band_max_mur, effective_from, status, mapping_class, prb_scale_key)
VALUES ('Security Officer', 'security officer', 25445.00, 45930.00, '2026-01-01', 'PROPOSED', 'WEAK', 'K64');

-- PART 1c: donor references for the new bands (only for a band that has none yet)
INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT nb.band_id, r.prb_file, r.source_url, r.prb_grade, r.prb_code, r.printed_page, r.pdf_page, r.scale_text, r.qualification, r.conditional_progression
FROM (
  SELECT 'Digital Content Coordinator' AS title, 'content creator' AS donor
  UNION ALL SELECT 'Architect', 'senior software engineer'
  UNION ALL SELECT 'Research Officer', 'financial analyst'
  UNION ALL SELECT 'Innovation Specialist', 'financial analyst'
  UNION ALL SELECT 'Product Owner', 'financial analyst'
  UNION ALL SELECT 'UX Researcher', 'financial analyst'
  UNION ALL SELECT 'R&D Officer', 'business development officer'
  UNION ALL SELECT 'Information Security Analyst', 'devops engineer'
  UNION ALL SELECT 'Cybersecurity Engineer', 'devops engineer'
) m
JOIN salary_bands nb ON nb.job_title_normalised COLLATE utf8mb4_unicode_ci = LOWER(m.title) COLLATE utf8mb4_unicode_ci
                    AND nb.effective_from = '2026-01-01' AND nb.status = 'PROPOSED' AND nb.mapping_class = 'WEAK' AND nb.approved_by IS NULL
JOIN salary_bands d  ON d.job_title_normalised COLLATE utf8mb4_unicode_ci = m.donor COLLATE utf8mb4_unicode_ci AND d.effective_from = '2026-01-01' AND d.status IN ('PROPOSED', 'APPROVED')
JOIN salary_band_references r ON r.band_id = d.band_id
WHERE NOT EXISTS (SELECT 1 FROM salary_band_references x WHERE x.band_id = nb.band_id);

-- PART 1d: Security Officer reference (only when the band has none)
INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Security Officer (Shift) (MBC 10)', 'MBC 10', 265, 11, '25445 x 300 - 26945 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 45930', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised COLLATE utf8mb4_unicode_ci = 'security officer' COLLATE utf8mb4_unicode_ci AND b.effective_from = '2026-01-01' AND b.status='PROPOSED' AND b.approved_by IS NULL AND NOT EXISTS (SELECT 1 FROM salary_band_references x WHERE x.band_id = b.band_id);

-- PART 2: comparator replacement for 9 existing PROPOSED bands (amounts, key and references together)
CREATE TEMPORARY TABLE tmp_repl (
  title VARCHAR(150) NOT NULL, old_key VARCHAR(10) NOT NULL, old_min DECIMAL(12,2) NOT NULL, old_max DECIMAL(12,2) NOT NULL,
  new_key VARCHAR(10) NOT NULL, new_min DECIMAL(12,2) NOT NULL, new_max DECIMAL(12,2) NOT NULL, donor VARCHAR(150) NULL
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO tmp_repl
  SELECT 'Network Engineer' AS title, 'K18' AS old_key, 52300 AS old_min, 86750 AS old_max, 'K17' AS new_key, 38215 AS new_min, 77750 AS new_max, 'software engineer' AS donor
  UNION ALL SELECT 'Technical Lead', 'K21', 62350, 110000, 'K18', 52300, 86750, 'senior software engineer'
  UNION ALL SELECT 'Operations Manager', 'K67', 49000, 71700, 'K68', 62350, 97000, NULL
  UNION ALL SELECT 'HR Administrator', 'K11', 46900, 77750, 'K56', 31365, 58850, 'hr officer'
  UNION ALL SELECT 'Sales Coordinator', 'K44', 34160, 60600, 'K69', 31365, 60600, NULL
  UNION ALL SELECT 'Transport Coordinator', 'K50', 31765, 49000, 'K46', 28865, 55950, 'logistics officer'
  UNION ALL SELECT 'Client Relations Officer', 'K41', 39140, 77750, 'K40', 28545, 62350, 'customer service officer'
  UNION ALL SELECT 'Accounts Assistant', 'K06', 33600, 64200, 'K02', 29215, 50100, 'accounts payable officer'
  UNION ALL SELECT 'Compliance Officer', 'K61', 37290, 77750, 'K54', 37290, 77750, 'administrative officer';

-- bands still in the OLD state (PROPOSED, unapproved, old key and range). Rerunning finds none.
CREATE TEMPORARY TABLE tmp_todo AS
SELECT b.band_id, r.title, r.new_key, r.new_min, r.new_max, r.donor
FROM tmp_repl r
JOIN salary_bands b ON b.job_title_normalised COLLATE utf8mb4_unicode_ci = LOWER(r.title) COLLATE utf8mb4_unicode_ci AND b.effective_from = '2026-01-01'
WHERE b.status = 'PROPOSED' AND b.approved_by IS NULL AND b.mapping_class = 'WEAK'
  AND b.prb_scale_key COLLATE utf8mb4_unicode_ci = r.old_key COLLATE utf8mb4_unicode_ci AND b.band_min_mur = r.old_min AND b.band_max_mur = r.old_max;

-- remove the OBSOLETE references of those bands
DELETE r FROM salary_band_references r JOIN tmp_todo t ON t.band_id = r.band_id;

-- donor references (donors are never replaced bands)
INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT t.band_id, dr.prb_file, dr.source_url, dr.prb_grade, dr.prb_code, dr.printed_page, dr.pdf_page, dr.scale_text, dr.qualification, dr.conditional_progression
FROM tmp_todo t
JOIN salary_bands d ON d.job_title_normalised COLLATE utf8mb4_unicode_ci = t.donor COLLATE utf8mb4_unicode_ci AND d.effective_from = '2026-01-01' AND d.status IN ('PROPOSED', 'APPROVED')
JOIN salary_band_references dr ON dr.band_id = d.band_id
WHERE t.donor IS NOT NULL;

-- literal reference: Operations Manager
INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Administrative Manager / Finance Manager / Human Resource Manager / Marketing and Sales Manager (MBC 58)', 'MBC 58', 270, 16, '62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750 x 2500 - 94250 x 2750 - 97000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised COLLATE utf8mb4_unicode_ci = 'operations manager' COLLATE utf8mb4_unicode_ci AND b.effective_from = '2026-01-01' AND b.band_id IN (SELECT band_id FROM tmp_todo) AND NOT EXISTS (SELECT 1 FROM salary_band_references x WHERE x.band_id = b.band_id AND x.prb_file = 'mbc' AND x.printed_page = 270);

-- literal reference: Sales Coordinator
INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Administrative Assistant (MBC 26)', 'MBC 26', 266, 12, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised COLLATE utf8mb4_unicode_ci = 'sales coordinator' COLLATE utf8mb4_unicode_ci AND b.effective_from = '2026-01-01' AND b.band_id IN (SELECT band_id FROM tmp_todo) AND NOT EXISTS (SELECT 1 FROM salary_band_references x WHERE x.band_id = b.band_id AND x.prb_file = 'mbc' AND x.printed_page = 266);

-- literal reference: Compliance Officer
INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Administrative Officer (URA 9)', 'URA 9', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Administrative Officer: Degree in Management and/or Administration or equivalent plus at least 3 years (ura.pdf para 117.17, p.721). PRB prints no internal policy/process compliance grade; this is the nearest general administrative grade.', NULL
FROM salary_bands b WHERE b.job_title_normalised COLLATE utf8mb4_unicode_ci = 'compliance officer' COLLATE utf8mb4_unicode_ci AND b.effective_from = '2026-01-01' AND b.band_id IN (SELECT band_id FROM tmp_todo) AND NOT EXISTS (SELECT 1 FROM salary_band_references x WHERE x.band_id = b.band_id AND x.prb_file = 'ura' AND x.printed_page = 726);

-- finally switch the amounts and scale key of those bands
UPDATE salary_bands b JOIN tmp_todo t ON t.band_id = b.band_id
SET b.band_min_mur = t.new_min, b.band_max_mur = t.new_max, b.prb_scale_key = t.new_key;

DROP TEMPORARY TABLE tmp_todo;
DROP TEMPORARY TABLE tmp_repl;

COMMIT;
