// =============================================================================
// src/api/workScheduleApi.js
// The fixed company schedule for each weekly-hours option (read-only, any authenticated role).
// This is the ONLY source of schedule times on the frontend: nothing is hard-coded here, so
// the create form, the edit form, HR detail, My Profile and the dashboard cannot disagree.
// The catalogue is fetched once per page load and shared; a failed fetch is not cached.
// FR-04, FR-12 | Objective 1
// =============================================================================
import api from './axiosInstance'

let cached = null

export const getWorkSchedules = () => {
  if (!cached) {
    cached = api.get('/work-schedules').then((r) => r.data.data).catch((err) => { cached = null; throw err })
  }
  return cached
}

/** Test helper: forget the shared catalogue. */
export const resetWorkSchedulesCache = () => { cached = null }
