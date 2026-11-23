import { useEffect, useState } from 'react'
import { ClipboardCheck, FileSearch, UserCheck, Users } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Card, StatCard } from './ui'
import { initials } from '../data/utils'

// The Admin's view of how every HR and panelist is doing.
export default function TeamProgress() {
  const { toast } = useApp()
  const [rows, setRows] = useState(null)
  useEffect(() => { api.get('/api/team').then(setRows).catch((e) => { toast(e.message); setRows([]) }) }, [toast])
  const list = rows || []
  const hr = list.filter((m) => m.role === 'hr')
  const pan = list.filter((m) => m.role === 'panelist')
  const sum = (arr, k) => arr.reduce((t, m) => t + (m.metrics?.[k] || 0), 0)

  const Person = ({ m }) => (
    <div className="flex items-center justify-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">{initials(m.name)}</span>
      <span className="min-w-0 text-left"><span className="block truncate font-bold">{m.name}</span><span className="block truncate text-[11px] text-muted">{m.email}</span></span>
    </div>
  )
  const Table = ({ title, head, members, cols }) => (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-5 py-3 text-sm font-bold">{title}</div>
      <table className="w-full table-fixed text-center text-sm">
        <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{head.map((h) => <th key={h} className="px-3 py-2.5">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">
          {members.map((m) => (
            <tr key={m.id} className="hover:bg-surface/60">
              <td className="px-3 py-3"><Person m={m} /></td>
              <td className="px-3 py-3"><Badge tone={m.is_active ? 'green' : 'gray'}>{m.is_active ? 'Active' : 'Inactive'}</Badge></td>
              {cols.map((k) => <td key={k} className="px-3 py-3 font-bold">{m.metrics?.[k] ?? 0}</td>)}
            </tr>
          ))}
          {rows !== null && !members.length && <tr><td colSpan={head.length} className="py-8 text-center text-muted">No one here yet. Add members in the Team page.</td></tr>}
        </tbody>
      </table>
    </Card>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-4 gap-3">
        <StatCard icon={Users} tone="blue" label="HR members" value={hr.length} />
        <StatCard icon={UserCheck} tone="violet" label="Panelists" value={pan.length} />
        <StatCard icon={FileSearch} tone="amber" label="Resumes added" value={sum(hr, 'resumes')} />
        <StatCard icon={ClipboardCheck} tone="green" label="Interviews completed" value={sum(pan, 'panel_completed')} />
      </div>
      <Table title="HR progress" head={['HR', 'Status', 'Opportunities', 'Resumes added', 'Candidates matched', 'Interviews assigned', 'Offers sent']} members={hr} cols={['opportunities', 'resumes', 'matched', 'assigned_out', 'offers_sent']} />
      <Table title="Panelist progress" head={['Panelist', 'Status', 'Assigned', 'Pending', 'Completed', 'Recommended', 'Not recommended']} members={pan} cols={['panel_assigned', 'panel_pending', 'panel_completed', 'recommended', 'not_recommended']} />
    </div>
  )
}
