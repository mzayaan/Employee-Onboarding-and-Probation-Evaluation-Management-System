-- =============================================================================
-- Migration data: 20261209_salary_bands_proposed_data.sql          (NOT APPLIED / NOT LOADED)
--
-- Loads the 99 mapped job titles as PROPOSED reference bands, each with its PRB 2026 evidence.
-- The 23 titles the sources searched did not resolve are deliberately NOT included (no proxies).
-- Every row is status = 'PROPOSED': nothing here is approved, and only APPROVED bands are used by
-- validation. Company-band enforcement stays off (salary_policy_settings.enforcement_from is NULL).
--
-- Band limits are the printed first-to-last PRB value only. Conditional PRB progression is kept in
-- salary_band_references.conditional_progression and is never part of band_max_mur.
-- PRB 2026 is a public-sector reference: not a statutory minimum or private-sector pay.
--
-- Prerequisite: 20261209_salary_bands.sql applied. Run manually once, after review.
-- Idempotent: bands use INSERT IGNORE on uq_salary_band_title_from; references are inserted
-- only when the same (band, prb_file, printed_page) is absent.
-- prb_code holds the code of the PRB file the row cites (for example 'MBC 50' on an mbc.pdf row), so it fits
-- VARCHAR(40). The register's combined code stays in prb_grade; nothing is truncated.
-- Generated from salary-batch/prb_evidence_122.csv by salary-batch/build_evidence.py inputs.
-- =============================================================================

INSERT IGNORE INTO salary_bands
  (job_title, job_title_normalised, band_min_mur, band_max_mur, effective_from, status, mapping_class, prb_scale_key)
VALUES
  ('Senior Accountant', 'senior accountant', 41080, 86750, '2026-01-01', 'PROPOSED', 'DIRECT', 'K55'),
  ('Accountant', 'accountant', 41080, 86750, '2026-01-01', 'PROPOSED', 'DIRECT', 'K55'),
  ('Junior Accountant', 'junior accountant', 29215, 50100, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K02'),
  ('Financial Analyst', 'financial analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K62'),
  ('Accounts Officer', 'accounts officer', 34160, 55950, '2026-01-01', 'PROPOSED', 'DIRECT', 'K66'),
  ('Treasury Officer', 'treasury officer', 41080, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K35'),
  ('Internal Auditor', 'internal auditor', 41080, 86750, '2026-01-01', 'PROPOSED', 'DIRECT', 'K55'),
  ('Finance Executive', 'finance executive', 34160, 58850, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K01'),
  ('Budget Analyst', 'budget analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K62'),
  ('Accounts Payable Officer', 'accounts payable officer', 29215, 50100, '2026-01-01', 'PROPOSED', 'WEAK', 'K02'),
  ('Accounts Receivable Officer', 'accounts receivable officer', 29215, 50100, '2026-01-01', 'PROPOSED', 'WEAK', 'K02'),
  ('Financial Controller', 'financial controller', 62350, 102500, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K57'),
  ('HR Officer', 'hr officer', 31365, 58850, '2026-01-01', 'PROPOSED', 'DIRECT', 'K56'),
  ('HR Executive', 'hr executive', 34160, 58850, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K09'),
  ('Talent Acquisition Specialist', 'talent acquisition specialist', 34160, 58850, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K09'),
  ('Recruitment Officer', 'recruitment officer', 34160, 58850, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K09'),
  ('Learning & Development Officer', 'learning & development officer', 29215, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K37'),
  ('HR Business Partner', 'hr business partner', 41080, 64200, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K10'),
  ('Software Engineer', 'software engineer', 38215, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K17'),
  ('Senior Software Engineer', 'senior software engineer', 52300, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K18'),
  ('Junior Software Engineer', 'junior software engineer', 32615, 71700, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K19'),
  ('Network Engineer', 'network engineer', 52300, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K18'),
  ('IT Support Officer', 'it support officer', 26645, 49000, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K63'),
  ('DevOps Engineer', 'devops engineer', 38215, 77750, '2026-01-01', 'PROPOSED', 'WEAK', 'K53'),
  ('Business Analyst', 'business analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K62'),
  ('Technical Lead', 'technical lead', 62350, 110000, '2026-01-01', 'PROPOSED', 'WEAK', 'K21'),
  ('Marketing Officer', 'marketing officer', 31365, 60600, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K33'),
  ('Digital Marketing Specialist', 'digital marketing specialist', 41080, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K34'),
  ('Content Creator', 'content creator', 31365, 60600, '2026-01-01', 'PROPOSED', 'WEAK', 'K33'),
  ('Social Media Officer', 'social media officer', 31365, 60600, '2026-01-01', 'PROPOSED', 'WEAK', 'K33'),
  ('Market Research Analyst', 'market research analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K62'),
  ('Marketing Executive', 'marketing executive', 37290, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K39'),
  ('Graphic Designer', 'graphic designer', 31365, 60600, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K33'),
  ('SEO Specialist', 'seo specialist', 31365, 60600, '2026-01-01', 'PROPOSED', 'WEAK', 'K33'),
  ('Sales Executive', 'sales executive', 37290, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K39'),
  ('Sales Representative', 'sales representative', 25745, 49000, '2026-01-01', 'PROPOSED', 'WEAK', 'K38'),
  ('Business Development Officer', 'business development officer', 41080, 86750, '2026-01-01', 'PROPOSED', 'DIRECT', 'K35'),
  ('Sales Coordinator', 'sales coordinator', 34160, 60600, '2026-01-01', 'PROPOSED', 'WEAK', 'K44'),
  ('Logistics Officer', 'logistics officer', 28865, 55950, '2026-01-01', 'PROPOSED', 'WEAK', 'K46'),
  ('Production Supervisor', 'production supervisor', 31365, 60600, '2026-01-01', 'PROPOSED', 'WEAK', 'K52'),
  ('Quality Officer', 'quality officer', 38215, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K32'),
  ('Operations Analyst', 'operations analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K62'),
  ('Legal Officer', 'legal officer', 37290, 77750, '2026-01-01', 'PROPOSED', 'DIRECT', 'K54'),
  ('Legal Counsel', 'legal counsel', 62350, 99750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K25'),
  ('Compliance Officer', 'compliance officer', 37290, 77750, '2026-01-01', 'PROPOSED', 'WEAK', 'K61'),
  ('Corporate Secretary', 'corporate secretary', 39140, 80000, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K58'),
  ('Paralegal', 'paralegal', 28225, 57400, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K26'),
  ('Legal Executive', 'legal executive', 37290, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K23'),
  ('Regulatory Affairs Officer', 'regulatory affairs officer', 37290, 77750, '2026-01-01', 'PROPOSED', 'WEAK', 'K23'),
  ('Risk Officer', 'risk officer', 41080, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K35'),
  ('AML Officer', 'aml officer', 37290, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K60'),
  ('Administrative Officer', 'administrative officer', 37290, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K54'),
  ('Administrative Executive', 'administrative executive', 39140, 67900, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K12'),
  ('Executive Assistant', 'executive assistant', 30965, 55950, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K14'),
  ('Office Assistant', 'office assistant', 28225, 49000, '2026-01-01', 'PROPOSED', 'WEAK', 'K15'),
  ('Receptionist', 'receptionist', 23945, 40110, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K43'),
  ('Data Entry Clerk', 'data entry clerk', 28225, 49000, '2026-01-01', 'PROPOSED', 'WEAK', 'K15'),
  ('Document Controller', 'document controller', 31365, 60600, '2026-01-01', 'PROPOSED', 'WEAK', 'K65'),
  ('Procurement Officer', 'procurement officer', 34160, 58850, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K08'),
  ('Purchasing Officer', 'purchasing officer', 34160, 58850, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K08'),
  ('Warehouse Supervisor', 'warehouse supervisor', 33600, 49000, '2026-01-01', 'PROPOSED', 'WEAK', 'K51'),
  ('Transport Coordinator', 'transport coordinator', 31765, 49000, '2026-01-01', 'PROPOSED', 'WEAK', 'K50'),
  ('Customer Service Officer', 'customer service officer', 28545, 62350, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K40'),
  ('Customer Support Specialist', 'customer support specialist', 28545, 62350, '2026-01-01', 'PROPOSED', 'WEAK', 'K40'),
  ('Client Relations Officer', 'client relations officer', 39140, 77750, '2026-01-01', 'PROPOSED', 'WEAK', 'K41'),
  ('Call Centre Agent', 'call centre agent', 23945, 40110, '2026-01-01', 'PROPOSED', 'WEAK', 'K43'),
  ('Customer Experience Executive', 'customer experience executive', 39140, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K41'),
  ('Civil Engineer', 'civil engineer', 43990, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K28'),
  ('Mechanical Engineer', 'mechanical engineer', 43990, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K28'),
  ('Electrical Engineer', 'electrical engineer', 43990, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K28'),
  ('Project Engineer', 'project engineer', 43990, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K28'),
  ('Technical Officer', 'technical officer', 31365, 60600, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K29'),
  ('Site Engineer', 'site engineer', 43990, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K28'),
  ('Structural Engineer', 'structural engineer', 43990, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K28'),
  ('Data Analyst', 'data analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K31'),
  ('Research Analyst', 'research analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K62'),
  ('Product Analyst', 'product analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K62'),
  ('Motion Designer', 'motion designer', 29915, 62350, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K42'),
  ('Brand Designer', 'brand designer', 31365, 60600, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K33'),
  ('Chief Auditor', 'chief auditor', 54500, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K04'),
  ('Senior Auditor', 'senior auditor', 41080, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K55'),
  ('Audit Officer', 'audit officer', 29215, 58850, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K07'),
  ('Risk Analyst', 'risk analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K62'),
  ('Training Officer', 'training officer', 29215, 77750, '2026-01-01', 'PROPOSED', 'DIRECT', 'K37'),
  ('Learning & Development Specialist', 'learning & development specialist', 29215, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K37'),
  ('Corporate Trainer', 'corporate trainer', 29215, 77750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K37'),
  ('Instructional Designer', 'instructional designer', 41080, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K35'),
  ('Project Analyst', 'project analyst', 37290, 86750, '2026-01-01', 'PROPOSED', 'WEAK', 'K62'),
  ('IT Manager', 'it manager', 57400, 97000, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K22'),
  ('Finance Manager', 'finance manager', 54500, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K04'),
  ('Operations Manager', 'operations manager', 49000, 71700, '2026-01-01', 'PROPOSED', 'WEAK', 'K67'),
  ('Marketing Manager', 'marketing manager', 52300, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K36'),
  ('HR Administrator', 'hr administrator', 46900, 77750, '2026-01-01', 'PROPOSED', 'WEAK', 'K11'),
  ('Junior Software Developer', 'junior software developer', 32615, 71700, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K19'),
  ('Systems Administrator', 'systems administrator', 52300, 86750, '2026-01-01', 'PROPOSED', 'APPROXIMATE', 'K18'),
  ('HR Coordinator', 'hr coordinator', 28225, 49000, '2026-01-01', 'PROPOSED', 'WEAK', 'K15'),
  ('Recruitment Assistant', 'recruitment assistant', 28225, 49000, '2026-01-01', 'PROPOSED', 'WEAK', 'K15'),
  ('Accounts Assistant', 'accounts assistant', 33600, 64200, '2026-01-01', 'PROPOSED', 'WEAK', 'K06'),
  ('Operations Coordinator', 'operations coordinator', 37290, 77750, '2026-01-01', 'PROPOSED', 'WEAK', 'K54');

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MBC 50', 269, 15, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 269);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MITD 30', 354, 12, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'NTC 25', 483, 7, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 483);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mma', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mma.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MA 28', 364, 6, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mma' AND r.printed_page = 364);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MTPA 20', 433, 5, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'msb', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/msb.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MSB 21', 422, 6, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'msb' AND r.printed_page = 422);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MBC 50', 269, 15, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 269);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MITD 30', 354, 12, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'NTC 25', 483, 7, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 483);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mma', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mma.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MA 28', 364, 6, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mma' AND r.printed_page = 364);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MTPA 20', 433, 5, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'msb', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/msb.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MSB 21', 422, 6, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'msb' AND r.printed_page = 422);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.foc_.pdf', 'Assistant Financial Operations Officer (01 043 073)', '01 043 073', 226, 4, '29215 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 50100', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'junior accountant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 226);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', '01 060 094 / URA 12', 673, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'financial analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 673);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', 'URA 12', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'financial analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Accounts Officer (MTPA 11 / MSB 12) (MTPA 11 / MSB 12)', 'MTPA 11', 432, 4, '34160 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 55950', 'Accounts Officer is filled from Accounts Clerks with at least 4 years in grade, or (where no Accounts Clerk grade exists) from holders of a Diploma in Public Sector Financial Management, Accountancy or Finance or equivalent plus at least 4 years in finance/accounting/audit (Observations Rec 17, para 64, printed p.14, PDF p.12).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accounts officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 432);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'msb', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/msb.pdf', 'Accounts Officer (MTPA 11 / MSB 12) (MTPA 11 / MSB 12)', 'MSB 12', 421, 5, '34160 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 55950', 'Accounts Officer is filled from Accounts Clerks with at least 4 years in grade, or (where no Accounts Clerk grade exists) from holders of a Diploma in Public Sector Financial Management, Accountancy or Finance or equivalent plus at least 4 years in finance/accounting/audit (Observations Rec 17, para 64, printed p.14, PDF p.12).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accounts officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'msb' AND r.printed_page = 421);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'MTPA 20', 433, 5, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'treasury officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'STC 36', 603, 9, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'treasury officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 603);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'MITD 30', 354, 12, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'treasury officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MBC 50', 269, 15, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'internal auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 269);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MITD 30', 354, 12, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'internal auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'NTC 25', 483, 7, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'internal auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 483);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mma', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mma.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MA 28', 364, 6, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'internal auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mma' AND r.printed_page = 364);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MTPA 20', 433, 5, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'internal auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'msb', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/msb.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MSB 21', 422, 6, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'internal auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'msb' AND r.printed_page = 422);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.foc_.pdf', 'Financial Operations Officer / Senior FOO (01 055 080)', '01 055 080', 226, 4, '34160 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', NULL, 'FOO/Senior FOO with Diploma in Public Sector Financial Management/Accountancy/Finance or equivalent may progress to Rs 60,600 (mof.foc_.pdf Rec 7, printed p.225).'
FROM salary_bands b WHERE b.job_title_normalised = 'finance executive' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 226);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', '01 060 094 / URA 12', 673, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'budget analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 673);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', 'URA 12', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'budget analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.foc_.pdf', 'Assistant Financial Operations Officer (01 043 073)', '01 043 073', 226, 4, '29215 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 50100', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accounts payable officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 226);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.foc_.pdf', 'Assistant Financial Operations Officer (01 043 073)', '01 043 073', 226, 4, '29215 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 50100', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accounts receivable officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 226);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'Financial Controller / HR Manager (NTC 29) (NTC 29)', 'NTC 29', 484, 8, '62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750 x 2500 - 94250 x 2750 - 102500', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'financial controller' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 484);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Human Resource Officer/Senior Human Resource Officer (parastatal) (MTPA 13 / MBC 24 / STC 21 / MITD 20 / MSB 14 / NTC 15 / MA 23)', 'MTPA 13', 432, 4, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', 'Diploma in Human Resource Management or Personnel Management or an equivalent qualification, plus at least 3 years experience in Human Resource Management (Observations Rec 12, para 52, printed p.11, PDF p.9). Duties: para 53.', 'Diploma in HRM (or HRM major) or equivalent: Rec 13, para 55 (printed p.11-12, PDF p.9-10) allows progression in the Master Salary Scale up to Rs 60,600, provided the criteria at para 27 of the chapter are met. Para 54 (printed p.11) describes the existing provision with the earlier salary point, Rs 47,675 ("maintained with the revised salary point"); Rec 13 (para 55) is the operative provision and specifies Rs 60,600. Rs 47,675 is not used anywhere in the table.'
FROM salary_bands b WHERE b.job_title_normalised = 'hr officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 432);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Human Resource Officer/Senior Human Resource Officer (parastatal) (MTPA 13 / MBC 24 / STC 21 / MITD 20 / MSB 14 / NTC 15 / MA 23)', 'MBC 24', 266, 12, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', 'Diploma in Human Resource Management or Personnel Management or an equivalent qualification, plus at least 3 years experience in Human Resource Management (Observations Rec 12, para 52, printed p.11, PDF p.9). Duties: para 53.', 'Diploma in HRM (or HRM major) or equivalent: Rec 13, para 55 (printed p.11-12, PDF p.9-10) allows progression in the Master Salary Scale up to Rs 60,600, provided the criteria at para 27 of the chapter are met. Para 54 (printed p.11) describes the existing provision with the earlier salary point, Rs 47,675 ("maintained with the revised salary point"); Rec 13 (para 55) is the operative provision and specifies Rs 60,600. Rs 47,675 is not used anywhere in the table.'
FROM salary_bands b WHERE b.job_title_normalised = 'hr officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 266);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'Human Resource Officer/Senior Human Resource Officer (parastatal) (MTPA 13 / MBC 24 / STC 21 / MITD 20 / MSB 14 / NTC 15 / MA 23)', 'STC 21', 601, 7, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', 'Diploma in Human Resource Management or Personnel Management or an equivalent qualification, plus at least 3 years experience in Human Resource Management (Observations Rec 12, para 52, printed p.11, PDF p.9). Duties: para 53.', 'Diploma in HRM (or HRM major) or equivalent: Rec 13, para 55 (printed p.11-12, PDF p.9-10) allows progression in the Master Salary Scale up to Rs 60,600, provided the criteria at para 27 of the chapter are met. Para 54 (printed p.11) describes the existing provision with the earlier salary point, Rs 47,675 ("maintained with the revised salary point"); Rec 13 (para 55) is the operative provision and specifies Rs 60,600. Rs 47,675 is not used anywhere in the table.'
FROM salary_bands b WHERE b.job_title_normalised = 'hr officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 601);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Human Resource Officer/Senior Human Resource Officer (parastatal) (MTPA 13 / MBC 24 / STC 21 / MITD 20 / MSB 14 / NTC 15 / MA 23)', 'MITD 20', 353, 11, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', 'Diploma in Human Resource Management or Personnel Management or an equivalent qualification, plus at least 3 years experience in Human Resource Management (Observations Rec 12, para 52, printed p.11, PDF p.9). Duties: para 53.', 'Diploma in HRM (or HRM major) or equivalent: Rec 13, para 55 (printed p.11-12, PDF p.9-10) allows progression in the Master Salary Scale up to Rs 60,600, provided the criteria at para 27 of the chapter are met. Para 54 (printed p.11) describes the existing provision with the earlier salary point, Rs 47,675 ("maintained with the revised salary point"); Rec 13 (para 55) is the operative provision and specifies Rs 60,600. Rs 47,675 is not used anywhere in the table.'
FROM salary_bands b WHERE b.job_title_normalised = 'hr officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 353);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'msb', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/msb.pdf', 'Human Resource Officer/Senior Human Resource Officer (parastatal) (MTPA 13 / MBC 24 / STC 21 / MITD 20 / MSB 14 / NTC 15 / MA 23)', 'MSB 14', 421, 5, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', 'Diploma in Human Resource Management or Personnel Management or an equivalent qualification, plus at least 3 years experience in Human Resource Management (Observations Rec 12, para 52, printed p.11, PDF p.9). Duties: para 53.', 'Diploma in HRM (or HRM major) or equivalent: Rec 13, para 55 (printed p.11-12, PDF p.9-10) allows progression in the Master Salary Scale up to Rs 60,600, provided the criteria at para 27 of the chapter are met. Para 54 (printed p.11) describes the existing provision with the earlier salary point, Rs 47,675 ("maintained with the revised salary point"); Rec 13 (para 55) is the operative provision and specifies Rs 60,600. Rs 47,675 is not used anywhere in the table.'
FROM salary_bands b WHERE b.job_title_normalised = 'hr officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'msb' AND r.printed_page = 421);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'Human Resource Officer/Senior Human Resource Officer (parastatal) (MTPA 13 / MBC 24 / STC 21 / MITD 20 / MSB 14 / NTC 15 / MA 23)', 'NTC 15', 482, 6, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', 'Diploma in Human Resource Management or Personnel Management or an equivalent qualification, plus at least 3 years experience in Human Resource Management (Observations Rec 12, para 52, printed p.11, PDF p.9). Duties: para 53.', 'Diploma in HRM (or HRM major) or equivalent: Rec 13, para 55 (printed p.11-12, PDF p.9-10) allows progression in the Master Salary Scale up to Rs 60,600, provided the criteria at para 27 of the chapter are met. Para 54 (printed p.11) describes the existing provision with the earlier salary point, Rs 47,675 ("maintained with the revised salary point"); Rec 13 (para 55) is the operative provision and specifies Rs 60,600. Rs 47,675 is not used anywhere in the table.'
FROM salary_bands b WHERE b.job_title_normalised = 'hr officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 482);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mma', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mma.pdf', 'Human Resource Officer/Senior Human Resource Officer (parastatal) (MTPA 13 / MBC 24 / STC 21 / MITD 20 / MSB 14 / NTC 15 / MA 23)', 'MA 23', 364, 6, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', 'Diploma in Human Resource Management or Personnel Management or an equivalent qualification, plus at least 3 years experience in Human Resource Management (Observations Rec 12, para 52, printed p.11, PDF p.9). Duties: para 53.', 'Diploma in HRM (or HRM major) or equivalent: Rec 13, para 55 (printed p.11-12, PDF p.9-10) allows progression in the Master Salary Scale up to Rs 60,600, provided the criteria at para 27 of the chapter are met. Para 54 (printed p.11) describes the existing provision with the earlier salary point, Rs 47,675 ("maintained with the revised salary point"); Rec 13 (para 55) is the operative provision and specifies Rs 60,600. Rs 47,675 is not used anywhere in the table.'
FROM salary_bands b WHERE b.job_title_normalised = 'hr officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mma' AND r.printed_page = 364);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Human Resource Executive (08 055 080)', '08 055 080', 670, 10, '34160 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', NULL, 'Human Resource Executive with Diploma in HRM (or HRM major) or equivalent may progress to Rs 60,600, subject to performance criteria (public.pdf para 39.13(ii), printed p.663, PDF p.3).'
FROM salary_bands b WHERE b.job_title_normalised = 'hr executive' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 670);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Human Resource Executive (08 055 080)', '08 055 080', 670, 10, '34160 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', NULL, 'Human Resource Executive with Diploma in HRM (or HRM major) or equivalent may progress to Rs 60,600, subject to performance criteria (public.pdf para 39.13(ii), printed p.663, PDF p.3).'
FROM salary_bands b WHERE b.job_title_normalised = 'talent acquisition specialist' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 670);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Human Resource Executive (08 055 080)', '08 055 080', 670, 10, '34160 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', NULL, 'Human Resource Executive with Diploma in HRM (or HRM major) or equivalent may progress to Rs 60,600, subject to performance criteria (public.pdf para 39.13(ii), printed p.663, PDF p.3).'
FROM salary_bands b WHERE b.job_title_normalised = 'recruitment officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 670);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Training Officer (MITD 27); QB at 51200 (para 49.19) (MITD 27)', 'MITD 27', 354, 12, '29215 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 51200 QB 52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Cambridge School Certificate, Cambridge Higher School Certificate and a Certificate in the relevant field plus at least 5 years post-qualification experience, OR a post-A-level degree in the relevant field (MITD para 49.17, p.346). Degree-holders join at Rs 37,290 (para 49.18) and may cross the qualification bar at Rs 51,200 (para 49.19).', 'Post-A-level degree holders may cross the qualification bar at Rs 51,200 (mitd.pdf para 49.19, printed p.346).'
FROM salary_bands b WHERE b.job_title_normalised = 'learning & development officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Senior Human Resource Executive (08 064 083)', '08 064 083', 670, 10, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 64200', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'hr business partner' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 670);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Systems Analyst (04 061 090)', '04 061 090', 655, 11, '38215 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, 'Systems Analyst with a listed computing degree may progress to Rs 80,000 (mitci.pdf para 38.23(b), printed p.649, PDF p.5).'
FROM salary_bands b WHERE b.job_title_normalised = 'software engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 655);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Senior Systems Analyst / Network and Systems Infrastructure Analyst (listed together) (04 075 094)', '04 075 094', 655, 11, '52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior software engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 655);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Assistant / Senior Assistant Systems Analyst (04 052 087)', '04 052 087', 656, 12, '32615 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 71700', NULL, 'Personal progression to Rs 75,500 for certain degree-holders in post on 13 October 2021 (mitci.pdf para 38.23(a), printed p.649).'
FROM salary_bands b WHERE b.job_title_normalised = 'junior software engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 656);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Senior Systems Analyst / Network and Systems Infrastructure Analyst (listed together) (04 075 094)', '04 075 094', 655, 11, '52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'network engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 655);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'IT Support Officer (NTC 6) (NTC 6)', 'NTC 6', 481, 5, '26645 x 300 - 26945 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'it support officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 481);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'IT Analyst (parastatal; restyled from Systems Analyst/Administrator) (STC 33 / MTPA 18 / MITD 29 / NTC 23 / GRA 15 / URA 10)', 'STC 33', 602, 8, '38215 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Degree in Computer Science, Information Technology, Information Science or an IT-related field or equivalent, plus at least 2 years post-qualification IT experience (Observations Rec 27, para 82, printed p.18, PDF p.16). Senior IT Analyst: IT Analyst with 2 years in grade, or the degree plus 4 years (para 84, printed p.18, PDF p.16). Note MBC 48 and MSB 20 print the combined IT Analyst/Senior IT Analyst grade to Rs 86,750.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'devops engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 602);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'IT Analyst (parastatal; restyled from Systems Analyst/Administrator) (STC 33 / MTPA 18 / MITD 29 / NTC 23 / GRA 15 / URA 10)', 'MTPA 18', 432, 4, '38215 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Degree in Computer Science, Information Technology, Information Science or an IT-related field or equivalent, plus at least 2 years post-qualification IT experience (Observations Rec 27, para 82, printed p.18, PDF p.16). Senior IT Analyst: IT Analyst with 2 years in grade, or the degree plus 4 years (para 84, printed p.18, PDF p.16). Note MBC 48 and MSB 20 print the combined IT Analyst/Senior IT Analyst grade to Rs 86,750.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'devops engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 432);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'IT Analyst (parastatal; restyled from Systems Analyst/Administrator) (STC 33 / MTPA 18 / MITD 29 / NTC 23 / GRA 15 / URA 10)', 'MITD 29', 354, 12, '38215 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Degree in Computer Science, Information Technology, Information Science or an IT-related field or equivalent, plus at least 2 years post-qualification IT experience (Observations Rec 27, para 82, printed p.18, PDF p.16). Senior IT Analyst: IT Analyst with 2 years in grade, or the degree plus 4 years (para 84, printed p.18, PDF p.16). Note MBC 48 and MSB 20 print the combined IT Analyst/Senior IT Analyst grade to Rs 86,750.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'devops engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'IT Analyst (parastatal; restyled from Systems Analyst/Administrator) (STC 33 / MTPA 18 / MITD 29 / NTC 23 / GRA 15 / URA 10)', 'NTC 23', 483, 7, '38215 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Degree in Computer Science, Information Technology, Information Science or an IT-related field or equivalent, plus at least 2 years post-qualification IT experience (Observations Rec 27, para 82, printed p.18, PDF p.16). Senior IT Analyst: IT Analyst with 2 years in grade, or the degree plus 4 years (para 84, printed p.18, PDF p.16). Note MBC 48 and MSB 20 print the combined IT Analyst/Senior IT Analyst grade to Rs 86,750.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'devops engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 483);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'gra', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/gra.pdf', 'IT Analyst (parastatal; restyled from Systems Analyst/Administrator) (STC 33 / MTPA 18 / MITD 29 / NTC 23 / GRA 15 / URA 10)', 'GRA 15', 156, 4, '38215 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Degree in Computer Science, Information Technology, Information Science or an IT-related field or equivalent, plus at least 2 years post-qualification IT experience (Observations Rec 27, para 82, printed p.18, PDF p.16). Senior IT Analyst: IT Analyst with 2 years in grade, or the degree plus 4 years (para 84, printed p.18, PDF p.16). Note MBC 48 and MSB 20 print the combined IT Analyst/Senior IT Analyst grade to Rs 86,750.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'devops engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'gra' AND r.printed_page = 156);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'IT Analyst (parastatal; restyled from Systems Analyst/Administrator) (STC 33 / MTPA 18 / MITD 29 / NTC 23 / GRA 15 / URA 10)', 'URA 10', 726, 8, '38215 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Degree in Computer Science, Information Technology, Information Science or an IT-related field or equivalent, plus at least 2 years post-qualification IT experience (Observations Rec 27, para 82, printed p.18, PDF p.16). Senior IT Analyst: IT Analyst with 2 years in grade, or the degree plus 4 years (para 84, printed p.18, PDF p.16). Note MBC 48 and MSB 20 print the combined IT Analyst/Senior IT Analyst grade to Rs 86,750.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'devops engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', '01 060 094 / URA 12', 673, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'business analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 673);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', 'URA 12', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'business analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Technical Manager (04 082 102)', '04 082 102', 655, 11, '62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750 x 2500 - 94250 x 2750 - 102500 x 3750 - 110000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'technical lead' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 655);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Marketing Officer (MITD 22); same printed scale: Graphic Designer, PR Officer / Web Officer (MTPA 14) (MITD 22 / MTPA 14)', 'MITD 22', 353, 11, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', 'Marketing Officer and Graphic Designer: not stated. PR Officer (same printed scale): Diploma in Communication/Journalism/Public Relations or equivalent plus at least 5 years in communication (MITD para 49.30, p.348; NTC para 75.7, p.478).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'marketing officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 353);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Digital Marketing Officer (MTPA 19) (MTPA 19)', 'MTPA 19', 433, 5, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'digital marketing specialist' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketing Officer (MITD 22); same printed scale: Graphic Designer, PR Officer / Web Officer (MTPA 14) (MITD 22 / MTPA 14)', 'MTPA 14', 432, 4, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', 'Marketing Officer and Graphic Designer: not stated. PR Officer (same printed scale): Diploma in Communication/Journalism/Public Relations or equivalent plus at least 5 years in communication (MITD para 49.30, p.348; NTC para 75.7, p.478).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'content creator' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 432);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketing Officer (MITD 22); same printed scale: Graphic Designer, PR Officer / Web Officer (MTPA 14) (MITD 22 / MTPA 14)', 'MTPA 14', 432, 4, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', 'Marketing Officer and Graphic Designer: not stated. PR Officer (same printed scale): Diploma in Communication/Journalism/Public Relations or equivalent plus at least 5 years in communication (MITD para 49.30, p.348; NTC para 75.7, p.478).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'social media officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 432);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', '01 060 094 / URA 12', 673, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'market research analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 673);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', 'URA 12', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'market research analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Marketing and Sales Executive (MBC 41); QB at 57400 (MBC 41)', 'MBC 41', 267, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 57400 QB 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'marketing executive' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 267);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketing Officer (MITD 22); same printed scale: Graphic Designer, PR Officer / Web Officer (MTPA 14) (MITD 22 / MTPA 14)', 'MTPA 14', 432, 4, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', 'Marketing Officer and Graphic Designer: not stated. PR Officer (same printed scale): Diploma in Communication/Journalism/Public Relations or equivalent plus at least 5 years in communication (MITD para 49.30, p.348; NTC para 75.7, p.478).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'graphic designer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 432);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketing Officer (MITD 22); same printed scale: Graphic Designer, PR Officer / Web Officer (MTPA 14) (MITD 22 / MTPA 14)', 'MTPA 14', 432, 4, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', 'Marketing Officer and Graphic Designer: not stated. PR Officer (same printed scale): Diploma in Communication/Journalism/Public Relations or equivalent plus at least 5 years in communication (MITD para 49.30, p.348; NTC para 75.7, p.478).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'seo specialist' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 432);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Marketing and Sales Executive (MBC 41); QB at 57400 (MBC 41)', 'MBC 41', 267, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 57400 QB 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'sales executive' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 267);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'Supplies and Sales Officer (STC 14) (STC 14)', 'STC 14', 601, 7, '25745 x 300 - 26945 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'sales representative' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 601);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'MTPA 20', 433, 5, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'business development officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'STC 36', 603, 9, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'business development officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 603);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'MITD 30', 354, 12, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'business development officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Sales Control Officer (MBC 27) (MBC 27)', 'MBC 27', 266, 12, '34160 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'sales coordinator' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 266);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'Clearing and Forwarding Officer (STC 17) (STC 17)', 'STC 17', 601, 7, '28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 55950', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'logistics officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 601);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mma', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mma.pdf', 'Abattoir Supervisor (MA 25), same printed scale as K33 (MA 25)', 'MA 25', 364, 6, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'production supervisor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mma' AND r.printed_page = 364);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'msb', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/msb.pdf', 'Quality Officer (MSB 19) (MSB 19)', 'MSB 19', 422, 6, '38215 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'quality officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'msb' AND r.printed_page = 422);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', '01 060 094 / URA 12', 673, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'operations analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 673);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', 'URA 12', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'operations analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Administrative Officer / Legal Officer / Logistic and Facilities Coordinator (MBC 42); Administrative Officer (MITD 28) (MBC 42 / MITD 28)', 'MBC 42', 268, 14, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Legal Officer (MBC para 40.14, p.257): Degree in Law or equivalent plus relevant years of experience in the legal field. Administrative Officer: not stated at MBC/MITD; URA 9 Administrative Officer requires a degree in Management and/or Administration plus at least 3 years (ura.pdf para 117.17, p.721).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'legal officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 268);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Administrative Officer / Legal Officer / Logistic and Facilities Coordinator (MBC 42); Administrative Officer (MITD 28) (MBC 42 / MITD 28)', 'MITD 28', 354, 12, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Legal Officer (MBC para 40.14, p.257): Degree in Law or equivalent plus relevant years of experience in the legal field. Administrative Officer: not stated at MBC/MITD; URA 9 Administrative Officer requires a degree in Management and/or Administration plus at least 3 years (ura.pdf para 117.17, p.721).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'legal officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ago', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ago.pdf', 'Senior State Counsel (12 082 099)', '12 082 099', 510, 8, '62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750 x 2500 - 94250 x 2750 - 99750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'legal counsel' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ago' AND r.printed_page = 510);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Administrative Officer / Compliance and Licensing Officer (URA 9) (URA 9)', 'URA 9', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Compliance and Licensing Officer: Degree in Law or equivalent plus at least 3 years legal experience (ura.pdf para 117.15, p.721). Administrative Officer: Degree in Management and/or Administration or equivalent plus at least 3 years (para 117.17, p.721).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'compliance officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'Corporate Secretary / NTC Regional Manager (NTC 24) (NTC 24)', 'NTC 24', 483, 7, '39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 80000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'corporate secretary' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 483);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ago', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ago.pdf', 'Legal Assistant / Senior Legal Assistant (12 040 079)', '12 040 079', 511, 9, '28225 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 57400', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'paralegal' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ago' AND r.printed_page = 511);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Legal Executive (Data Protection Office); same scale as Regulatory Officer, AGO 18 060 090 p.511 (12 060 090)', '12 060 090', 653, 9, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'legal executive' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 653);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ago', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ago.pdf', 'Legal Executive (Data Protection Office); same scale as Regulatory Officer, AGO 18 060 090 p.511 (12 060 090)', '12 060 090', 511, 9, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'legal executive' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ago' AND r.printed_page = 511);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Legal Executive (Data Protection Office); same scale as Regulatory Officer, AGO 18 060 090 p.511 (12 060 090)', '12 060 090', 653, 9, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'regulatory affairs officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 653);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ago', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ago.pdf', 'Legal Executive (Data Protection Office); same scale as Regulatory Officer, AGO 18 060 090 p.511 (12 060 090)', '12 060 090', 511, 9, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'regulatory affairs officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ago' AND r.printed_page = 511);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'MTPA 20', 433, 5, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'risk officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'STC 36', 603, 9, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'risk officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 603);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'MITD 30', 354, 12, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'risk officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'gra', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/gra.pdf', 'Anti-Money Laundering Officer / Legal Affairs Officer / Betting Analyst (GRA 14) (GRA 14)', 'GRA 14', 156, 4, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'aml officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'gra' AND r.printed_page = 156);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Administrative Officer / Legal Officer / Logistic and Facilities Coordinator (MBC 42); Administrative Officer (MITD 28) (MBC 42 / MITD 28)', 'MBC 42', 268, 14, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Legal Officer (MBC para 40.14, p.257): Degree in Law or equivalent plus relevant years of experience in the legal field. Administrative Officer: not stated at MBC/MITD; URA 9 Administrative Officer requires a degree in Management and/or Administration plus at least 3 years (ura.pdf para 117.17, p.721).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'administrative officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 268);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Administrative Officer / Legal Officer / Logistic and Facilities Coordinator (MBC 42); Administrative Officer (MITD 28) (MBC 42 / MITD 28)', 'MITD 28', 354, 12, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Legal Officer (MBC para 40.14, p.257): Degree in Law or equivalent plus relevant years of experience in the legal field. Administrative Officer: not stated at MBC/MITD; URA 9 Administrative Officer requires a degree in Management and/or Administration plus at least 3 years (ura.pdf para 117.17, p.721).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'administrative officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Office Management Executive (08 062 085)', '08 062 085', 670, 10, '39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'administrative executive' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 670);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Confidential Secretary (08 048 078)', '08 048 078', 671, 11, '30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 55950', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'executive assistant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 671);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Support Officer (08 040 072)', '08 040 072', 671, 11, '28225 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'office assistant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 671);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'Receptionist / Telephone Operator (STC 7) (STC 7)', 'STC 7', 600, 6, '23945 x 300 - 26945 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 40110', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'receptionist' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 600);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Receptionist / Telephone Operator (STC 7) (STC 7)', 'STC 7', 652, 8, '23945 x 300 - 26945 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 40110', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'receptionist' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 652);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Support Officer (08 040 072)', '08 040 072', 671, 11, '28225 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'data entry clerk' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 671);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Library and Documentation Officer (05 049 081)', '05 049 081', 671, 11, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'document controller' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 671);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.psc_.pdf', 'Procurement and Supply Officer / Senior (21 055 080)', '21 055 080', 234, 4, '34160 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', NULL, 'Procurement and Supply Officer/Senior with Diploma in Procurement and Supply Management or equivalent may progress to Rs 60,600 (mof.psc_.pdf Rec 13, printed p.233).'
FROM salary_bands b WHERE b.job_title_normalised = 'procurement officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 234);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.psc_.pdf', 'Procurement and Supply Officer / Senior (21 055 080)', '21 055 080', 234, 4, '34160 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', NULL, 'Procurement and Supply Officer/Senior with Diploma in Procurement and Supply Management or equivalent may progress to Rs 60,600 (mof.psc_.pdf Rec 13, printed p.233).'
FROM salary_bands b WHERE b.job_title_normalised = 'purchasing officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 234);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mni', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mni.pdf', 'Workshop Supervisor (25 054 072)', '25 054 072', 362, 16, '33600 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'warehouse supervisor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mni' AND r.printed_page = 362);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'Traffic Controller (NTC 9) (NTC 9)', 'NTC 9', 482, 6, '31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'transport coordinator' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 482);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Customer Care Officer / Senior (Shift) (MBC 28); QB at 52300 (MBC 28)', 'MBC 28', 266, 12, '28545 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 52300 QB 53400 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'customer service officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 266);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Customer Care Officer / Senior (Shift) (MBC 28); QB at 52300 (MBC 28)', 'MBC 28', 266, 12, '28545 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 52300 QB 53400 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'customer support specialist' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 266);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Communication and Customer Care Executive (MBC 43) (MBC 43)', 'MBC 43', 268, 14, '39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'client relations officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 268);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'Receptionist / Telephone Operator (STC 7) (STC 7)', 'STC 7', 600, 6, '23945 x 300 - 26945 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 40110', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'call centre agent' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 600);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Receptionist / Telephone Operator (STC 7) (STC 7)', 'STC 7', 652, 8, '23945 x 300 - 26945 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 40110', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'call centre agent' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 652);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Communication and Customer Care Executive (MBC 43) (MBC 43)', 'MBC 43', 268, 14, '39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'customer experience executive' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 268);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mni', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mni.pdf', 'Engineer / Senior Engineer (Civil, Mechanical), Architect / Senior Architect; Electrical is 22 067 094 at p.370 (26 067 094)', '26 067 094', 359, 13, '43990 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Registered professionals with at least 10 years in the cadre receive a 5% Special Professional Premium, an allowance outside the scale (mni.pdf para 22.13, printed p.349, PDF p.3).'
FROM salary_bands b WHERE b.job_title_normalised = 'civil engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mni' AND r.printed_page = 359);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mni', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mni.pdf', 'Engineer / Senior Engineer (Civil, Mechanical), Architect / Senior Architect; Electrical is 22 067 094 at p.370 (26 067 094)', '26 067 094', 360, 14, '43990 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Registered professionals with at least 10 years in the cadre receive a 5% Special Professional Premium, an allowance outside the scale (mni.pdf para 22.13, printed p.349, PDF p.3).'
FROM salary_bands b WHERE b.job_title_normalised = 'mechanical engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mni' AND r.printed_page = 360);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mni', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mni.pdf', 'Engineer / Senior Engineer (Civil, Mechanical), Architect / Senior Architect; Electrical is 22 067 094 at p.370 (26 067 094)', '26 067 094', 370, 24, '43990 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Registered professionals with at least 10 years in the cadre receive a 5% Special Professional Premium, an allowance outside the scale (mni.pdf para 22.13, printed p.349, PDF p.3).'
FROM salary_bands b WHERE b.job_title_normalised = 'electrical engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mni' AND r.printed_page = 370);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mni', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mni.pdf', 'Engineer / Senior Engineer (Civil, Mechanical), Architect / Senior Architect; Electrical is 22 067 094 at p.370 (26 067 094)', '26 067 094', 359, 13, '43990 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Registered professionals with at least 10 years in the cadre receive a 5% Special Professional Premium, an allowance outside the scale (mni.pdf para 22.13, printed p.349, PDF p.3).'
FROM salary_bands b WHERE b.job_title_normalised = 'project engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mni' AND r.printed_page = 359);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mni', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mni.pdf', 'Technical Officer (26 049 081)', '26 049 081', 360, 14, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'technical officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mni' AND r.printed_page = 360);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mni', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mni.pdf', 'Engineer / Senior Engineer (Civil, Mechanical), Architect / Senior Architect; Electrical is 22 067 094 at p.370 (26 067 094)', '26 067 094', 359, 13, '43990 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Registered professionals with at least 10 years in the cadre receive a 5% Special Professional Premium, an allowance outside the scale (mni.pdf para 22.13, printed p.349, PDF p.3).'
FROM salary_bands b WHERE b.job_title_normalised = 'site engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mni' AND r.printed_page = 359);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mni', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mni.pdf', 'Engineer / Senior Engineer (Civil, Mechanical), Architect / Senior Architect; Electrical is 22 067 094 at p.370 (26 067 094)', '26 067 094', 359, 13, '43990 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Registered professionals with at least 10 years in the cadre receive a 5% Special Professional Premium, an allowance outside the scale (mni.pdf para 22.13, printed p.349, PDF p.3).'
FROM salary_bands b WHERE b.job_title_normalised = 'structural engineer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mni' AND r.printed_page = 359);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stats', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stats.pdf', 'Statistician / Senior Statistician (20 060 094)', '20 060 094', 248, 2, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'data analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stats' AND r.printed_page = 248);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', '01 060 094 / URA 12', 673, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'research analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 673);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', 'URA 12', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'research analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', '01 060 094 / URA 12', 673, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'product analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 673);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', 'URA 12', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'product analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Animation Graphics Artist (MBC 29); QB at 51200 (MBC 29)', 'MBC 29', 267, 13, '29915 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 51200 QB 52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'motion designer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 267);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketing Officer (MITD 22); same printed scale: Graphic Designer, PR Officer / Web Officer (MTPA 14) (MITD 22 / MTPA 14)', 'MTPA 14', 432, 4, '31365 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 60600', 'Marketing Officer and Graphic Designer: not stated. PR Officer (same printed scale): Diploma in Communication/Journalism/Public Relations or equivalent plus at least 5 years in communication (MITD para 49.30, p.348; NTC para 75.7, p.478).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'brand designer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 432);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.foc_.pdf', 'Manager, Financial Operations / Manager, Internal Audit (01 077 094)', '01 077 094', 225, 3, '54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Assistant Manager FO with degree or ACCA pass may progress to Rs 80,000 (mof.foc_.pdf printed p.225).'
FROM salary_bands b WHERE b.job_title_normalised = 'chief auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 225);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.foc_.pdf', 'Manager, Financial Operations / Manager, Internal Audit (01 077 094)', '01 077 094', 229, 3, '54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Assistant Manager FO with degree or ACCA pass may progress to Rs 80,000 (mof.foc_.pdf printed p.225).'
FROM salary_bands b WHERE b.job_title_normalised = 'chief auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 229);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MBC 50', 269, 15, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 269);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MITD 30', 354, 12, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ntc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ntc.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'NTC 25', 483, 7, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ntc' AND r.printed_page = 483);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mma', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mma.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MA 28', 364, 6, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mma' AND r.printed_page = 364);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MTPA 20', 433, 5, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'msb', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/msb.pdf', 'Accountant/Senior Accountant and Internal Auditor/Senior Internal Auditor (parastatal) (MBC 50 / MITD 30 / NTC 25 / MA 28 / MTPA 20 / MSB 21)', 'MSB 21', 422, 6, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Final examination of ICAEW, ICAS, ICAI (Ireland), ACCA, ICAI (India), CIMA or SAICA, or an equivalent professional accountancy qualification, AND registration with the Mauritius Institute of Professional Accountants under s.51 of the Financial Reporting Act 2004 (Observations Rec 21, para 69, printed p.15, PDF p.13). Applies to Accountant, Accountant/Senior Accountant, Internal Auditor and Internal Auditor/Senior Internal Auditor.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'senior auditor' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'msb' AND r.printed_page = 422);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.icc_.pdf', 'Internal Audit Officer / Senior Internal Audit Officer (01 043 080)', '01 043 080', 230, 4, '29215 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850', 'Parastatal Internal Audit Officer and Internal Audit Officer/Senior Internal Audit Officer (Observations Rec 23, para 72, printed p.16, PDF p.14): selection from candidates who have successfully completed all papers of ACCA Fundamentals (Knowledge) and Paper F4 of Fundamentals (Skills), or obtained the Certificate in Business Accounting (Foundation Level) of the CIMA Examinations (New Syllabus), or possess equivalent qualifications, and who have at least four years experience in finance/accounting/audit duties. Civil Service grade (mof.icc_.pdf): not stated.', 'Parastatal: Internal Audit Officer/Senior with ACCA F4/F5/F8 or CIMA P1/P7/P8 route may progress to Rs 60,600 subject to the criteria at para 27 (observations.pdf para 74, printed p.16-17, PDF p.14-15). Civil Service: Rs 60,600 (mof.icc_.pdf Rec 9, printed p.228).'
FROM salary_bands b WHERE b.job_title_normalised = 'audit officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 230);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', '01 060 094 / URA 12', 673, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'risk analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 673);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', 'URA 12', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'risk analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Training Officer (MITD 27); QB at 51200 (para 49.19) (MITD 27)', 'MITD 27', 354, 12, '29215 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 51200 QB 52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Cambridge School Certificate, Cambridge Higher School Certificate and a Certificate in the relevant field plus at least 5 years post-qualification experience, OR a post-A-level degree in the relevant field (MITD para 49.17, p.346). Degree-holders join at Rs 37,290 (para 49.18) and may cross the qualification bar at Rs 51,200 (para 49.19).', 'Post-A-level degree holders may cross the qualification bar at Rs 51,200 (mitd.pdf para 49.19, printed p.346).'
FROM salary_bands b WHERE b.job_title_normalised = 'training officer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Training Officer (MITD 27); QB at 51200 (para 49.19) (MITD 27)', 'MITD 27', 354, 12, '29215 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 51200 QB 52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Cambridge School Certificate, Cambridge Higher School Certificate and a Certificate in the relevant field plus at least 5 years post-qualification experience, OR a post-A-level degree in the relevant field (MITD para 49.17, p.346). Degree-holders join at Rs 37,290 (para 49.18) and may cross the qualification bar at Rs 51,200 (para 49.19).', 'Post-A-level degree holders may cross the qualification bar at Rs 51,200 (mitd.pdf para 49.19, printed p.346).'
FROM salary_bands b WHERE b.job_title_normalised = 'learning & development specialist' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Training Officer (MITD 27); QB at 51200 (para 49.19) (MITD 27)', 'MITD 27', 354, 12, '29215 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 51200 QB 52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Cambridge School Certificate, Cambridge Higher School Certificate and a Certificate in the relevant field plus at least 5 years post-qualification experience, OR a post-A-level degree in the relevant field (MITD para 49.17, p.346). Degree-holders join at Rs 37,290 (para 49.18) and may cross the qualification bar at Rs 51,200 (para 49.19).', 'Post-A-level degree holders may cross the qualification bar at Rs 51,200 (mitd.pdf para 49.19, printed p.346).'
FROM salary_bands b WHERE b.job_title_normalised = 'corporate trainer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'MTPA 20', 433, 5, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'instructional designer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'stc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/stc.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'STC 36', 603, 9, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'instructional designer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'stc' AND r.printed_page = 603);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Marketer (MTPA 20) = Business Development Officer, Risk and Treasury Officer, Commercial Analyst (STC 36) = Curriculum Officer (MITD 30) (MTPA 20 / STC 36 / MITD 30)', 'MITD 30', 354, 12, '41080 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'instructional designer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', '01 060 094 / URA 12', 673, 13, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'project analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 673);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'ura', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/ura.pdf', 'Management Analyst/Senior Management Analyst (01 060 094); Analyst/Senior Analyst (URA 12) (01 060 094 / URA 12)', 'URA 12', 726, 8, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', 'Analyst/Senior Analyst (URA 12): Degree in Economics, Accounting or Finance or equivalent plus at least 2 years post-qualification experience (ura.pdf para 117.10, p.720). Management Analyst/Senior (public.pdf): not stated.', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'project analyst' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'ura' AND r.printed_page = 726);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'fiu', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/fiu.pdf', 'IT Manager (FIU 10) (FIU 10)', 'FIU 10', 126, 2, '57400 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750 x 2500 - 94250 x 2750 - 97000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'it manager' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'fiu' AND r.printed_page = 126);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.foc_.pdf', 'Manager, Financial Operations / Manager, Internal Audit (01 077 094)', '01 077 094', 225, 3, '54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Assistant Manager FO with degree or ACCA pass may progress to Rs 80,000 (mof.foc_.pdf printed p.225).'
FROM salary_bands b WHERE b.job_title_normalised = 'finance manager' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 225);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mof', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mof.foc_.pdf', 'Manager, Financial Operations / Manager, Internal Audit (01 077 094)', '01 077 094', 229, 3, '54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, 'Assistant Manager FO with degree or ACCA pass may progress to Rs 80,000 (mof.foc_.pdf printed p.225).'
FROM salary_bands b WHERE b.job_title_normalised = 'finance manager' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mof' AND r.printed_page = 229);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Operations Manager (CISD) (04 072 087)', '04 072 087', 656, 12, '49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 71700', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'operations manager' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 656);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Marketing Manager (MITD 31) = Digital Marketing Executive (MTPA 21) (MITD 31 / MTPA 21)', 'MITD 31', 354, 12, '52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'marketing manager' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mtpa', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mtpa.pdf', 'Marketing Manager (MITD 31) = Digital Marketing Executive (MTPA 21) (MITD 31 / MTPA 21)', 'MTPA 21', 433, 5, '52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'marketing manager' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mtpa' AND r.printed_page = 433);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Assistant Manager, Human Resources (08 070 090)', '08 070 090', 670, 10, '46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', NULL, 'Assistant Manager, Human Resources with degree in HRM may progress to Rs 80,000 (public.pdf para 39.13(i), printed p.663).'
FROM salary_bands b WHERE b.job_title_normalised = 'hr administrator' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 670);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Assistant / Senior Assistant Systems Analyst (04 052 087)', '04 052 087', 656, 12, '32615 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 71700', NULL, 'Personal progression to Rs 75,500 for certain degree-holders in post on 13 October 2021 (mitci.pdf para 38.23(a), printed p.649).'
FROM salary_bands b WHERE b.job_title_normalised = 'junior software developer' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 656);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitci', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitci.pdf', 'Senior Systems Analyst / Network and Systems Infrastructure Analyst (listed together) (04 075 094)', '04 075 094', 655, 11, '52300 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 86750', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'systems administrator' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitci' AND r.printed_page = 655);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Support Officer (08 040 072)', '08 040 072', 671, 11, '28225 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'hr coordinator' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 671);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'public', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/public.pdf', 'Management Support Officer (08 040 072)', '08 040 072', 671, 11, '28225 x 320 - 28865 x 350 - 30965 x 400 - 31765 x 425 - 33040 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'recruitment assistant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'public' AND r.printed_page = 671);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'treasury', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/treasury.pdf', 'Accounting Technician (scale contains a qualification bar, QB) (01 054 083)', '01 054 083', 246, 4, '33600 x 560 - 35840 x 725 - 37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 53400 QB 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 64200', NULL, NULL
FROM salary_bands b WHERE b.job_title_normalised = 'accounts assistant' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'treasury' AND r.printed_page = 246);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mbc', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mbc.pdf', 'Administrative Officer / Legal Officer / Logistic and Facilities Coordinator (MBC 42); Administrative Officer (MITD 28) (MBC 42 / MITD 28)', 'MBC 42', 268, 14, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Legal Officer (MBC para 40.14, p.257): Degree in Law or equivalent plus relevant years of experience in the legal field. Administrative Officer: not stated at MBC/MITD; URA 9 Administrative Officer requires a degree in Management and/or Administration plus at least 3 years (ura.pdf para 117.17, p.721).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'operations coordinator' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mbc' AND r.printed_page = 268);

INSERT INTO salary_band_references (band_id, prb_file, source_url, prb_grade, prb_code, printed_page, pdf_page, scale_text, qualification, conditional_progression)
SELECT b.band_id, 'mitd', 'https://prb.govmu.org/prb/wp-content/uploads/2026/03/mitd.pdf', 'Administrative Officer / Legal Officer / Logistic and Facilities Coordinator (MBC 42); Administrative Officer (MITD 28) (MBC 42 / MITD 28)', 'MITD 28', 354, 12, '37290 x 925 - 39140 x 970 - 46900 x 1050 - 49000 x 1100 - 54500 x 1450 - 58850 x 1750 - 62350 x 1850 - 67900 x 1900 - 75500 x 2250 - 77750', 'Legal Officer (MBC para 40.14, p.257): Degree in Law or equivalent plus relevant years of experience in the legal field. Administrative Officer: not stated at MBC/MITD; URA 9 Administrative Officer requires a degree in Management and/or Administration plus at least 3 years (ura.pdf para 117.17, p.721).', NULL
FROM salary_bands b WHERE b.job_title_normalised = 'operations coordinator' AND b.effective_from = '2026-01-01'
AND NOT EXISTS (SELECT 1 FROM salary_band_references r WHERE r.band_id = b.band_id AND r.prb_file = 'mitd' AND r.printed_page = 354);

