import { useEffect, useState } from 'react'
import { CalendarClock, CheckCircle2, ClipboardList, ThumbsDown, ThumbsUp, Users } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Card, PageHeader, StatCard, cx } from '../components/ui'
import { SECTIONS, fmtDate, scoreTone } from '../data/utils'

export default function PanelDashboard() {
  const { toast } = useApp()
  const [d, setD] = useState(null)
  useEffect(() => { api.get('/api/panel/summary').then(setD).catch((e) => toast(e.message)) }, [toast])
  const s = d?.stats
  const decided = s ? s.recommended + s.not_recommended : 0
  const pct = decided ? Math.round((s.recommended / decided) * 100) : 0

  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Panelist dashboard" title="Your interviews at a glance" subtitle="How many interviews you took, how they went and what you recommended." />
      <div className="grid grid-cols-6 gap-3">
        <StatCard icon={Users} tone="blue" label="Assigned" value={s?.assigned ?? '—'} />
        <StatCard icon={CalendarClock} tone="amber" label="Pending" value={s?.pending ?? '—'} />
        <StatCard icon={CheckCircle2} tone="green" label="Completed" value={s?.completed ?? '—'} />
        <StatCard icon={ThumbsUp} tone="teal" label="Recommended" value={s?.recommended ?? '—'} />
        <StatCard icon={ThumbsDown} tone="violet" label="Not recommended" value={s?.not_recommended ?? '—'} />
        <StatCard icon={ClipboardList} tone="yellow" label="Avg score" value={s?.avg_score ?? '—'} />
      </div>
      <div className="grid grid-cols-12 gap-4">
        <Card className="col-span-7 overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-sm font-bold">By round</div>
          <table className="w-full text-center text-sm">
            <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['Round', 'Assigned', 'Completed', 'Recommended', 'Avg score'].map((h) => <th key={h} className="px-3 py-2.5">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {Object.entries(d?.by_round || {}).map(([k, v]) => (
                <tr key={k}><td className="px-3 py-3 font-bold">{SECTIONS[k].label}</td><td className="px-3 py-3">{v.assigned}</td><td className="px-3 py-3">{v.completed}</td><td className="px-3 py-3">{v.recommended}</td>
                  <td className="px-3 py-3">{v.avg_score != null ? <b className={scoreTone(v.avg_score).text}>{v.avg_score}</b> : '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="col-span-5 p-5">
          <div className="text-sm font-bold">Your recommendations</div>
          <div className="mt-4 text-4xl font-extrabold text-emerald-600">{decided ? `${pct}%` : '—'}</div>
          <div className="text-xs text-muted">of the candidates you interviewed were recommended</div>
          <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-surface"><div className="bg-emerald-500" style={{ width: `${pct}%` }} /><div className="bg-rose-400" style={{ width: decided ? `${100 - pct}%` : '0%' }} /></div>
          <div className="mt-2 flex justify-between text-xs text-muted"><span>Recommended {s?.recommended ?? 0}</span><span>Not recommended {s?.not_recommended ?? 0}</span></div>
        </Card>
      </div>
      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-3 text-sm font-bold">Recently completed</div>
        <table className="w-full table-fixed text-center text-sm">
          <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['Candidate', 'Opportunity', 'Round', 'Score', 'Recommendation', 'Date'].map((h) => <th key={h} className="px-3 py-2.5">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {(d?.recent || []).map((r) => (
              <tr key={r.id}><td className="px-3 py-3 font-bold">{r.candidate}</td><td className="px-3 py-3 text-brand-700">{r.opportunity_code}</td><td className="px-3 py-3">{SECTIONS[r.round].label}</td>
                <td className="px-3 py-3"><b className={cx(scoreTone(r.score).text)}>{r.rating} · {Math.round(r.score)}</b></td>
                <td className="px-3 py-3"><Badge tone={r.recommendation === 'recommended' ? 'green' : 'rose'}>{r.recommendation === 'recommended' ? 'Recommended' : 'Not recommended'}</Badge></td>
                <td className="px-3 py-3 text-muted">{r.completed_on ? fmtDate(r.completed_on) : '—'}</td></tr>
            ))}
            {d && !d.recent.length && <tr><td colSpan={6} className="py-10 text-center text-muted">No completed interviews yet</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
