// =============================================================================
// src/hooks/useReportPreview.js
// Fetch the internal evaluation report once (authenticated) and expose it for
// preview. Used by the HR pages only; the server rejects every other role.
// =============================================================================

import { useCallback, useState } from 'react'
import { fetchReportPdf } from '@/api/reportApi'

export default function useReportPreview() {
  const [busyId,  setBusyId]  = useState(null)
  const [error,   setError]   = useState('')
  const [preview, setPreview] = useState(null) // { blob, fileName }

  const openPreview = useCallback(async (periodId, fileName) => {
    if (!periodId) return
    setBusyId(periodId)
    setError('')
    try {
      const blob = await fetchReportPdf(periodId)
      setPreview({ blob, fileName })
    } catch (err) {
      const status = err?.response?.status
      setError(
        status === 403
          ? 'Access denied, or the Director has not yet approved this recommendation.'
          : (err?.response?.data?.message || 'Failed to load the report. Ensure at least one checkpoint has been completed.')
      )
    } finally {
      setBusyId(null)
    }
  }, [])

  const closePreview = useCallback(() => setPreview(null), [])

  return { busyId, error, preview, openPreview, closePreview, clearError: () => setError('') }
}
