// =============================================================================
// HR profile edit: employment type / work schedule type / work location choices must match the
// model ENUMs and the Add Employee form; saved values reopen correctly; legacy stored values stay
// visible and are not silently changed; an API rejection is shown. FR-04, FR-12 | Objective 1
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import catalogue from './fixtures/workScheduleCatalogue.json'

const mocks = vi.hoisted(() => ({
  schedules: vi.fn(), getEmployee: vi.fn(), updateEmployeeProfile: vi.fn(), getDepartments: vi.fn(), getManagers: vi.fn(),
}))

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { user_id: 2, role: 'HR_ADMIN' } }) }))
vi.mock('@/components/shared/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('@/components/shared/SalaryGuidance', () => ({ default: () => null }))
vi.mock('@/components/shared/PdfPreviewDialog', () => ({ default: () => null }))
vi.mock('@/components/attendance/AttendanceHeatmap', () => ({ CalendarHeatmap: () => null, ExceptionsTable: () => null, STATUS_OPTIONS: [], STATUS_GROUPS: [] }))
vi.mock('@/api/workScheduleApi', () => ({ getWorkSchedules: (...a) => mocks.schedules(...a) }))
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

import EmployeeDetailPage from '@/pages/hr/employees/EmployeeDetailPage'

const employee = (over = {}) => ({
  profile_id: 1, user_id: 9, job_title: 'Receptionist', salary_monthly: '20000.00', weekly_working_hours: '40.0', department_id: null, manager_id: null,
  phone: '5111 1111', start_date: '2026-01-10T00:00:00.000Z', probation_end_date: '2026-04-10T00:00:00.000Z',
  onboarding_status: 'IN_PROGRESS', user: { first_name: 'Ann', last_name: 'Lee', email: 'ann@co.test' }, probationPeriods: [],
  employment_type: 'Permanent', work_schedule_type: 'Full-Time', work_location: 'Head Office', ...over,
})
const mount = () => render(
  <MemoryRouter initialEntries={['/hr/employees/1']}>
    <Routes><Route path="/hr/employees/:id" element={<EmployeeDetailPage />} /></Routes>
  </MemoryRouter>,
)
const openEdit = async (u) => u.click(await screen.findByRole('button', { name: /Edit Profile/ }))
const optionValues = (select) => within(select).getAllByRole('option').map((o) => o.value).filter(Boolean)

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset())
  mocks.schedules.mockResolvedValue(catalogue)
  mocks.getEmployee.mockResolvedValue(employee())
  mocks.getDepartments.mockResolvedValue([]); mocks.getManagers.mockResolvedValue([])
  mocks.updateEmployeeProfile.mockResolvedValue({ success: true })
})

describe('HR edit form classification choices', () => {
  it('TC-EC-F01: choices equal the model values, and the stored value is selected', async () => {
    const u = userEvent.setup(); mount(); await openEdit(u)
    const type = await screen.findByLabelText('Employment Type')
    const sched = screen.getByLabelText('Work Schedule')
    expect(optionValues(type)).toEqual(['Permanent', 'Fixed-Term / Contract', 'Temporary / Agency', 'Casual', 'Independent Contractor / Consultant'])
    expect(optionValues(sched)).toEqual(['Full-Time', 'Part-Time'])
    expect(type.value).toBe('Permanent')
    expect(sched.value).toBe('Full-Time')
  })
  it('TC-EC-F02: a changed type, schedule and location are sent exactly', async () => {
    const u = userEvent.setup(); mount(); await openEdit(u)
    await u.selectOptions(await screen.findByLabelText('Employment Type'), 'Fixed-Term / Contract')
    await u.selectOptions(screen.getByLabelText('Work Schedule'), 'Part-Time')
    const loc = screen.getByLabelText('Work Location'); await u.clear(loc); await u.type(loc, 'Branch, Curepipe')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect(mocks.updateEmployeeProfile.mock.calls[0][1]).toMatchObject({ employment_type: 'Fixed-Term / Contract', work_schedule_type: 'Part-Time', work_location: 'Branch, Curepipe' })
  })
  it('TC-EC-F03: save, refresh and reopen show the saved values', async () => {
    const u = userEvent.setup(); mount(); await openEdit(u)
    await u.selectOptions(await screen.findByLabelText('Employment Type'), 'Casual')
    mocks.getEmployee.mockResolvedValue(employee({ employment_type: 'Casual' }))
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('button', { name: /Save Changes/ })).toBeNull())
    await openEdit(u)
    expect((await screen.findByLabelText('Employment Type')).value).toBe('Casual')
  })
  it('TC-EC-F04: a legacy stored value (FULL_TIME) stays visible and selected, and is not auto-changed', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ employment_type: 'FULL_TIME', work_schedule_type: 'STANDARD' }))
    const u = userEvent.setup(); mount(); await openEdit(u)
    const type = await screen.findByLabelText('Employment Type')
    expect(type.value).toBe('FULL_TIME')
    expect(screen.getByLabelText('Work Schedule').value).toBe('STANDARD')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalled())
    // Omission semantics (correction pass): an unchanged legacy value is not re-sent, so it cannot overwrite a concurrent change.
    const sent = mocks.updateEmployeeProfile.mock.calls[0][1]
    expect('employment_type' in sent).toBe(false)
    expect('work_schedule_type' in sent).toBe(false)
  })
  describe('concurrent HR edits: omit / change / clear', () => {
    const phoneOnly = async (u) => {
      const f = await screen.findByLabelText('Phone'); await u.clear(f); await u.type(f, '5222 2222')
      await u.click(screen.getByRole('button', { name: /Save Changes/ }))
      await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
      return mocks.updateEmployeeProfile.mock.calls[0][1]
    }
    it.each([['employment_type'], ['work_schedule_type'], ['work_location']])('TC-EC-F06: REGRESSION an unrelated Phone edit does not send %s', async (key) => {
      const u = userEvent.setup(); mount(); await openEdit(u)
      const sent = await phoneOnly(u)
      expect(sent.phone).toBe('5222 2222')
      expect(key in sent).toBe(false)
    })
    it('TC-EC-F07: a deliberate change is sent; a trim-only location difference is not', async () => {
      const u = userEvent.setup(); mount(); await openEdit(u)
      await u.selectOptions(await screen.findByLabelText('Work Schedule'), 'Part-Time')
      const loc = screen.getByLabelText('Work Location'); await u.clear(loc); await u.type(loc, ' Head Office ')
      await u.click(screen.getByRole('button', { name: /Save Changes/ }))
      await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalled())
      const sent = mocks.updateEmployeeProfile.mock.calls[0][1]
      expect(sent.work_schedule_type).toBe('Part-Time')
      expect('work_location' in sent).toBe(false)
    })
    it('TC-EC-F08: an explicit clear sends null, and only when a value was stored', async () => {
      const u = userEvent.setup(); mount(); await openEdit(u)
      await u.selectOptions(await screen.findByLabelText('Employment Type'), '')
      const loc = screen.getByLabelText('Work Location'); await u.clear(loc)
      await u.click(screen.getByRole('button', { name: /Save Changes/ }))
      await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalled())
      const sent = mocks.updateEmployeeProfile.mock.calls[0][1]
      expect(sent.employment_type).toBeNull()
      expect(sent.work_location).toBeNull()
    })
    it('TC-EC-F09: nothing stored and left blank sends nothing', async () => {
      mocks.getEmployee.mockResolvedValue(employee({ employment_type: null, work_schedule_type: null, work_location: null }))
      const u = userEvent.setup(); mount(); await openEdit(u)
      const sent = await phoneOnly(u)
      expect(['employment_type', 'work_schedule_type', 'work_location'].some((k) => k in sent)).toBe(false)
    })
  })
  it('TC-EC-F05: an API rejection is shown and the form stays open', async () => {
    mocks.updateEmployeeProfile.mockRejectedValue({ response: { data: { message: 'The signed contract is fixed-term, so employment type must remain "Fixed-Term / Contract".' } } })
    const u = userEvent.setup(); mount(); await openEdit(u)
    await u.selectOptions(await screen.findByLabelText('Employment Type'), 'Casual')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(await screen.findByText(/signed contract is fixed-term/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Save Changes/ })).toBeTruthy()
  })
})
