// =============================================================================
// HR profile edit: weekly-hours submission intent and catalogue-unavailable safety.
// Correction pass after review of the working-schedule batch. Same approach as salary
// editing (lib/salaryEdit.js, TC-SAL-FE-011..016):
//   unchanged  -> key omitted        (a concurrent change by another HR user is never overwritten)
//   changed    -> key = the number
//   cleared    -> key = null         (only when a value was stored)
//   blank, nothing stored -> omitted
//   unchanged legacy value (37.5) -> preserved without being re-sent
//
//   REGRESSION 1 (TC-WS-F60..62) catalogue request fails: the recorded 40 h must not show as "Not recorded".
//   REGRESSION 2 (TC-WS-F70)     HR A edits only Phone while HR B has saved 35 h: 35 must survive.
// FR-04, FR-12 | Objective 1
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
  onboarding_status: 'IN_PROGRESS', user: { first_name: 'Ann', last_name: 'Lee', email: 'ann@co.test' }, probationPeriods: [], ...over,
})
const mount = () => render(
  <MemoryRouter initialEntries={['/hr/employees/1']}>
    <Routes><Route path="/hr/employees/:id" element={<EmployeeDetailPage />} /></Routes>
  </MemoryRouter>,
)
const openEdit = async (u) => u.click(await screen.findByRole('button', { name: /Edit Profile/ }))
const changePhoneAndSave = async (u, phone = '5222 2222') => {
  const field = await screen.findByLabelText('Phone'); await u.clear(field); await u.type(field, phone)
  await u.click(screen.getByRole('button', { name: /Save Changes/ }))
  await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
  return mocks.updateEmployeeProfile.mock.calls[0][1]
}
const selectedText = (select) => select.options[select.selectedIndex]?.text

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset())
  mocks.schedules.mockResolvedValue(catalogue)
  mocks.getEmployee.mockResolvedValue(employee())
  mocks.getDepartments.mockResolvedValue([]); mocks.getManagers.mockResolvedValue([])
  mocks.updateEmployeeProfile.mockResolvedValue({ success: true })
})

describe('Regression 1: catalogue unavailable while HR edits', () => {
  beforeEach(() => { mocks.schedules.mockRejectedValue(new Error('network')) })

  it('TC-WS-F60: REGRESSION the recorded 40 h is preserved in the dropdown, not shown as "Not recorded"', async () => {
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await waitFor(() => expect(mocks.schedules).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 50))      // let the failed catalogue request settle
    expect(selectedText(select)).not.toMatch(/Not recorded/)   // the reported defect
    expect(select.value).toBe('40')
    expect(selectedText(select)).toMatch(/40/)
    expect(screen.getByText(/company schedules are unavailable/i)).toBeTruthy()
  })
  it('TC-WS-F61: REGRESSION unsafe selection is prevented: the select is disabled and offers no other hours', async () => {
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await waitFor(() => expect(screen.getByText(/company schedules are unavailable/i)).toBeTruthy())
    expect(select.disabled).toBe(true)
    expect(within(select).getAllByRole('option').map((o) => o.value).filter(Boolean)).toEqual(['40'])
  })
  it('TC-WS-F62: REGRESSION an unrelated edit still saves and does not send weekly_working_hours', async () => {
    const u = userEvent.setup()
    mount(); await openEdit(u)
    await screen.findByText(/company schedules are unavailable/i)
    const payload = await changePhoneAndSave(u)
    expect(payload.phone).toBe('5222 2222')
    expect('weekly_working_hours' in payload).toBe(false)
  })
  it('TC-WS-F63: nothing recorded + catalogue unavailable: shows "Not recorded", disabled, and still omits the key', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ weekly_working_hours: null }))
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await screen.findByText(/company schedules are unavailable/i)
    expect(select.disabled).toBe(true)
    expect(selectedText(select)).toMatch(/Not recorded/)
    expect('weekly_working_hours' in (await changePhoneAndSave(u))).toBe(false)
  })
  it('TC-WS-F64: legacy 37.5 h + catalogue unavailable: recorded value kept and not re-sent', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ weekly_working_hours: '37.5' }))
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await screen.findByText(/company schedules are unavailable/i)
    expect(select.value).toBe('37.5')
    expect('weekly_working_hours' in (await changePhoneAndSave(u))).toBe(false)
  })
})

describe('Regression 2: a concurrent hours change by another HR user is not overwritten', () => {
  it('TC-WS-F70: REGRESSION A opened a 40 h employee, B saved 35 h, A changes only Phone: 35 survives', async () => {
    const server = { weekly_working_hours: 40, phone: '5111 1111' }
    mocks.getEmployee.mockImplementation(async () => employee({ weekly_working_hours: String(server.weekly_working_hours), phone: server.phone }))
    // the fake server applies only the keys it receives, like the real PUT
    mocks.updateEmployeeProfile.mockImplementation(async (id, payload) => {
      if ('weekly_working_hours' in payload) server.weekly_working_hours = payload.weekly_working_hours
      if ('phone' in payload) server.phone = payload.phone
      return { success: true }
    })
    const u = userEvent.setup()
    mount(); await openEdit(u)                       // A's form shows 40
    await waitFor(async () => expect((await screen.findByLabelText('Weekly Working Hours')).value).toBe('40'))
    server.weekly_working_hours = 35                 // HR B saves 35 h while A's form stays open
    await changePhoneAndSave(u, '5333 3333')         // A changes only Phone
    expect(server.phone).toBe('5333 3333')
    expect(server.weekly_working_hours).toBe(35)
  })
})

describe('Submission intent for weekly hours (same approach as salary)', () => {
  it('TC-WS-F80: unchanged value: key omitted', async () => {
    const u = userEvent.setup()
    mount(); await openEdit(u)
    await waitFor(async () => expect((await screen.findByLabelText('Weekly Working Hours')).value).toBe('40'))
    expect('weekly_working_hours' in (await changePhoneAndSave(u))).toBe(false)
  })
  it('TC-WS-F81: deliberately changed value: sent as a number', async () => {
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await waitFor(() => expect(within(select).getAllByRole('option').length).toBe(9))
    await u.selectOptions(select, '30')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect(mocks.updateEmployeeProfile.mock.calls[0][1].weekly_working_hours).toBe(30)
  })
  it('TC-WS-F82: deliberately clearing a stored value: sent as null', async () => {
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await waitFor(() => expect(within(select).getAllByRole('option').length).toBe(9))
    await u.selectOptions(select, '')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect(mocks.updateEmployeeProfile.mock.calls[0][1].weekly_working_hours).toBeNull()
  })
  it('TC-WS-F83: blank when nothing was stored: key omitted', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ weekly_working_hours: null }))
    const u = userEvent.setup()
    mount(); await openEdit(u)
    expect('weekly_working_hours' in (await changePhoneAndSave(u))).toBe(false)
  })
  it('TC-WS-F84: unchanged legacy 37.5 is preserved without being re-sent', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ weekly_working_hours: '37.5' }))
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await waitFor(() => expect(select.value).toBe('37.5'))
    expect('weekly_working_hours' in (await changePhoneAndSave(u))).toBe(false)
  })
  it('TC-WS-F85: a legacy record can still be deliberately moved to an option', async () => {
    mocks.getEmployee.mockResolvedValue(employee({ weekly_working_hours: '37.5' }))
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await waitFor(() => expect(select.value).toBe('37.5'))
    await u.selectOptions(select, '35')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect(mocks.updateEmployeeProfile.mock.calls[0][1].weekly_working_hours).toBe(35)
  })
  it('TC-WS-F86: choosing a different option and then back to the stored one sends nothing', async () => {
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await screen.findByLabelText('Weekly Working Hours')
    await waitFor(() => expect(within(select).getAllByRole('option').length).toBe(9))
    await u.selectOptions(select, '20'); await u.selectOptions(select, '40')
    expect('weekly_working_hours' in (await changePhoneAndSave(u))).toBe(false)
  })
})

// =============================================================================
// Draft lifecycle (correction pass 2): the edit form is rebuilt from the LATEST loaded employee every time
// editing starts, cancelled changes are discarded (both Cancel controls), the draft is synchronised after a
// successful save/refetch, reopening is blocked while that refresh is unfinished, and input survives a
// failed save. Case A / Case B below were reproduced against the unfixed page first.
// =============================================================================
const makeServer = (hours = 40) => {
  const server = { weekly_working_hours: hours, phone: '5111 1111' }
  mocks.getEmployee.mockImplementation(async () => employee({ weekly_working_hours: String(server.weekly_working_hours), phone: server.phone }))
  mocks.updateEmployeeProfile.mockImplementation(async (id, payload) => {
    if ('weekly_working_hours' in payload) server.weekly_working_hours = payload.weekly_working_hours
    if ('phone' in payload) server.phone = payload.phone
    return { success: true }
  })
  return server
}
const hoursSelect = () => screen.findByLabelText('Weekly Working Hours')
const waitForOptions = async () => { const s = await hoursSelect(); await waitFor(() => expect(within(s).getAllByRole('option').length).toBe(9)); return s }
const saveAndWaitRefresh = async (u, phone) => {
  const calls = mocks.getEmployee.mock.calls.length
  const field = await screen.findByLabelText('Phone'); await u.clear(field); await u.type(field, phone)
  await u.click(screen.getByRole('button', { name: /Save Changes/ }))
  await waitFor(() => expect(mocks.getEmployee.mock.calls.length).toBe(calls + 1))
  await waitFor(() => expect(screen.getByRole('button', { name: /Edit Profile/ }).disabled).toBe(false))
}

describe('Draft lifecycle', () => {
  it('TC-WS-F100: REGRESSION Case A: after a refresh the reopened form shows 35 and a phone-only save omits hours (35 survives)', async () => {
    const server = makeServer(40)
    const u = userEvent.setup()
    mount(); await openEdit(u)
    await waitFor(async () => expect((await hoursSelect()).value).toBe('40'))
    server.weekly_working_hours = 35                       // HR B saves 35 while A's form is open
    await saveAndWaitRefresh(u, '5333 3333')               // A: phone only
    expect(server.weekly_working_hours).toBe(35)
    expect('weekly_working_hours' in mocks.updateEmployeeProfile.mock.calls[0][1]).toBe(false)

    await openEdit(u)                                      // reopen after the refresh
    await waitFor(async () => expect((await hoursSelect()).value).toBe('35'))
    const field = await screen.findByLabelText('Phone'); await u.clear(field); await u.type(field, '5444 4444')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(2))
    expect('weekly_working_hours' in mocks.updateEmployeeProfile.mock.calls[1][1]).toBe(false)
    expect(server.weekly_working_hours).toBe(35)
    expect(server.phone).toBe('5444 4444')
  })

  it.each([
    ['bottom Cancel button', () => screen.getByRole('button', { name: /^Cancel$/ })],
    ['top Cancel Edit button', () => screen.getByRole('button', { name: /Cancel Edit/ })],
  ])('TC-WS-F101: REGRESSION Case B via the %s: the cancelled 20 is discarded, reopened form shows 40, phone-only save omits hours', async (_label, cancelControl) => {
    const server = makeServer(40)
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await waitForOptions()
    await waitFor(() => expect(select.value).toBe('40'))
    await u.selectOptions(select, '20')
    expect(select.value).toBe('20')
    await u.click(cancelControl())
    await openEdit(u)
    await waitFor(async () => expect((await hoursSelect()).value).toBe('40'))
    const field = await screen.findByLabelText('Phone'); await u.clear(field); await u.type(field, '5222 2222')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    expect('weekly_working_hours' in mocks.updateEmployeeProfile.mock.calls[0][1]).toBe(false)
    expect(server.weekly_working_hours).toBe(40)
  })

  it('TC-WS-F102: other cancelled field edits are discarded too (phone reverts on reopen)', async () => {
    makeServer(40)
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const field = await screen.findByLabelText('Phone'); await u.clear(field); await u.type(field, '9999 9999')
    await u.click(screen.getByRole('button', { name: /^Cancel$/ }))
    await openEdit(u)
    expect((await screen.findByLabelText('Phone')).value).toBe('5111 1111')
  })

  it('TC-WS-F103: after a deliberate change is saved and refetched, the reopened form shows the saved value and a phone-only save omits hours', async () => {
    const server = makeServer(40)
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await waitForOptions()
    await u.selectOptions(select, '30')
    await saveAndWaitRefresh(u, '5111 1111')
    expect(server.weekly_working_hours).toBe(30)
    await openEdit(u)
    await waitFor(async () => expect((await hoursSelect()).value).toBe('30'))
    const field = await screen.findByLabelText('Phone'); await u.clear(field); await u.type(field, '5666 6666')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(2))
    expect('weekly_working_hours' in mocks.updateEmployeeProfile.mock.calls[1][1]).toBe(false)
  })

  it('TC-WS-F104: reopening is blocked while the post-save refresh is unfinished, then allowed with the refreshed value', async () => {
    const server = makeServer(40)
    const u = userEvent.setup()
    mount(); await openEdit(u)
    await waitFor(async () => expect((await hoursSelect()).value).toBe('40'))
    let release
    const pending = new Promise((r) => { release = r })
    server.weekly_working_hours = 35
    mocks.getEmployee.mockImplementationOnce(async () => { await pending; return employee({ weekly_working_hours: '35' }) })
    const field = await screen.findByLabelText('Phone'); await u.clear(field); await u.type(field, '5333 3333')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(1))
    const edit = await screen.findByRole('button', { name: /Edit Profile/ })
    expect(edit.disabled).toBe(true)                       // refresh unfinished: cannot reopen against stale data
    release()
    await waitFor(() => expect(screen.getByRole('button', { name: /Edit Profile/ }).disabled).toBe(false))
    await openEdit(u)
    await waitFor(async () => expect((await hoursSelect()).value).toBe('35'))
  })

  it('TC-WS-F105: if the refresh fails, editing stays blocked with an explanation (no stale draft, no false "failed to save")', async () => {
    makeServer(40)
    const u = userEvent.setup()
    mount(); await openEdit(u)
    await waitFor(async () => expect((await hoursSelect()).value).toBe('40'))
    mocks.getEmployee.mockRejectedValueOnce(new Error('network'))
    const field = await screen.findByLabelText('Phone'); await u.clear(field); await u.type(field, '5333 3333')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await screen.findByText(/could not be refreshed/i)
    expect(screen.queryByText(/Failed to save changes/)).toBeNull()
    expect(screen.getByRole('button', { name: /Edit Profile/ }).disabled).toBe(true)
  })

  it('TC-WS-F106: a failed save keeps the user\'s input (hours selection and phone) and the form open', async () => {
    makeServer(40)
    mocks.updateEmployeeProfile.mockRejectedValueOnce({ response: { data: { message: 'Phone is invalid.' } } })
    const u = userEvent.setup()
    mount(); await openEdit(u)
    const select = await waitForOptions()
    await waitFor(() => expect(select.value).toBe('40'))
    await u.selectOptions(select, '25')
    const field = await screen.findByLabelText('Phone'); await u.clear(field); await u.type(field, 'bad')
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await screen.findByText('Phone is invalid.')
    expect((await hoursSelect()).value).toBe('25')
    expect(screen.getByLabelText('Phone').value).toBe('bad')
    // resubmitting sends the deliberate change
    mocks.updateEmployeeProfile.mockResolvedValueOnce({ success: true })
    await u.click(screen.getByRole('button', { name: /Save Changes/ }))
    await waitFor(() => expect(mocks.updateEmployeeProfile).toHaveBeenCalledTimes(2))
    expect(mocks.updateEmployeeProfile.mock.calls[1][1].weekly_working_hours).toBe(25)
  })
})
