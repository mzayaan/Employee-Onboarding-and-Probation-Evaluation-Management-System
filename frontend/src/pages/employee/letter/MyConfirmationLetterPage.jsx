// =============================================================================
// src/pages/employee/letter/MyConfirmationLetterPage.jsx
// New Employee: the employee's own issued confirmation letter(s). The server returns only letters the
// signed-in employee owns and re-checks ownership on every PDF request.
// FR-15, FR-16 | NFR-03 | Objectives 1 and 3
// =============================================================================

import { useEffect, useRef, useState } from 'react'
import { FileText, Loader2 } from 'lucide-react'
import AppShell from '@/components/shared/AppShell'
import PdfPreviewDialog from '@/components/shared/PdfPreviewDialog'
import { listMyLetters, fetchLetterPdf, readLetterError } from '@/api/confirmationLetterApi'

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-MU', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Indian/Mauritius' }) : '—')

export default function MyConfirmationLetterPage() {
  const [letters, setLetters] = useState(null)
  const [error, setError]     = useState('')
  const [busyId, setBusyId]   = useState(null)
  const [pdf, setPdf]         = useState(null)
  const seq = useRef(0)   // advanced on close and unmount so an obsolete PDF response never opens

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const rows = await listMyLetters()
        if (live) setLetters(rows || [])
      } catch (err) {
        const e = await readLetterError(err, 'Could not load your confirmation letter.')
        if (live) { setLetters([]); setError(e.notInstalled ? '' : e.message) }
      }
    })()
    return () => { live = false }
  }, [])

  useEffect(() => () => { seq.current += 1 }, [])

  const open = async (l) => {
    const mine = ++seq.current
    const live = () => mine === seq.current
    setBusyId(l.letter_id); setError('')
    try {
      const blob = await fetchLetterPdf(l.letter_id)
      if (!live()) return
      setPdf({ blob, fileName: `confirmation-letter-${l.reference_no}.pdf`, title: `Confirmation letter ${l.reference_no}` })
    } catch (err) {
      const e = await readLetterError(err, 'Could not open the letter.')
      if (live()) setError(e.message)
    } finally {
      if (live()) setBusyId(null)
    }
  }
  const closePdf = () => { seq.current += 1; setPdf(null); setBusyId(null) }

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Confirmation Letter</h1>
          <p className="mt-1 text-sm text-slate-500">Your employment confirmation letter, once HR has issued it.</p>
        </div>
        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {letters === null && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}
        {letters && letters.length === 0 && !error && (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">No confirmation letter has been issued to you yet.</p>
        )}
        {letters && letters.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
            {letters.map((l) => (
              <li key={l.letter_id} className="flex items-center justify-between gap-4 px-6 py-4">
                <div>
                  <p className="font-medium text-slate-800">Confirmation of Employment</p>
                  <p className="text-xs text-slate-500">Reference {l.reference_no} · confirmed {fmtDate(l.confirmation_date)} · issued {fmtDate(l.issued_at)}</p>
                </div>
                <button type="button" disabled={busyId === l.letter_id} onClick={() => open(l)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  {busyId === l.letter_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} View / download
                </button>
              </li>
            ))}
          </ul>
        )}
        {pdf && <PdfPreviewDialog blob={pdf.blob} fileName={pdf.fileName} title={pdf.title} onClose={closePdf} />}
      </div>
    </AppShell>
  )
}
