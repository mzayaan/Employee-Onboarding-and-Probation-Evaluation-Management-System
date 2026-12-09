// =============================================================================
// src/hooks/useWorkSchedules.js
// Loads the shared schedule catalogue. status: 'loading' | 'ready' | 'error'.
// FR-04, FR-12 | Objective 1
// =============================================================================
import { useEffect, useState } from 'react'
import { getWorkSchedules } from '@/api/workScheduleApi'

export default function useWorkSchedules() {
  const [state, setState] = useState({ status: 'loading', catalogue: null })
  useEffect(() => {
    let cancelled = false
    getWorkSchedules()
      .then((catalogue) => { if (!cancelled) setState({ status: 'ready', catalogue }) })
      .catch(() => { if (!cancelled) setState({ status: 'error', catalogue: null }) })
    return () => { cancelled = true }
  }, [])
  return state
}
