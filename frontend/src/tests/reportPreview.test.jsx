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

  it('TC-R6-FE-003b: a dropped connection is reported as unreachable, not as a missing checkpoint', async () => {
    get.mockRejectedValue(new Error('Network Error'))
    const { result } = renderHook(() => useReportPreview())
    await act(async () => { await result.current.openPreview(5, 'r.pdf') })
    expect(result.current.error).toMatch(/Could not reach the server/i)
    expect(result.current.preview).toBeNull()
  })

  it('TC-R6-FE-003c: a 400 (no completed checkpoint) keeps the checkpoint hint', async () => {
    get.mockRejectedValue({ response: { status: 400, data: new Blob(['{}']) } })
    const { result } = renderHook(() => useReportPreview())
    await act(async () => { await result.current.openPreview(5, 'r.pdf') })
    expect(result.current.error).toMatch(/checkpoint/i)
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


describe('Independent review preview races', () => {
  function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
  it('Independent review: older report response cannot replace the most recently requested employee',async()=>{
    const a=deferred(), b=new Blob(['report B']);
    get.mockImplementation(url=>url.endsWith('/1')?a.promise:Promise.resolve({data:b}));
    const {result}=renderHook(()=>useReportPreview());
    let pendingA;
    act(()=>{pendingA=result.current.openPreview(1,'A.pdf');});
    await act(async()=>{await result.current.openPreview(2,'B.pdf');});
    expect(result.current.preview.fileName).toBe('B.pdf');
    await act(async()=>{a.resolve({data:new Blob(['report A'])});await pendingA;});
    console.log('REPRO_STALE_PREVIEW',result.current.preview.fileName);
    expect(result.current.preview.fileName).toBe('B.pdf');
  });
  it('Independent review: closing a preview prevents an older pending response reopening it',async()=>{
    const a=deferred();
    get.mockImplementation(url=>url.endsWith('/1')?a.promise:Promise.resolve({data:new Blob(['B'])}));
    const {result}=renderHook(()=>useReportPreview());
    let pendingA;
    act(()=>{pendingA=result.current.openPreview(1,'A.pdf');});
    await act(async()=>{await result.current.openPreview(2,'B.pdf');});
    act(()=>result.current.closePreview());
    await act(async()=>{a.resolve({data:new Blob(['A'])});await pendingA;});
    expect(result.current.preview).toBeNull();
  });
  it('Independent review: completion of an older request must not clear a newer loading state',async()=>{
    const a=deferred(),b=deferred();
    get.mockImplementation(url=>url.endsWith('/1')?a.promise:b.promise);
    const {result}=renderHook(()=>useReportPreview());
    let pendingA,pendingB;
    act(()=>{pendingA=result.current.openPreview(1,'A.pdf');});
    act(()=>{pendingB=result.current.openPreview(2,'B.pdf');});
    await act(async()=>{a.resolve({data:new Blob(['A'])});await pendingA;});
    const observed=result.current.busyId;
    await act(async()=>{b.resolve({data:new Blob(['B'])});await pendingB;});
    console.log('REPRO_STALE_BUSY',observed);
    expect(observed).toBe(2);
  });
});
