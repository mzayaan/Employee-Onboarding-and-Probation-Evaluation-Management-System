// =============================================================================
// Blocked job titles (final salary decisions): Creative Director and Production Supervisor.
//   Blocked for NEW assignment: creating an employee, or changing another title to a blocked one, in every entry mode
//   (department list, searchable full list, custom text, plain input). Existing holders keep the title and can save
//   unrelated edits. The server is authoritative; the forms give early feedback.
// TC-JTB-001  blocklist helper: case/space variants are still blocked; an unchanged stored title is allowed
// TC-JTB-002  neither title is offered in any list, and the stored title is still shown for its holder
// TC-JTB-003  CREATE: custom text, search-all text and the select all refuse a blocked title; nothing is sent
// TC-JTB-004  EDIT: changing to a blocked title is refused; an existing holder saves unrelated edits with the title unchanged
// TC-JTB-005  frontend and backend blocklists are identical
// MOCKED VERIFICATION (mocked API, jsdom): not live database or browser evidence.
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { guidanceFor } from './fixtures/salaryBandGuidance'
import { BLOCKED_JOB_TITLES, blockedEntry, blockedTitleMessage } from '@/lib/blockedJobTitles'
import { ALL_JOB_TITLES, getDeptJobTitles, jobTitleOptions } from '@/lib/jobTitleCatalogue'

const mocks = vi.hoisted(() => ({
  getEmployee: vi.fn(), updateEmployeeProfile: vi.fn(), getDepartments: vi.fn(), getManagers: vi.fn(), createEmployee: vi.fn(), getSalaryGuidance: vi.fn(),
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

const DEPTS = [{ department_id: 1, name: 'Finance' }, { department_id: 5, name: 'Operations' }, { department_id: 6, name: 'Design' }]
const fieldOf = (text, sel) => Array.from(document.querySelectorAll('label')).find((l) => l.textContent.trim().startsWith(text)).parentElement.querySelector(sel)
const deptSelect = () => fieldOf('Department', 'select')
const titleSelect = () => Array.from(document.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => /Select job title/.test(o.textContent)))
const mountAdd = () => render(<MemoryRouter><AddEmployeePage /></MemoryRouter>)
async function chooseDepartment(u, name) {
  await waitFor(() => expect(Array.from(deptSelect().options).some((o) => o.textContent === name)).toBe(true))
  await u.selectOptions(deptSelect(), name)
  await waitFor(() => expect(titleSelect()).toBeTruthy())
}
async function fillRequired(u) {
  await u.type(fieldOf('First Name', 'input'), 'Test'); await u.type(fieldOf('Last Name', 'input'), 'Person')
  await u.type(fieldOf('Email', 'input'), 'test.person@example.test')
  fireEvent.change(fieldOf('Start Date', 'input'), { target: { value: '2099-01-01' } })
  const hours = fieldOf('Weekly Working Hours', 'select'); await u.selectOptions(hours, hours.options[1].value)
}
const EMP = (title) => ({
  profile_id: 1, user_id: 9, job_title: title, salary_monthly: '30000.00', department_id: 1, manager_id: null,
  start_date: '2026-01-10T00:00:00.000Z', probation_end_date: '2026-04-10T00:00:00.000Z', onboarding_status: 'IN_PROGRESS',
  user: { first_name: 'Ann', last_name: 'Lee', email: 'ann@co.test' }, probationPeriods: [],
})
beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset())
  mocks.getDepartments.mockResolvedValue(DEPTS); mocks.getManagers.mockResolvedValue([])
  mocks.createEmployee.mockResolvedValue({ success: true }); mocks.updateEmployeeProfile.mockResolvedValue({ success: true })
  mocks.getSalaryGuidance.mockImplementation((t) => Promise.resolve(guidanceFor(t)))
})

describe('blocklist helper', () => {
  it('TC-JTB-001: case and spacing variants are blocked; an unchanged stored title is allowed; others are not blocked', () => {
    expect(BLOCKED_JOB_TITLES.map((b) => b.title).sort()).toEqual(['Creative Director', 'Production Supervisor'])
    for (const v of ['Creative Director', 'creative director', '  CREATIVE   Director ', 'Production  Supervisor', 'production supervisor']) expect(blockedEntry(v), v).toBeTruthy()
    expect(blockedTitleMessage('Creative Director')).toMatch(/not available/)
    expect(blockedTitleMessage('Production Supervisor')).toMatch(/temporarily unavailable/)
    expect(blockedTitleMessage('Creative Director', 'creative  director')).toBe('')        // existing holder
    expect(blockedTitleMessage('Creative Director', 'Graphic Designer')).not.toBe('')      // changing from another title
    expect(blockedTitleMessage('Creative Directors')).toBe(''); expect(blockedTitleMessage('')).toBe(''); expect(blockedTitleMessage('Graphic Designer')).toBe('')
  })
  it('TC-JTB-002: neither title is offered in any department list or the full catalogue; a holder keeps theirs as an extra', () => {
    for (const d of ['Design', 'Operations', 'Finance']) expect(getDeptJobTitles(d).filter((t) => blockedEntry(t))).toEqual([])
    expect(ALL_JOB_TITLES.filter((t) => blockedEntry(t))).toEqual([])
    expect(ALL_JOB_TITLES).toHaveLength(120)
    expect(jobTitleOptions('Design', ['Creative Director'])[0]).toBe('Creative Director')
  })
})

describe('CREATE form', () => {
  it.each(['Creative Director', 'Production Supervisor', '  creative   director '])('TC-JTB-003a: custom text %j is refused and nothing is sent', async (typed) => {
    const u = userEvent.setup(); mountAdd()
    await chooseDepartment(u, 'Finance')
    await u.selectOptions(titleSelect(), '__other__')
    await u.type(screen.getByPlaceholderText('Enter custom job title'), typed)
    await fillRequired(u)
    await waitFor(() => expect(screen.getByRole('button', { name: /Create Employee/ }).disabled).toBe(false))
    await u.click(screen.getByRole('button', { name: /Create Employee/ }))
    expect(await screen.findByText(/not available for new assignments|temporarily unavailable/)).toBeTruthy()
    expect(mocks.createEmployee).not.toHaveBeenCalled()
  }, 30000)
  it('TC-JTB-003b: the searchable full list also refuses a typed blocked title; the select does not offer it', async () => {
    const u = userEvent.setup(); mountAdd()
    await chooseDepartment(u, 'Design')
    const values = Array.from(titleSelect().options).map((o) => o.value)
    expect(values).not.toContain('Creative Director'); expect(values).toContain('Graphic Designer')
    await u.selectOptions(titleSelect(), '__all__')
    await u.type(screen.getByPlaceholderText('Search all job titles'), 'Creative Director')
    await fillRequired(u)
    await waitFor(() => expect(screen.getByRole('button', { name: /Create Employee/ }).disabled).toBe(false))
    await u.click(screen.getByRole('button', { name: /Create Employee/ }))
    expect(await screen.findByText(/not available for new assignments/)).toBeTruthy()
    expect(mocks.createEmployee).not.toHaveBeenCalled()
  }, 30000)
})

describe('EDIT form', () => {
  const openEdit = async (title) => {
    mocks.getEmployee.mockResolvedValue(EMP(title))
    render(<MemoryRouter initialEntries={['/hr/employees/1']}><Routes><Route path="/hr/employees/:id" element={<EmployeeDetailPage />} /></Routes></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: /Edit Profile/ }))
    return document.getElementById('edit-job-title')
  }
  it('TC-JTB-004a: changing another title to a blocked title is refused and nothing is saved', async () => {
    const input = await openEdit('Graphic Designer')
    fireEvent.change(input, { target: { value: 'Creative Director' } })
    // Save is paused while the salary lookup for the new title is loading; once it settles, the title check refuses the save.
    await waitFor(() => expect(screen.getByRole('button', { name: /Save Changes/ }).disabled).toBe(false))
    await userEvent.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(await screen.findByText(/not available for new assignments/)).toBeTruthy()
    expect(mocks.updateEmployeeProfile).not.toHaveBeenCalled()
  }, 30000)
  it('TC-JTB-004b: an existing holder saves an unrelated edit with the title unchanged', async () => {
    const input = await openEdit('Production Supervisor')
    expect(input.value).toBe('Production Supervisor')
    const phone = document.getElementById('edit-phone'); fireEvent.change(phone, { target: { value: '5712 3456' } })
    await userEvent.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect(mocks.updateEmployeeProfile.mock.calls[0][1].job_title).toBe('Production Supervisor')
    expect(screen.queryByText(/temporarily unavailable/)).toBeNull()
  }, 30000)
})

describe('lists stay identical', () => {
  it('TC-JTB-005: the frontend and backend blocklists name the same titles and reasons', () => {
    const be = fs.readFileSync(path.resolve(__dirname, '../../../backend/src/config/blockedJobTitles.js'), 'utf8')
    const grab = (src) => [...src.matchAll(/title:\s*'([^']+)',\s*\n?\s*reason:\s*'([^']+)'/g)].map((m) => `${m[1]}=>${m[2]}`)
    const fe = fs.readFileSync(path.resolve(__dirname, '../lib/blockedJobTitles.js'), 'utf8')
    expect(grab(be).length).toBe(2)
    expect(grab(be)).toEqual(grab(fe))
  })
})
