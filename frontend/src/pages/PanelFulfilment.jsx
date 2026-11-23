import { useEffect, useState } from 'react'
import { CheckCircle2, Target, ThumbsUp, Users } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Card, PageHeader, StatCard } from '../components/ui'
import { SECTIONS, scoreTone } from '../data/utils'

const OUTCOME = {
  screening: ['In process', 'amber'], submitted: ['In process', 'amber'], interviewed: ['In process', 'amber'],
  selected: ['Selected', 'green'], offered: ['Offer sent', 'brand'], joined: ['Joined', 'green'], rejected: ['Rejected', 'rose'],
}
const sel = 'h-10 rounded-xl border border-[#DCE6F5] bg-white px-3.5 text-sm font-semibold outline-none focus:border-brand-500'

// Where the candidates a panelist interviewed stand now.
export default function PanelFulfilment() {
  const { toast } = useApp()
  const [rows, setRows] = useState(null)
  const [filter, setFilter] = useState('')
  useEffect(() => { api.get('/api/panel/fulfilment').then(setRows).catch((e) => { toast(e.message); setRows([]) }) }, [toast])
  const all = rows || []
  const shown = all.filter((r) => !filter || (OUTCOME[r.stage]?.[0] === filter))
  const hired = all.filter((r) => ['selected', 'offered', 'joined'].includes(r.stage)).length
  const judged = all.filter((r) => r.hr_decision && r.status === 'completed')
  const followed = judged.filter((r) => (r.recommendation === 'recommended') === (r.hr_decision !== 'reject')).length

  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Fulfilment overview" title="What happened to your candidates" subtitle="Follow the candidates you interviewed until they are selected, offered or joined.">
        <select className={sel} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All outcomes</option>{['In process', 'Selected', 'Offer sent', 'Joined', 'Rejected'].map((o) => <option key={o}>{o}</option>)}
        </select>
      </PageHeader>
      <div className="grid grid-cols-4 gap-3">
        <StatCard icon={Users} tone="blue" label="Interviewed by you" value={all.length} />
        <StatCard icon={Target} tone="amber" label="Still in process" value={all.filter((r) => OUTCOME[r.stage]?.[0] === 'In process').length} />
        <StatCard icon={CheckCircle2} tone="green" label="Selected / offered / joined" value={hired} />
        <StatCard icon={ThumbsUp} tone="violet" label="Your calls followed by HR" value={judged.length ? `${Math.round((followed / judged.length) * 100)}%` : '—'} />
      </div>
      <Card className="overflow-hidden">
        <table className="w-full table-fixed text-center text-sm">
          <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['Candidate', 'Opportunity', 'Round', 'Your score', 'Your call', 'Where they are now'].map((h) => <th key={h} className="px-3 py-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {shown.map((r) => {
              const [label, tone] = OUTCOME[r.stage] || [r.stage, 'gray']
              return (
                <tr key={r.id} className="hover:bg-surface/60">
                  <td className="px-3 py-3"><div className="font-bold">{r.candidate}</div><div className="text-[11px] text-muted">{r.role}</div></td>
                  <td className="px-3 py-3 font-semibold text-brand-700">{r.opportunity_code}</td>
                  <td className="px-3 py-3">{SECTIONS[r.round].label}</td>
                  <td className="px-3 py-3">{r.score != null ? <b className={scoreTone(r.score).text}>{r.rating} · {Math.round(r.score)}</b> : '—'}</td>
                  <td className="px-3 py-3">{r.recommendation ? <Badge tone={r.recommendation === 'recommended' ? 'green' : 'rose'}>{r.recommendation === 'recommended' ? 'Recommended' : 'Not recommended'}</Badge> : <span className="text-xs text-muted">Not sent yet</span>}</td>
                  <td className="px-3 py-3"><Badge tone={tone}>{label}</Badge></td>
                </tr>
              )
            })}
            {rows !== null && !shown.length && <tr><td colSpan={6} className="py-12 text-center text-muted">No interviews to show yet</td></tr>}
            {rows === null && <tr><td colSpan={6} className="py-12 text-center text-muted">Loading...</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
