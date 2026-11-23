import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Power, Search, Trash2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Button, Card, Modal, PageHeader, inputCls } from '../components/ui'
import CredentialsModal from '../components/CredentialsModal'
import { ROLE_LABEL, initials } from '../data/utils'

const TONE = { admin: 'green', hr: 'brand', panelist: 'amber' }
const sel = 'h-10 rounded-xl border border-[#DCE6F5] bg-white px-3.5 text-sm font-semibold outline-none focus:border-brand-500'

// Every user of every organization in one list.
export default function SuperUsers() {
  const { toast } = useApp()
  const [rows, setRows] = useState(null)
  const [orgs, setOrgs] = useState([])
  const [f, setF] = useState({ q: '', role: '', org: '', active: '' })
  const [creds, setCreds] = useState(null)
  const [del, setDel] = useState(null)

  const load = useCallback(() => {
    const qs = new URLSearchParams()
    if (f.q.trim()) qs.set('q', f.q.trim())
    if (f.role) qs.set('role', f.role)
    if (f.org) qs.set('org_id', f.org)
    if (f.active) qs.set('active', f.active)
    api.get(`/api/super/users?${qs}`).then(setRows).catch((e) => { toast(e.message); setRows([]) })
  }, [f, toast])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])
  useEffect(() => { api.get('/api/super/organizations').then(setOrgs).catch(() => {}) }, [])

  const act = async (fn, msg) => { try { await fn(); if (msg) toast(msg); load() } catch (e) { toast(e.message) } }
  const list = rows || []
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Platform" title="Users" subtitle="Search every Admin, HR and Panelist across all organizations." />
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-72"><Search size={16} className="absolute left-3 top-3 text-muted" /><input className={`${inputCls} pl-9`} placeholder="Search name, email or organization" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
        <select className={sel} value={f.org} onChange={(e) => setF({ ...f, org: e.target.value })}><option value="">All organizations</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        <select className={sel} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="">All roles</option><option value="admin">Admin</option><option value="hr">HR</option><option value="panelist">Panelist</option></select>
        <select className={sel} value={f.active} onChange={(e) => setF({ ...f, active: e.target.value })}><option value="">Any status</option><option value="true">Active</option><option value="false">Inactive</option></select>
        <span className="ml-auto text-xs font-semibold text-muted">{list.length} user(s)</span>
      </div>
      <Card className="overflow-hidden">
        <table className="w-full table-fixed text-center text-sm">
          <colgroup><col className="w-[26%]" /><col className="w-[18%]" /><col className="w-[10%]" /><col className="w-[10%]" /><col className="w-[12%]" /><col className="w-[14%]" /></colgroup>
          <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['User', 'Organization', 'Role', 'Status', 'Phone', 'Actions'].map((h) => <th key={h} className="px-3 py-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {list.map((u) => (
              <tr key={u.id} className="hover:bg-surface/60">
                <td className="px-3 py-3"><div className="flex items-center justify-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{initials(u.name)}</span><span className="min-w-0 text-left"><span className="block truncate font-bold">{u.name}</span><span className="block truncate text-xs text-muted">{u.email}</span></span></div></td>
                <td className="px-3 py-3"><div className="truncate font-semibold">{u.org_name}</div>{!u.org_active && <div className="text-[11px] text-rose-600">organization inactive</div>}</td>
                <td className="px-3 py-3"><Badge tone={TONE[u.role]}>{ROLE_LABEL[u.role]}</Badge></td>
                <td className="px-3 py-3"><Badge tone={u.is_active ? 'green' : 'gray'}>{u.is_active ? 'Active' : 'Inactive'}</Badge></td>
                <td className="px-3 py-3 text-xs text-muted">{u.phone || '—'}</td>
                <td className="px-3 py-3">
                  <div className="flex justify-center gap-1.5">
                    <button title="Reset password" onClick={() => act(async () => { const r = await api.patch(`/api/super/users/${u.id}`, { reset_password: true }); setCreds({ title: 'Password reset', name: u.name, email: u.email, password: r.temporary_password }) })} className="rounded-lg border border-line p-2 text-muted hover:bg-surface hover:text-ink"><KeyRound size={14} /></button>
                    <button title={u.is_active ? 'Deactivate' : 'Activate'} onClick={() => act(() => api.patch(`/api/super/users/${u.id}`, { is_active: !u.is_active }), u.is_active ? 'User deactivated' : 'User activated')} className="rounded-lg border border-line p-2 text-muted hover:bg-surface hover:text-ink"><Power size={14} /></button>
                    <button title="Delete" onClick={() => setDel(u)} className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
            {rows !== null && !list.length && <tr><td colSpan={6} className="py-12 text-center text-muted">No users match these filters</td></tr>}
            {rows === null && <tr><td colSpan={6} className="py-12 text-center text-muted">Loading...</td></tr>}
          </tbody>
        </table>
      </Card>
      {creds && <CredentialsModal info={creds} onClose={() => setCreds(null)} />}
      {del && (
        <Modal title="Delete this user?" subtitle={`${del.name} · ${del.email}`} onClose={() => setDel(null)}>
          <p className="text-sm text-muted">The login is removed. Work they created stays in the organization.</p>
          <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setDel(null)}>Cancel</Button><Button variant="accent" className="!bg-rose-600 hover:!bg-rose-700" onClick={() => act(() => api.del(`/api/super/users/${del.id}`), 'User deleted').then(() => setDel(null))}>Delete</Button></div>
        </Modal>
      )}
    </div>
  )
}
