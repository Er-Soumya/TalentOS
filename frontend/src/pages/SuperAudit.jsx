import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Search } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Button, Card, PageHeader, inputCls } from '../components/ui'
import { ROLE_LABEL } from '../data/utils'

const sel = 'h-10 rounded-xl border border-[#DCE6F5] bg-white px-3.5 text-sm font-semibold outline-none focus:border-brand-500'
const TONE = { login: 'gray', login_failed: 'rose', password_changed: 'amber', org_created: 'green', org_deleted: 'rose', org_updated: 'brand', member_added: 'green', member_deleted: 'rose', member_updated: 'brand', user_updated: 'brand', user_deleted: 'rose' }
const label = (a) => a.replace(/_/g, ' ')
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')

// Who did what, newest first.
export default function SuperAudit() {
  const { toast } = useApp()
  const [data, setData] = useState(null)
  const [f, setF] = useState({ q: '', action: '' })
  const load = useCallback(() => {
    const qs = new URLSearchParams({ limit: '300' })
    if (f.q.trim()) qs.set('q', f.q.trim())
    if (f.action) qs.set('action', f.action)
    api.get(`/api/super/audit?${qs}`).then(setData).catch((e) => { toast(e.message); setData({ rows: [], actions: [] }) })
  }, [f, toast])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])
  const rows = data?.rows || []

  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Platform" title="Audit log" subtitle="Logins, password changes and every change to organizations and members.">
        <Button variant="outline" className="h-10" onClick={load}><RefreshCw size={15} />Refresh</Button>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-80"><Search size={16} className="absolute left-3 top-3 text-muted" /><input className={`${inputCls} pl-9`} placeholder="Search person, target, organization" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
        <select className={sel} value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })}><option value="">All actions</option>{(data?.actions || []).map((a) => <option key={a} value={a}>{label(a)}</option>)}</select>
        <span className="ml-auto text-xs font-semibold text-muted">Showing the latest {rows.length}</span>
      </div>
      <Card className="overflow-hidden">
        <table className="w-full table-fixed text-center text-sm">
          <colgroup><col className="w-[15%]" /><col className="w-[16%]" /><col className="w-[15%]" /><col className="w-[14%]" /><col className="w-[20%]" /><col className="w-[20%]" /></colgroup>
          <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['When', 'Who', 'Organization', 'Action', 'Target', 'Details'].map((h) => <th key={h} className="px-3 py-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-surface/60">
                <td className="px-3 py-2.5 text-xs text-muted">{when(r.at)}</td>
                <td className="px-3 py-2.5"><div className="truncate font-semibold">{r.actor}</div>{r.role && <div className="text-[11px] text-muted">{ROLE_LABEL[r.role] || r.role}</div>}</td>
                <td className="truncate px-3 py-2.5 text-xs">{r.org || '—'}</td>
                <td className="px-3 py-2.5"><Badge tone={TONE[r.action] || 'gray'}>{label(r.action)}</Badge></td>
                <td className="truncate px-3 py-2.5 text-xs">{r.target || '—'}</td>
                <td className="truncate px-3 py-2.5 text-xs text-muted" title={r.detail}>{r.detail || '—'}</td>
              </tr>
            ))}
            {data && !rows.length && <tr><td colSpan={6} className="py-12 text-center text-muted">Nothing recorded yet</td></tr>}
            {!data && <tr><td colSpan={6} className="py-12 text-center text-muted">Loading...</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
