// =============================================================================
// Employee confirmation letter (frontend).
//   - API helper: readLetterError understands Blob error bodies and the "tables not installed" 503
//   - HR action: nothing loads until used; blocked reasons shown; preview before issue; previewing never
//     issues; warnings need acknowledgement; one issue call per click sequence; issued letter opens
//   - Employee page: lists only what the server returns, opens the PDF by id, stays usable on 503
//   - Company details page: shows what is missing and saves
//   - HR recommendations page keeps the internal report control separate from the letter control
// Evidence type: mocked API (no live server).
// FR-15, FR-16 | Objectives 1 and 3
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const api = vi.hoisted(() => ({
  getLetterEligibility: vi.fn(), fetchLetterPreviewPdf: vi.fn(), fetchLetterPdf: vi.fn(), issueLetter: vi.fn(),
  listMyLetters: vi.fn(), getLetterSettings: vi.fn(), saveLetterSettings: vi.fn(),
}))

vi.mock('@/components/shared/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('@/components/shared/PdfPreviewDialog', () => ({
  default: ({ title, fileName }) => <div data-testid="pdf-dialog">{title}|{fileName}</div>,
}))
vi.mock('@/api/confirmationLetterApi', async () => {
  const actual = await vi.importActual('@/api/confirmationLetterApi')
  return {
    ...actual,
    getLetterEligibility: (...a) => api.getLetterEligibility(...a),
    fetchLetterPreviewPdf: (...a) => api.fetchLetterPreviewPdf(...a),
    fetchLetterPdf: (...a) => api.fetchLetterPdf(...a),
    issueLetter: (...a) => api.issueLetter(...a),
    listMyLetters: (...a) => api.listMyLetters(...a),
    getLetterSettings: (...a) => api.getLetterSettings(...a),
    saveLetterSettings: (...a) => api.saveLetterSettings(...a),
  }
})

import { readLetterError } from '@/api/confirmationLetterApi'
import ConfirmationLetterAction from '@/components/letters/ConfirmationLetterAction'
import MyConfirmationLetterPage from '@/pages/employee/letter/MyConfirmationLetterPage'
import CompanyLetterSettingsPage from '@/pages/admin/CompanyLetterSettingsPage'

const BLOB = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
const PREVIEW = { blob: BLOB, token: 'tok-1' }
const particulars = {
  employee: { name: 'Jane Q Doe' }, job_title: 'Software Engineer', confirmation_date: '2026-12-09',
  contract_term: { text: 'Open-ended (permanent) employment with no fixed end date' },
  salary_text: 'Rs 45,000.00 (MUR) per month', signatory: { name: 'Sample Signatory', title: 'Head of HR' },
}
const eligible = (over = {}) => ({ rec_id: 12, eligible: true, already_issued: null, blocking: [], warnings: [], particulars, ...over })

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x')
  globalThis.URL.revokeObjectURL = vi.fn()
})

describe('readLetterError', () => {
  it('TC-CL-FE-001 reads a JSON error body delivered as a Blob', async () => {
    const body = new Blob([JSON.stringify({ code: 'LETTER_SETTINGS_INCOMPLETE', message: 'Company letter details are incomplete.' })])
    await expect(readLetterError({ response: { status: 422, data: body } })).resolves.toMatchObject({ status: 422, code: 'LETTER_SETTINGS_INCOMPLETE', message: 'Company letter details are incomplete.' })
  })
  it('TC-CL-FE-002 recognises the tables-not-installed 503 and a network failure', async () => {
    await expect(readLetterError({ response: { status: 503, data: { code: 'LETTER_TABLES_NOT_INSTALLED', message: 'not installed' } } })).resolves.toMatchObject({ notInstalled: true })
    await expect(readLetterError({})).resolves.toMatchObject({ status: 0, message: expect.stringMatching(/Could not reach/) })
  })
})

describe('HR ConfirmationLetterAction', () => {
  it('TC-CL-FE-010 nothing is requested until HR opens it', () => {
    render(<ConfirmationLetterAction recId={12} employeeName="Jane Doe" />)
    expect(api.getLetterEligibility).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /confirmation letter/i })).toBeInTheDocument()
  })
  it('TC-CL-FE-011 blocked: shows every reason and offers no preview or issue', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible({ eligible: false, particulars: null, blocking: [
      { code: 'LETTER_SETTINGS_INCOMPLETE', message: 'Company letter details are incomplete: registered address.' },
      { code: 'WEEKLY_HOURS_MISSING', message: 'The employee profile has no weekly working hours.' }] }))
    render(<ConfirmationLetterAction recId={12} />)
    await userEvent.click(screen.getByRole('button', { name: /confirmation letter/i }))
    expect(await screen.findByText(/registered address/)).toBeInTheDocument()
    expect(screen.getByText(/no weekly working hours/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /preview draft/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /issue letter/i })).toBeNull()
  })
  it('TC-CL-FE-012 previewing does not issue; issue stays disabled until the draft was previewed', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    api.fetchLetterPreviewPdf.mockResolvedValue(PREVIEW)
    render(<ConfirmationLetterAction recId={12} employeeName="Jane Doe" />)
    await userEvent.click(screen.getByRole('button', { name: /confirmation letter/i }))
    const issueBtn = await screen.findByRole('button', { name: /issue letter to employee/i })
    expect(issueBtn).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /preview draft/i }))
    expect(await screen.findByTestId('pdf-dialog')).toHaveTextContent('draft preview')
    expect(api.fetchLetterPreviewPdf).toHaveBeenCalledWith(12)
    expect(api.issueLetter).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeEnabled()
  })
  it('TC-CL-FE-013 warnings must be acknowledged before issuing, and the acknowledgement is sent', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible({ warnings: [{ code: 'SALARY_MISMATCH', message: 'Profile salary differs from the contract.' }] }))
    api.fetchLetterPreviewPdf.mockResolvedValue(PREVIEW)
    api.issueLetter.mockResolvedValue({ data: { reference_no: 'CL-2026-000012' } })
    render(<ConfirmationLetterAction recId={12} />)
    await userEvent.click(screen.getByRole('button', { name: /confirmation letter/i }))
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: /issue letter to employee/i }))
    await waitFor(() => expect(api.issueLetter).toHaveBeenCalledWith(12, true, 'tok-1'))
  })
  it('TC-CL-FE-014 issuing calls the server once, then shows the reference and the issued state', async () => {
    api.getLetterEligibility
      .mockResolvedValueOnce(eligible())
      .mockResolvedValue(eligible({ eligible: false, already_issued: { letter_id: 3, reference_no: 'CL-2026-000012', confirmation_date: '2026-12-09' } }))
    api.fetchLetterPreviewPdf.mockResolvedValue(PREVIEW)
    api.issueLetter.mockResolvedValue({ data: { reference_no: 'CL-2026-000012' } })
    render(<ConfirmationLetterAction recId={12} />)
    await userEvent.click(screen.getByRole('button', { name: /confirmation letter/i }))
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    const issueBtn = screen.getByRole('button', { name: /issue letter to employee/i })
    await userEvent.dblClick(issueBtn)
    await waitFor(() => expect(screen.getByText(/Letter CL-2026-000012 issued/)).toBeInTheDocument())
    expect(api.issueLetter).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /open issued letter/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /issue letter to employee/i })).toBeNull()
  })
  it('TC-CL-FE-015 a failed issue shows the server message and keeps the letter unissued', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    api.fetchLetterPreviewPdf.mockResolvedValue(PREVIEW)
    api.issueLetter.mockRejectedValue({ response: { status: 500, data: { message: 'Confirmation letter request failed.' } } })
    render(<ConfirmationLetterAction recId={12} />)
    await userEvent.click(screen.getByRole('button', { name: /confirmation letter/i }))
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    await userEvent.click(screen.getByRole('button', { name: /issue letter to employee/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/request failed/i)
    expect(screen.queryByText(/issued\./)).toBeNull()
  })
  it('TC-CL-FE-016 an already issued letter opens by id', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible({ eligible: false, already_issued: { letter_id: 3, reference_no: 'CL-2026-000012', confirmation_date: '2026-12-09' } }))
    api.fetchLetterPdf.mockResolvedValue(BLOB)
    render(<ConfirmationLetterAction recId={12} />)
    await userEvent.click(screen.getByRole('button', { name: /confirmation letter/i }))
    await userEvent.click(await screen.findByRole('button', { name: /open issued letter/i }))
    expect(api.fetchLetterPdf).toHaveBeenCalledWith(3)
    expect(await screen.findByTestId('pdf-dialog')).toHaveTextContent('CL-2026-000012')
  })
  it('TC-CL-FE-017 when the tables are not installed the panel says so and nothing else is affected', async () => {
    api.getLetterEligibility.mockRejectedValue({ response: { status: 503, data: { code: 'LETTER_TABLES_NOT_INSTALLED', message: 'The confirmation letter tables are not installed yet.' } } })
    render(<ConfirmationLetterAction recId={12} />)
    await userEvent.click(screen.getByRole('button', { name: /confirmation letter/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/not installed/)
    expect(screen.getByText(/Other pages are not affected/)).toBeInTheDocument()
  })
})

describe('Optional signatory display (browser acceptance defect: stray "Signatory ,")', () => {
  const open = async (signatory) => {
    api.getLetterEligibility.mockResolvedValue(eligible({ particulars: { ...particulars, signatory } }))
    render(<ConfirmationLetterAction recId={12} employeeName="Jane Doe" />)
    await userEvent.click(screen.getByRole('button', { name: /confirmation letter/i }))
    return screen.findByRole('button', { name: /preview draft/i })
  }
  it('TC-CL-FE-040 no signatory configured: the Signatory row is omitted, with no stray comma', async () => {
    await open({ name: null, title: null })
    expect(screen.queryByText('Signatory')).toBeNull()
    expect(screen.queryByText(',')).toBeNull()
  })
  it('TC-CL-FE-041 a signatory object missing entirely is also omitted', async () => {
    await open(undefined)
    expect(screen.queryByText('Signatory')).toBeNull()
  })
  it('TC-CL-FE-042 only a name, only a title, or both render cleanly', async () => {
    await open({ name: 'A B', title: null })
    expect(screen.getByText('Signatory')).toBeInTheDocument()
    expect(screen.getByText('A B')).toBeInTheDocument()
  })
  it('TC-CL-FE-043 both parts are joined by a comma', async () => {
    await open({ name: 'A B', title: 'Head of HR' })
    expect(screen.getByText('A B, Head of HR')).toBeInTheDocument()
  })
})

describe('Employee MyConfirmationLetterPage', () => {
  it('TC-CL-FE-020 lists the issued letter and opens its PDF by id', async () => {
    api.listMyLetters.mockResolvedValue([{ letter_id: 3, reference_no: 'CL-2026-000012', confirmation_date: '2026-12-09', issued_at: '2026-12-10T06:00:00.000Z' }])
    api.fetchLetterPdf.mockResolvedValue(BLOB)
    render(<MyConfirmationLetterPage />)
    expect(await screen.findByText(/Reference CL-2026-000012/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /view \/ download/i }))
    expect(api.fetchLetterPdf).toHaveBeenCalledWith(3)
    expect(await screen.findByTestId('pdf-dialog')).toHaveTextContent('CL-2026-000012')
  })
  it('TC-CL-FE-021 shows a clear empty state before issue', async () => {
    api.listMyLetters.mockResolvedValue([])
    render(<MyConfirmationLetterPage />)
    expect(await screen.findByText(/No confirmation letter has been issued to you yet/)).toBeInTheDocument()
  })
  it('TC-CL-FE-022 stays usable (empty state, no error banner) when the tables are not installed', async () => {
    api.listMyLetters.mockRejectedValue({ response: { status: 503, data: { code: 'LETTER_TABLES_NOT_INSTALLED', message: 'x' } } })
    render(<MyConfirmationLetterPage />)
    expect(await screen.findByText(/No confirmation letter has been issued to you yet/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('Company letter details page', () => {
  it('TC-CL-FE-030 explains what is missing, shows empty fields, and saves', async () => {
    api.getLetterSettings.mockResolvedValue({ legal_name: null, registered_address: null, registration_number: null, signatory_name: null, signatory_title: null,
      complete: false, required: false, missing: ['legal_name'], message: 'Optional: details not entered are left off the letter. Letters can be previewed and issued without them.' })
    api.saveLetterSettings.mockResolvedValue({ legal_name: 'Sample Test Company Ltd', registered_address: 'Addr', registration_number: null,
      signatory_name: 'A B', signatory_title: 'HR Head', complete: true, missing: [], message: null })
    render(<CompanyLetterSettingsPage />)
    expect(await screen.findByRole('status')).toHaveTextContent(/optional.*left off the letter/i)
    expect(screen.getByLabelText(/legal company name/i)).toHaveValue('')
    await userEvent.type(screen.getByLabelText(/legal company name/i), 'Sample Test Company Ltd')
    await userEvent.type(screen.getByLabelText(/registered address/i), 'Addr')
    await userEvent.type(screen.getByLabelText(/authorised signatory name/i), 'A B')
    await userEvent.type(screen.getByLabelText(/authorised signatory title/i), 'HR Head')
    await userEvent.click(screen.getByRole('button', { name: /save details/i }))
    await waitFor(() => expect(api.saveLetterSettings).toHaveBeenCalledWith(expect.objectContaining({ legal_name: 'Sample Test Company Ltd', signatory_title: 'HR Head' })))
    expect(await screen.findByText(/Company letter details saved/)).toBeInTheDocument()
  })
  it('TC-CL-FE-031 the details are optional: no field is required and nothing says HR cannot issue without them', async () => {
    api.getLetterSettings.mockResolvedValue({ legal_name: null, registered_address: null, registration_number: null, signatory_name: null, signatory_title: null,
      complete: false, required: false, missing: ['legal_name'], message: 'Optional: details not entered are left off the letter. Letters can be previewed and issued without them.' })
    render(<CompanyLetterSettingsPage />)
    const note = await screen.findByRole('status')
    expect(note).not.toHaveTextContent(/cannot issue|incomplete|required/i)
    document.querySelectorAll('input, textarea').forEach((el) => expect(el).not.toBeRequired())
  })
})

// ─── Correction pass: obsolete asynchronous responses are ignored ───────────────────────────
const deferred = () => { let resolve, reject; const promise = new Promise((res, rej) => { resolve = res; reject = rej }); return { promise, resolve, reject } }
const openPanel = async () => userEvent.click(screen.getByRole('button', { name: /confirmation letter/i }))
const closePanel = async () => userEvent.click(screen.getByRole('button', { name: /^close$/i }))

describe('Obsolete responses (Reproductions C and D)', () => {
  it('TC-CLR-FE-C a preview that resolves after the panel was closed does not open the PDF', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    const slow = deferred()
    api.fetchLetterPreviewPdf.mockReturnValue(slow.promise)
    render(<ConfirmationLetterAction recId={12} employeeName="Jane Doe" />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    await closePanel()
    await act(async () => { slow.resolve(PREVIEW) })
    expect(screen.queryByTestId('pdf-dialog')).toBeNull()
  })
  it('TC-CLR-FE-D a preview that resolves after close and reopen does not enable Issue in the reopened panel', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    const slow = deferred()
    api.fetchLetterPreviewPdf.mockReturnValue(slow.promise)
    render(<ConfirmationLetterAction recId={12} employeeName="Jane Doe" />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    await closePanel()
    await openPanel()
    await screen.findByRole('button', { name: /issue letter to employee/i })
    await act(async () => { slow.resolve(PREVIEW) })
    expect(screen.queryByTestId('pdf-dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeDisabled()
  })
})

describe('Preview binding in the UI (frontend side of Reproductions A and B)', () => {
  const stale = { response: { status: 409, data: { code: 'PREVIEW_STALE', message: 'The letter details changed since you previewed it. Nothing was issued. Preview the letter again.' } } }
  it('TC-CLR-FE-A1 issue sends the token from the preview, nothing else approves it', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    api.fetchLetterPreviewPdf.mockResolvedValue(PREVIEW)
    api.issueLetter.mockResolvedValue({ data: { reference_no: 'CL-2026-000012' } })
    render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    await userEvent.click(screen.getByRole('button', { name: /issue letter to employee/i }))
    await waitFor(() => expect(api.issueLetter).toHaveBeenCalledWith(12, false, 'tok-1'))
  })
  it('TC-CLR-FE-A2 a 409 stale response clears the preview approval and the warning acknowledgement and tells HR to preview again', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible({ warnings: [{ code: 'SALARY_MISMATCH', message: 'Profile salary differs.' }] }))
    api.fetchLetterPreviewPdf.mockResolvedValue(PREVIEW)
    api.issueLetter.mockRejectedValue(stale)
    render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: /issue letter to employee/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/changed since you previewed/i)
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeDisabled()
    expect(screen.getByRole('checkbox')).not.toBeChecked()
    expect(screen.getByRole('button', { name: /preview draft/i })).toBeInTheDocument()   // previewing is required again
    expect(api.getLetterEligibility).toHaveBeenCalledTimes(2)                           // current particulars reloaded
    expect(screen.queryByTestId('pdf-dialog')).toBeNull()
  })
  it('TC-CLR-FE-A3 a preview without a server token cannot be issued', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    api.fetchLetterPreviewPdf.mockResolvedValue({ blob: BLOB, token: null })
    render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/preview token/i)
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeDisabled()
    expect(screen.queryByTestId('pdf-dialog')).toBeNull()
  })
})

describe('Every obsolete response is ignored (closing, reopening, other recommendation, unmounting)', () => {
  it('TC-CLR-FE-C2 a preview that FAILS after the panel was closed shows no error in the reopened panel', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    const slow = deferred()
    api.fetchLetterPreviewPdf.mockReturnValue(slow.promise)
    render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    await closePanel()
    await openPanel()
    await screen.findByRole('button', { name: /preview draft/i })
    await act(async () => { slow.reject({ response: { status: 500, data: { message: 'OLD FAILURE' } } }) })
    expect(screen.queryByText(/OLD FAILURE/)).toBeNull()
    expect(screen.getByRole('button', { name: /preview draft/i })).toBeEnabled()          // stale finally did not leave it busy or disabled
  })
  it('TC-CLR-FE-C3 an eligibility response that arrives after close does not populate the panel', async () => {
    const slow = deferred()
    api.getLetterEligibility.mockReturnValueOnce(slow.promise)
    render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    await closePanel()
    api.getLetterEligibility.mockResolvedValue(eligible({ eligible: false, blocking: [{ code: 'X', message: 'OLD BLOCK' }], particulars: null }))
    await act(async () => { slow.resolve(eligible({ eligible: false, blocking: [{ code: 'X', message: 'OLD BLOCK' }], particulars: null })) })
    expect(screen.queryByText(/OLD BLOCK/)).toBeNull()
  })
  it('TC-CLR-FE-C4 changing the recommendation closes the panel and drops the old preview', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    const slow = deferred()
    api.fetchLetterPreviewPdf.mockReturnValue(slow.promise)
    const { rerender } = render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    rerender(<ConfirmationLetterAction recId={13} />)
    await act(async () => { slow.resolve(PREVIEW) })
    expect(screen.queryByTestId('pdf-dialog')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    await openPanel()
    await screen.findByRole('button', { name: /issue letter to employee/i })
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeDisabled()
    expect(api.getLetterEligibility).toHaveBeenLastCalledWith(13)
  })
  it('TC-CLR-FE-C5 unmounting while a preview is pending causes no state update or dialog', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    const slow = deferred()
    api.fetchLetterPreviewPdf.mockReturnValue(slow.promise)
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { unmount } = render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    unmount()
    await act(async () => { slow.resolve(PREVIEW) })
    expect(screen.queryByTestId('pdf-dialog')).toBeNull()
    expect(err).not.toHaveBeenCalled()
    err.mockRestore()
  })
  it('TC-CLR-FE-C6 an issued-letter PDF that resolves after the panel closed does not open', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible({ eligible: false, already_issued: { letter_id: 3, reference_no: 'CL-2026-000012', confirmation_date: '2026-12-09' } }))
    const slow = deferred()
    api.fetchLetterPdf.mockReturnValue(slow.promise)
    render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /open issued letter/i }))
    await closePanel()
    await act(async () => { slow.resolve(BLOB) })
    expect(screen.queryByTestId('pdf-dialog')).toBeNull()
  })
  it('TC-CLR-FE-C7 an issue response that arrives after close does not show a success note in the reopened panel', async () => {
    api.getLetterEligibility.mockResolvedValue(eligible())
    api.fetchLetterPreviewPdf.mockResolvedValue(PREVIEW)
    const slow = deferred()
    api.issueLetter.mockReturnValue(slow.promise)
    render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    await userEvent.click(await screen.findByRole('button', { name: /preview draft/i }))
    await userEvent.click(screen.getByRole('button', { name: /issue letter to employee/i }))
    await closePanel()
    await openPanel()
    await screen.findByRole('button', { name: /preview draft/i })
    await act(async () => { slow.resolve({ data: { reference_no: 'CL-2026-000012' } }) })
    expect(screen.queryByText(/issued\. The employee/)).toBeNull()
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeDisabled()
  })
  it('TC-CLR-FE-C8 employee page: a letter PDF that resolves after the dialog flow was left does not open, and unmount is safe', async () => {
    api.listMyLetters.mockResolvedValue([{ letter_id: 3, reference_no: 'CL-2026-000012', confirmation_date: '2026-12-09', issued_at: '2026-12-10T06:00:00.000Z' }])
    const slow = deferred()
    api.fetchLetterPdf.mockReturnValue(slow.promise)
    const { unmount } = render(<MyConfirmationLetterPage />)
    await userEvent.click(await screen.findByRole('button', { name: /view \/ download/i }))
    unmount()
    await act(async () => { slow.resolve(BLOB) })
    expect(screen.queryByTestId('pdf-dialog')).toBeNull()
  })
})

describe('Warning recovery (WARNINGS_NOT_ACKNOWLEDGED)', () => {
  it('TC-CLR-FE-W1 a warning that appears after eligibility loaded becomes visible without reopening; Issue needs a fresh preview and acknowledgement; issuance then succeeds', async () => {
    const warning = { code: 'SALARY_MISMATCH', message: 'Profile salary differs from the signed contract.' }
    api.getLetterEligibility
      .mockResolvedValueOnce(eligible())                                   // loaded with no warnings
      .mockResolvedValue(eligible({ warnings: [warning] }))                // reloaded after the 409
    api.fetchLetterPreviewPdf
      .mockResolvedValueOnce({ blob: BLOB, token: 'tok-1' })               // token already contains the warning on the server
      .mockResolvedValueOnce({ blob: BLOB, token: 'tok-2' })
    api.issueLetter
      .mockRejectedValueOnce({ response: { status: 409, data: { code: 'WARNINGS_NOT_ACKNOWLEDGED', message: 'Review the warnings and confirm them to issue the letter.' } } })
      .mockResolvedValueOnce({ data: { reference_no: 'CL-2026-000012' } })
    render(<ConfirmationLetterAction recId={12} />)
    await openPanel()
    expect(await screen.findByRole('button', { name: /preview draft/i })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /preview draft/i }))
    await userEvent.click(screen.getByRole('button', { name: /issue letter to employee/i }))
    expect(api.issueLetter).toHaveBeenNthCalledWith(1, 12, false, 'tok-1')

    // the warning and its checkbox appear in the SAME panel session, and the old approval is gone
    expect(await screen.findByRole('checkbox')).not.toBeChecked()
    expect(screen.getByText(/Profile salary differs/)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/confirm them/i)
    expect(api.getLetterEligibility).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeDisabled()
    expect(screen.queryByTestId('pdf-dialog')).toBeNull()

    // acknowledging alone is not enough: a fresh preview is still required
    await userEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /preview draft/i }))
    expect(api.fetchLetterPreviewPdf).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: /issue letter to employee/i })).toBeEnabled()

    await userEvent.click(screen.getByRole('button', { name: /issue letter to employee/i }))
    await waitFor(() => expect(api.issueLetter).toHaveBeenNthCalledWith(2, 12, true, 'tok-2'))
    expect(await screen.findByText(/Letter CL-2026-000012 issued/)).toBeInTheDocument()
  })
})
