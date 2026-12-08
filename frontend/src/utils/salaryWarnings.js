// Plain-language text for the salary_warnings codes the API can return on a successful save.
const TEXT = {
  JOB_TITLE_UNMAPPED: 'No approved company salary band exists for this job title, so the salary was saved without a band check.',
  SALARY_ABOVE_BAND_MAXIMUM: 'The salary is above the maximum of the company band for this job title.',
}

export const describeSalaryWarnings = (codes) =>
  (Array.isArray(codes) ? codes : []).map((c) => TEXT[c] || c)
