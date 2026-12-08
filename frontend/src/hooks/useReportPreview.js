// =============================================================================
// src/hooks/useReportPreview.js
// Fetch the internal evaluation report once (authenticated) and expose it for
// preview. Used by the HR pages only; the server rejects every other role.
//
// Only the most recent request may update preview, error and loading state.
// Closing the preview or unmounting invalidates any request still in flight,
// so an older response can neither replace a newer employee's report nor
// reopen a closed preview.
// =============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchReportPdf } from '@/api/reportApi'

export default function useReportPreview() {
  const [busyId,  setBusyId]  = useState(null)
  const [error,   setError]   = useState('')
  const [preview, setPreview] = useState(null) // { blob, fileName }
  const latestRequest = useRef(0)

  // Invalidate outstanding requests on unmount.
  useEffect(() => () => { latestRequest.current += 1 }, [])

  const openPreview = useCallback(async (periodId, fileName) => {
    if (!periodId) return
    const requestId = ++latestRequest.current
    const isLatest = () => requestId === latestRequest.current
    setBusyId(periodId)
    setError('')
    try {
      const blob = await fetchReportPdf(periodId)
      if (!isLatest()) return
      setPreview({ blob, fileName })
    } catch (err) {
      if (!isLatest()) return
      const status = err?.response?.status
      // The error body arrives as a Blob (responseType 'blob'), so it is not parsed here.
      setError(
        !err?.response
          ? 'Could not reach the server. Check your connection and try again.'
          : status === 403
            ? 'Access denied, or the Director has not yet approved this recommendation.'
            : 'Failed to load the report. Ensure at least one checkpoint has been completed.'
      )
    } finally {
      if (isLatest()) setBusyId(null)
    }
  }, [])

  const closePreview = useCallback(() => {
    latestRequest.current += 1   // drop any response still in flight
    setPreview(null)
    setBusyId(null)
  }, [])

  return { busyId, error, preview, openPreview, closePreview, clearError: () => setError('') }
}
