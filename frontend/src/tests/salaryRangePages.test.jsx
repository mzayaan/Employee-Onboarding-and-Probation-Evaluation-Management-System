// =============================================================================
// Salary auto-selection and range slider on the HR pages (mocked API, synthetic approved bands).
// TC-SALR-FE-04x | FR-04 | Objective 1
//   EmployeeDetailPage (edit): unrelated edits omit salary, deliberate title change sends title + band minimum,
//     Save waits for a loading band, failed lookup does not block unrelated edits, cancel/reopen rebuilds the draft,
//     a failed save keeps the draft, existing cents and out-of-band salaries survive.
//   AddEmployeePage: choosing a title fills the minimum; Create waits while a band loads.
// MOCKED VERIFICATION: not live database or browser evidence.
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { guidanceFor } from './fixtures/salaryBandGuidance'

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

const defer = () => { let resolve; const promise = new Promise((a) => { resolve = a }); return { promise, resolve } }
const employee = (over = {}) => ({
  profile_id: 1, user_id: 9, job_title: 'Test Clerk', salary_monthly: '20000.50', department_id: null, manager_id: null,
  phone: '5111 1111', start_date: '2026-01-10T00:00:00.000Z', probation_end_date: '2026-04-10T00:00:00.000Z',
  onboarding_status: 'IN_PROGRESS', user: { first_name: 'Ann', last_name: 'Lee', email: 'ann@co.test' }, probationPeriods: [], ...over,
})
const mountEdit = () => render(
  <MemoryRouter initialEntries={['/hr/employees/1']}>
    <Routes><Route path="/hr/employees/:id" element={<EmployeeDetailPage />} /></Routes>
  </MemoryRouter>,
)
const openEdit = async () => userEvent.click(await screen.findByRole('button', { name: /Edit Profile/ }))
const saveBtn = () => screen.getByRole('button', { name: /Save Changes/ })
const salary = () => screen.getByLabelText(/Monthly Salary/)
const retitle = async (u, text) => { const el = screen.getByLabelText(/^Job Title/); await u.clear(el); await u.type(el, text) }

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset())
  mocks.getEmployee.mockResolvedValue(employee())
  mocks.getDepartments.mockResolvedValue([]); mocks.getManagers.mockResolvedValue([])
  mocks.updateEmployeeProfile.mockResolvedValue({ success: true })
  mocks.getSalaryGuidance.mockImplementation((t) => Promise.resolve(guidanceFor(t)))
})

describe('EmployeeDetailPage (HR edit): salary auto-selection', () => {
  it('TC-SALR-FE-040: opening the form preserves the stored cents and an unrelated edit omits salary_monthly even though the band loaded', async () => {
    const u = userEvent.setup(); mountEdit(); await openEdit()
    expect(salary().value).toBe('20000.5')
    await waitFor(() => expect(screen.getByRole('slider')).toBeTruthy())
    expect(salary().value).toBe('20000.5')
    const phone = screen.getByLabelText('Phone'); await u.clear(phone); await u.type(phone, '5222 2222')
    await u.click(saveBtn())
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    const payload = mocks.updateEmployeeProfile.mock.calls[0][1]
    expect(payload.phone).toBe('5222 2222'); expect('salary_monthly' in payload).toBe(false)
  })
  it('TC-SALR-FE-041: a deliberate title change fills the new minimum; the save sends the new title and that salary, only on HR save', async () => {
    const u = userEvent.setup(); mountEdit(); await openEdit()
    await retitle(u, 'Test Wide')
    await waitFor(() => expect(salary().value).toBe('29215.5'))
    expect(mocks.updateEmployeeProfile).not.toHaveBeenCalled()                    // nothing is persisted by the lookup or the reset
    await u.click(saveBtn())
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect(mocks.updateEmployeeProfile.mock.calls[0][1]).toEqual(expect.objectContaining({ job_title: 'Test Wide', salary_monthly: 29215.5 }))
  })
  it('TC-SALR-FE-042: Save is paused while a different title\'s band is loading, so an obsolete salary cannot be saved', async () => {
    const d = defer()
    mocks.getSalaryGuidance.mockImplementation((t) => (t === 'Test Wide' ? d.promise : Promise.resolve(guidanceFor(t))))
    const u = userEvent.setup(); mountEdit(); await openEdit()
    await retitle(u, 'Test Wide')
    await waitFor(() => expect(saveBtn().disabled).toBe(true))
    await u.click(saveBtn()); expect(mocks.updateEmployeeProfile).not.toHaveBeenCalled()
    await act(async () => { d.resolve(guidanceFor('Test Wide')) })
    await waitFor(() => expect(saveBtn().disabled).toBe(false)); expect(salary().value).toBe('29215.5')
  })
  it('TC-SALR-FE-043: a failed band lookup does not block an unrelated edit that leaves title and salary unchanged', async () => {
    mocks.getSalaryGuidance.mockRejectedValue(new Error('down'))
    const u = userEvent.setup(); mountEdit(); await openEdit()
    await screen.findByTestId('salary-band-error')
    const phone = screen.getByLabelText('Phone'); await u.clear(phone); await u.type(phone, '5333 3333')
    await u.click(saveBtn())
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    const payload = mocks.updateEmployeeProfile.mock.calls[0][1]
    expect(payload.phone).toBe('5333 3333'); expect('salary_monthly' in payload).toBe(false); expect(payload.job_title).toBe('Test Clerk')
  })
  it('TC-SALR-FE-044: cancel and reopen rebuild the draft from the loaded employee (title and salary)', async () => {
    const u = userEvent.setup(); mountEdit(); await openEdit()
    await retitle(u, 'Test Wide'); await waitFor(() => expect(salary().value).toBe('29215.5'))
    await u.click(screen.getAllByRole('button', { name: /Cancel/ }).at(-1))
    await openEdit()
    expect(screen.getByLabelText(/^Job Title/).value).toBe('Test Clerk'); expect(salary().value).toBe('20000.5')
    await waitFor(() => expect(screen.getByRole('slider')).toBeTruthy()); expect(salary().value).toBe('20000.5')
  })
  it('TC-SALR-FE-045: a failed save keeps the draft (title and band-minimum salary) for correction', async () => {
    mocks.updateEmployeeProfile.mockRejectedValueOnce({ response: { data: { message: 'salary_monthly is above the band maximum.' } } })
    const u = userEvent.setup(); mountEdit(); await openEdit()
    await retitle(u, 'Test Wide'); await waitFor(() => expect(salary().value).toBe('29215.5'))
    await u.click(saveBtn()); await screen.findByText(/above the band maximum/)
    expect(screen.getByLabelText(/^Job Title/).value).toBe('Test Wide'); expect(salary().value).toBe('29215.5')
  })
  it('TC-SALR-FE-046: an existing out-of-band salary stays as recorded, is explained, and an unrelated edit still omits it', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ salary_monthly: '45000.00' }))
    const u = userEvent.setup(); mountEdit(); await openEdit()
    await screen.findByTestId('salary-legacy-note'); expect(salary().value).toBe('45000')
    const phone = screen.getByLabelText('Phone'); await u.clear(phone); await u.type(phone, '5444 4444')
    await u.click(saveBtn())
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect('salary_monthly' in mocks.updateEmployeeProfile.mock.calls[0][1]).toBe(false)
  })
  it('TC-SALR-FE-047: emptying the salary still sends an explicit clear; the band never re-fills it', async () => {
    const u = userEvent.setup(); mountEdit(); await openEdit()
    await waitFor(() => expect(screen.getByRole('slider')).toBeTruthy())
    await u.clear(salary()); await u.click(saveBtn())
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect(mocks.updateEmployeeProfile.mock.calls[0][1].salary_monthly).toBeNull()
  })
})

describe('AddEmployeePage: salary auto-selection', () => {
  const mountAdd = () => render(<MemoryRouter><AddEmployeePage /></MemoryRouter>)
  const title = () => screen.getByPlaceholderText('e.g. Software Engineer')
  const createBtn = () => screen.getByRole('button', { name: /Create Employee/ })
  it('TC-SALR-FE-048: choosing a job title fills its band minimum and a different title resets it', async () => {
    const u = userEvent.setup(); mountAdd()
    await u.type(await waitFor(() => title()), 'Test Clerk')
    await waitFor(() => expect(document.getElementById('add-salary-monthly').value).toBe('20000'))
    await u.clear(title()); await u.type(title(), 'Test Wide')
    await waitFor(() => expect(document.getElementById('add-salary-monthly').value).toBe('29215.5'))
  })
  it('TC-SALR-FE-049: Create is paused while the band for the typed title is loading', async () => {
    const d = defer(); mocks.getSalaryGuidance.mockImplementation((t) => (t === 'Test Clerk' ? d.promise : Promise.resolve(guidanceFor(t))))
    const u = userEvent.setup(); mountAdd()
    await u.type(await waitFor(() => title()), 'Test Clerk')
    await waitFor(() => expect(createBtn().disabled).toBe(true))
    await act(async () => { d.resolve(guidanceFor('Test Clerk')) })
    await waitFor(() => expect(createBtn().disabled).toBe(false))
  })
  it('TC-SALR-FE-059: REGRESSION D: a past start date asks for guidance on today (the backend rule), a future one on that date', async () => {
    const today = new Date().toISOString().slice(0, 10)
    const u = userEvent.setup(); mountAdd()
    const start = () => screen.getByText(/^Start Date/, { selector: 'label' }).parentElement.querySelector('input')
    await waitFor(() => start())
    fireEvent.change(start(), { target: { value: '2020-01-01' } })
    await u.type(title(), 'Test Clerk')
    await waitFor(() => expect(mocks.getSalaryGuidance).toHaveBeenCalledWith('Test Clerk', today))
    expect(mocks.getSalaryGuidance.mock.calls.every(([, d]) => d === today)).toBe(true)
    fireEvent.change(start(), { target: { value: '2099-01-01' } })
    await waitFor(() => expect(mocks.getSalaryGuidance).toHaveBeenCalledWith('Test Clerk', '2099-01-01'))
  })
})
