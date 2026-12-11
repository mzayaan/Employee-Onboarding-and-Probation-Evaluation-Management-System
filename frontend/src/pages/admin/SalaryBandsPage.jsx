// =============================================================================
// src/pages/admin/SalaryBandsPage.jsx
// System Administrator — company salary bands and band policy.
//
// * New bands are PROPOSED. A System Administrator approves or retires them.
//   Only APPROVED bands affect salary validation, and only when an enforcement
//   date is set below (off by default). Approving a band does not switch it on.
// * The configured minimum salary is a separate rule (Min. Salary Config page)
//   and always applies.
// * PRB 2026 is a public-sector reference, not a statutory minimum.
//
// FR-04, FR-18 | NFR-03 | Objective 1
// =============================================================================
import { useEffect, useState, useCallback } from 'react'
import { AlertTriangle } from 'lucide-react'
import AppShell from '@/components/shared/AppShell'
import {
  listSalaryBands, createSalaryBand, approveSalaryBand, retireSalaryBand,
  getSalaryPolicySettings, updateSalaryPolicySettings,
} from '@/api/salaryBandApi'

const mur = (n) => `Rs ${Number(n).toLocaleString('en-MU')}`
const today = () => new Date().toISOString().slice(0, 10)
const INPUT = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100'
const EMPTY = { job_title: '', band_min_mur: '', band_max_mur: '', effective_from: today() }
const STATUS_CLS = {
  PROPOSED: 'bg-amber-100 text-amber-800',
  APPROVED: 'bg-green-100 text-green-800',
  RETIRED:  'bg-slate-200 text-slate-600',
}

// The API keeps conditional_progression as stored and derives beyond_maximum_progression (empty for a qualification-bar sentence).
const beyondMaximum = (r) => (r.beyond_maximum_progression !== undefined ? r.beyond_maximum_progression : r.conditional_progression)

export default function SalaryBandsPage() {
  const [bands, setBands] = useState([])
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [settings, setSettings] = useState(null)
  const [draft, setDraft] = useState(null)
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try {
      const [list, s] = await Promise.all([
        listSalaryBands({ ...(status ? { status } : {}), ...(q.trim() ? { q: q.trim() } : {}) }),
        getSalaryPolicySettings(),
      ])
      setBands(list.data)
      setSettings(s)
      setDraft((d) => d || {
        enforcement_from: s.enforcement_from || '', unmapped_title_policy: s.unmapped_title_policy,
        ceiling_policy: s.ceiling_policy, clear_policy: s.clear_policy,
      })
    } catch (e) {
      setError(e?.response?.data?.message || 'Failed to load salary bands.')
    }
  }, [status, q])

  useEffect(() => { void load() }, [load])

  const act = async (fn, okMsg) => {
    setBusy(true); setError(''); setNotice('')
    try { await fn(); setNotice(okMsg); await load() }
    catch (e) { setError(e?.response?.data?.message || 'Request failed.') }
    finally { setBusy(false) }
  }

  const submitBand = (e) => {
    e.preventDefault()
    return act(async () => {
      await createSalaryBand({
        job_title: form.job_title, band_min_mur: Number(form.band_min_mur),
        band_max_mur: Number(form.band_max_mur), effective_from: form.effective_from,
      })
      setForm(EMPTY)
    }, 'Band created as PROPOSED. It has no effect until it is approved and enforcement is switched on.')
  }

  const saveSettings = (e) => {
    e.preventDefault()
    return act(async () => {
      const s = await updateSalaryPolicySettings({ ...draft, enforcement_from: draft.enforcement_from || null })
      setSettings(s)
    }, 'Salary band policy saved.')
  }

  const setD = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }))
  const setF = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Company Salary Bands</h1>
          <p className="mt-1 text-sm text-slate-500">
            Job-title salary bands for HR guidance and optional validation. Bands are versioned by effective date.
          </p>
        </div>

        <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-500" />
          <p>
            PRB 2026 figures are a public-sector pay reference, not a statutory minimum or private-sector pay.
            Proposed bands do nothing until you approve them <em>and</em> set an enforcement date. The configured
            minimum salary is a separate rule that always applies.
          </p>
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</div>}
        {notice && <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">{notice}</div>}

        {/* Policy settings */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-800">Policy</h2>
          <p className="mt-1 text-sm text-slate-500">
            Company-band enforcement is {settings?.enforcement_from ? `on from ${settings.enforcement_from}` : 'OFF'}.
          </p>
          {draft && (
            <form onSubmit={saveSettings} className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600">Enforcement from (blank = off)
                <input type="date" value={draft.enforcement_from} onChange={setD('enforcement_from')} className={INPUT} />
              </label>
              <label className="text-xs font-medium text-slate-600">Job title with no approved band
                <select value={draft.unmapped_title_policy} onChange={setD('unmapped_title_policy')} className={INPUT}>
                  <option value="WARN">Warn and save</option><option value="BLOCK">Block</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600">Salary above the band maximum
                <select value={draft.ceiling_policy} onChange={setD('ceiling_policy')} className={INPUT}>
                  <option value="WARN">Warn and save</option><option value="HARD">Block</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600">Clearing a recorded salary
                <select value={draft.clear_policy} onChange={setD('clear_policy')} className={INPUT}>
                  <option value="ALLOW">Allow</option><option value="BLOCK">Block once enforcement has started</option>
                </select>
              </label>
              <div className="sm:col-span-2">
                <button type="submit" disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                  Save policy
                </button>
              </div>
            </form>
          )}
        </section>

        {/* New band */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-800">Propose a band</h2>
          <form onSubmit={submitBand} className="mt-4 grid gap-4 sm:grid-cols-4">
            <label className="text-xs font-medium text-slate-600 sm:col-span-2">Job title
              <input required value={form.job_title} onChange={setF('job_title')} className={INPUT} />
            </label>
            <label className="text-xs font-medium text-slate-600">Minimum (MUR)
              <input required type="number" min="1" value={form.band_min_mur} onChange={setF('band_min_mur')} className={INPUT} />
            </label>
            <label className="text-xs font-medium text-slate-600">Maximum (MUR)
              <input required type="number" min="1" value={form.band_max_mur} onChange={setF('band_max_mur')} className={INPUT} />
            </label>
            <label className="text-xs font-medium text-slate-600">Effective from
              <input required type="date" value={form.effective_from} onChange={setF('effective_from')} className={INPUT} />
            </label>
            <div className="flex items-end">
              <button type="submit" disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                Create (PROPOSED)
              </button>
            </div>
          </form>
        </section>

        {/* Band list */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-6 py-4">
            <h2 className="mr-auto text-lg font-semibold text-slate-800">Bands ({bands.length})</h2>
            <input aria-label="Search job title" placeholder="Search title" value={q} onChange={(e) => setQ(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm" />
            <select aria-label="Status filter" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
              <option value="">All statuses</option><option>PROPOSED</option><option>APPROVED</option><option>RETIRED</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-2">Job title</th><th className="px-4 py-2">Band</th><th className="px-4 py-2">From</th><th className="px-4 py-2">To</th>
                  <th className="px-4 py-2">Basis</th><th className="px-4 py-2">Status</th><th className="px-4 py-2" /></tr>
              </thead>
              <tbody>
                {bands.map((b) => (
                  <tr key={b.band_id} className="border-t border-slate-100 align-top">
                    <td className="px-4 py-2 font-medium text-slate-800">{b.job_title}</td>
                    <td className="px-4 py-2">{mur(b.band_min_mur)} – {mur(b.band_max_mur)}</td>
                    <td className="px-4 py-2">{b.effective_from}</td>
                    <td className="px-4 py-2">{b.effective_to || '—'}</td>
                    <td className="px-4 py-2 text-xs text-slate-500">
                      {b.mapping_class}{b.prb_scale_key ? ` · PRB ${b.prb_scale_key}` : ''}
                      {(b.references || []).map((r) => r.qualification_bar && (
                        <div key={`qb-${r.reference_id}`}>PRB qualification bar Rs {Number(r.qualification_bar.from).toLocaleString('en-MU')}–{Number(r.qualification_bar.to).toLocaleString('en-MU')} is inside the printed scale (source context, not a company rule).</div>
                      ))}
                      {(b.references || []).map((r) => r.qualification_bar && (
                        <div key={`qc-${r.reference_id}`}>{r.qualification_bar_source_text ? `PRB source context: ${r.qualification_bar_source_text}` : 'No condition for crossing the bar is recorded in the reviewed evidence for this reference.'}</div>
                      ))}
                      {(b.references || []).map((r) => beyondMaximum(r) && (
                        <div key={r.reference_id}>Progression outside band: {beyondMaximum(r)}</div>
                      ))}
                    </td>
                    <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLS[b.status]}`}>{b.status}</span></td>
                    <td className="space-x-2 whitespace-nowrap px-4 py-2 text-right">
                      {b.status === 'PROPOSED' && (
                        <button disabled={busy} onClick={() => act(() => approveSalaryBand(b.band_id), 'Band approved. Enforcement is unchanged.')}
                          className="rounded border border-green-300 px-2 py-1 text-xs text-green-700 hover:bg-green-50">Approve</button>
                      )}
                      {b.status !== 'RETIRED' && (
                        <button disabled={busy} onClick={() => act(() => retireSalaryBand(b.band_id), 'Band retired.')}
                          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">Retire</button>
                      )}
                    </td>
                  </tr>
                ))}
                {bands.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">No bands match.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  )
}
