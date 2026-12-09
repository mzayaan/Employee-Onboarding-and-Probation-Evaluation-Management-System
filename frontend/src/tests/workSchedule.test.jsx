// =============================================================================
// Working schedules (frontend): one catalogue, shown identically wherever it appears.
//   * lib/workSchedule helpers and the three honest states (ok / missing / unsupported)
//   * WorkSchedule component incl. catalogue-unavailable state
//   * HR create form: options come from the catalogue; choosing one shows its schedule
//   * HR detail: view shows the schedule; edit saves a changed option, keeps a legacy value
//   * Employee My Profile and dashboard: start and finish visible; fallbacks are honest
//   * the same hours give the same text on every screen
// The catalogue fixture is generated from the backend policy (config/workSchedulePolicy).
// FR-04, FR-12 | Objective 1
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import catalogue from './fixtures/workScheduleCatalogue.json'
import { resolveSchedule, formatDays, formatBreaks, hoursOptions, hoursToNumber } from '@/lib/workSchedule'

const mocks = vi.hoisted(() => ({
  role: 'HR_ADMIN',
  schedules: vi.fn(),
  getEmployee: vi.fn(), updateEmployeeProfile: vi.fn(), getDepartments: vi.fn(), getManagers: vi.fn(), createEmployee: vi.fn(),
  getMyEmployeeProfile: vi.fn(),
}))

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { user_id: 2, role: mocks.role, first_name: 'Ann' }, refreshProfile: vi.fn() }),
}))
vi.mock('@/components/shared/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('@/components/shared/SalaryGuidance', () => ({ default: () => null }))
vi.mock('@/components/shared/PdfPreviewDialog', () => ({ default: () => null }))
vi.mock('@/components/shared/AvatarUpload', () => ({ default: () => null }))
vi.mock('@/components/attendance/AttendanceHeatmap', () => ({ CalendarHeatmap: () => null, ExceptionsTable: () => null, STATUS_OPTIONS: [], STATUS_GROUPS: [] }))
vi.mock('@/api/workScheduleApi', () => ({ getWorkSchedules: (...a) => mocks.schedules(...a) }))
vi.mock('@/api/employeeApi', () => ({
  getEmployee: (...a) => mocks.getEmployee(...a),
  updateEmployeeProfile: (...a) => mocks.updateEmployeeProfile(...a),
  getDepartments: (...a) => mocks.getDepartments(...a),
  getManagers: (...a) => mocks.getManagers(...a),
  createEmployee: (...a) => mocks.createEmployee(...a),
  getMyEmployeeProfile: (...a) => mocks.getMyEmployeeProfile(...a),
  updateMyProfile: vi.fn(), uploadMyAvatar: vi.fn(),
}))
vi.mock('@/api/systemConfigApi', () => ({ getCurrentConfig: vi.fn().mockResolvedValue({ min_salary_mur: 17745 }) }))
vi.mock('@/api/contractApi', () => ({ getContractByProfile: vi.fn().mockResolvedValue(null), createContract: vi.fn() }))
vi.mock('@/api/evaluationApi', () => ({ getProbationByProfile: vi.fn().mockResolvedValue([]), getMyProbation: vi.fn().mockResolvedValue(null) }))
vi.mock('@/api/attendanceApi', () => ({ addAttendanceRecord: vi.fn(), getAttendanceByPeriod: vi.fn().mockResolvedValue([]) }))
vi.mock('@/api/leaveBalanceApi', () => ({ getLeaveBalanceByProfile: vi.fn().mockResolvedValue(null), getMyLeaveBalance: vi.fn().mockResolvedValue(null) }))
vi.mock('@/api/dashboardApi', () => ({ getMyProgress: vi.fn().mockResolvedValue({}) }))
vi.mock('@/api/documentApi', () => ({ getMyDocuments: vi.fn().mockResolvedValue([]) }))
vi.mock('@/api/taskApi', () => ({ getMyTasks: vi.fn().mockResolvedValue([]) }))

import WorkSchedule from '@/components/shared/WorkSchedule'
import EmployeeDetailPage from '@/pages/hr/employees/EmployeeDetailPage'
import AddEmployeePage from '@/pages/hr/employees/AddEmployeePage'
import MyProfilePage from '@/pages/employee/profile/MyProfilePage'
import EmployeeDashboard from '@/pages/employee/EmployeeDashboard'

const employee = (over = {}) => ({
  profile_id: 1, user_id: 9, job_title: 'Receptionist', salary_monthly: '20000.00', weekly_working_hours: '40.0', department_id: null, manager_id: null,
  phone: '5111 1111', start_date: '2026-01-10T00:00:00.000Z', probation_end_date: '2026-04-10T00:00:00.000Z',
  onboarding_status: 'IN_PROGRESS', user: { first_name: 'Ann', last_name: 'Lee', email: 'ann@co.test' }, probationPeriods: [], ...over,
})
const FORTY = '08:30'

beforeEach(() => {
  mocks.role = 'HR_ADMIN'
  Object.values(mocks).forEach((m) => typeof m?.mockReset === 'function' && m.mockReset())
  mocks.schedules.mockResolvedValue(catalogue)
  mocks.getEmployee.mockResolvedValue(employee())
  mocks.getDepartments.mockResolvedValue([]); mocks.getManagers.mockResolvedValue([])
  mocks.updateEmployeeProfile.mockResolvedValue({ success: true })
  mocks.getMyEmployeeProfile.mockResolvedValue({ success: true, user: { first_name: 'Ann', last_name: 'Lee', email: 'ann@co.test' }, employeeProfile: { job_title: 'Receptionist', weekly_working_hours: '40.0' } })
})

describe('lib/workSchedule', () => {
  it('TC-WS-F01: resolveSchedule gives ok / missing / unsupported and never invents a schedule', () => {
    expect(resolveSchedule(catalogue, '40.0')).toMatchObject({ state: 'ok', hours: 40, schedule: { start: '08:30', finish: '17:30' } })
    for (const v of [null, undefined, '', '  ', 'abc', 0]) expect(resolveSchedule(catalogue, v)).toEqual({ state: 'missing', hours: null, schedule: null })
    expect(resolveSchedule(catalogue, 37.5)).toEqual({ state: 'unsupported', hours: 37.5, schedule: null })
    expect(resolveSchedule(null, 40).state).toBe('unsupported') // nothing loaded: never a schedule
  })
  it('TC-WS-F02: formatting from catalogue data', () => {
    expect(formatDays(['MON', 'TUE', 'WED', 'THU', 'FRI'])).toBe('Mon-Fri')
    expect(formatBreaks(catalogue.schedules.find((s) => s.weekly_hours === 40))).toEqual(['60 min unpaid meal break (12:00-13:00)'])
    expect(formatBreaks(catalogue.schedules.find((s) => s.weekly_hours === 10))).toEqual(['No scheduled break'])
    expect(hoursOptions(catalogue).map((o) => o.value)).toEqual(['10', '15', '20', '25', '30', '35', '40', '45'])
    expect(hoursToNumber('40.0')).toBe(40)
  })
  it('TC-WS-F03: every catalogue row satisfies weekly = days x (attendance - unpaid break)', () => {
    for (const s of catalogue.schedules) expect(s.working_days.length * (s.attendance_minutes - s.unpaid_break_minutes)).toBe(s.weekly_hours * 60)
  })
})

describe('WorkSchedule component', () => {
  it('TC-WS-F10: full variant shows days, start, finish, breaks and the company-policy note', async () => {
    render(<WorkSchedule hours="40.0" />)
    const box = await screen.findByTestId('work-schedule-detail')
    expect(box.textContent).toContain('Mon-Fri')
    expect(box.textContent).toContain('08:30')
    expect(box.textContent).toContain('17:30')
    expect(box.textContent).toContain('60 min unpaid meal break (12:00-13:00)')
    expect(screen.getByText(/not a statutory requirement/)).toBeTruthy()
  })
  it('TC-WS-F11: compact variant is one readable line', async () => {
    render(<WorkSchedule hours={35} variant="compact" />)
    expect((await screen.findByTestId('work-schedule-compact')).textContent).toMatch(/Mon-Fri, 09:00 to 17:00; 60 min unpaid meal break \(12:00-13:00\); 35 h per week/)
  })
  it('TC-WS-F12: no hours recorded says so and shows no times', async () => {
    render(<WorkSchedule hours={null} />)
    expect((await screen.findByTestId('work-schedule-note')).textContent).toMatch(/No weekly working hours are recorded/)
    expect(screen.queryByTestId('work-schedule-detail')).toBeNull()
  })
  it('TC-WS-F13: legacy hours that are not an option show "needs configuration" and no invented times', async () => {
    render(<WorkSchedule hours="37.5" />)
    expect((await screen.findByTestId('work-schedule-note')).textContent).toMatch(/37\.5 hours per week is not one of the company schedule options.*needs configuration/)
    expect(screen.queryByTestId('work-schedule-detail')).toBeNull()
    expect(document.body.textContent).not.toMatch(/\d\d:\d\d/)
  })
  it('TC-WS-F14: catalogue that cannot be loaded gives an unavailable state, not a schedule or a "missing hours" message', async () => {
    mocks.schedules.mockRejectedValue(new Error('network'))
    render(<WorkSchedule hours={40} />)
    expect((await screen.findByTestId('work-schedule-note')).textContent).toMatch(/Working schedule unavailable/)
    expect(document.body.textContent).not.toMatch(/\d\d:\d\d/)
  })
})

describe('HR creates an employee (AddEmployeePage)', () => {
  const mount = () => render(<MemoryRouter><AddEmployeePage /></MemoryRouter>)
  it('TC-WS-F20: the weekly-hours options are exactly the catalogue and choosing one shows its schedule', async () => {
    const u = userEvent.setup()
    mount()
    const select = await screen.findByDisplayValue('— Select weekly hours —')
    await waitFor(() => expect(within(select).getAllByRole('option').map((o) => o.value).filter(Boolean)).toEqual(['10', '15', '20', '25', '30', '35', '40', '45']))
    await u.selectOptions(select, '40')
    const box = await screen.findByTestId('work-schedule-compact')
    expect(box.textContent).toContain('08:30')
    expect(box.textContent).toContain('17:30')
    await u.selectOptions(select, '20')
    await waitFor(() => expect(screen.getByTestId('work-schedule-compact').textContent).toMatch(/09:00 to 13:00; No scheduled break; 20 h per week/))
  })
  it('TC-WS-F21: no option or hint presents a company schedule as a statutory requirement', async () => {
    mount()
    const select = await screen.findByDisplayValue('— Select weekly hours —')
    await waitFor(() => expect(within(select).getAllByRole('option').length).toBe(9))
    const field = select.parentElement.textContent
    expect(field).not.toMatch(/WRA|Workers' Rights|statutory|Standard Full-Time/i)
    expect(field).toMatch(/fixed company schedule/)
  })
  it('TC-WS-F22: if the catalogue cannot be loaded the select is disabled with an explanation (no invented options)', async () => {
    mocks.schedules.mockRejectedValue(new Error('network'))
    mount()
    const select = await screen.findByDisplayValue('— Select weekly hours —')
    await waitFor(() => expect(select.disabled).toBe(true))
    expect(within(select).getAllByRole('option')).toHaveLength(1)
    expect(screen.getByText(/company schedule table could not be loaded/)).toBeTruthy()
  })
})

describe('HR views and edits an employee (EmployeeDetailPage)', () => {
  const mount = () => render(
    <MemoryRouter initialEntries={['/hr/employees/1']}>
      <Routes><Route path="/hr/employees/:id" element={<EmployeeDetailPage />} /></Routes>
    </MemoryRouter>,
  )
  const openEdit = async (u) => u.click(await screen.findByRole('button', { name: /Edit Profile/ }))

  it('TC-WS-F30: the profile view shows the fixed schedule for the stored hours', async () => {
    mount()
    const box = await screen.findByTestId('work-schedule-detail')
    expect(box.textContent).toContain('08:30')
    expect(box.textContent).toContain('17:30')
  })
  it('TC-WS-F31: the edit form is initialised to the stored option and shows its schedule', async () => {
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    expect(select.tagName).toBe('SELECT')
    await waitFor(() => expect(select.value).toBe('40'))
    expect((await screen.findByTestId('work-schedule-compact')).textContent).toContain('08:30')
  })
  it('TC-WS-F32: HR changes the option: the schedule updates and the new hours are submitted', async () => {
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await u.selectOptions(select, '30')
    await waitFor(() => expect(screen.getByTestId('work-schedule-compact').textContent).toMatch(/09:00 to 16:00/))
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect(mocks.updateEmployeeProfile.mock.calls[0][1].weekly_working_hours).toBe(30)
    // no start/finish/break field exists in the payload
    for (const k of ['work_start_time', 'work_finish_time', 'break_minutes', 'schedule']) expect(k in mocks.updateEmployeeProfile.mock.calls[0][1]).toBe(false)
  })
  it('TC-WS-F33: legacy hours (37.5) are kept as an explicit "existing value" option, flagged, and not given an invented schedule', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ weekly_working_hours: '37.5' }))
    const u = userEvent.setup()
    mount()
    expect((await screen.findByTestId('work-schedule-note')).textContent).toMatch(/37\.5 hours per week is not one of the company schedule options/)
    await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await waitFor(() => expect(select.value).toBe('37.5'))
    expect(within(select).getByRole('option', { name: /37\.5 hours \/ week \(existing value, not a company option\)/ })).toBeTruthy()
    // an unrelated save preserves the legacy value by NOT re-sending it (see weeklyHoursEdit.test.jsx)
    const phone = await screen.findByLabelText('Phone'); await u.clear(phone); await u.type(phone, '5222 2222')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect('weekly_working_hours' in mocks.updateEmployeeProfile.mock.calls[0][1]).toBe(false)
  })
  it('TC-WS-F34: no hours recorded: view says so; edit form starts at "Not recorded" and a save omits the key', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ weekly_working_hours: null }))
    const u = userEvent.setup()
    mount()
    expect((await screen.findByTestId('work-schedule-note')).textContent).toMatch(/No weekly working hours are recorded/)
    await openEdit(u)
    expect((await screen.findByLabelText('Weekly Working Hours')).value).toBe('')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalled())
    expect('weekly_working_hours' in mocks.updateEmployeeProfile.mock.calls[0][1]).toBe(false)
  })
})

describe('Employee sees when they start and finish', () => {
  it('TC-WS-F40: My Profile shows the working schedule for the employee\'s hours', async () => {
    mocks.role = 'NEW_EMPLOYEE'
    render(<MemoryRouter><MyProfilePage /></MemoryRouter>)
    const box = await screen.findByTestId('work-schedule-detail')
    expect(box.textContent).toContain('08:30')
    expect(box.textContent).toContain('17:30')
    expect(screen.getByText('Your working schedule')).toBeTruthy()
  })
  it('TC-WS-F41: the dashboard shows start and finish', async () => {
    mocks.role = 'NEW_EMPLOYEE'
    render(<MemoryRouter><EmployeeDashboard /></MemoryRouter>)
    const box = await screen.findByTestId('work-schedule-compact')
    expect(box.textContent).toContain('08:30')
    expect(box.textContent).toContain('17:30')
  })
  it('TC-WS-F42: dashboard with no hours recorded says so', async () => {
    mocks.role = 'NEW_EMPLOYEE'
    mocks.getMyEmployeeProfile.mockResolvedValue({ success: true, employeeProfile: { weekly_working_hours: null } })
    render(<MemoryRouter><EmployeeDashboard /></MemoryRouter>)
    expect((await screen.findByTestId('work-schedule-note')).textContent).toMatch(/No weekly working hours are recorded/)
  })
  it('TC-WS-F43: dashboard whose profile cannot be loaded says the schedule is unavailable (not "no hours recorded")', async () => {
    mocks.role = 'NEW_EMPLOYEE'
    mocks.getMyEmployeeProfile.mockRejectedValue(new Error('boom'))
    render(<MemoryRouter><EmployeeDashboard /></MemoryRouter>)
    await waitFor(() => expect(screen.getByTestId('dashboard-work-schedule').textContent).toMatch(/Working schedule unavailable: your profile could not be loaded/))
    expect(screen.queryByText(/No weekly working hours/)).toBeNull()
  })
  it('TC-WS-F44: legacy hours on My Profile show "needs configuration", never times', async () => {
    mocks.role = 'NEW_EMPLOYEE'
    mocks.getMyEmployeeProfile.mockResolvedValue({ success: true, user: {}, employeeProfile: { weekly_working_hours: '37.5' } })
    render(<MemoryRouter><MyProfilePage /></MemoryRouter>)
    expect((await screen.findByTestId('work-schedule-note')).textContent).toMatch(/needs configuration/)
    expect(screen.queryByTestId('work-schedule-detail')).toBeNull()
  })
})

describe('One source: the same hours read the same on every screen', () => {
  it('TC-WS-F50: HR detail, My Profile and dashboard all show the 40 h start and finish from the one catalogue', async () => {
    const times = []
    mocks.role = 'HR_ADMIN'
    const hr = render(<MemoryRouter initialEntries={['/hr/employees/1']}><Routes><Route path="/hr/employees/:id" element={<EmployeeDetailPage />} /></Routes></MemoryRouter>)
    times.push((await screen.findByTestId('work-schedule-detail')).textContent.match(/\d\d:\d\d/g).slice(0, 2).join('-')); hr.unmount()
    mocks.role = 'NEW_EMPLOYEE'
    const prof = render(<MemoryRouter><MyProfilePage /></MemoryRouter>)
    times.push((await screen.findByTestId('work-schedule-detail')).textContent.match(/\d\d:\d\d/g).slice(0, 2).join('-')); prof.unmount()
    render(<MemoryRouter><EmployeeDashboard /></MemoryRouter>)
    times.push((await screen.findByTestId('work-schedule-compact')).textContent.match(/\d\d:\d\d/g).slice(0, 2).join('-'))
    expect(times).toEqual([`${FORTY}-17:30`, `${FORTY}-17:30`, `${FORTY}-17:30`])
    expect(mocks.schedules).toHaveBeenCalled()
  })
})
