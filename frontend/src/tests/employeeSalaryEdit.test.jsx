// =============================================================================
// HR profile edit: job title and salary changed together.
//   - lib/salaryEdit: omitted vs changed vs cleared salary
//   - EmployeeDetailPage (HR): salary is initialised from the stored value; an unrelated edit
//     omits salary; a title change rejected for its stored salary is corrected by editing the
//     salary in the same form and both values are submitted; clearing sends null; a line manager
//     gets no salary field.
// FR-04 | Objective 1
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { salaryToInput, salaryPayload } from '@/lib/salaryEdit'

const mocks = vi.hoisted(() => ({
  role: 'HR_ADMIN',
  getEmployee: vi.fn(), updateEmployeeProfile: vi.fn(), getDepartments: vi.fn(), getManagers: vi.fn(),
  getSalaryGuidance: vi.fn(),
}))
vi.mock('@/api/salaryBandApi', () => ({ getSalaryGuidance: (...a) => mocks.getSalaryGuidance(...a) }))

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { user_id: 2, role: mocks.role } }) }))
vi.mock('@/components/shared/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('@/components/shared/SalaryGuidance', () => ({ default: ({ jobTitle }) => <div data-testid="guidance">{jobTitle}</div> }))
vi.mock('@/components/shared/PdfPreviewDialog', () => ({ default: () => null }))
vi.mock('@/components/attendance/AttendanceHeatmap', () => ({
  CalendarHeatmap: () => null, ExceptionsTable: () => null, STATUS_OPTIONS: [], STATUS_GROUPS: [],
}))
vi.mock('@/api/employeeApi', () => ({
  getEmployee: (...a) => mocks.getEmployee(...a),
  updateEmployeeProfile: (...a) => mocks.updateEmployeeProfile(...a),
  getDepartments: (...a) => mocks.getDepartments(...a),
  getManagers: (...a) => mocks.getManagers(...a),
}))
vi.mock('@/api/contractApi', () => ({ getContractByProfile: vi.fn().mockResolvedValue(null), createContract: vi.fn() }))
vi.mock('@/api/evaluationApi', () => ({ getProbationByProfile: vi.fn().mockResolvedValue([]) }))
vi.mock('@/api/attendanceApi', () => ({ addAttendanceRecord: vi.fn(), getAttendanceByPeriod: vi.fn().mockResolvedValue([]) }))
vi.mock('@/api/leaveBalanceApi', () => ({ getLeaveBalanceByProfile: vi.fn().mockResolvedValue(null) }))
vi.mock('@/api/workScheduleApi', async () => {
  const { default: catalogue } = await import('./fixtures/workScheduleCatalogue.json')
  return { getWorkSchedules: () => Promise.resolve(catalogue) }
})

import EmployeeDetailPage from '@/pages/hr/employees/EmployeeDetailPage'

const employee = (over = {}) => ({
  profile_id: 1, user_id: 9, job_title: 'Receptionist', salary_monthly: '10000.00', department_id: null, manager_id: null,
  phone: '5111 1111', start_date: '2026-01-10T00:00:00.000Z', probation_end_date: '2026-04-10T00:00:00.000Z',
  onboarding_status: 'IN_PROGRESS', user: { first_name: 'Ann', last_name: 'Lee', email: 'ann@co.test' },
  probationPeriods: [], ...over,
})

const mount = () => render(
  <MemoryRouter initialEntries={['/hr/employees/1']}>
    <Routes><Route path="/hr/employees/:id" element={<EmployeeDetailPage />} /></Routes>
  </MemoryRouter>,
)
const openEdit = async () => {
  await screen.findByText('Receptionist', { selector: 'p, span, h1, h2, div' }).catch(() => {})
  await userEvent.click(await screen.findByRole('button', { name: /Edit Profile/ }))
}

beforeEach(() => {
  mocks.role = 'HR_ADMIN'
  Object.values(mocks).forEach((m) => typeof m?.mockReset === 'function' && m.mockReset())
  mocks.getEmployee.mockResolvedValue(employee())
  mocks.getDepartments.mockResolvedValue([]); mocks.getManagers.mockResolvedValue([])
  mocks.updateEmployeeProfile.mockResolvedValue({ success: true })
  // No approved band for any title here: these tests are about the payload rules, not the slider.
  mocks.getSalaryGuidance.mockResolvedValue({
    configured_minimum: { value: 17745, effective_date: '2026-01-01' }, availability: 'NONE', minimum_conflict: null, band: null,
    enforcement: { active: false, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN' },
  })
})

describe('lib/salaryEdit', () => {
  it('TC-SAL-FE-010: stored DECIMAL strings initialise the input; null/blank give an empty input', () => {
    expect(salaryToInput('10000.00')).toBe('10000')
    expect(salaryToInput(25500)).toBe('25500')
    expect(salaryToInput(null)).toBe(''); expect(salaryToInput(undefined)).toBe(''); expect(salaryToInput('')).toBe('')
  })
  it('TC-SAL-FE-011: unchanged salary is omitted; changed is a number; emptied is null only when a salary was stored', () => {
    expect(salaryPayload('10000', '10000.00')).toEqual({})
    expect(salaryPayload('17745', '10000.00')).toEqual({ salary_monthly: 17745 })
    expect(salaryPayload('', '10000.00')).toEqual({ salary_monthly: null })
    expect(salaryPayload('  ', '10000.00')).toEqual({ salary_monthly: null })
    expect(salaryPayload('', null)).toEqual({})            // nothing stored, nothing typed: omitted, not cleared
    expect(salaryPayload('20000', null)).toEqual({ salary_monthly: 20000 })
    expect(salaryPayload('abc', '10000')).toEqual({ salary_monthly: 'abc' }) // server rejects with its own message
  })
  it('TC-SAL-FE-011b: REGRESSION cents are compared exactly: "20000.5" equals stored "20000.50"; a one-cent change is a change', () => {
    expect(salaryToInput('20000.50')).toBe('20000.5')
    expect(salaryPayload('20000.5', '20000.50')).toEqual({})
    expect(salaryPayload('20000.50', '20000.50')).toEqual({})
    expect(salaryPayload('20000.51', '20000.50')).toEqual({ salary_monthly: 20000.51 })
    expect(salaryPayload('0.1', '0.10')).toEqual({})
    expect(salaryPayload('1234567.89', '1234567.89')).toEqual({})
  })
})

describe('EmployeeDetailPage salary editing (HR)', () => {
  it('TC-SAL-FE-012: the salary input is initialised from the stored value', async () => {
    mount(); await openEdit()
    expect((await screen.findByLabelText(/Monthly Salary/)).value).toBe('10000')
  })

  it('TC-SAL-FE-013: an unrelated edit to an unchanged legacy record omits salary_monthly entirely', async () => {
    mount(); await openEdit()
    const phone = await screen.findByLabelText('Phone'); await userEvent.clear(phone); await userEvent.type(phone, '5222 2222')
    await userEvent.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    const [id, payload] = mocks.updateEmployeeProfile.mock.calls[0]
    expect(id).toBe('1')
    expect(payload.phone).toBe('5222 2222')
    expect('salary_monthly' in payload).toBe(false)
  })

  it('TC-SAL-FE-014: REGRESSION title change needs a salary correction: first submit is rejected, then both values are submitted together', async () => {
    mocks.updateEmployeeProfile
      .mockRejectedValueOnce({ response: { data: { code: 'SALARY_BELOW_CONFIGURED_MINIMUM',
        message: 'salary_monthly of 10000 MUR is below the configured minimum of 17745 MUR (effective 2026-01-01).' } } })
      .mockResolvedValueOnce({ success: true, salary_warnings: ['JOB_TITLE_UNMAPPED'] })
    const u = userEvent.setup()
    mount(); await openEdit()

    const title = await screen.findByLabelText(/^Job Title/)
    await u.clear(title); await u.type(title, 'Unmapped Job')
    // Save waits for the new title's band lookup (nothing is submitted against a possibly obsolete salary)
    await waitFor(() => expect(screen.getByRole('button', { name: /Save Changes/ }).disabled).toBe(false))
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))

    // 1st submit: only the title changed, the stored salary is not re-sent, the server rejects it
    await screen.findByText(/below the configured minimum of 17745 MUR/)
    expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1)
    expect(mocks.updateEmployeeProfile.mock.calls[0][1]).toEqual(expect.objectContaining({ job_title: 'Unmapped Job' }))
    expect('salary_monthly' in mocks.updateEmployeeProfile.mock.calls[0][1]).toBe(false)
    // the form is still open with the HR user's edits intact
    expect(screen.getByLabelText(/^Job Title/).value).toBe('Unmapped Job')
    expect(screen.getByLabelText(/Monthly Salary/).value).toBe('10000')

    // correct the salary in the same form and resubmit
    const salary = screen.getByLabelText(/Monthly Salary/)
    await u.clear(salary); await u.type(salary, '20000')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))

    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(2))
    expect(mocks.updateEmployeeProfile.mock.calls[1][1]).toEqual(expect.objectContaining({ job_title: 'Unmapped Job', salary_monthly: 20000 }))
    await screen.findByText(/Profile updated successfully/)
    expect(screen.getByText(/without a band check/)).toBeTruthy()
  })

  it('TC-SAL-FE-015: emptying the salary sends an explicit null (clear)', async () => {
    mount(); await openEdit()
    await userEvent.clear(await screen.findByLabelText(/Monthly Salary/))
    await userEvent.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalled())
    expect(mocks.updateEmployeeProfile.mock.calls[0][1].salary_monthly).toBeNull()
  })

  it('TC-SAL-FE-016: a record with no stored salary starts blank and a blank save omits the key', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ salary_monthly: null }))
    mount(); await openEdit()
    expect((await screen.findByLabelText(/Monthly Salary/)).value).toBe('')
    await userEvent.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalled())
    expect('salary_monthly' in mocks.updateEmployeeProfile.mock.calls[0][1]).toBe(false)
  })

  // ── Recreated from reviewer evidence (finding 2): the independent review's own test patch was not
  //    available, so these are equivalent tests written from the reviewer's reproduction steps.
  //    They do not bypass native form validation (no noValidate, no fireEvent.submit).
  it('TC-SAL-FE-018: REGRESSION stored cents salary "20000.50" keeps the form valid, so a phone-only edit saves and omits salary_monthly', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ salary_monthly: '20000.50' }))
    const u = userEvent.setup()
    mount(); await openEdit()
    const salary = await screen.findByLabelText(/Monthly Salary/)
    expect(Number(salary.value)).toBe(20000.5)
    expect(salary.validity.stepMismatch).toBe(false)
    expect(salary.checkValidity()).toBe(true)

    const phone = await screen.findByLabelText('Phone'); await u.clear(phone); await u.type(phone, '5333 3333')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    const payload = mocks.updateEmployeeProfile.mock.calls[0][1]
    expect(payload.phone).toBe('5333 3333')
    expect('salary_monthly' in payload).toBe(false)
  })

  it('TC-SAL-FE-019: a salary edited to a new cents value is accepted natively and submitted as a number', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ salary_monthly: '20000.50' }))
    const u = userEvent.setup()
    mount(); await openEdit()
    const salary = await screen.findByLabelText(/Monthly Salary/)
    await u.clear(salary); await u.type(salary, '20000.55')
    expect(salary.validity.stepMismatch).toBe(false)
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect(mocks.updateEmployeeProfile.mock.calls[0][1].salary_monthly).toBe(20000.55)
  })

  it('TC-SAL-FE-020: more than two decimals (beyond DECIMAL(10,2)) is still refused by native validation and nothing is sent', async () => {
    const u = userEvent.setup()
    mount(); await openEdit()
    const salary = await screen.findByLabelText(/Monthly Salary/)
    await u.clear(salary); await u.type(salary, '20000.555')
    expect(salary.validity.stepMismatch).toBe(true)
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(mocks.updateEmployeeProfile).not.toHaveBeenCalled()
  })

  it('TC-SAL-FE-017: a line manager sees no salary at all (no field, no value, no edit button)', async () => {
    mocks.role = 'LINE_MANAGER'
    mount()
    await screen.findByText(/Ann/)
    expect(screen.queryByLabelText(/Monthly Salary/)).toBeNull()
    expect(screen.queryByText(/Monthly Salary \(MUR\)/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Edit Profile/ })).toBeNull()
  })
})
