// Job-title catalogue shared by the HR create and edit forms (salary configuration batch).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEPT_JOB_SUGGESTIONS, getDeptJobTitles, jobTitleOptions } from '@/lib/jobTitleCatalogue'

const DEPARTMENTS = ['Finance', 'Human Resources', 'Information Technology', 'Marketing', 'Operations']
const TWELVE_ABSENT = ['IT Manager', 'Finance Manager', 'Operations Manager', 'Marketing Manager', 'HR Administrator',
  'Junior Software Developer', 'Systems Administrator', 'HR Coordinator', 'Recruitment Assistant', 'Accounts Assistant',
  'Operations Coordinator', 'Digital Content Coordinator']
const reachable = new Set(DEPARTMENTS.flatMap((d) => getDeptJobTitles(d)))
const src = (p) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('job-title catalogue', () => {
  it('TC-JT-001 every one of the twelve titles that were absent is now selectable for a real department', () => {
    TWELVE_ABSENT.forEach((t) => expect(reachable.has(t)).toBe(true))
  })
  it('TC-JT-002 Financial Controller and Administrative Officer are selectable (they existed only under unreachable keys)', () => {
    expect(getDeptJobTitles('Finance')).toContain('Financial Controller')
    expect(getDeptJobTitles('Operations')).toContain('Administrative Officer')
  })
  it('TC-JT-003 no list contains a duplicate title', () => {
    Object.entries(DEPT_JOB_SUGGESTIONS).forEach(([k, v]) => expect([k, v.length]).toEqual([k, new Set(v).size]))
  })
  it('TC-JT-004 titles that were already offered are still offered (nothing removed)', () => {
    expect(getDeptJobTitles('Information Technology')).toEqual(expect.arrayContaining(['Junior Software Engineer', 'QA Engineer', 'UI/UX Designer']))
    expect(getDeptJobTitles('Finance')).toEqual(expect.arrayContaining(['Senior Accountant', 'Accountant', 'Payroll Officer']))
  })
  it('TC-JT-005 a stored title outside the catalogue can be kept first without duplicating a catalogue title', () => {
    const o = jobTitleOptions('Finance', ['Receptionist', 'Accountant'])
    expect(o[0]).toBe('Receptionist')
    expect(o.filter((t) => t === 'Accountant')).toHaveLength(1)
  })
  it('TC-JT-006 the create and edit forms read the same module and neither keeps its own copy', () => {
    const add = src('pages/hr/employees/AddEmployeePage.jsx')
    const edit = src('pages/hr/employees/EmployeeDetailPage.jsx')
    expect(add).toMatch(/from '@\/lib\/jobTitleCatalogue'/)
    expect(edit).toMatch(/from '@\/lib\/jobTitleCatalogue'/)
    expect(add).not.toMatch(/DEPT_JOB_SUGGESTIONS\s*=/)
    expect(edit).not.toMatch(/DEPT_JOB_SUGGESTIONS\s*=/)
    expect(edit).toMatch(/list="edit-job-title-options"/)
  })
})
