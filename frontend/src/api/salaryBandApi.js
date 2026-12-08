// =============================================================================
// src/api/salaryBandApi.js
// Company salary bands. Guidance: HR_ADMIN and SYSTEM_ADMIN. Management and
// settings: SYSTEM_ADMIN only. Enforcement is off unless a System Administrator
// sets an enforcement date; only APPROVED bands are ever applied.
//
// FR-04, FR-18 | Objective 1
// =============================================================================

import api from './axiosInstance'

export const getSalaryGuidance = (jobTitle, date) =>
  api.get('/salary-bands/guidance', { params: { job_title: jobTitle, ...(date ? { date } : {}) } })
    .then((r) => r.data.data)

export const listSalaryBands = (params = {}) =>
  api.get('/salary-bands', { params }).then((r) => r.data)

export const createSalaryBand = (payload) =>
  api.post('/salary-bands', payload).then((r) => r.data)

export const approveSalaryBand = (id) =>
  api.post(`/salary-bands/${id}/approve`).then((r) => r.data)

export const retireSalaryBand = (id) =>
  api.post(`/salary-bands/${id}/retire`).then((r) => r.data)

export const getSalaryPolicySettings = () =>
  api.get('/salary-bands/settings').then((r) => r.data.data)

export const updateSalaryPolicySettings = (payload) =>
  api.put('/salary-bands/settings', payload).then((r) => r.data.data)
