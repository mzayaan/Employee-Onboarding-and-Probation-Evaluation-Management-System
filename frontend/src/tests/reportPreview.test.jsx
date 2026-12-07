// =============================================================================
// R6 — internal evaluation report: authenticated preview, then save.
//   - the API helper uses the authenticated Axios instance and a blob response
//   - the preview hook fetches once and maps 403 to a clear message
//   - the dialog shows the blob in an iframe, saves the SAME blob without a
//     second fetch, and revokes its object URLs
// =============================================================================
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, renderHook, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const get = vi.fn()
vi.mock('@/api/axiosInstance', () => ({ default: { get: (...a) => get(...a) } }))

import { fetchReportPdf } from '@/api/reportApi'
import useReportPreview from '@/hooks/useReportPreview'
import PdfPreviewDialog from '@/components/shared/PdfPreviewDialog'

beforeEach(() => {
  get.mockReset()
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-url')
  globalThis.URL.revokeObjectURL = vi.fn()
})

describe('reportApi.fetchReportPdf', () => {
  it('TC-R6-FE-001: requests /reports/period/:id as a blob and returns it', async () => {
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
    get.mockResolvedValue({ data: blob })
    await expect(fetchReportPdf(12)).resolves.toBe(blob)
    expect(get).toHaveBeenCalledWith('/reports/period/12', { responseType: 'blob' })
  })
})

describe('useReportPreview', () => {
  it('TC-R6-FE-002: fetches once and exposes the blob for preview', async () => {
    const blob = new Blob(['x'], { type: 'application/pdf' })
    get.mockResolvedValue({ data: blob })
    const { result } = renderHook(() => useReportPreview())
    await act(async () => { await result.current.openPreview(5, 'r.pdf') })
    expect(get).toHaveBeenCalledTimes(1)
    expect(result.current.preview).toEqual({ blob, fileName: 'r.pdf' })
    expect(result.current.error).toBe('')
    act(() => result.current.closePreview())
    expect(result.current.preview).toBeNull()
  })

  it('TC-R6-FE-003: a 403 produces an access/approval message and no preview', async () => {
    get.mockRejectedValue({ response: { status: 403, data: { message: 'x' } } })
    const { result } = renderHook(() => useReportPreview())
    await act(async () => { await result.current.openPreview(5, 'r.pdf') })
    expect(result.current.preview).toBeNull()
    expect(result.current.error).toMatch(/Access denied|approved/i)
  })

  it('TC-R6-FE-004: no request is made without a period id', async () => {
    const { result } = renderHook(() => useReportPreview())
    await act(async () => { await result.current.openPreview(undefined, 'r.pdf') })
    expect(get).not.toHaveBeenCalled()
  })
})

describe('PdfPreviewDialog', () => {
  it('TC-R6-FE-005: shows the blob in an iframe from an object URL and revokes it on unmount', async () => {
    const blob = new Blob(['x'], { type: 'application/pdf' })
    const { unmount } = render(<PdfPreviewDialog blob={blob} fileName="r.pdf" title="Evaluation report preview" onClose={() => {}} />)
    await waitFor(() => expect(screen.getByTitle('Evaluation report preview').getAttribute('src')).toBe('blob:mock-url'))
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob)
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
  })

  it('TC-R6-FE-006: Download saves the same blob locally and makes no server request', async () => {
    const blob = new Blob(['x'], { type: 'application/pdf' })
    const clicked = []
    const origCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = origCreate(tag)
      if (tag === 'a') el.click = () => clicked.push(el.download)
      return el
    })
    render(<PdfPreviewDialog blob={blob} fileName="probation-report.pdf" onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /Download PDF/i }))
    expect(clicked).toEqual(['probation-report.pdf'])
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob)
    expect(get).not.toHaveBeenCalled()
    document.createElement.mockRestore()
  })

  it('TC-R6-FE-007: renders nothing without a blob and closes on request', async () => {
    const onClose = vi.fn()
    const { container, rerender } = render(<PdfPreviewDialog blob={null} onClose={onClose} />)
    expect(container.firstChild).toBeNull()
    rerender(<PdfPreviewDialog blob={new Blob(['x'])} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: /Close preview/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
