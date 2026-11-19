import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarClock, ExternalLink } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Button, Card, PageHeader, StatCard, cx } from '../components/ui'
import { SECTIONS, fmtDate, fmtTime, initials, scoreTone } from '../data/utils'

export default function MyInterviews() {
  const { toast } = useApp()
  const nav = useNavigate()
  const [rows, setRows] = useState(null)
  const [tab, setTab] = useState('pending')
  useEffect(() => { api.get('/api/panel/assignments').then(setRows).catch((e) => { toast(e.message); setRows([]) }) }, [toast])

  const list = rows || []
  const pending = list.filter((r) => r.status !== 'completed')
  const done = list.filter((r) => r.status === 'completed')
  const shown = tab === 'pending' ? pending : done

  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Panelist" title="My Interviews" subtitle="Interviews that HR assigned to you. Rate the candidate, then recommend or not." />
      <div className="grid grid-cols-3 gap-4">
        <StatCard icon={CalendarClock} tone="amber" label="Waiting for you" value={pending.length} />
        <StatCard icon={CalendarClock} tone="green" label="Completed" value={done.length} />
        <StatCard icon={CalendarClock} tone="blue" label="Recommended by you" value={done.filter((r) => r.recommendation === 'recommended').length} />
      </div>
      <div className="grid w-72 grid-cols-2 rounded-lg bg-surface p-1">
        {[['pending', `Pending (${pending.length})`], ['done', `Completed (${done.length})`]].map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cx('rounded-md py-1.5 text-sm font-semibold', tab === k ? 'bg-white shadow-card' : 'text-muted')}>{l}</button>)}
      </div>

      <div className="grid grid-cols-2 gap-4">
        {shown.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{initials(r.candidate)}</span>
              <div className="min-w-0 flex-1"><div className="truncate text-base font-bold">{r.candidate}</div><div className="truncate text-xs text-muted">{r.title || r.role} · {r.opportunity_code}</div></div>
              <Badge tone="brand">{SECTIONS[r.round].label} round</Badge>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-surface p-2.5"><div className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Role</div><div className="mt-0.5 font-semibold">{r.role}</div></div>
              <div className="rounded-lg bg-surface p-2.5"><div className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Scheduled</div><div className="mt-0.5 font-semibold">{r.scheduled_date ? `${fmtDate(r.scheduled_date)}${r.scheduled_time ? `, ${fmtTime(r.scheduled_time)}` : ''}` : 'Not scheduled'}</div></div>
            </div>
            {r.note && <p className="mt-3 rounded-lg bg-brand-50 p-2.5 text-xs text-ink/80"><b>HR note: </b>{r.note}</p>}
            <div className="mt-3 flex items-center gap-2">
              {r.status === 'completed' ? (
                <>
                  <span className="flex-1 text-sm"><b className={scoreTone(r.score).text}>{r.rating} · {Math.round(r.score)}</b> <Badge tone={r.recommendation === 'recommended' ? 'green' : 'rose'}>{r.recommendation === 'recommended' ? 'Recommended' : 'Not recommended'}</Badge></span>
                  <Button size="sm" variant="outline" onClick={() => nav(`/my-interviews/${r.id}`)}>View</Button>
                </>
              ) : (
                <>
                  {r.meeting_link && <a href={r.meeting_link} target="_blank" rel="noreferrer" className="flex h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-xs font-semibold hover:bg-surface"><ExternalLink size={13} />Join meeting</a>}
                  <Button size="sm" variant="accent" className="ml-auto" onClick={() => nav(`/my-interviews/${r.id}`)}>{r.status === 'submitted' ? 'Finish: recommend' : 'Start interview'}</Button>
                </>
              )}
            </div>
          </Card>
        ))}
        {rows !== null && !shown.length && <p className="col-span-2 py-12 text-center text-sm text-muted">{tab === 'pending' ? 'No pending interviews. New assignments from HR will appear here.' : 'No completed interviews yet.'}</p>}
        {rows === null && <p className="col-span-2 py-12 text-center text-sm text-muted">Loading...</p>}
      </div>
    </div>
  )
}
