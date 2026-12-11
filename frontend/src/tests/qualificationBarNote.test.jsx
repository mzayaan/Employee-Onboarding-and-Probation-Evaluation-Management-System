// =============================================================================
// Qualification-bar source context in salary guidance (final salary decisions, option A).
// TC-QB-FE-001  a printed PRB qualification bar is shown as SOURCE CONTEXT, not as progression outside the band
// TC-QB-FE-002  the note is non-binding source context and never claims PRB prints no qualification
// TC-QB-FE-006/007/008  unrecorded vs known (MITD 49.19) conditions; approximate comparators are not called absent from PRB
// TC-QB-FE-003  genuine progression beyond the printed maximum keeps the "outside the band" label
// TC-QB-FE-004  a scale with no bar shows no bar note; a stored bar sentence is labelled as source context
// TC-QB-FE-005  the System Administrator page uses the same two labels
// MOCKED VERIFICATION (mocked API, jsdom): not live database or browser evidence.
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const get = vi.fn(); const post = vi.fn(); const put = vi.fn()
vi.mock('@/api/axiosInstance', () => ({ default: { get: (...a) => get(...a), post: (...a) => post(...a), put: (...a) => put(...a) } }))
vi.mock('@/components/shared/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
import SalaryGuidance from '@/components/shared/SalaryGuidance'
import SalaryBandsPage from '@/pages/admin/SalaryBandsPage'

const NOTE = 'The PRB scale prints a qualification bar between Rs 52,300 and Rs 53,400; salary points above it are inside the printed scale. This is PRB source context, not a company requirement.'
const base = (refs) => ({
  job_title: 'Customer Support Specialist', reference_date: '2026-12-11',
  configured_minimum: { value: 17745, effective_date: '2026-01-01' },
  enforcement: { active: false, enforcement_from: null, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN' },
  availability: 'AVAILABLE',
  band: { band_id: 1, job_title: 'Customer Support Specialist', band_min_mur: 28545, band_max_mur: 62350, effective_from: '2026-01-01', effective_to: null,
    mapping_class: 'WEAK', references: refs, reference_note: 'PRB 2026 is a public-sector pay reference.' },
})
const ref = (over = {}) => ({ prb_file: 'mbc', source_url: 'https://example.test/mbc.pdf', prb_grade: 'Customer Care Officer / Senior (Shift) (MBC 28)', prb_code: 'MBC 28',
  printed_page: 266, pdf_page: 12, conditional_progression: null, qualification_bar: null, qualification_bar_source_text: null, ...over })
beforeEach(() => { get.mockReset(); post.mockReset(); put.mockReset() })

describe('SalaryGuidance: qualification bar', () => {
  it('TC-QB-FE-001/002: shows the bar as source context, never as progression outside the band, and never as a company rule', async () => {
    get.mockResolvedValue({ data: { data: base([ref({ qualification_bar: { from: 52300, to: 53400, note: NOTE } })]) } })
    render(<SalaryGuidance jobTitle="Customer Support Specialist" />)
    const n = await screen.findByTestId('qualification-bar-note')
    expect(n.textContent).toMatch(/PRB source context:/)
    expect(n.textContent).toMatch(/Rs 52,300 and Rs 53,400/)
    expect(n.textContent).toMatch(/not a company requirement/)
    // CORRECTED: this test used to assert 'does not print the qualification that clears the bar'. That universal claim is inaccurate
    // (MITD paragraph 49.19 prints a degree condition for four training-family references), so the note must not make it.
    expect(n.textContent).not.toMatch(/does not print|not print the qualification|no qualification/i)
    expect(screen.queryByText(/Progression outside the band/)).toBeNull()
    expect(screen.getByText(/Rs 28,545 – Rs 62,350/)).toBeTruthy()      // the full printed range stays the band
  })
  it('TC-QB-FE-003: genuine progression beyond the printed maximum keeps the outside-the-band label', async () => {
    get.mockResolvedValue({ data: { data: base([ref({ qualification_bar: { from: 52300, to: 53400, note: NOTE }, conditional_progression: 'May progress to Rs 80,000 with a listed degree.' })]) } })
    render(<SalaryGuidance jobTitle="Customer Support Specialist" />)
    await screen.findByTestId('qualification-bar-note')
    expect(screen.getByText(/Progression outside the band: May progress to Rs 80,000/)).toBeTruthy()
  })
  it('TC-QB-FE-006: a bar with no stored condition says so neutrally for that reference, without claiming PRB prints none', async () => {
    get.mockResolvedValue({ data: { data: base([ref({ qualification_bar: { from: 52300, to: 53400, note: NOTE } })]) } })
    render(<SalaryGuidance jobTitle="Customer Support Specialist" />)
    const u = await screen.findByTestId('qualification-bar-condition-unrecorded')
    expect(u.textContent).toBe('No condition for crossing the bar is recorded in the reviewed evidence for this reference.')
    expect(u.textContent).not.toMatch(/PRB does not|does not print/i)
  })
  it('TC-QB-FE-007: CONTROL, a known condition (MITD 49.19) is shown verbatim as non-binding PRB context, with no "unrecorded" line and no outside-the-band label', async () => {
    const MITD = 'Post-A-level degree holders may cross the qualification bar at Rs 51,200 (mitd.pdf para 49.19, printed p.346).'
    // the API keeps conditional_progression as stored and derives beyond_maximum_progression (null for a bar sentence)
    get.mockResolvedValue({ data: { data: base([ref({ prb_file: 'mitd', qualification_bar: { from: 52300, to: 53400, note: NOTE }, qualification_bar_source_text: MITD, conditional_progression: MITD, beyond_maximum_progression: null })]) } })
    render(<SalaryGuidance jobTitle="Customer Support Specialist" />)
    expect(await screen.findByText(new RegExp('PRB source context: Post-A-level degree holders may cross the qualification bar at Rs 51,200'))).toBeTruthy()
    expect(screen.queryByTestId('qualification-bar-condition-unrecorded')).toBeNull()
    expect(screen.queryByText(/Progression outside the band/)).toBeNull()
  })
  it('TC-QB-FE-008: an approximate comparator is not described as absent from PRB; equivalence is said to be unverified', async () => {
    const d = base([ref()]); d.band.mapping_class = 'APPROXIMATE'
    get.mockResolvedValue({ data: { data: d } })
    render(<SalaryGuidance jobTitle="Customer Support Specialist" />)
    const m = await screen.findByTestId('band-mapping')
    expect(m.textContent).toMatch(/Company approximation.*approximate match/)
    expect(m.textContent).toMatch(/role equivalence has not been verified/)
    expect(m.textContent).not.toMatch(/not in the PRB/i)
  })
  it('TC-QB-FE-004: no bar means no bar note; a stored bar sentence is shown as source context', async () => {
    get.mockResolvedValue({ data: { data: base([ref()]) } })
    const { unmount } = render(<SalaryGuidance jobTitle="Customer Support Specialist" />)
    await screen.findByTestId('salary-guidance')
    expect(screen.queryByTestId('qualification-bar-note')).toBeNull()
    unmount()
    get.mockResolvedValue({ data: { data: base([ref({ qualification_bar_source_text: 'Post-A-level degree holders may cross the qualification bar at Rs 51,200.' })]) } })
    render(<SalaryGuidance jobTitle="Customer Support Specialist" />)
    expect(await screen.findByText(/PRB source context: Post-A-level degree holders may cross the qualification bar/)).toBeTruthy()
    expect(screen.queryByText(/Progression outside the band/)).toBeNull()
  })
})

describe('System Administrator page: same labels', () => {
  it('TC-QB-FE-005: a bar is labelled as inside the printed scale and genuine progression as outside the band', async () => {
    get.mockImplementation((url) => {
      if (String(url).includes('settings')) return Promise.resolve({ data: { data: { enforcement_from: null, unmapped_title_policy: 'WARN', ceiling_policy: 'WARN', configured_minimum: { value: 17745 } } } })
      return Promise.resolve({ data: { count: 1, reference_note: 'PRB 2026 is a public-sector pay reference.', data: [{
        band_id: 1, job_title: 'Customer Support Specialist', band_min_mur: '28545.00', band_max_mur: '62350.00', effective_from: '2026-01-01', effective_to: null,
        status: 'PROPOSED', mapping_class: 'WEAK', prb_scale_key: 'K40',
        references: [{ reference_id: 9, prb_grade: 'x', qualification_bar: { from: 52300, to: 53400, note: NOTE }, conditional_progression: 'Rs 80,000 on a degree' }] }] } })
    })
    render(<SalaryBandsPage />)
    expect(await screen.findByText(/qualification bar Rs 52,300–53,400 is inside the printed scale \(source context, not a company rule\)/)).toBeTruthy()
    expect(screen.getByText(/Progression outside band: Rs 80,000 on a degree/)).toBeTruthy()
  })
})
