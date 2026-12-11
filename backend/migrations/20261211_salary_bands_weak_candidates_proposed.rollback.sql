-- Rollback for 20261211_salary_bands_weak_candidates_proposed.sql.
-- Removes the 12 added bands (and, via FK cascade or the explicit delete, their references) ONLY while they are
-- still PROPOSED with no approver. An approved band is never deleted here; retire it on the admin page instead.
DELETE r FROM salary_band_references r
JOIN salary_bands b ON b.band_id = r.band_id
WHERE b.status = 'PROPOSED' AND b.approved_by IS NULL AND b.mapping_class = 'WEAK' AND b.effective_from = '2026-01-01'
  AND b.job_title IN ('Payroll Officer','QA Engineer','UI/UX Designer','Brand Executive','Key Account Executive',
                      'Operations Officer','Operations Executive','Process Coordinator','Project Coordinator','PMO Officer',
                      'Inventory Controller','Distribution Officer');
DELETE FROM salary_bands
WHERE status = 'PROPOSED' AND approved_by IS NULL AND mapping_class = 'WEAK' AND effective_from = '2026-01-01'
  AND job_title IN ('Payroll Officer','QA Engineer','UI/UX Designer','Brand Executive','Key Account Executive',
                    'Operations Officer','Operations Executive','Process Coordinator','Project Coordinator','PMO Officer',
                    'Inventory Controller','Distribution Officer');
