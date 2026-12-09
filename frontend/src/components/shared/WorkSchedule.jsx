// =============================================================================
// src/components/shared/WorkSchedule.jsx
// The fixed company schedule for a weekly-hours value, from the single catalogue
// (GET /api/work-schedules). Used on HR create/edit/detail, My Profile and the employee
// dashboard so every screen shows the same days, start, finish and breaks.
//
// Honest states: loading, catalogue unavailable, no hours recorded, hours that are not one
// of the options (needs configuration). A schedule is never guessed or computed here.
//
// variant="full"    labelled table-style detail
//         "compact" one line (dashboard / inline preview)
// FR-04, FR-12 | Objective 1
// =============================================================================
import { CalendarClock } from 'lucide-react'
import useWorkSchedules from '@/hooks/useWorkSchedules'
import { resolveSchedule, formatDays, formatBreaks, formatMinutes } from '@/lib/workSchedule'

const Note = ({ children, tone = 'slate' }) => (
  <p className={`text-xs ${tone === 'amber' ? 'text-amber-700' : 'text-slate-500'}`} data-testid="work-schedule-note">{children}</p>
)

export default function WorkSchedule({ hours, variant = 'full', title = 'Working schedule' }) {
  const { status, catalogue } = useWorkSchedules()

  let body
  if (status === 'loading') {
    body = <Note>Loading working schedule…</Note>
  } else if (status === 'error') {
    body = <Note tone="amber">Working schedule unavailable: the company schedule table could not be loaded.</Note>
  } else {
    const r = resolveSchedule(catalogue, hours)
    if (r.state === 'missing') {
      body = <Note>No weekly working hours are recorded, so no schedule can be shown.</Note>
    } else if (r.state === 'unsupported') {
      body = (
        <Note tone="amber">
          {r.hours} hours per week is not one of the company schedule options. No schedule is defined for it (needs configuration).
        </Note>
      )
    } else {
      const s = r.schedule
      const breaks = formatBreaks(s).join('; ')
      if (variant === 'compact') {
        body = (
          <p className="text-sm text-slate-700" data-testid="work-schedule-compact">
            {formatDays(s.working_days)}, <strong>{s.start}</strong> to <strong>{s.finish}</strong>; {breaks}; {s.weekly_hours} h per week
          </p>
        )
      } else {
        body = (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2" data-testid="work-schedule-detail">
            <div><dt className="text-xs text-slate-400">Working days</dt><dd className="text-slate-700">{formatDays(s.working_days)}</dd></div>
            <div><dt className="text-xs text-slate-400">Start time</dt><dd className="text-slate-700">{s.start}</dd></div>
            <div><dt className="text-xs text-slate-400">Finish time</dt><dd className="text-slate-700">{s.finish}</dd></div>
            <div><dt className="text-xs text-slate-400">Breaks</dt><dd className="text-slate-700">{breaks}</dd></div>
            <div><dt className="text-xs text-slate-400">Work per day</dt><dd className="text-slate-700">{formatMinutes(s.work_minutes_per_day)}</dd></div>
            <div><dt className="text-xs text-slate-400">Work per week</dt><dd className="text-slate-700">{formatMinutes(s.weekly_work_minutes)} ({s.arithmetic})</dd></div>
          </dl>
        )
      }
      body = (<>{body}<p className="mt-1 text-xs text-slate-400">{catalogue.policy_note}</p></>)
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3" data-testid="work-schedule">
      <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <CalendarClock className="h-3.5 w-3.5" /> {title}
      </p>
      {body}
    </div>
  )
}
