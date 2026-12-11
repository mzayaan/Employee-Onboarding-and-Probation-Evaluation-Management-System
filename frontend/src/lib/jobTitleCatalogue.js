// =============================================================================
// frontend/src/lib/jobTitleCatalogue.js
//
// ONE job-title catalogue for the HR create form (AddEmployeePage) and edit form (EmployeeDetailPage).
// Keyword -> titles map matched against the department name (first matching key wins).
// Titles added in the salary-configuration batch so every researched title that has (or may later have)
// a company band can be chosen: Financial Controller, Administrative Officer, and the twelve that were
// absent from the catalogue entirely (IT Manager, Finance Manager, Operations Manager, Marketing Manager,
// HR Administrator, Junior Software Developer, Systems Administrator, HR Coordinator, Recruitment
// Assistant, Accounts Assistant, Operations Coordinator, Digital Content Coordinator).
// The list is a convenience, not a constraint: both forms still accept a typed title, and an employee's
// stored title is never rewritten.
// =============================================================================

// Keyword → titles map. Matched against department name (case-insensitive).
// (Leadership titles such as IT Manager / HR Administrator are included from the salary-configuration batch
// so that line-manager accounts can carry a banded title; the Add form still hides manager-derived
// Manager/Administrator suggestions.)
import { blockedEntry } from './blockedJobTitles'

export const DEPT_JOB_SUGGESTIONS = {
  'finance':      ['Senior Accountant','Accountant','Junior Accountant','Financial Analyst','Accounts Officer','Payroll Officer','Treasury Officer','Internal Auditor','Finance Executive','Budget Analyst','Financial Controller','Finance Manager','Accounts Assistant'],
  'accounting':   ['Senior Accountant','Accountant','Junior Accountant','Accounts Officer','Accounts Payable Officer','Accounts Receivable Officer','Payroll Officer','Financial Controller'],
  'human resources': ['HR Officer','HR Executive','Talent Acquisition Specialist','Recruitment Officer','Learning & Development Officer','HR Business Partner','Payroll Officer','HR Administrator','HR Coordinator','Recruitment Assistant'],
  'hr ':          ['HR Officer','HR Executive','Talent Acquisition Specialist','Recruitment Officer','Learning & Development Officer','HR Business Partner','Payroll Officer','HR Administrator','HR Coordinator','Recruitment Assistant'],
  'information technology': ['Software Engineer','Senior Software Engineer','Junior Software Engineer','Network Engineer','IT Support Officer','DevOps Engineer','Business Analyst','QA Engineer','UI/UX Designer','IT Manager','Junior Software Developer','Systems Administrator'],
  ' it ':         ['Software Engineer','Senior Software Engineer','Junior Software Engineer','Network Engineer','IT Support Officer','DevOps Engineer','Business Analyst','QA Engineer','IT Manager','Junior Software Developer','Systems Administrator'],
  'technology':   ['Software Engineer','Senior Software Engineer','Junior Software Engineer','Network Engineer','IT Support Officer','DevOps Engineer','Business Analyst','QA Engineer','UI/UX Designer','IT Manager','Junior Software Developer','Systems Administrator'],
  'software':     ['Software Engineer','Senior Software Engineer','Junior Software Engineer','DevOps Engineer','QA Engineer','Business Analyst','Technical Lead','Architect'],
  'marketing':    ['Marketing Officer','Digital Marketing Specialist','Content Creator','Brand Executive','Social Media Officer','Market Research Analyst','Marketing Executive','Graphic Designer','SEO Specialist','Marketing Manager','Digital Content Coordinator'],
  'sales':        ['Sales Executive','Sales Representative','Business Development Officer','Key Account Executive','Sales Coordinator'],
  'operations':   ['Operations Officer','Operations Executive','Process Coordinator','Logistics Officer','Production Supervisor','Quality Officer','Operations Analyst','Administrative Officer','Operations Manager','Operations Coordinator'],
  'legal':        ['Legal Officer','Legal Counsel','Compliance Officer','Corporate Secretary','Paralegal','Legal Executive','Regulatory Affairs Officer'],
  'compliance':   ['Compliance Officer','Risk Officer','Regulatory Affairs Officer','Internal Auditor','AML Officer'],
  'administration':['Administrative Officer','Administrative Executive','Executive Assistant','Office Assistant','Receptionist','Data Entry Clerk','Document Controller'],
  'admin':        ['Administrative Officer','Administrative Executive','Executive Assistant','Office Assistant','Receptionist'],
  'procurement':  ['Procurement Officer','Purchasing Officer','Logistics Officer','Inventory Controller'],
  'supply':       ['Logistics Officer','Procurement Officer','Inventory Controller','Warehouse Supervisor'],
  'logistics':    ['Logistics Officer','Transport Coordinator','Warehouse Supervisor','Distribution Officer'],
  'customer':     ['Customer Service Officer','Customer Support Specialist','Client Relations Officer','Call Centre Agent','Customer Experience Executive'],
  'engineering':  ['Civil Engineer','Mechanical Engineer','Electrical Engineer','Project Engineer','Technical Officer','Site Engineer','Structural Engineer'],
  'research':     ['Research Officer','Data Analyst','Research Analyst','R&D Officer','Innovation Specialist'],
  'product':      ['Product Owner','Product Analyst','Business Analyst','UX Researcher'],
  'design':       ['UI/UX Designer','Graphic Designer','Creative Director','Motion Designer','Brand Designer'],
  'audit':        ['Chief Auditor','Internal Auditor','Senior Auditor','Audit Officer','Risk Analyst'],
  'security':     ['Security Officer','Information Security Analyst','Cybersecurity Engineer','Risk Officer'],
  'training':     ['Training Officer','Learning & Development Specialist','Corporate Trainer','Instructional Designer'],
  'project':      ['Project Coordinator','Project Analyst','PMO Officer'],
}

// Match a dept name to its job title list using keyword search
export function getDeptJobTitles(deptName) {
  if (!deptName) return []
  const lower = ` ${deptName.toLowerCase()} ` // pad to allow word-boundary matching
  for (const [key, titles] of Object.entries(DEPT_JOB_SUGGESTIONS)) {
    if (lower.includes(key)) return titles.filter((t) => !blockedEntry(t))
  }
  return []
}

/** The full catalogue: every title in any list, de-duplicated and sorted. This is the searchable fallback, so a title
 *  is never unreachable just because no real department keyword maps to it. Department lists stay as suggestions. */
export const ALL_JOB_TITLES = [...new Set(Object.values(DEPT_JOB_SUGGESTIONS).flat())].filter((t) => !blockedEntry(t)).sort((a, b) => a.localeCompare(b))

/** Titles for a department, de-duplicated, optionally with extra titles (e.g. an employee's stored title) first.
 *  Order: extras, the department's own suggestions, then the rest of the full catalogue. */
export function jobTitleOptions(deptName, extra = []) {
  // extras (an existing holder's stored title) are kept even when the title is blocked for new assignments
  return [...new Set([...extra.filter(Boolean), ...getDeptJobTitles(deptName), ...ALL_JOB_TITLES])]
}
