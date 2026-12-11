// =============================================================================
// src/components/letters/ConfirmationLetterAction.jsx
// HR_ADMIN: employee confirmation letter for one Director-approved CONFIRM recommendation.
// Flow: check eligibility -> preview the watermarked draft -> explicit issue. Previewing never publishes.
// The preview returns a server token that is sent back on issue; if the details changed since the preview the
// server answers 409 and HR must preview again (approval and warning acknowledgement are cleared).
// Loads nothing until the button is used, so the host page is unaffected if the letter tables are absent.
//
// Obsolete responses: every asynchronous step carries the sequence number current when it started. Closing,
// reopening, changing recommendation or unmounting advances the sequence, so a response that arrives later
// (success, failure or finally) changes nothing.
// FR-15, FR-16 | Objectives 1 and 3
// =============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, Loader2, X, AlertCircle, CheckCircle2 } from 'lucide-react'
import PdfPreviewDialog from '@/components/shared/PdfPreviewDialog'
import {
  getLetterEligibility, fetchLetterPreviewPdf, fetchLetterPdf, issueLetter, readLetterError,
} from '@/api/confirmationLetterApi'

const fmtDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''))
  if (!m) return iso || '—'
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`
}

// Server answers after which the preview approval is no longer valid: the details changed, no preview was
// sent, or a warning now applies that the panel had not shown. All reload the current particulars.
const STALE_CODES = ['PREVIEW_STALE', 'PREVIEW_REQUIRED', 'WARNINGS_NOT_ACKNOWLEDGED']

export default function ConfirmationLetterAction({ recId, employeeName = 'employee' }) {
  const [open, setOpen]         = useState(false)
  const [loading, setLoading]   = useState(false)
  const [busy, setBusy]         = useState(false)
  const [info, setInfo]         = useState(null)    // eligibility data
  const [error, setError]       = useState('')
  const [notInstalled, setNotInstalled] = useState(false)
  const [previewToken, setPreviewToken] = useState(null)   // set only by a completed preview of THIS panel
  const [ack, setAck]           = useState(false)
  const [pdf, setPdf]           = useState(null)    // { blob, fileName, title }
  const [issuedNote, setIssuedNote] = useState('')
  const [staleNote, setStaleNote]   = useState('')

  const seq = useRef(0)
  // Advance the sequence: every request started earlier becomes obsolete.
  const invalidate = useCallback(() => { seq.current += 1 }, [])
  const begin = () => { seq.current += 1; return seq.current }

  const resetPanelState = useCallback(() => {
    setLoading(false); setBusy(false); setInfo(null); setError(''); setNotInstalled(false)
    setPreviewToken(null); setAck(false); setPdf(null); setIssuedNote(''); setStaleNote('')
  }, [])

  // A different recommendation, or unmounting, ends the current session.
  useEffect(() => {
    invalidate(); setOpen(false); resetPanelState()
    return () => { invalidate() }
  }, [recId, invalidate, resetPanelState])

  const slug = String(employeeName).toLowerCase().replace(/[^a-z0-9]+/g, '-')

  const load = async (mine = begin()) => {
    const live = () => mine === seq.current
    setLoading(true); setError(''); setNotInstalled(false); setIssuedNote('')
    try {
      const data = await getLetterEligibility(recId)
      if (!live()) return
      setInfo(data)
    } catch (err) {
      const e = await readLetterError(err, 'Could not check letter eligibility.')
      if (!live()) return
      if (e.notInstalled) setNotInstalled(true)
      setError(e.message); setInfo(null)
    } finally {
      if (live()) setLoading(false)
    }
  }

  const openPanel = () => {
    const mine = begin()
    resetPanelState()
    setOpen(true)
    void load(mine)
  }
  const closePanel = () => { invalidate(); setOpen(false); resetPanelState() }

  const doPreview = async () => {
    const mine = begin()
    const live = () => mine === seq.current
    setBusy(true); setError(''); setStaleNote(''); setPreviewToken(null)
    try {
      const { blob, token } = await fetchLetterPreviewPdf(recId)
      if (!live()) return
      if (!token) { setError('The server did not return a preview token. Nothing can be issued; try the preview again.'); return }
      setPdf({ blob, fileName: `confirmation-letter-preview-${slug}.pdf`, title: 'Confirmation letter: draft preview (not issued)' })
      setPreviewToken(token)
    } catch (err) {
      const e = await readLetterError(err, 'Could not render the preview.')
      if (live()) setError(e.message)
    } finally {
      if (live()) setBusy(false)
    }
  }

  const doIssue = async () => {
    if (busy || !previewToken) return
    const mine = begin()
    const live = () => mine === seq.current
    setBusy(true); setError('')
    try {
      const res = await issueLetter(recId, ack, previewToken)
      if (!live()) return
      const note = res.already_issued
        ? `This letter was already issued (${res.data.reference_no}).`
        : `Letter ${res.data.reference_no} issued. The employee can now open it.`
      await load(mine)
      if (live()) setIssuedNote(note)
    } catch (err) {
      const e = await readLetterError(err, 'Issuing the letter failed. Nothing was issued.')
      if (!live()) return
      if (STALE_CODES.includes(e.code)) {
        // The details changed after the preview: drop the approval and the acknowledgement, show the new state.
        setPreviewToken(null); setAck(false); setPdf(null)
        setStaleNote(e.message)
        await load(mine)
      } else {
        setError(e.message)
      }
    } finally {
      if (live()) setBusy(false)
    }
  }

  const openIssued = async () => {
    const mine = begin()
    const live = () => mine === seq.current
    setBusy(true); setError('')
    try {
      const blob = await fetchLetterPdf(info.already_issued.letter_id)
      if (!live()) return
      setPdf({ blob, fileName: `confirmation-letter-${info.already_issued.reference_no}.pdf`, title: `Confirmation letter ${info.already_issued.reference_no}` })
    } catch (err) {
      const e = await readLetterError(err, 'Could not open the issued letter.')
      if (live()) setError(e.message)
    } finally {
      if (live()) setBusy(false)
    }
  }

  const warnings = info?.warnings || []
  const previewed = previewToken != null
  const canIssue = info?.eligible && previewed && (warnings.length === 0 || ack) && !busy

  return (
    <>
      <button
        type="button"
        onClick={openPanel}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
      >
        <FileText className="h-3.5 w-3.5" /> Confirmation letter
      </button>

      {open && (
        <div role="dialog" aria-modal="true" aria-label="Confirmation letter" className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h2 className="text-sm font-semibold text-slate-800">Employee confirmation letter</h2>
              <button type="button" aria-label="Close" onClick={closePanel} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-4 px-5 py-4 text-sm text-slate-700">
              <p className="text-xs text-slate-500">
                This is the letter the employee receives. It is separate from the internal HR evaluation report and
                contains no evaluation results.
              </p>

              {loading && <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Checking eligibility…</p>}

              {staleNote && (
                <div role="alert" className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-800 ring-1 ring-amber-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" /> <span>{staleNote}</span>
                </div>
              )}
              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" /> <span>{error}</span>
                </div>
              )}
              {notInstalled && <p className="text-xs text-slate-500">Other pages are not affected. Confirmation letters become available once the prepared migration is applied.</p>}
              {issuedNote && (
                <div className="flex items-start gap-2 rounded-lg bg-green-50 px-3 py-2 text-green-700 ring-1 ring-green-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" /> <span>{issuedNote}</span>
                </div>
              )}

              {info?.already_issued && (
                <div className="space-y-2">
                  <p>Issued as <strong>{info.already_issued.reference_no}</strong>, confirmation date {fmtDate(info.already_issued.confirmation_date)}.</p>
                  <button type="button" disabled={busy} onClick={openIssued} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50">Open issued letter</button>
                </div>
              )}

              {info && !info.already_issued && info.blocking.length > 0 && (
                <div className="space-y-2">
                  <p className="font-medium text-slate-800">A letter cannot be issued yet:</p>
                  <ul className="list-disc space-y-1 pl-5 text-red-700">
                    {info.blocking.map((b) => <li key={`${b.code}-${b.message}`}>{b.message}</li>)}
                  </ul>
                </div>
              )}

              {info?.eligible && (
                <div className="space-y-3">
                  <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1 rounded-lg bg-slate-50 p-3 text-xs">
                    <dt className="text-slate-500">Employee</dt><dd>{info.particulars?.employee?.name}</dd>
                    <dt className="text-slate-500">Job title</dt><dd>{info.particulars?.job_title}</dd>
                    <dt className="text-slate-500">Confirmation date</dt><dd>{fmtDate(info.particulars?.confirmation_date)}</dd>
                    <dt className="text-slate-500">Contract term</dt><dd>{info.particulars?.contract_term?.text}</dd>
                    <dt className="text-slate-500">Basic monthly salary</dt><dd>{info.particulars?.salary_text}</dd>
                    <dt className="text-slate-500">Working schedule</dt><dd>{info.particulars?.schedule?.summary}</dd>
                    {(() => {
                      // Company/signatory details are optional: show the row only for the parts that exist.
                      const sig = [info.particulars?.signatory?.name, info.particulars?.signatory?.title]
                        .map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean).join(', ')
                      return sig ? (<><dt className="text-slate-500">Signatory</dt><dd>{sig}</dd></>) : null
                    })()}
                  </dl>
                  {warnings.length > 0 && (
                    <div className="rounded-lg bg-amber-50 p-3 text-amber-800 ring-1 ring-amber-200">
                      <ul className="list-disc space-y-1 pl-5">{warnings.map((w) => <li key={w.code}>{w.message}</li>)}</ul>
                      <label className="mt-2 flex items-center gap-2 text-xs">
                        <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                        I have reviewed these warnings and want to issue the letter.
                      </label>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" disabled={busy} onClick={doPreview} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                      {busy && !previewed ? 'Preparing…' : previewed ? 'Preview again' : 'Preview draft'}
                    </button>
                    <button type="button" disabled={!canIssue} onClick={doIssue} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50">
                      Issue letter to employee
                    </button>
                    {!previewed && <span className="text-xs text-slate-500">Preview the draft before issuing. Previewing does not publish it.</span>}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {pdf && <PdfPreviewDialog blob={pdf.blob} fileName={pdf.fileName} title={pdf.title} onClose={() => { invalidate(); setPdf(null); setBusy(false) }} />}
    </>
  )
}
