// =============================================================================
// src/components/shared/PdfPreviewDialog.jsx
// Authenticated PDF preview. The PDF arrives as a Blob fetched with the user's
// bearer token; it is shown from an object URL that is revoked when the dialog
// closes. "Download" saves that same Blob on the client: no further server call.
// =============================================================================

import { useEffect, useState } from 'react'
import { FileDown, X } from 'lucide-react'

export default function PdfPreviewDialog({ blob, fileName, title = 'Report preview', onClose }) {
  const [url, setUrl] = useState(null)

  useEffect(() => {
    if (!blob) return undefined
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => {
      URL.revokeObjectURL(objectUrl)
      setUrl(null)
    }
  }, [blob])

  if (!blob) return null

  const handleSave = () => {
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = href
    a.download = fileName || 'report.pdf'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(href)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
    >
      <div className="flex h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileDown className="h-3.5 w-3.5" /> Download PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {url && <iframe title={title} src={url} className="h-full w-full flex-1" />}
      </div>
    </div>
  )
}
