import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Pencil, Plus, Power, Trash2, UserCheck, Users } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Button, Card, Field, Modal, PageHeader, StatCard, inputCls } from '../components/ui'
import CredentialsModal from '../components/CredentialsModal'
import { fmtDate, initials } from '../data/utils'

const METRICS = {
  hr: (m) => [['Resumes added', m.resumes], ['Candidates matched', m.matched], ['Interviews assigned', m.assigned_out], ['Offers sent', m.offers_sent]],
  panelist: (m) => [['Assigned', m.panel_assigned], ['Pending', m.panel_pending], ['Completed', m.panel_completed], ['Recommended', m.recommended]],
}
const ROLE_NAME = { hr: 'HR', panelist: 'Panelist' }

export default function Team() {
  const { toast } = useApp()
  const [rows, setRows] = useState(null)
  const [form, setForm] = useState(null) // { mode: 'add' | 'edit', ... }
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [creds, setCreds] = useState(null)
  const [del, setDel] = useState(null)

  const load = useCallback(() => api.get('/api/team').then(setRows).catch((e) => { toast(e.message); setRows([]) }), [toast])
  useEffect(() => { load() }, [load])

  const openAdd = () => { setErr(''); setForm({ mode: 'add', name: '', email: '', phone: '', role: '', password: '' }) }
  const openEdit = (m) => { setErr(''); setForm({ mode: 'edit', id: m.id, name: m.name, email: m.email, phone: m.phone || '', role: m.role }) }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const save = async () => {
    if (!form.name.trim()) return setErr('Name is required')
    if (!form.role) return setErr('Choose a role')
    if (form.mode === 'add' && !/^\S+@\S+\.\S+$/.test(form.email.trim())) return setErr('Enter a valid email (it is the login ID)')
    setBusy(true); setErr('')
    try {
      if (form.mode === 'add') {
        const r = await api.post('/api/team', { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), role: form.role, password: form.password.trim() || null })
        setCreds({ title: 'Login created', name: `${r.member.name} (${ROLE_NAME[r.member.role]})`, email: r.member.email, password: r.temporary_password })
      } else {
        await api.patch(`/api/team/${form.id}`, { name: form.name.trim(), phone: form.phone.trim(), role: form.role })
        toast('Member updated')
      }
      setForm(null); await load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const resetPw = async (m) => {
    try { const r = await api.patch(`/api/team/${m.id}`, { reset_password: true }); setCreds({ title: 'Password reset', name: m.name, email: m.email, password: r.temporary_password }) } catch (e) { toast(e.message) }
  }
  const toggle = async (m) => {
    try { await api.patch(`/api/team/${m.id}`, { is_active: !m.is_active }); toast(m.is_active ? `${m.name} was deactivated` : `${m.name} was activated`); await load() } catch (e) { toast(e.message) }
  }
  const remove = async () => {
    try { await api.del(`/api/team/${del.id}`); toast(`${del.name} was removed`); setDel(null); await load() } catch (e) { toast(e.message) }
  }

  const list = rows || []
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Administration" title="Team" subtitle="Create logins for your HR and Panelists, and follow how each one is progressing.">
        <Button variant="accent" className="h-10" onClick={openAdd}><Plus size={16} />Add member</Button>
      </PageHeader>

      <div className="grid grid-cols-3 gap-4">
        <StatCard icon={Users} tone="blue" label="HR members" value={list.filter((m) => m.role === 'hr').length} />
        <StatCard icon={UserCheck} tone="violet" label="Panelists" value={list.filter((m) => m.role === 'panelist').length} />
        <StatCard icon={Power} tone="green" label="Active members" value={list.filter((m) => m.is_active).length} />
      </div>

      <Card className="overflow-hidden">
        <table className="w-full table-fixed text-center text-sm">
          <colgroup><col className="w-[24%]" /><col className="w-[9%]" /><col className="w-[9%]" /><col className="w-[30%]" /><col className="w-[10%]" /><col className="w-[18%]" /></colgroup>
          <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['Member', 'Role', 'Status', 'Progress', 'Added', 'Actions'].map((h) => <th key={h} className="px-3 py-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {list.map((m) => (
              <tr key={m.id} className="hover:bg-surface/60">
                <td className="px-3 py-3">
                  <div className="flex items-center justify-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{initials(m.name)}</span><span className="min-w-0 text-left"><span className="block truncate font-bold">{m.name}</span><span className="block truncate text-xs text-muted">{m.email}</span></span></div>
                </td>
                <td className="px-3 py-3"><Badge tone={m.role === 'hr' ? 'brand' : 'amber'}>{ROLE_NAME[m.role]}</Badge></td>
                <td className="px-3 py-3"><Badge tone={m.is_active ? 'green' : 'gray'}>{m.is_active ? 'Active' : 'Inactive'}</Badge></td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap justify-center gap-1">{METRICS[m.role](m.metrics).map(([k, v]) => <span key={k} className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-medium text-ink/80">{k} <b>{v}</b></span>)}</div>
                </td>
                <td className="px-3 py-3 text-xs text-muted">{m.created_on ? fmtDate(m.created_on) : '—'}</td>
                <td className="px-3 py-3">
                  <div className="flex justify-center gap-1.5">
                    <button title="Edit" onClick={() => openEdit(m)} className="rounded-lg border border-line p-2 text-muted hover:bg-surface hover:text-ink"><Pencil size={14} /></button>
                    <button title="Reset password" onClick={() => resetPw(m)} className="rounded-lg border border-line p-2 text-muted hover:bg-surface hover:text-ink"><KeyRound size={14} /></button>
                    <button title={m.is_active ? 'Deactivate' : 'Activate'} onClick={() => toggle(m)} className="rounded-lg border border-line p-2 text-muted hover:bg-surface hover:text-ink"><Power size={14} /></button>
                    <button title="Delete" onClick={() => setDel(m)} className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
            {rows !== null && !list.length && <tr><td colSpan={6} className="py-12 text-center text-muted">No team members yet. Click "Add member" to create the first HR or Panelist login.</td></tr>}
            {rows === null && <tr><td colSpan={6} className="py-12 text-center text-muted">Loading...</td></tr>}
          </tbody>
        </table>
      </Card>

      {form && (
        <Modal title={form.mode === 'add' ? 'Add team member' : 'Edit team member'} subtitle={form.mode === 'add' ? 'They log in with this email and the password you give them.' : form.email} onClose={() => setForm(null)}>
          <div className="space-y-3">
            <Field label="Full name" required><input className={inputCls} value={form.name} onChange={set('name')} /></Field>
            {form.mode === 'add' && <Field label="Login ID (email)" required><input className={inputCls} type="email" placeholder="name@company.com" value={form.email} onChange={set('email')} /></Field>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Role" required>
                <select className={inputCls} value={form.role} onChange={set('role')}><option value="">Select role</option><option value="hr">HR</option><option value="panelist">Panelist</option></select>
              </Field>
              <Field label="Phone"><input className={inputCls} value={form.phone} onChange={set('phone')} /></Field>
            </div>
            {form.mode === 'add' && <Field label="Password"><input className={inputCls} value={form.password} onChange={set('password')} placeholder="Leave empty to generate one" /></Field>}
            {err && <p className="text-xs font-medium text-rose-600">{err}</p>}
            <div className="flex justify-end gap-2 pt-1"><Button variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button variant="accent" disabled={busy} onClick={save}>{busy ? 'Saving...' : form.mode === 'add' ? 'Create login' : 'Save changes'}</Button></div>
          </div>
        </Modal>
      )}
      {creds && <CredentialsModal info={creds} onClose={() => setCreds(null)} />}
      {del && (
        <Modal title="Remove this member?" subtitle={`${del.name} · ${del.email}`} onClose={() => setDel(null)}>
          <p className="text-sm text-muted">The login is deleted. Their past work (resumes, matches, interviews) stays in your organization. Interviews still waiting for them can be cancelled and re-assigned.</p>
          <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setDel(null)}>Cancel</Button><Button variant="accent" className="!bg-rose-600 hover:!bg-rose-700" onClick={remove}>Delete</Button></div>
        </Modal>
      )}
    </div>
  )
}
