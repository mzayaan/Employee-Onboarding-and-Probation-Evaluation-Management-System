// =============================================================================
// src/pages/admin/CompanyLetterSettingsPage.jsx
// System Administrator: legal company identity and authorised signatory printed on confirmation letters.
// Nothing is pre-filled and every field is optional: letters are previewed and issued without them, and any detail
// left blank is simply left off the letter.
// FR-15, FR-16, FR-18 | NFR-08 | Objectives 1 and 3
// =============================================================================

import { useEffect, useState } from 'react'
import AppShell from '@/components/shared/AppShell'
import { getLetterSettings, saveLetterSettings, readLetterError } from '@/api/confirmationLetterApi'

const FIELDS = [
  ['legal_name', 'Legal company name (optional)', false],
  ['registered_address', 'Registered address (optional)', false],
  ['registration_number', 'Registration number (optional)', false],
  ['signatory_name', 'Authorised signatory name (optional)', false],
  ['signatory_title', 'Authorised signatory title (optional)', false],
]

export default function CompanyLetterSettingsPage() {
  const [form, setForm]     = useState({})
  const [status, setStatus] = useState(null)   // { complete, missing, message }
  const [msg, setMsg]       = useState({ kind: '', text: '' })
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)

  const apply = (d) => {
    setForm(Object.fromEntries(FIELDS.map(([k]) => [k, d[k] ?? ''])))
    setStatus({ complete: d.complete, missing: d.missing || [], message: d.message })
  }

  useEffect(() => {
    let live = true
    ;(async () => {
      try { const d = await getLetterSettings(); if (live) apply(d) }
      catch (err) { const e = await readLetterError(err, 'Could not load company letter details.'); if (live) setMsg({ kind: 'error', text: e.message }) }
      finally { if (live) setLoaded(true) }
    })()
    return () => { live = false }
  }, [])

  const save = async (e) => {
    e.preventDefault()
    setSaving(true); setMsg({ kind: '', text: '' })
    try {
      apply(await saveLetterSettings(form))
      setMsg({ kind: 'ok', text: 'Company letter details saved.' })
    } catch (err) { setMsg({ kind: 'error', text: (await readLetterError(err, 'Saving failed.')).message }) }
    finally { setSaving(false) }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Company letter details</h1>
          <p className="mt-1 text-sm text-slate-500">
            Optional: the company name, address and authorised signatory printed on employee confirmation letters.
            Enter the details exactly as the company uses them. Letters already issued are never changed by later edits.
          </p>
        </div>
        {status && !status.complete && (
          <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
            {status.message || 'These details are optional.'} Details left blank are left off the letter; nothing is filled in for you.
          </div>
        )}
        {msg.text && (
          <div role={msg.kind === 'error' ? 'alert' : 'status'} className={`rounded-lg border p-4 text-sm ${msg.kind === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-green-200 bg-green-50 text-green-700'}`}>{msg.text}</div>
        )}
        <form onSubmit={save} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          {FIELDS.map(([key, label, required]) => (
            <div key={key}>
              <label htmlFor={key} className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
              {key === 'registered_address'
                ? <textarea id={key} rows={3} maxLength={500} value={form[key] ?? ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" required={required} />
                : <input id={key} type="text" maxLength={key === 'legal_name' ? 200 : key === 'registration_number' ? 60 : 150} value={form[key] ?? ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" required={required} />}
            </div>
          ))}
          <button type="submit" disabled={saving || !loaded} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50">{saving ? 'Saving…' : 'Save details'}</button>
        </form>
      </div>
    </AppShell>
  )
}
