// =============================================================================
// Job-title controls on the HR create and edit forms (correction pass after the salary configuration batch).
// TC-JT-010  all researched titles except the two blocked ones (120 of 122) can be chosen through the real create and edit controls
// TC-JT-011  "Other" custom entry keeps the whole typed title (type, edit, clear); guidance uses the actual title
// TC-JT-012  "Other" with no text is rejected; no UI placeholder is ever submitted as a job title
// TC-JT-013  a title found through the searchable full list is submitted as the employee's title
// MOCKED VERIFICATION (mocked API, jsdom): not live database or browser evidence.
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { guidanceFor } from './fixtures/salaryBandGuidance'
import { DEPT_JOB_SUGGESTIONS } from '@/lib/jobTitleCatalogue'

const mocks = vi.hoisted(() => ({
  getEmployee: vi.fn(), updateEmployeeProfile: vi.fn(), getDepartments: vi.fn(), getManagers: vi.fn(), createEmployee: vi.fn(),
  getSalaryGuidance: vi.fn(),
}))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { user_id: 2, role: 'HR_ADMIN' }, refreshProfile: vi.fn() }) }))
vi.mock('@/components/shared/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('@/components/shared/PdfPreviewDialog', () => ({ default: () => null }))
vi.mock('@/components/shared/AvatarUpload', () => ({ default: () => null }))
vi.mock('@/components/attendance/AttendanceHeatmap', () => ({ CalendarHeatmap: () => null, ExceptionsTable: () => null, STATUS_OPTIONS: [], STATUS_GROUPS: [] }))
vi.mock('@/api/salaryBandApi', () => ({ getSalaryGuidance: (...a) => mocks.getSalaryGuidance(...a) }))
vi.mock('@/api/employeeApi', () => ({
  getEmployee: (...a) => mocks.getEmployee(...a), updateEmployeeProfile: (...a) => mocks.updateEmployeeProfile(...a),
  getDepartments: (...a) => mocks.getDepartments(...a), getManagers: (...a) => mocks.getManagers(...a), createEmployee: (...a) => mocks.createEmployee(...a),
}))
vi.mock('@/api/systemConfigApi', () => ({ getCurrentConfig: vi.fn().mockResolvedValue({ min_salary_mur: 17745 }) }))
vi.mock('@/api/contractApi', () => ({ getContractByProfile: vi.fn().mockResolvedValue(null), createContract: vi.fn() }))
vi.mock('@/api/evaluationApi', () => ({ getProbationByProfile: vi.fn().mockResolvedValue([]) }))
vi.mock('@/api/attendanceApi', () => ({ addAttendanceRecord: vi.fn(), getAttendanceByPeriod: vi.fn().mockResolvedValue([]) }))
vi.mock('@/api/leaveBalanceApi', () => ({ getLeaveBalanceByProfile: vi.fn().mockResolvedValue(null) }))
vi.mock('@/api/workScheduleApi', async () => {
  const { default: catalogue } = await import('./fixtures/workScheduleCatalogue.json')
  return { getWorkSchedules: () => Promise.resolve(catalogue) }
})

import EmployeeDetailPage from '@/pages/hr/employees/EmployeeDetailPage'
import AddEmployeePage from '@/pages/hr/employees/AddEmployeePage'

const DEPTS = [
  { department_id: 1, name: 'Finance' }, { department_id: 2, name: 'Human Resources' }, { department_id: 3, name: 'Information Technology' },
  { department_id: 4, name: 'Marketing' }, { department_id: 5, name: 'Operations' },
]
const ALL_TITLES = new Set(Object.values(DEPT_JOB_SUGGESTIONS).flat())
// Creative Director and Production Supervisor are blocked for new assignments (final salary decisions), so they are
// deliberately NOT selectable. The other 120 researched titles must stay reachable. (Requirement change, not a regression.)
const BLOCKED = new Set(['Creative Director', 'Production Supervisor'])
const fieldOf = (text, sel) => Array.from(document.querySelectorAll('label')).find((l) => l.textContent.trim().startsWith(text)).parentElement.querySelector(sel)
const deptSelect = () => fieldOf('Department', 'select')
const titleSelect = () => Array.from(document.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => /Select job title/.test(o.textContent)))
const optionTexts = (el) => Array.from(el.options).map((o) => o.value)
const datalistValues = (id) => Array.from(document.getElementById(id)?.querySelectorAll('option') || []).map((o) => o.value)
const customInput = () => screen.getByPlaceholderText('Enter custom job title')
const mountAdd = () => render(<MemoryRouter><AddEmployeePage /></MemoryRouter>)

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset())
  mocks.getDepartments.mockResolvedValue(DEPTS); mocks.getManagers.mockResolvedValue([])
  mocks.createEmployee.mockResolvedValue({ success: true })
  mocks.updateEmployeeProfile.mockResolvedValue({ success: true })
  mocks.getSalaryGuidance.mockImplementation((t) => Promise.resolve(guidanceFor(t)))
})

async function chooseDepartment(u, name) {
  await waitFor(() => expect(Array.from(deptSelect().options).some((o) => o.textContent === name)).toBe(true))
  await u.selectOptions(deptSelect(), name)
  await waitFor(() => expect(titleSelect()).toBeTruthy())
}

describe('job-title controls: full catalogue through the real controls', () => {
  it('TC-JT-010a: on the CREATE form, every department reaches all 120 selectable titles (department suggestions plus a searchable full list)', async () => {
    expect(ALL_TITLES.size).toBe(122)
    const u = userEvent.setup(); mountAdd()
    for (const d of DEPTS) {
      await chooseDepartment(u, d.name)
      const suggested = optionTexts(titleSelect())
      const allOption = suggested.find((v) => v === '__all__')
      expect(allOption, `${d.name}: no search-all option`).toBe('__all__')
      await u.selectOptions(titleSelect(), '__all__')
      const search = screen.getByPlaceholderText('Search all job titles')
      const listId = search.getAttribute('list'); expect(listId).toBeTruthy()
      const reachable = new Set([...suggested.filter((v) => v && !v.startsWith('__')), ...datalistValues(listId)])
      const missing = [...ALL_TITLES].filter((t) => !BLOCKED.has(t) && !reachable.has(t))
      expect(missing, `${d.name}: unreachable titles`).toEqual([])
      expect([...BLOCKED].filter((t) => reachable.has(t)), `${d.name}: blocked titles offered`).toEqual([])
    }
  }, 60000)
  it('TC-JT-010b: on the EDIT form the title list offers all 120 selectable titles, the department\'s own suggestions first', async () => {
    mocks.getEmployee.mockResolvedValue({
      profile_id: 1, user_id: 9, job_title: 'Receptionist', salary_monthly: '20000.00', department_id: 1, manager_id: null,
      start_date: '2026-01-10T00:00:00.000Z', probation_end_date: '2026-04-10T00:00:00.000Z', onboarding_status: 'IN_PROGRESS',
      user: { first_name: 'Ann', last_name: 'Lee', email: 'ann@co.test' }, probationPeriods: [],
    })
    render(<MemoryRouter initialEntries={['/hr/employees/1']}><Routes><Route path="/hr/employees/:id" element={<EmployeeDetailPage />} /></Routes></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: /Edit Profile/ }))
    await waitFor(() => expect(datalistValues('edit-job-title-options').length).toBeGreaterThan(0))
    const vals = datalistValues('edit-job-title-options')
    expect([...ALL_TITLES].filter((t) => !BLOCKED.has(t) && !vals.includes(t))).toEqual([])
    expect([...BLOCKED].filter((t) => vals.includes(t))).toEqual([])   // not offered for a new assignment
    expect(new Set(vals).size).toBe(vals.length)                      // no duplicates
    expect(vals.slice(0, 3)).toEqual(DEPT_JOB_SUGGESTIONS.finance.slice(0, 3))   // the department's own suggestions come first
    expect(vals).toContain('Receptionist')                                       // the stored title is still selectable
  })
})

describe('job-title controls: custom entry', () => {
  it('TC-JT-011: Finance > Other > "Receptionist" keeps the whole title; HR can edit and clear it; guidance uses the actual title', async () => {
    const u = userEvent.setup(); mountAdd()
    await chooseDepartment(u, 'Finance')
    await u.selectOptions(titleSelect(), '__other__')
    await u.type(customInput(), 'Receptionist')
    expect(customInput().value).toBe('Receptionist')                  // the input did not disappear after the first character
    await u.type(customInput(), '{Backspace}{Backspace}')
    expect(customInput().value).toBe('Receptioni')
    await u.clear(customInput())
    expect(customInput().value).toBe('')
    expect(customInput()).toBeTruthy()                                // still in custom mode after clearing
    await u.type(customInput(), 'Receptionist')
    await waitFor(() => expect(mocks.getSalaryGuidance.mock.calls.some(([t]) => t === 'Receptionist')).toBe(true))
    expect(mocks.getSalaryGuidance.mock.calls.every(([t]) => t !== '__other__')).toBe(true)
  })
})

describe('job-title controls: placeholder validation', () => {
  async function fillRequiredExceptTitle(u) {
    await u.type(fieldOf('First Name', 'input'), 'Test')
    await u.type(fieldOf('Last Name', 'input'), 'Person')
    await u.type(fieldOf('Email', 'input'), 'test.person@example.test')
    fireEvent.change(fieldOf('Start Date', 'input'), { target: { value: '2099-01-01' } })
    const hours = fieldOf('Weekly Working Hours', 'select')
    await u.selectOptions(hours, hours.options[1].value)
  }
  it('TC-JT-012a: "Other" with no text is rejected and nothing is sent', async () => {
    const u = userEvent.setup(); mountAdd()
    await chooseDepartment(u, 'Finance')
    await u.selectOptions(titleSelect(), '__other__')
    await fillRequiredExceptTitle(u)
    await u.click(screen.getByRole('button', { name: /Create Employee/ }))
    expect(await screen.findByText(/job title is required/i)).toBeTruthy()
    expect(mocks.createEmployee).not.toHaveBeenCalled()
  })
  it('TC-JT-012b: whitespace-only custom text is rejected; no call ever carries the placeholder as a job title', async () => {
    const u = userEvent.setup(); mountAdd()
    await chooseDepartment(u, 'Finance')
    await u.selectOptions(titleSelect(), '__other__')
    await u.type(customInput(), '   ')
    await fillRequiredExceptTitle(u)
    await u.click(screen.getByRole('button', { name: /Create Employee/ }))
    expect(await screen.findByText(/job title is required/i)).toBeTruthy()
    expect(mocks.createEmployee).not.toHaveBeenCalled()
    mocks.createEmployee.mock.calls.forEach(([p]) => expect(String(p.job_title)).not.toMatch(/^__/))
  })
})

describe('job-title controls: searchable full list', () => {
  it('TC-JT-013: a title that is not a Finance suggestion, found through the full list, is submitted as the job title', async () => {
    const u = userEvent.setup(); mountAdd()
    await chooseDepartment(u, 'Finance')
    expect(optionTexts(titleSelect())).not.toContain('Civil Engineer')
    await u.selectOptions(titleSelect(), '__all__')
    await u.type(screen.getByPlaceholderText('Search all job titles'), 'Civil Engineer')
    await u.type(fieldOf('First Name', 'input'), 'Test')
    await u.type(fieldOf('Last Name', 'input'), 'Person')
    await u.type(fieldOf('Email', 'input'), 'test.person@example.test')
    fireEvent.change(fieldOf('Start Date', 'input'), { target: { value: '2099-01-01' } })
    const hours = fieldOf('Weekly Working Hours', 'select'); await u.selectOptions(hours, hours.options[1].value)
    await waitFor(() => expect(mocks.getSalaryGuidance).toHaveBeenCalledWith('Civil Engineer', expect.any(String)))
    await waitFor(() => expect(screen.getByRole('button', { name: /Create Employee/ }).disabled).toBe(false))   // salary lookup settled
    await u.click(screen.getByRole('button', { name: /Create Employee/ }))
    await waitFor(() => expect(mocks.createEmployee).toHaveBeenCalledTimes(1))
    expect(mocks.createEmployee.mock.calls[0][0].job_title).toBe('Civil Engineer')
    expect('_customJobTitle' in mocks.createEmployee.mock.calls[0][0]).toBe(false)
  })
})
