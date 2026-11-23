import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Briefcase, Database, Users, UserCheck, ShieldCheck } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Button, Card, PageHeader, StatCard } from '../components/ui'
import { fmtDate } from '../data/utils'

const monthName = (m) => new Date(`${m}-01T00:00:00`).toLocaleString('en-IN', { month: 'short' })

// Landing page of the Super Admin: how the platform is doing.
export default function SuperOverview() {
  const { toast } = useApp()
  const nav = useNavigate()
  const [d, setD] = useState(null)
  const [sys, setSys] = useState(null)
  useEffect(() => {
    api.get('/api/super/overview').then(setD).catch((e) => toast(e.message))
    api.get('/api/super/system').then(setSys).catch(() => {})
  }, [toast])
  const max = Math.max(1, ...(d?.monthly || []).map((m) => m.organizations))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Platform overview" title="TalentOS at a glance" subtitle="Every organization on the platform, and how it is being used.">
        <Button variant="accent" className="h-10" onClick={() => nav('/super-admin/organizations')}>Manage organizations</Button>
      </PageHeader>
      <div className="grid grid-cols-4 gap-3">
        <StatCard icon={Building2} tone="blue" label="Organizations" value={d?.organizations ?? '—'} sub={d ? `${d.active_organizations} active` : ''} />
        <StatCard icon={ShieldCheck} tone="green" label="Admins" value={d?.admins ?? '—'} />
        <StatCard icon={Users} tone="violet" label="HR members" value={d?.hr ?? '—'} />
        <StatCard icon={UserCheck} tone="amber" label="Panelists" value={d?.panelists ?? '—'} />
        <StatCard icon={Database} tone="teal" label="Resumes stored" value={d?.resumes ?? '—'} />
        <StatCard icon={Briefcase} tone="yellow" label="Opportunities" value={d?.opportunities ?? '—'} />
        <StatCard icon={Users} tone="blue" label="Candidates in pipelines" value={d?.candidates ?? '—'} />
        <StatCard icon={ShieldCheck} tone={sys?.database.ok ? 'green' : 'violet'} label="System" value={sys ? (sys.database.ok ? 'Healthy' : 'Check DB') : '—'} sub={sys ? `AI: ${sys.ai.ready ? 'ready' : sys.ai.configured ? 'not reachable' : 'off'}` : ''} />
      </div>
      <div className="grid grid-cols-12 gap-4">
        <Card className="col-span-5 p-5">
          <div className="text-sm font-bold">New organizations (last 6 months)</div>
          <div className="mt-5 flex h-40 items-end gap-3">
            {(d?.monthly || []).map((m) => (
              <div key={m.month} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-xs font-bold">{m.organizations}</span>
                <div className="w-full rounded-t-lg bg-brand-500" style={{ height: `${Math.max(6, (m.organizations / max) * 100)}px`, opacity: m.organizations ? 1 : 0.25 }} />
                <span className="text-[11px] text-muted">{monthName(m.month)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="col-span-7 overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3"><span className="text-sm font-bold">Recently added organizations</span><button onClick={() => nav('/super-admin/organizations')} className="text-xs font-bold text-brand-600 hover:underline">View all</button></div>
          <table className="w-full table-fixed text-center text-sm">
            <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['Organization', 'Admin', 'Members', 'Status', 'Created'].map((h) => <th key={h} className="px-3 py-2.5">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {(d?.recent_organizations || []).map((o) => (
                <tr key={o.id}><td className="px-3 py-3 font-bold">{o.name}</td><td className="truncate px-3 py-3 text-xs text-muted">{o.admin_email}</td><td className="px-3 py-3 text-xs">{o.hr} HR · {o.panelists} panelists</td>
                  <td className="px-3 py-3"><Badge tone={o.is_active ? 'green' : 'gray'}>{o.is_active ? 'Active' : 'Inactive'}</Badge></td><td className="px-3 py-3 text-xs text-muted">{o.created_on ? fmtDate(o.created_on) : '—'}</td></tr>
              ))}
              {d && !d.recent_organizations.length && <tr><td colSpan={5} className="py-10 text-center text-muted">No organizations yet</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  )
}
