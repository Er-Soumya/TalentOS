import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarClock, CheckCircle2, ClipboardList, ThumbsUp } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Card, SectionCard, StatCard } from '../components/ui'
import { SECTIONS, fmtDate, fmtTime, initials, scoreTone } from '../data/utils'

// Landing page of a panelist
export default function PanelHome() {
  const { user, toast } = useApp()
  const nav = useNavigate()
  const [d, setD] = useState(null)
  useEffect(() => { api.get('/api/panel/summary').then(setD).catch((e) => toast(e.message)) }, [toast])
  const h = new Date().getHours()
  const greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
  const s = d?.stats

  const Row = ({ r, done }) => (
    <button onClick={() => nav(`/my-interviews/${r.id}`)} className="flex w-full items-center gap-3 rounded-xl border border-line p-3 text-left transition hover:bg-surface">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{initials(r.candidate)}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{r.candidate}</span><span className="block truncate text-xs text-muted">{r.role} · {r.opportunity_code} · {SECTIONS[r.round].label} round</span></span>
      {done ? <span className={`text-xs font-bold ${scoreTone(r.score).text}`}>{r.rating} · {Math.round(r.score)}</span>
        : <span className="text-right text-xs text-muted">{r.scheduled_date ? <>{fmtDate(r.scheduled_date)}<br />{r.scheduled_time ? fmtTime(r.scheduled_time) : ''}</> : 'Not scheduled'}</span>}
    </button>
  )

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Panelist workspace</p>
        <h2 className="text-[28px] font-extrabold leading-tight tracking-tight">{greet}, <span className="text-brand-600">{user.name}</span> 👋</h2>
        <p className="mt-0.5 text-sm text-muted">Here are the interviews waiting for you and how your recent ones went.</p>
      </div>
      <div className="grid grid-cols-4 gap-3">
        <StatCard icon={CalendarClock} tone="amber" label="Waiting for you" value={s?.pending ?? '—'} />
        <StatCard icon={CheckCircle2} tone="green" label="Completed" value={s?.completed ?? '—'} />
        <StatCard icon={ThumbsUp} tone="blue" label="Recommended" value={s?.recommended ?? '—'} />
        <StatCard icon={ClipboardList} tone="violet" label="Average score" value={s?.avg_score ?? '—'} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <SectionCard icon={CalendarClock} title="Upcoming interviews" subtitle="Assigned to you and not finished yet">
          <div className="space-y-2">
            {(d?.upcoming || []).map((r) => <Row key={r.id} r={r} />)}
            {d && !d.upcoming.length && <p className="py-8 text-center text-sm text-muted">Nothing waiting. New assignments from HR will show up here.</p>}
          </div>
        </SectionCard>
        <SectionCard icon={CheckCircle2} title="Recently completed" subtitle="Your latest recommendations">
          <div className="space-y-2">
            {(d?.recent || []).map((r) => <Row key={r.id} r={r} done />)}
            {d && !d.recent.length && <p className="py-8 text-center text-sm text-muted">You have not completed an interview yet.</p>}
          </div>
        </SectionCard>
      </div>
    </div>
  )
}
