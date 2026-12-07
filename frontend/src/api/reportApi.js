// =============================================================================
// src/api/reportApi.js
// Internal probation evaluation report (HR_ADMIN only — enforced by the server).
// FR-16 | Objective 3
// =============================================================================

import api from './axiosInstance'

/**
 * Fetches the internal PDF evaluation report for a probation period as a Blob,
 * using the authenticated Axios instance (bearer token). The same Blob is used
 * for the in-app preview and, if the user chooses, saved locally; saving does not
 * make a second server request.
 * @param {number|string} periodId — the ProbationPeriod.period_id
 */
export const fetchReportPdf = async (periodId) => {
  const res = await api.get(`/reports/period/${periodId}`, {
    responseType: 'blob',
  })
  return res.data
}
