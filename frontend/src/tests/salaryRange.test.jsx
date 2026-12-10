// =============================================================================
// Salary auto-selection and range slider (frontend, mocked API, synthetic approved bands).
// TC-SALR-FE-xxx | FR-04 | Objective 1
//   lib/salaryRange   : whole-cent parsing and judging, no rounding, no clamping
//   SalaryRangeField  : auto-minimum on deliberate title change, slider/input sync, precision, invalid state,
//                       fixed band, loading / unavailable / conflict / failed lookup, delayed responses,
//                       existing employees (no reset on load or refresh, out-of-band explained, restore)
// MOCKED VERIFICATION: the salary-band API is replaced by fixtures. This is not live database or browser evidence.
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { guidanceFor } from './fixtures/salaryBandGuidance'

const api = vi.hoisted(() => ({ getSalaryGuidance: vi.fn() }))
vi.mock('@/api/salaryBandApi', () => ({ getSalaryGuidance: (...a) => api.getSalaryGuidance(...a) }))

import SalaryRangeField from '@/components/shared/SalaryRangeField'
import { parseSalaryText, judgeSalary, centsToInput, sliderPosition, toCents, titleKey, createGuidanceDate } from '@/lib/salaryRange'

const defer = () => { let resolve; let reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }

function Harness({ title = '', salary = '', stored, blocking = () => {}, date }) {
  const [t, setT] = useState(title)
  const [s, setS] = useState(salary)
  return (
    <div>
      <input aria-label="title" value={t} onChange={(e) => setT(e.target.value)} />
      <SalaryRangeField id="sal" value={s} setValue={setS} jobTitle={t} storedTitle={stored?.title} storedSalary={stored?.salary}
        onBlockingChange={blocking} debounceMs={0} date={date} />
    </div>
  )
}
const salaryInput = () => document.getElementById('sal')
const slider = () => screen.queryByRole('slider')
const setTitle = async (u, text) => { const el = screen.getByLabelText('title'); await u.clear(el); if (text) await u.type(el, text) }

beforeEach(() => {
  api.getSalaryGuidance.mockReset()
  api.getSalaryGuidance.mockImplementation((title) => Promise.resolve(guidanceFor(title)))
})

describe('lib/salaryRange', () => {
  it('TC-SALR-FE-001: parses in whole cents without rounding; refuses junk and a third decimal', () => {
    expect(parseSalaryText('25000.5')).toEqual({ state: 'OK', cents: 2500050 })
    expect(parseSalaryText(' 0.07 ')).toEqual({ state: 'OK', cents: 7 })
    expect(parseSalaryText('')).toEqual({ state: 'EMPTY' })
    for (const bad of ['abc', '-5', '1e3', '1,000', '12.', '.5']) expect(parseSalaryText(bad).state).toBe('MALFORMED')
    expect(parseSalaryText('100.005').state).toBe('PRECISION')
    expect(centsToInput(2500050)).toBe('25000.5'); expect(centsToInput(2500000)).toBe('25000'); expect(centsToInput(2500005)).toBe('25000.05')
    expect(toCents(29215.5)).toBe(2921550); expect(titleKey('  Test   CLERK ')).toBe('test clerk')
  })
  it('TC-SALR-FE-002: judges against the configured minimum first, then the band ends; both ends are valid', () => {
    const band = { min: 20000, max: 30000 }
    expect(judgeSalary('20000', band, 17745).state).toBe('OK')
    expect(judgeSalary('30000', band, 17745).state).toBe('OK')
    expect(judgeSalary('19999.99', band, 17745).state).toBe('BELOW_BAND')
    expect(judgeSalary('30000.01', band, 17745).state).toBe('ABOVE_BAND')
    expect(judgeSalary('17744.99', band, 17745).state).toBe('BELOW_CONFIGURED')
    expect(judgeSalary('5', null, null).state).toBe('OK')
    expect(sliderPosition('99999', band)).toBe(30000); expect(sliderPosition('1', band)).toBe(20000); expect(sliderPosition('', band)).toBe(20000)
  })
})

describe('SalaryRangeField: automatic minimum and slider', () => {
  it('TC-SALR-FE-010: choosing a title fills its band minimum, shows min/max in MUR and bounds the slider; another title resets to its own minimum', async () => {
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk')
    await waitFor(() => expect(salaryInput().value).toBe('20000'))
    expect(screen.getByTestId('band-min').textContent).toBe('Rs 20,000'); expect(screen.getByTestId('band-max').textContent).toBe('Rs 30,000')
    expect(slider().min).toBe('20000'); expect(slider().max).toBe('30000')
    expect(screen.getByText(/Company salary band — PRB 2026 reference/)).toBeTruthy()
    expect(screen.getByTestId('salary-auto-note').textContent).toMatch(/minimum of the Test Clerk band/)
    await u.clear(salaryInput()); await u.type(salaryInput(), '27000')          // HR adjusts
    await setTitle(u, 'Test Wide')
    await waitFor(() => expect(salaryInput().value).toBe('29215.5'))             // visibly reset to the new title's minimum, cents kept
    expect(slider().min).toBe('29215.5'); expect(slider().max).toBe('50100.25')
  })
  it('TC-SALR-FE-011: slider and numeric input stay in step at both endpoints and keep two-decimal precision', async () => {
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Wide'); await waitFor(() => expect(salaryInput().value).toBe('29215.5'))
    fireEvent.change(slider(), { target: { value: '50100.25' } })
    expect(salaryInput().value).toBe('50100.25'); expect(Number(slider().value)).toBe(50100.25)
    fireEvent.change(slider(), { target: { value: '29215.5' } })
    expect(salaryInput().value).toBe('29215.5')
    await u.clear(salaryInput()); await u.type(salaryInput(), '31000.07')
    expect(Number(slider().value)).toBe(31000.07); expect(salaryInput().value).toBe('31000.07')
  })
  it('TC-SALR-FE-012: invalid input is shown on BOTH controls and is never rounded or clamped', async () => {
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(salaryInput().value).toBe('20000'))
    await u.clear(salaryInput()); await u.type(salaryInput(), '25000.555')       // a third decimal
    expect(salaryInput().value).toBe('25000.555')                                // not rounded
    expect(salaryInput().getAttribute('aria-invalid')).toBe('true'); expect(slider().getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByTestId('salary-invalid').textContent).toMatch(/at most two decimal places/)
    await u.clear(salaryInput()); await u.type(salaryInput(), '45000')           // above the band
    expect(salaryInput().value).toBe('45000')                                     // not clamped to 30000
    expect(salaryInput().getAttribute('aria-invalid')).toBe('true'); expect(slider().getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByTestId('salary-invalid').textContent).toMatch(/above the band maximum of Rs 30,000/)
    await u.clear(salaryInput()); await u.type(salaryInput(), '19999.99')
    expect(screen.getByTestId('salary-invalid').textContent).toMatch(/below the band minimum of Rs 20,000/)
    await u.clear(salaryInput()); await u.type(salaryInput(), '30000')           // the maximum itself is valid
    expect(salaryInput().getAttribute('aria-invalid')).toBe('false'); expect(slider().getAttribute('aria-invalid')).toBe('false')
  })
  it('TC-SALR-FE-013: an equal minimum and maximum is a fixed salary with no slider', async () => {
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Fixed')
    await waitFor(() => expect(salaryInput().value).toBe('25000.5'))
    expect(slider()).toBeNull(); expect(screen.getByTestId('salary-fixed').textContent).toMatch(/Rs 25,000.5/)
  })
  it('TC-SALR-FE-014: exact titles and company approximations are told apart; progression stays outside the band', async () => {
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await screen.findByTestId('band-mapping')
    expect(screen.getByTestId('band-mapping').textContent).toMatch(/Exact match/)
    await setTitle(u, 'Test Wide'); await waitFor(() => expect(screen.getByTestId('band-mapping').textContent).toMatch(/Company approximation.*approximate match/))
    expect(screen.getByText(/Progression outside the band/)).toBeTruthy()
    expect(screen.getByText(/public-sector pay reference/)).toBeTruthy()
  })
})

describe('SalaryRangeField: loading, unavailable, conflict and failure', () => {
  it('TC-SALR-FE-020: while a different title loads the draft is flagged and saving is paused; a late reply for an earlier title never overwrites the current one', async () => {
    const dA = defer(); const dB = defer(); const blocking = vi.fn()
    api.getSalaryGuidance.mockImplementation((t) => (t === 'Test Clerk' ? dA.promise : t === 'Test Wide' ? dB.promise : Promise.resolve(guidanceFor(t))))
    const u = userEvent.setup(); render(<Harness blocking={blocking} />)
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(api.getSalaryGuidance).toHaveBeenCalledWith('Test Clerk', undefined))
    await setTitle(u, 'Test Wide'); await waitFor(() => expect(api.getSalaryGuidance).toHaveBeenCalledWith('Test Wide', undefined))
    expect(screen.getByTestId('salary-band-loading').textContent).toMatch(/Saving is paused/)
    expect(blocking).toHaveBeenLastCalledWith(true)
    await act(async () => { dB.resolve(guidanceFor('Test Wide')) })
    await waitFor(() => expect(salaryInput().value).toBe('29215.5'))
    expect(blocking).toHaveBeenLastCalledWith(false)
    await act(async () => { dA.resolve(guidanceFor('Test Clerk')) })              // stale reply arrives afterwards
    await act(async () => { await Promise.resolve() })
    expect(salaryInput().value).toBe('29215.5'); expect(slider().max).toBe('50100.25')
    expect(screen.queryByTestId('salary-band-error')).toBeNull()
  })
  it('TC-SALR-FE-021: a delayed FAILURE for an earlier title does not show an error for the current title', async () => {
    const dA = defer(); api.getSalaryGuidance.mockImplementation((t) => (t === 'Test Clerk' ? dA.promise : Promise.resolve(guidanceFor(t))))
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(api.getSalaryGuidance).toHaveBeenCalledWith('Test Clerk', undefined))
    await setTitle(u, 'Test Wide'); await waitFor(() => expect(salaryInput().value).toBe('29215.5'))
    await act(async () => { dA.reject(new Error('late')) }); await act(async () => { await Promise.resolve() })
    expect(screen.queryByTestId('salary-band-error')).toBeNull(); expect(screen.queryByTestId('salary-band-loading')).toBeNull()
    expect(salaryInput().value).toBe('29215.5')
  })
  it.each([
    ['Test Proposed', /proposed.*not approved/], ['Test Expired', /has expired/], ['Test Future', /not yet in effect/],
    ['Test Retired', /retired/], ['Test None', /No company salary band exists/],
  ])('TC-SALR-FE-022: %s has no usable band: nothing is filled in, no slider, no global-minimum substitute', async (name, message) => {
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, name); await screen.findByTestId('salary-band-unavailable')
    expect(screen.getByTestId('salary-band-unavailable').textContent).toMatch(message)
    expect(salaryInput().value).toBe(''); expect(slider()).toBeNull()
  })
  it('TC-SALR-FE-023: bands not installed in the database are reported as such', async () => {
    api.getSalaryGuidance.mockResolvedValue(guidanceFor('Test Clerk', { availability: 'NOT_INSTALLED', band: null }))
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await screen.findByText(/not installed in this database yet/)
    expect(salaryInput().value).toBe('')
  })
  it('TC-SALR-FE-024: a band that conflicts with the configured minimum is reported; no figure is changed and no invalid default is filled', async () => {
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Low'); await screen.findByTestId('salary-band-conflict')
    expect(screen.getByTestId('salary-band-conflict').textContent).toMatch(/Rs 15,000 – Rs 40,000.*configured minimum salary of Rs 17,745/)
    expect(salaryInput().value).toBe(''); expect(slider()).toBeNull()
    await setTitle(u, 'Test Tiny'); await waitFor(() => expect(screen.getByTestId('salary-band-conflict').textContent).toMatch(/Rs 9,000 – Rs 12,000/))
    expect(salaryInput().value).toBe('')
  })
  it('TC-SALR-FE-025: a failed lookup says so, leaves the typed salary alone, does not pause saving, and can be retried', async () => {
    let failed = false; const blocking = vi.fn()
    api.getSalaryGuidance.mockImplementation((t) => { if (t === 'Test Clerk' && !failed) { failed = true; return Promise.reject(new Error('boom')) } return Promise.resolve(guidanceFor(t)) })
    const u = userEvent.setup(); render(<Harness salary="21000" blocking={blocking} />)
    await setTitle(u, 'Test Clerk'); await screen.findByTestId('salary-band-error')
    expect(salaryInput().value).toBe('21000'); expect(blocking).toHaveBeenLastCalledWith(false)
    await u.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(slider()).not.toBeNull())
    expect(salaryInput().value).toBe('21000')           // the retry loads guidance; it does not overwrite what HR already had
  })
  it('TC-SALR-FE-026: the suggested salary is removed when the title changes to one with no usable band or is cleared, but a salary HR typed is kept', async () => {
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(salaryInput().value).toBe('20000'))
    await setTitle(u, 'Test None'); await waitFor(() => expect(salaryInput().value).toBe(''))
    expect(screen.getByText(/suggested for the previous job title was removed/)).toBeTruthy()
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(salaryInput().value).toBe('20000'))
    await u.clear(salaryInput()); await u.type(salaryInput(), '26000')            // HR's own value
    await setTitle(u, 'Test None'); await screen.findByTestId('salary-band-unavailable')
    expect(salaryInput().value).toBe('26000')
  })
})

describe('SalaryRangeField: existing employees', () => {
  it('TC-SALR-FE-030: opening an existing record keeps the stored salary including cents; loading its band changes nothing', async () => {
    render(<Harness title="Test Clerk" salary="20000.5" stored={{ title: 'Test Clerk', salary: '20000.50' }} />)
    await waitFor(() => expect(slider()).not.toBeNull())
    expect(salaryInput().value).toBe('20000.5'); expect(screen.queryByTestId('salary-auto-note')).toBeNull()
    expect(api.getSalaryGuidance).toHaveBeenCalledTimes(1)
  })
  it('TC-SALR-FE-031: a refresh of the guidance (retry after a failure) never rewrites an existing salary', async () => {
    api.getSalaryGuidance.mockRejectedValueOnce(new Error('boom'))
    const u = userEvent.setup()
    render(<Harness title="Test Clerk" salary="23456.78" stored={{ title: 'Test Clerk', salary: '23456.78' }} />)
    await screen.findByTestId('salary-band-error'); expect(salaryInput().value).toBe('23456.78')
    await u.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(slider()).not.toBeNull()); expect(salaryInput().value).toBe('23456.78')
  })
  it('TC-SALR-FE-032: an existing out-of-band salary stays visible and is explained, not flagged as new bad input and not rewritten', async () => {
    render(<Harness title="Test Clerk" salary="45000" stored={{ title: 'Test Clerk', salary: '45000.00' }} />)
    await screen.findByTestId('salary-legacy-note')
    expect(salaryInput().value).toBe('45000'); expect(screen.queryByTestId('salary-invalid')).toBeNull()
    expect(screen.getByTestId('salary-legacy-note').textContent).toMatch(/kept as recorded/)
    expect(Number(slider().value)).toBe(30000)             // display only; the draft is untouched
  })
  it('TC-SALR-FE-033: changing the title deliberately loads the new band and resets to its minimum; returning to the stored title restores the stored salary', async () => {
    const u = userEvent.setup()
    render(<Harness title="Test Clerk" salary="21000.5" stored={{ title: 'Test Clerk', salary: '21000.50' }} />)
    await waitFor(() => expect(slider()).not.toBeNull())
    await setTitle(u, 'Test Wide'); await waitFor(() => expect(salaryInput().value).toBe('29215.5'))
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(salaryInput().value).toBe('21000.5'))
    expect(screen.getByText(/restored to the recorded value/)).toBeTruthy()
  })
  it('TC-SALR-FE-034: a different title with no usable band leaves the existing salary untouched (no silent clear)', async () => {
    const u = userEvent.setup()
    render(<Harness title="Test Clerk" salary="21000.5" stored={{ title: 'Test Clerk', salary: '21000.50' }} />)
    await waitFor(() => expect(slider()).not.toBeNull())
    await setTitle(u, 'Test Proposed'); await screen.findByTestId('salary-band-unavailable')
    expect(salaryInput().value).toBe('21000.5')
  })
  it('TC-SALR-FE-035: a failed lookup on an unchanged title does not pause saving', async () => {
    api.getSalaryGuidance.mockRejectedValue(new Error('down')); const blocking = vi.fn()
    render(<Harness title="Test Clerk" salary="20000" stored={{ title: 'Test Clerk', salary: '20000.00' }} blocking={blocking} />)
    await screen.findByTestId('salary-band-error'); expect(blocking).not.toHaveBeenCalledWith(true)
  })
  it('TC-SALR-FE-036: while the stored title\'s own band is loading, saving is not paused', async () => {
    const d = defer(); api.getSalaryGuidance.mockReturnValue(d.promise); const blocking = vi.fn()
    render(<Harness title="Test Clerk" salary="20000" stored={{ title: 'Test Clerk', salary: '20000.00' }} blocking={blocking} />)
    await screen.findByTestId('salary-band-loading'); expect(blocking).not.toHaveBeenCalledWith(true)
  })
})

// =============================================================================
// Correction pass: retry, reference date and create-form date (regressions A to D)
// =============================================================================
const clerkAt = (min, max = 30000) => {
  const g = guidanceFor('Test Clerk')
  return { ...g, band: { ...g.band, band_min_mur: min, band_max_mur: max } }
}
const byDate = (map) => (title, date) => Promise.resolve(title === 'Test Clerk' ? clerkAt(map[date ?? 'now'] ?? map.now) : guidanceFor(title))

describe('Regression A: a successful retry completes the original auto-fill', () => {
  const failFirst = () => {
    let failed = false
    api.getSalaryGuidance.mockImplementation((t) => {
      if (t === 'Test Clerk' && !failed) { failed = true; return Promise.reject(new Error('boom')) }
      return Promise.resolve(guidanceFor(t))
    })
  }
  it('TC-SALR-FE-050: empty new salary + failed lookup + successful retry fills the band minimum', async () => {
    failFirst(); const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await screen.findByTestId('salary-band-error')
    expect(salaryInput().value).toBe('')
    await u.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(salaryInput().value).toBe('20000'))
    expect(slider().min).toBe('20000')
  })
  it('TC-SALR-FE-051: a salary HR typed while the lookup was unavailable is never overwritten by the retry', async () => {
    failFirst(); const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await screen.findByTestId('salary-band-error')
    await u.type(salaryInput(), '23000')
    await u.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(slider()).not.toBeNull())
    expect(salaryInput().value).toBe('23000')
  })
  it('TC-SALR-FE-052: a salary HR typed and then cleared is an explicit clear: the retry leaves it empty', async () => {
    failFirst(); const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await screen.findByTestId('salary-band-error')
    await u.type(salaryInput(), '23000'); await u.clear(salaryInput())
    await u.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(slider()).not.toBeNull())
    expect(salaryInput().value).toBe('')
  })
})

describe('Regressions B and C: the reference date is part of the lookup and application context', () => {
  const map = { now: 20000, '2027-03-01': 25000 }
  it('TC-SALR-FE-053: an untouched automatic minimum follows a change of reference date', async () => {
    api.getSalaryGuidance.mockImplementation(byDate(map)); const u = userEvent.setup()
    const { rerender } = render(<Harness date="2026-12-10" />)
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(salaryInput().value).toBe('20000'))
    rerender(<Harness date="2027-03-01" />)
    await waitFor(() => expect(salaryInput().value).toBe('25000'))
    expect(slider().min).toBe('25000')
  })
  it('TC-SALR-FE-054: an amount HR adjusted is kept when the date changes; guidance refresh alone never resets it', async () => {
    api.getSalaryGuidance.mockImplementation(byDate(map)); const u = userEvent.setup()
    const { rerender } = render(<Harness date="2026-12-10" />)
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(salaryInput().value).toBe('20000'))
    await u.clear(salaryInput()); await u.type(salaryInput(), '27000')
    rerender(<Harness date="2027-03-01" />)
    await waitFor(() => expect(slider().min).toBe('25000'))
    expect(salaryInput().value).toBe('27000')
  })
  it('TC-SALR-FE-055: a stored employee salary (cents) is kept when the date changes', async () => {
    api.getSalaryGuidance.mockImplementation(byDate(map))
    const { rerender } = render(<Harness title="Test Clerk" salary="20000.5" stored={{ title: 'Test Clerk', salary: '20000.50' }} date="2026-12-10" />)
    await waitFor(() => expect(slider()).not.toBeNull())
    rerender(<Harness title="Test Clerk" salary="20000.5" stored={{ title: 'Test Clerk', salary: '20000.50' }} date="2027-03-01" />)
    await waitFor(() => expect(slider().min).toBe('25000'))
    expect(salaryInput().value).toBe('20000.5')
  })
  it('TC-SALR-FE-056: while the new date is loading, saving is paused so the previous automatic salary cannot be submitted', async () => {
    const d = defer(); const blocking = vi.fn(); const u = userEvent.setup()
    api.getSalaryGuidance.mockImplementation((t, date) => (date === '2027-03-01' ? d.promise : byDate(map)(t, date)))
    const { rerender } = render(<Harness date="2026-12-10" blocking={blocking} />)
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(salaryInput().value).toBe('20000'))
    expect(blocking).toHaveBeenLastCalledWith(false)
    rerender(<Harness date="2027-03-01" blocking={blocking} />)
    await waitFor(() => expect(blocking).toHaveBeenLastCalledWith(true))
    await act(async () => { d.resolve(clerkAt(25000)) })
    await waitFor(() => expect(salaryInput().value).toBe('25000'))
    expect(blocking).toHaveBeenLastCalledWith(false)
  })
  it('TC-SALR-FE-057: a stale reply for the previous date cannot overwrite the current date\'s band or salary', async () => {
    const old = defer(); const u = userEvent.setup()
    api.getSalaryGuidance.mockImplementation((t, date) => (date === '2026-12-10' && t === 'Test Clerk' && old.pending !== false ? old.promise : byDate(map)(t, date)))
    const { rerender } = render(<Harness title="Test Clerk" date="2026-12-10" />)
    await waitFor(() => expect(api.getSalaryGuidance).toHaveBeenCalledWith('Test Clerk', '2026-12-10'))
    rerender(<Harness title="Test Clerk" date="2027-03-01" />)
    await waitFor(() => expect(salaryInput().value).toBe('25000'))
    await act(async () => { old.resolve(clerkAt(20000)) }); await act(async () => { await Promise.resolve() })
    expect(salaryInput().value).toBe('25000'); expect(slider().min).toBe('25000')
  })
})

describe('Regression D: create-form guidance date follows backend creation (max(today, start date))', () => {
  it('TC-SALR-FE-058: createGuidanceDate mirrors referenceDateFor(create)', () => {
    expect(createGuidanceDate('2020-01-01', '2026-12-10')).toBe('2026-12-10')     // past start: today
    expect(createGuidanceDate('2026-12-10', '2026-12-10')).toBe('2026-12-10')
    expect(createGuidanceDate('2027-03-01', '2026-12-10')).toBe('2027-03-01')     // future start counts
    for (const bad of ['', undefined, null, 'nope', '2027-3-1', '2027-02-30x']) expect(createGuidanceDate(bad, '2026-12-10')).toBe('2026-12-10')
  })
})

// =============================================================================
// Correction pass 3: salary-edit intent follows the title selection through loading, failure and retry
// =============================================================================
describe('Salary-edit intent across loading, failure and retry', () => {
  const failOnce = (exact) => {
    let failed = false
    api.getSalaryGuidance.mockImplementation((t) => {
      if (t === exact && !failed) { failed = true; return Promise.reject(new Error('boom')) }
      return Promise.resolve(guidanceFor(t))
    })
  }
  it('TC-SALR-FE-060: an amount HR enters while the lookup is pending is preserved when the lookup succeeds', async () => {
    const d = defer(); api.getSalaryGuidance.mockImplementation((t) => (t === 'Test Clerk' ? d.promise : Promise.resolve(guidanceFor(t))))
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(api.getSalaryGuidance).toHaveBeenCalledWith('Test Clerk', undefined))
    await u.type(salaryInput(), '23000')
    await act(async () => { d.resolve(guidanceFor('Test Clerk')) })
    await waitFor(() => expect(slider()).not.toBeNull())
    expect(salaryInput().value).toBe('23000')
  })
  it('TC-SALR-FE-061: typing then clearing BEFORE the lookup fails is an explicit clear that the retry preserves', async () => {
    const d = defer(); let first = true
    api.getSalaryGuidance.mockImplementation((t) => {
      if (t === 'Test Clerk' && first) { first = false; return d.promise }
      return Promise.resolve(guidanceFor(t))
    })
    const u = userEvent.setup(); render(<Harness />)
    await setTitle(u, 'Test Clerk'); await waitFor(() => expect(api.getSalaryGuidance).toHaveBeenCalledWith('Test Clerk', undefined))
    await u.type(salaryInput(), '23000'); await u.clear(salaryInput())
    await act(async () => { d.reject(new Error('boom')) })
    await screen.findByTestId('salary-band-error')
    await u.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(slider()).not.toBeNull())
    expect(salaryInput().value).toBe('')
  })
  it('TC-SALR-FE-062: existing employee, deliberate title change, salary untouched, first lookup fails, retry succeeds: the new minimum is applied', async () => {
    failOnce('Test Wide'); const u = userEvent.setup()
    render(<Harness title="Test Clerk" salary="21000.5" stored={{ title: 'Test Clerk', salary: '21000.50' }} />)
    await waitFor(() => expect(slider()).not.toBeNull())
    await setTitle(u, 'Test Wide'); await screen.findByTestId('salary-band-error')
    expect(salaryInput().value).toBe('21000.5')                       // nothing is changed while the band is unavailable
    await u.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(salaryInput().value).toBe('29215.5'))
  })
  it('TC-SALR-FE-063: the same existing-employee case keeps an amount HR entered before the failure, and one entered after it', async () => {
    failOnce('Test Wide'); const u = userEvent.setup()
    render(<Harness title="Test Clerk" salary="21000.5" stored={{ title: 'Test Clerk', salary: '21000.50' }} />)
    await waitFor(() => expect(slider()).not.toBeNull())
    await setTitle(u, 'Test Wide'); await screen.findByTestId('salary-band-error')
    await u.clear(salaryInput()); await u.type(salaryInput(), '30000')
    await u.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(slider()).not.toBeNull())
    expect(salaryInput().value).toBe('30000')
  })
  it('TC-SALR-FE-064: an amount entered while a deliberate title change is loading is preserved on an existing employee too', async () => {
    const d = defer(); api.getSalaryGuidance.mockImplementation((t) => (t === 'Test Wide' ? d.promise : Promise.resolve(guidanceFor(t))))
    const u = userEvent.setup()
    render(<Harness title="Test Clerk" salary="21000.5" stored={{ title: 'Test Clerk', salary: '21000.50' }} />)
    await waitFor(() => expect(slider()).not.toBeNull())
    await setTitle(u, 'Test Wide'); await waitFor(() => expect(api.getSalaryGuidance).toHaveBeenCalledWith('Test Wide', undefined))
    await u.clear(salaryInput()); await u.type(salaryInput(), '33000')
    await act(async () => { d.resolve(guidanceFor('Test Wide')) })
    await waitFor(() => expect(slider().min).toBe('29215.5'))
    expect(salaryInput().value).toBe('33000')
  })
  it('TC-SALR-FE-065: with the title unchanged, a failed lookup and retry never touch the stored salary (cents kept)', async () => {
    let failed = false; api.getSalaryGuidance.mockImplementation((t) => { if (!failed) { failed = true; return Promise.reject(new Error('x')) } return Promise.resolve(guidanceFor(t)) })
    const u = userEvent.setup()
    render(<Harness title="Test Wide" salary="31000.07" stored={{ title: 'Test Wide', salary: '31000.07' }} />)
    await screen.findByTestId('salary-band-error'); await u.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(slider()).not.toBeNull()); expect(salaryInput().value).toBe('31000.07')
  })
})
