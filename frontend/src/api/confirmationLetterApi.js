// =============================================================================
// src/api/confirmationLetterApi.js
// Employee-facing confirmation letter (separate from the internal evaluation report, reportApi.js).
// HR_ADMIN: eligibility, preview, issue, list, open. NEW_EMPLOYEE: own letters only. SYSTEM_ADMIN: company details.
// PDFs are fetched with the authenticated Axios instance as Blobs; there are no public file URLs.
// FR-15, FR-16 | Objectives 1 and 3
// =============================================================================

import api from './axiosInstance'

const BASE = '/confirmation-letters'

export const getLetterSettings    = async () => (await api.get(`${BASE}/settings`)).data.data
export const saveLetterSettings   = async (body) => (await api.put(`${BASE}/settings`, body)).data.data
export const getLetterEligibility = async (recId) => (await api.get(`${BASE}/eligibility/${recId}`)).data.data
export const issueLetter = async (recId, acknowledgeWarnings = false, previewToken = null) =>
  (await api.post(`${BASE}/issue/${recId}`, { acknowledge_warnings: acknowledgeWarnings === true, preview_token: previewToken })).data
export const listMyLetters        = async () => (await api.get(`${BASE}/mine`)).data.data
export const listIssuedLetters    = async (profileId) =>
  (await api.get(BASE, profileId ? { params: { profile_id: profileId } } : undefined)).data.data

/**
 * Watermarked draft PDF (HR only). Nothing is stored. Resolves { blob, token }: the token is the server's
 * X-Letter-Preview-Token header (exposed through CORS) and must be sent back when issuing.
 */
export const fetchLetterPreviewPdf = async (recId) => {
  const res = await api.get(`${BASE}/preview/${recId}`, { responseType: 'blob' })
  return { blob: res.data, token: res.headers?.['x-letter-preview-token'] || null }
}
/** Issued letter PDF. The server re-checks ownership on every request. */
export const fetchLetterPdf = async (letterId) =>
  (await api.get(`${BASE}/${letterId}/pdf`, { responseType: 'blob' })).data

const blobText = (blob) => (typeof blob.text === 'function'
  ? blob.text()
  : new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsText(blob) }))

/**
 * A readable message from an Axios error. Blob responses carry their JSON body as a Blob, so it is read here.
 * 503 LETTER_TABLES_NOT_INSTALLED is reported as { notInstalled: true } so pages can stay usable.
 */
export async function readLetterError(err, fallback = 'The request failed.') {
  if (!err?.response) return { message: 'Could not reach the server. Check your connection and try again.', status: 0 }
  let body = err.response.data
  try {
    if (typeof Blob !== 'undefined' && body instanceof Blob) body = JSON.parse(await blobText(body))
  } catch { body = null }
  const status = err.response.status
  return {
    status,
    code: body?.code,
    notInstalled: status === 503 && body?.code === 'LETTER_TABLES_NOT_INSTALLED',
    message: body?.message || fallback,
  }
}
