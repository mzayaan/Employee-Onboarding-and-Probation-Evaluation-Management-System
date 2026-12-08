// =============================================================================
// Salary feature — frontend.
//   - the API helpers call the salary-band endpoints with the right shapes
//   - SalaryGuidance shows the configured minimum separately from the company band,
//     labels PRB as a public-sector reference and keeps conditional progression outside
//     the band, and says "guidance only" while enforcement is off
//   - salary warning codes map to readable text
//   - the System Administrator page proposes, approves and retires bands and states that
//     approval does not switch enforcement on
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const get = vi.fn(); const post = vi.fn(); const put = vi.fn()
vi.mock('@/api/axiosInstance', () => ({ default: { get: (...a) => get(...a), post: (...a) => post(...a), put: (...a) => put(...a) } }))
vi.mock('@/components/shared/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))

import { getSalaryGuidance, createSalaryBand, approveSalaryBand, retireSalaryBand, updateSalaryPolicySettings } from '@/api/salaryBandApi'
import { describeSalaryWarnings } from '@/utils/salaryWarnings'
import SalaryGuidance from '@/components/shared/SalaryGuidance'
import SalaryBandsPage from '@/pages/admin/SalaryBandsPage'

const guidance = (over = {}) => ({
  job_title: 'Accountant', reference_date: '2026-12-08',
  configured_minimum: { value: 17745, effective_date: '2026-01-01' },
  enforcement: { active: false, enforcement_from: null, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN' },
  band: {
    band_id: 1, job_title: 'Accountant', band_min_mur: 41080, band_max_mur: 86750, effective_from: '2026-01-01', effective_to: null,
    mapping_class: 'DIRECT',
    references: [{ prb_file: 'mbc.pdf', source_url: 'https://prb.govmu.org/x/mbc.pdf', prb_grade: 'Accountant (MBC 50)', prb_code: 'K55',
      printed_page: 269, pdf_page: 15, conditional_progression: 'Rs 60,600 on a condition' }],
    reference_note: 'PRB 2026 is a public-sector pay reference. It is not a statutory minimum or a private-sector pay rule.',
  },
  ...over,
})

beforeEach(() => { get.mockReset(); post.mockReset(); put.mockReset() })

describe('salaryBandApi', () => {
  it('TC-SAL-FE-001: guidance passes the title and optional date; management calls hit the expected routes', async () => {
    get.mockResolvedValue({ data: { data: { ok: 1 } } }); post.mockResolvedValue({ data: { success: true } }); put.mockResolvedValue({ data: { data: { s: 1 } } })
    await getSalaryGuidance('Accountant', '2027-01-01')
    expect(get).toHaveBeenCalledWith('/salary-bands/guidance', { params: { job_title: 'Accountant', date: '2027-01-01' } })
    await getSalaryGuidance('Clerk')
    expect(get).toHaveBeenLastCalledWith('/salary-bands/guidance', { params: { job_title: 'Clerk' } })
    await createSalaryBand({ job_title: 'X' }); expect(post).toHaveBeenLastCalledWith('/salary-bands', { job_title: 'X' })
    await approveSalaryBand(7); expect(post).toHaveBeenLastCalledWith('/salary-bands/7/approve')
    await retireSalaryBand(7); expect(post).toHaveBeenLastCalledWith('/salary-bands/7/retire')
    await updateSalaryPolicySettings({ clear_policy: 'BLOCK' }); expect(put).toHaveBeenLastCalledWith('/salary-bands/settings', { clear_policy: 'BLOCK' })
  })
})

describe('describeSalaryWarnings', () => {
  it('TC-SAL-FE-002: maps known codes, passes unknown codes through, tolerates non-arrays', () => {
    expect(describeSalaryWarnings(['JOB_TITLE_UNMAPPED'])[0]).toMatch(/without a band check/)
    expect(describeSalaryWarnings(['SALARY_ABOVE_BAND_MAXIMUM'])[0]).toMatch(/above the maximum/)
    expect(describeSalaryWarnings(['SOMETHING_NEW'])).toEqual(['SOMETHING_NEW'])
    expect(describeSalaryWarnings(undefined)).toEqual([])
  })
})

describe('SalaryGuidance', () => {
  it('TC-SAL-FE-003: shows the configured minimum, the band, the PRB label and progression outside the band; guidance only while off', async () => {
    get.mockResolvedValue({ data: { data: guidance() } })
    render(<SalaryGuidance jobTitle="Accountant" />)
    await screen.findByTestId('salary-guidance')
    expect(screen.getByText(/Configured minimum salary/)).toBeTruthy()
    expect(screen.getByText(/Rs 17,745/)).toBeTruthy()
    expect(screen.getByText(/Rs 41,080 – Rs 86,750/)).toBeTruthy()
    expect(screen.getByText(/Guidance only: band checks are not switched on/)).toBeTruthy()
    expect(screen.getByText(/Progression outside the band: Rs 60,600 on a condition/)).toBeTruthy()
    expect(screen.getByText(/public-sector pay reference/)).toBeTruthy()
  })
  it('TC-SAL-FE-004: with enforcement on it says salaries are checked; with no band it says so', async () => {
    get.mockResolvedValue({ data: { data: guidance({ enforcement: { active: true, enforcement_from: '2026-01-01', unmapped_title_policy: 'BLOCK', ceiling_policy: 'WARN' } }) } })
    const { unmount } = render(<SalaryGuidance jobTitle="Accountant" />)
    await screen.findByText(/Salaries outside this band are checked when saved/)
    unmount()
    get.mockResolvedValue({ data: { data: guidance({ band: null, enforcement: { active: true, unmapped_title_policy: 'BLOCK' } }) } })
    render(<SalaryGuidance jobTitle="Unmapped Job" />)
    await screen.findByText(/No approved company band for this job title/)
    expect(screen.getByText(/blocked until one is added/)).toBeTruthy()
  })
  it('TC-SAL-FE-005: renders nothing for a blank title or a failed request', async () => {
    const { container, rerender } = render(<SalaryGuidance jobTitle="  " />)
    expect(container.firstChild).toBeNull(); expect(get).not.toHaveBeenCalled()
    get.mockRejectedValue(new Error('boom'))
    rerender(<SalaryGuidance jobTitle="Accountant" />)
    await waitFor(() => expect(get).toHaveBeenCalled())
    expect(container.firstChild).toBeNull()
  })
})

describe('SalaryBandsPage (System Administrator)', () => {
  const settings = { enforcement_from: null, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN', clear_policy: 'ALLOW' }
  const row = (o = {}) => ({ band_id: 1, job_title: 'Accountant', band_min_mur: 41080, band_max_mur: 86750, effective_from: '2026-01-01', effective_to: null,
    status: 'PROPOSED', mapping_class: 'DIRECT', prb_scale_key: 'K55', references: [{ reference_id: 1, conditional_progression: 'Rs 60,600 route' }], ...o })
  const wire = (bands) => get.mockImplementation((url) => Promise.resolve(
    url === '/salary-bands/settings' ? { data: { data: settings } } : { data: { data: bands, count: bands.length } }))

  it('TC-SAL-FE-006: shows enforcement OFF, the PRB disclaimer and progression outside the band; approving does not claim to switch enforcement on', async () => {
    wire([row()]); post.mockResolvedValue({ data: { success: true } })
    render(<SalaryBandsPage />)
    await screen.findByText('Accountant')
    expect(screen.getByText(/enforcement is OFF/i)).toBeTruthy()
    expect(screen.getByText(/not a statutory minimum or private-sector pay/)).toBeTruthy()
    expect(screen.getByText(/Progression outside band: Rs 60,600 route/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(post).toHaveBeenCalledWith('/salary-bands/1/approve')
    await screen.findByText(/Enforcement is unchanged/)
  })
  it('TC-SAL-FE-007: proposing a band posts the typed values and says it is PROPOSED', async () => {
    wire([]); post.mockResolvedValue({ data: { success: true } })
    const { container } = render(<SalaryBandsPage />)
    await screen.findByText(/No bands match/)
    const u = userEvent.setup()
    const inputs = container.querySelectorAll('section:nth-of-type(2) input')
    await u.type(inputs[0], 'Clerk'); await u.type(inputs[1], '20000'); await u.type(inputs[2], '30000')
    await u.click(screen.getByRole('button', { name: /Create \(PROPOSED\)/ }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/salary-bands', expect.objectContaining({ job_title: 'Clerk', band_min_mur: 20000, band_max_mur: 30000 })))
    await screen.findByText(/created as PROPOSED/)
  })
  it('TC-SAL-FE-008: shows the server message when an action is refused', async () => {
    wire([row()]); post.mockRejectedValue({ response: { data: { message: 'Only a PROPOSED band can be approved.' } } })
    render(<SalaryBandsPage />)
    await screen.findByText('Accountant')
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await screen.findByText(/Only a PROPOSED band can be approved/)
  })
})
