import { useCallback, useEffect, useState } from 'react'
import { Building2, KeyRound, Pencil, Plus, Power, Trash2, Users } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Button, Card, Field, Modal, PageHeader, StatCard, inputCls } from '../components/ui'
import CredentialsModal from '../components/CredentialsModal'
import { ROLE_LABEL, fmtDate, initials } from '../data/utils'

const TONE = { admin: 'green', hr: 'brand', panelist: 'amber' }
const summary = (m) => (m.role === 'panelist'
  ? `Assigned ${m.metrics.panel_assigned} · Completed ${m.metrics.panel_completed} · Recommended ${m.metrics.recommended}`
  : m.role === 'hr' ? `Resumes ${m.metrics.resumes} · Matched ${m.metrics.matched} · Assigned ${m.metrics.assigned_out} · Offers ${m.metrics.offers_sent}` : '—')

export default function SuperAdmin() {
  const { toast } = useApp()
  const [orgs, setOrgs] = useState(null)
  const [stats, setStats] = useState(null)
  const [form, setForm] = useState(null) // create / edit organization
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [creds, setCreds] = useState(null)
  const [del, setDel] = useState(null)
  const [confirmText, setConfirmText] = useState('')
  const [mem, setMem] = useState(null) // { org, rows, add }

  const load = useCallback(async () => {
    try {
      const [o, s] = await Promise.all([api.get('/api/super/organizations'), api.get('/api/super/overview')])
      setOrgs(o); setStats(s)
    } catch (e) { toast(e.message); setOrgs([]) }
  }, [toast])
  useEffect(() => { load() }, [load])

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const openCreate = () => { setErr(''); setForm({ mode: 'create', orgName: '', adminName: '', email: '', phone: '', password: '' }) }
  const openEdit = (o) => { setErr(''); setForm({ mode: 'edit', id: o.id, orgName: o.name, phone: o.phone || '' }) }

  const saveOrg = async () => {
    if (!form.orgName.trim()) return setErr('Organization name is required')
    if (form.mode === 'create' && (!form.adminName.trim() || !/^\S+@\S+\.\S+$/.test(form.email.trim()))) return setErr('Enter the admin name and a valid admin email')
    setBusy(true); setErr('')
    try {
      if (form.mode === 'create') {
        const r = await api.post('/api/super/organizations', { org_name: form.orgName.trim(), admin_name: form.adminName.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password.trim() || null })
        setCreds({ title: 'Organization created', name: `${r.organization.name} — Admin ${form.adminName.trim()}`, email: form.email.trim(), password: r.temporary_password })
      } else {
        await api.patch(`/api/super/organizations/${form.id}`, { name: form.orgName.trim(), phone: form.phone.trim() })
        toast('Organization updated')
      }
      setForm(null); await load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const toggleOrg = async (o) => { try { await api.patch(`/api/super/organizations/${o.id}`, { is_active: !o.is_active }); toast(o.is_active ? `${o.name} was deactivated` : `${o.name} was activated`); await load() } catch (e) { toast(e.message) } }
  const removeOrg = async () => { try { await api.del(`/api/super/organizations/${del.id}`); toast(`${del.name} and all its data were deleted`); setDel(null); setConfirmText(''); await load() } catch (e) { toast(e.message) } }

  // ---- members of one organization
  const openMembers = async (o) => {
    try { setMem({ org: o, rows: await api.get(`/api/super/organizations/${o.id}/members`), add: null, err: '' }) } catch (e) { toast(e.message) }
  }
  const refreshMembers = async () => { setMem((m) => ({ ...m })); const rows = await api.get(`/api/super/organizations/${mem.org.id}/members`); setMem((m) => ({ ...m, rows })); await load() }
  const memAct = async (fn, okMsg) => { try { await fn(); if (okMsg) toast(okMsg); await refreshMembers() } catch (e) { toast(e.message) } }
  const addMember = async () => {
    const a = mem.add
    if (!a.name.trim() || !a.role || !/^\S+@\S+\.\S+$/.test(a.email.trim())) return setMem({ ...mem, err: 'Enter name, a valid email and the role' })
    try {
      const r = await api.post(`/api/super/organizations/${mem.org.id}/members`, { name: a.name.trim(), email: a.email.trim(), phone: a.phone.trim(), role: a.role, password: a.password.trim() || null })
      setCreds({ title: 'Login created', name: `${r.member.name} (${ROLE_LABEL[r.member.role]})`, email: r.member.email, password: r.temporary_password })
      setMem({ ...mem, add: null, err: '', rows: await api.get(`/api/super/organizations/${mem.org.id}/members`) }); await load()
    } catch (e) { setMem({ ...mem, err: e.message }) }
  }

  const list = orgs || []
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Platform" title="Organizations" subtitle="Create organizations and their admins, and manage every member in one place.">
        <Button variant="accent" className="h-10" onClick={openCreate}><Plus size={16} />Add organization</Button>
      </PageHeader>

      <div className="grid grid-cols-4 gap-4">
        <StatCard icon={Building2} tone="blue" label="Organizations" value={stats?.organizations ?? '—'} sub={stats ? `${stats.active_organizations} active` : ''} />
        <StatCard icon={Users} tone="green" label="Admins" value={stats?.admins ?? '—'} />
        <StatCard icon={Users} tone="violet" label="HR + Panelists" value={stats ? stats.hr + stats.panelists : '—'} sub={stats ? `${stats.hr} HR · ${stats.panelists} panelists` : ''} />
        <StatCard icon={Building2} tone="amber" label="Resumes stored" value={stats?.resumes ?? '—'} sub={stats ? `${stats.opportunities} opportunities` : ''} />
      </div>

      <Card className="overflow-hidden">
        <table className="w-full table-fixed text-center text-sm">
          <colgroup><col className="w-[20%]" /><col className="w-[18%]" /><col className="w-[13%]" /><col className="w-[16%]" /><col className="w-[8%]" /><col className="w-[9%]" /><col className="w-[16%]" /></colgroup>
          <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['Organization', 'Admin', 'Members', 'Data', 'Status', 'Created', 'Actions'].map((h) => <th key={h} className="px-3 py-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {list.map((o) => (
              <tr key={o.id} className="hover:bg-surface/60">
                <td className="px-3 py-3"><div className="font-bold">{o.name}</div><div className="truncate text-xs text-muted">{o.email}</div></td>
                <td className="px-3 py-3"><div className="font-semibold">{o.admin_name}</div><div className="truncate text-xs text-muted">{o.admin_email}</div></td>
                <td className="px-3 py-3 text-xs"><b>{o.hr}</b> HR · <b>{o.panelists}</b> panelists<button onClick={() => openMembers(o)} className="mt-1 block w-full text-[11px] font-bold text-brand-600 hover:underline">View members</button></td>
                <td className="px-3 py-3 text-xs text-muted">{o.resumes} resumes · {o.opportunities} openings · {o.candidates} candidates</td>
                <td className="px-3 py-3"><Badge tone={o.is_active ? 'green' : 'gray'}>{o.is_active ? 'Active' : 'Inactive'}</Badge></td>
                <td className="px-3 py-3 text-xs text-muted">{o.created_on ? fmtDate(o.created_on) : '—'}</td>
                <td className="px-3 py-3">
                  <div className="flex justify-center gap-1.5">
                    <button title="Edit" onClick={() => openEdit(o)} className="rounded-lg border border-line p-2 text-muted hover:bg-surface hover:text-ink"><Pencil size={14} /></button>
                    <button title={o.is_active ? 'Deactivate' : 'Activate'} onClick={() => toggleOrg(o)} className="rounded-lg border border-line p-2 text-muted hover:bg-surface hover:text-ink"><Power size={14} /></button>
                    <button title="Delete" onClick={() => { setConfirmText(''); setDel(o) }} className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
            {orgs !== null && !list.length && <tr><td colSpan={7} className="py-12 text-center text-muted">No organizations yet. Click "Add organization" to create the first one with its Admin login.</td></tr>}
            {orgs === null && <tr><td colSpan={7} className="py-12 text-center text-muted">Loading...</td></tr>}
          </tbody>
        </table>
      </Card>

      {form && (
        <Modal title={form.mode === 'create' ? 'Add organization' : 'Edit organization'} subtitle={form.mode === 'create' ? 'An Admin login is created for the organization.' : undefined} onClose={() => setForm(null)}>
          <div className="space-y-3">
            <Field label="Organization name" required><input className={inputCls} value={form.orgName} onChange={set('orgName')} /></Field>
            {form.mode === 'create' && (
              <>
                <Field label="Admin name" required><input className={inputCls} value={form.adminName} onChange={set('adminName')} /></Field>
                <Field label="Admin login ID (email)" required><input type="email" className={inputCls} value={form.email} onChange={set('email')} /></Field>
              </>
            )}
            <Field label="Phone"><input className={inputCls} value={form.phone} onChange={set('phone')} /></Field>
            {form.mode === 'create' && <Field label="Password"><input className={inputCls} value={form.password} onChange={set('password')} placeholder="Leave empty to generate one" /></Field>}
            {err && <p className="text-xs font-medium text-rose-600">{err}</p>}
            <div className="flex justify-end gap-2 pt-1"><Button variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button variant="accent" disabled={busy} onClick={saveOrg}>{busy ? 'Saving...' : form.mode === 'create' ? 'Create organization' : 'Save changes'}</Button></div>
          </div>
        </Modal>
      )}

      {mem && (
        <Modal width="max-w-4xl" title={`${mem.org.name} — members`} subtitle="Admins, HR and Panelists of this organization" onClose={() => setMem(null)}>
          <div className="mb-3 flex justify-end"><Button size="sm" variant="accent" onClick={() => setMem({ ...mem, err: '', add: { name: '', email: '', phone: '', role: '', password: '' } })}><Plus size={14} />Add member</Button></div>
          {mem.add && (
            <div className="mb-4 rounded-xl border border-brand-200 bg-brand-50/40 p-4">
              <div className="grid grid-cols-3 gap-3">
                <Field label="Name"><input className={inputCls} value={mem.add.name} onChange={(e) => setMem({ ...mem, add: { ...mem.add, name: e.target.value } })} /></Field>
                <Field label="Login ID (email)"><input className={inputCls} value={mem.add.email} onChange={(e) => setMem({ ...mem, add: { ...mem.add, email: e.target.value } })} /></Field>
                <Field label="Role"><select className={inputCls} value={mem.add.role} onChange={(e) => setMem({ ...mem, add: { ...mem.add, role: e.target.value } })}><option value="">Select role</option><option value="admin">Admin</option><option value="hr">HR</option><option value="panelist">Panelist</option></select></Field>
                <Field label="Phone"><input className={inputCls} value={mem.add.phone} onChange={(e) => setMem({ ...mem, add: { ...mem.add, phone: e.target.value } })} /></Field>
                <Field label="Password"><input className={inputCls} placeholder="Empty = generate" value={mem.add.password} onChange={(e) => setMem({ ...mem, add: { ...mem.add, password: e.target.value } })} /></Field>
                <div className="flex items-end gap-2"><Button variant="accent" onClick={addMember}>Create login</Button><Button variant="outline" onClick={() => setMem({ ...mem, add: null, err: '' })}>Cancel</Button></div>
              </div>
              {mem.err && <p className="mt-2 text-xs font-medium text-rose-600">{mem.err}</p>}
            </div>
          )}
          <table className="w-full table-fixed text-center text-sm">
            <colgroup><col className="w-[26%]" /><col className="w-[9%]" /><col className="w-[9%]" /><col className="w-[32%]" /><col className="w-[24%]" /></colgroup>
            <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['Member', 'Role', 'Status', 'Progress', 'Actions'].map((h) => <th key={h} className="px-3 py-2.5">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {mem.rows.map((m) => (
                <tr key={m.id}>
                  <td className="px-3 py-2.5"><div className="flex items-center justify-center gap-2"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">{initials(m.name)}</span><span className="min-w-0 text-left"><span className="block truncate font-bold">{m.name}</span><span className="block truncate text-[11px] text-muted">{m.email}</span></span></div></td>
                  <td className="px-3 py-2.5"><Badge tone={TONE[m.role]}>{ROLE_LABEL[m.role]}</Badge></td>
                  <td className="px-3 py-2.5"><Badge tone={m.is_active ? 'green' : 'gray'}>{m.is_active ? 'Active' : 'Inactive'}</Badge></td>
                  <td className="px-3 py-2.5 text-[11px] text-muted">{summary(m)}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-center gap-1.5">
                      <button title="Reset password" onClick={() => memAct(async () => { const r = await api.patch(`/api/super/users/${m.id}`, { reset_password: true }); setCreds({ title: 'Password reset', name: m.name, email: m.email, password: r.temporary_password }) })} className="rounded-lg border border-line p-1.5 text-muted hover:bg-surface"><KeyRound size={13} /></button>
                      <button title={m.is_active ? 'Deactivate' : 'Activate'} onClick={() => memAct(() => api.patch(`/api/super/users/${m.id}`, { is_active: !m.is_active }), m.is_active ? 'Member deactivated' : 'Member activated')} className="rounded-lg border border-line p-1.5 text-muted hover:bg-surface"><Power size={13} /></button>
                      <button title="Delete" onClick={() => { if (window.confirm(`Delete ${m.name}?`)) memAct(() => api.del(`/api/super/users/${m.id}`), 'Member deleted') }} className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!mem.rows.length && <tr><td colSpan={5} className="py-8 text-center text-muted">No members</td></tr>}
            </tbody>
          </table>
        </Modal>
      )}

      {creds && <CredentialsModal info={creds} onClose={() => setCreds(null)} />}

      {del && (
        <Modal title="Delete this organization?" subtitle={del.name} onClose={() => setDel(null)}>
          <p className="text-sm text-muted">This permanently deletes the organization with <b>all</b> its users, opportunities, resumes, candidates and interviews. It cannot be undone. To keep the data but block logins, use Deactivate instead.</p>
          <div className="mt-3"><Field label={`Type "${del.name}" to confirm`}><input className={inputCls} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} /></Field></div>
          <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setDel(null)}>Cancel</Button><Button variant="accent" className="!bg-rose-600 hover:!bg-rose-700" disabled={confirmText.trim() !== del.name} onClick={removeOrg}>Delete everything</Button></div>
        </Modal>
      )}
    </div>
  )
}
