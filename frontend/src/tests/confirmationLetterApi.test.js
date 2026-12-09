// Preview token transport: the authenticated client reads X-Letter-Preview-Token and sends it back on issue.
// (Server side: the header is listed in CORS exposedHeaders; see backend TC-CLR-F1.)
import { describe, it, expect, vi, beforeEach } from 'vitest'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/api/axiosInstance', () => ({ default: http }))
import { fetchLetterPreviewPdf, issueLetter } from '@/api/confirmationLetterApi'

beforeEach(() => { http.get.mockReset(); http.post.mockReset() })

describe('confirmationLetterApi preview token', () => {
  it('TC-CLR-FE-T1 returns the blob and the token header (axios lower-cases header names)', async () => {
    const blob = new Blob(['%PDF'])
    http.get.mockResolvedValue({ data: blob, headers: { 'x-letter-preview-token': 'abc123' } })
    await expect(fetchLetterPreviewPdf(12)).resolves.toEqual({ blob, token: 'abc123' })
    expect(http.get).toHaveBeenCalledWith('/confirmation-letters/preview/12', { responseType: 'blob' })
  })
  it('TC-CLR-FE-T2 a response without the header (for example one the browser hid) yields a null token', async () => {
    http.get.mockResolvedValue({ data: new Blob(['%PDF']), headers: {} })
    expect((await fetchLetterPreviewPdf(12)).token).toBeNull()
  })
  it('TC-CLR-FE-T3 issue posts the acknowledgement and the preview token', async () => {
    http.post.mockResolvedValue({ data: { success: true } })
    await issueLetter(12, true, 'abc123')
    expect(http.post).toHaveBeenCalledWith('/confirmation-letters/issue/12', { acknowledge_warnings: true, preview_token: 'abc123' })
    await issueLetter(12)
    expect(http.post).toHaveBeenLastCalledWith('/confirmation-letters/issue/12', { acknowledge_warnings: false, preview_token: null })
  })
})
