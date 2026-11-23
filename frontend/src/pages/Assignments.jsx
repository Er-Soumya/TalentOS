import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Button, Card, Field, Modal, PageHeader, cx, inputCls } from '../components/ui'
import { RATINGS, SECTIONS, fmtDate, fmtTime, scoreTone } from '../data/utils'

const STATUS = { assigned: ['amber', 'Waiting for panelist'], submitted: ['brand', 'Panelist reviewing'], completed: ['green', 'Completed'] }
const DECISION = { advance: 'You moved the candidate ahead', select: 'You selected the candidate for an offer', reject: 'You rejected the candidate' }
const DONE = { advance: 'Candidate moved to the next stage', select: 'Candidate selected. Open Offers & Joining to send the offer', reject: 'Candidate rejected' }
const selCls = 'h-10 rounded-xl border border-[#DCE6F5] bg-white px-3.5 text-sm font-semibold outline-none focus:border-brand-500'

function AssignModal({ preset, onClose, onDone }) {
  const { opportunities, candidates, toast } = useApp()
  const start = preset?.appId ? candidates.find((c) => c.appId === preset.appId) : null
  const [f, setF] = useState({ oppId: start?.oppId || '', appId: start ? String(start.appId) : '', round: '', panelistId: '', date: '', time: '', link: '', note: '' })
  const [panelists, setPanelists] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.get('/api/team/panelists').then(setPanelists).catch((e) => { toast(e.message); setPanelists([]) }) }, [toast])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const pool = candidates.filter((c) => c.oppId === f.oppId && !['rejected', 'offered', 'joined'].includes(c.stage))

  const submit = async () => {
    if (!f.appId || !f.round || !f.panelistId) return setErr('Choose the opportunity, candidate, round and panelist')
    if (!f.date !== !f.time) return setErr('Enter both the date and the time, or leave both empty')
    setBusy(true); setErr('')
    try {
      await api.post('/api/assignments', { application_id: Number(f.appId), round: f.round, panelist_id: Number(f.panelistId), date: f.date || null, time: f.time || null, meeting_link: f.link.trim(), note: f.note.trim() })
      toast('Interview assigned'); onDone()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <Modal width="max-w-xl" title="Assign interview to a panelist" subtitle="The panelist will see this interview in their login." onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Opportunity ID" required>
            <select className={inputCls} value={f.oppId} onChange={(e) => setF({ ...f, oppId: e.target.value, appId: '' })}>
              <option value="">Select opportunity</option>{opportunities.map((o) => <option key={o.id} value={o.id}>{o.id} — {o.role}</option>)}
            </select>
          </Field>
          <Field label="Candidate" required>
            <select className={inputCls} value={f.appId} onChange={set('appId')} disabled={!f.oppId}>
              <option value="">{f.oppId ? 'Select candidate' : 'Choose an opportunity first'}</option>{pool.map((c) => <option key={c.appId} value={c.appId}>{c.name} ({c.stage})</option>)}
            </select>
          </Field>
          <Field label="Round" required>
            <select className={inputCls} value={f.round} onChange={set('round')}>
              <option value="">Select round</option>{Object.entries(SECTIONS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Panelist" required>
            <select className={inputCls} value={f.panelistId} onChange={set('panelistId')}>
              <option value="">{panelists === null ? 'Loading...' : 'Select panelist'}</option>{(panelists || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Date"><input type="date" className={inputCls} value={f.date} onChange={set('date')} /></Field>
          <Field label="Time"><input type="time" className={inputCls} value={f.time} onChange={set('time')} /></Field>
        </div>
        {panelists && !panelists.length && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">There are no panelists yet. Ask your Admin to add panelists in the Team page.</p>}
        <Field label="Meeting link"><input className={inputCls} placeholder="https://meet.google.com/..." value={f.link} onChange={set('link')} /></Field>
        <Field label="Note for the panelist"><textarea rows={2} className="w-full resize-none rounded-lg border border-line p-3 text-sm outline-none focus:border-brand-500" value={f.note} onChange={set('note')} placeholder="Anything the panelist should focus on" /></Field>
        {err && <p className="text-xs font-medium text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-1"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="accent" disabled={busy} onClick={submit}>{busy ? 'Assigning...' : 'Assign interview'}</Button></div>
      </div>
    </Modal>
  )
}

export default function Assignments() {
  const { refreshCandidates, refreshInterviews, toast, user } = useApp()
  const readOnly = user.role === 'admin' // the Admin only watches the progress
  const loc = useLocation()
  const [rows, setRows] = useState(null)
  const [status, setStatus] = useState('')
  const [assign, setAssign] = useState(!readOnly && loc.state?.appId ? { appId: loc.state.appId } : null) // opened from the evaluation page
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api.get(`/api/assignments${status ? `?status=${status}` : ''}`).then(setRows).catch((e) => { toast(e.message); setRows([]) }), [status, toast])
  useEffect(() => { load() }, [load])

  const openResult = (r) => api.get(`/api/assignments/${r.id}`).then(setResult).catch((e) => toast(e.message))
  const cancel = async (r) => { try { await api.del(`/api/assignments/${r.id}`); toast('Interview cancelled'); load() } catch (e) { toast(e.message) } }
  const decide = async (action) => {
    setBusy(true)
    try {
      await api.post(`/api/assignments/${result.id}/decision`, { action })
      toast(DONE[action]); setResult(null)
      await Promise.all([load(), refreshCandidates()])
    } catch (e) { toast(e.message) } finally { setBusy(false) }
  }

  const list = rows || []
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Panel interviews" title="Interview Assignments" subtitle="Assign a round to a panelist, read their result, then move the candidate forward.">
        <select className={selCls} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All interviews</option><option value="assigned">Waiting for panelist</option><option value="submitted">Panelist reviewing</option><option value="completed">Completed</option>
        </select>
        {!readOnly && <Button variant="accent" className="h-10" onClick={() => setAssign({})}><Plus size={16} />Assign interview</Button>}
      </PageHeader>

      <Card className="overflow-hidden">
        <table className="w-full table-fixed text-center text-sm">
          <colgroup><col className="w-[17%]" /><col className="w-[13%]" /><col className="w-[9%]" /><col className="w-[12%]" /><col className="w-[12%]" /><col className="w-[12%]" /><col className="w-[13%]" /><col className="w-[12%]" /></colgroup>
          <thead className="bg-surface text-[11px] font-bold uppercase tracking-wide text-muted"><tr>{['Candidate', 'Opportunity', 'Round', 'Panelist', 'Scheduled', 'Status', 'Result', 'Action'].map((h) => <th key={h} className="px-3 py-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {list.map((r) => {
              const [tone, label] = STATUS[r.status] || ['gray', r.status]
              return (
                <tr key={r.id} className="hover:bg-surface/60">
                  <td className="px-3 py-3"><div className="font-bold">{r.candidate}</div><div className="text-[11px] text-muted">{r.role}</div></td>
                  <td className="px-3 py-3 font-semibold text-brand-700">{r.opportunity_code}</td>
                  <td className="px-3 py-3">{SECTIONS[r.round].label}</td>
                  <td className="px-3 py-3">{r.panelist}</td>
                  <td className="px-3 py-3 text-xs text-muted">{r.scheduled_date ? <>{fmtDate(r.scheduled_date)}<br />{r.scheduled_time ? fmtTime(r.scheduled_time) : ''}</> : '—'}</td>
                  <td className="px-3 py-3"><Badge tone={tone}>{label}</Badge></td>
                  <td className="px-3 py-3">
                    {r.score != null ? <div><b className={scoreTone(r.score).text}>{r.rating} · {Math.round(r.score)}</b><div className="mt-0.5">{r.recommendation && <Badge tone={r.recommendation === 'recommended' ? 'green' : 'rose'}>{r.recommendation === 'recommended' ? 'Recommended' : 'Not recommended'}</Badge>}</div></div> : '—'}
                  </td>
                  <td className="px-3 py-3">
                    {r.status === 'completed' && <Button size="sm" variant="accent" className="mx-auto" onClick={() => openResult(r)}>View result</Button>}
                    {r.status === 'assigned' && !readOnly && <Button size="sm" variant="danger" className="mx-auto" onClick={() => cancel(r)}>Cancel</Button>}
                  </td>
                </tr>
              )
            })}
            {rows !== null && !list.length && <tr><td colSpan={8} className="py-12 text-center text-muted">No interviews assigned yet. Click "Assign interview" to send a round to a panelist.</td></tr>}
            {rows === null && <tr><td colSpan={8} className="py-12 text-center text-muted">Loading...</td></tr>}
          </tbody>
        </table>
      </Card>

      {assign && <AssignModal preset={assign} onClose={() => setAssign(null)} onDone={() => { setAssign(null); load(); refreshInterviews().catch(() => {}) }} />}

      {result && (
        <Modal width="max-w-2xl" title={`${result.candidate} · ${SECTIONS[result.round].label}`} subtitle={`${result.opportunity_code} · ${result.role} · interviewed by ${result.panelist}`} onClose={() => setResult(null)}>
          <div className="flex items-center gap-4 rounded-xl border border-line bg-surface/60 p-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-4 text-xl font-extrabold" style={{ borderColor: scoreTone(result.score).hex }}>{Math.round(result.score)}</div>
            <div className="flex-1"><div className={cx('text-base font-extrabold', scoreTone(result.score).text)}>{result.rating}</div><div className="text-xs text-muted">Average of the panelist's ratings</div></div>
            <Badge tone={result.recommendation === 'recommended' ? 'green' : 'rose'}>{result.recommendation === 'recommended' ? 'Panelist recommends' : 'Panelist does not recommend'}</Badge>
          </div>
          <div className="mt-4 divide-y divide-line rounded-xl border border-line">
            {(result.questions || []).map((q, i) => {
              const label = result.ratings?.[i]
              return (
                <div key={q} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <p className="text-[13px] font-medium leading-snug"><span className="mr-2 font-bold text-muted">{i + 1}.</span>{q}</p>
                  {label && <span className={cx('shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold', RATINGS[label]?.cls)}>{label}</span>}
                </div>
              )
            })}
          </div>
          {result.comments && <div className="mt-4"><div className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Panelist comments</div><p className="mt-1 whitespace-pre-line rounded-lg bg-surface p-3 text-sm">{result.comments}</p></div>}
          <div className="mt-5 border-t border-line pt-4">
            {result.hr_decision ? (
              <p className="text-sm font-semibold text-brand-700">{DECISION[result.hr_decision]}.</p>
            ) : readOnly ? (
              <p className="text-sm text-muted">The HR has not decided yet. You can follow the progress here.</p>
            ) : (
              <>
                <div className="mb-2 text-sm font-bold">What do you want to do with this candidate?</div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="accent" disabled={busy} onClick={() => decide('advance')}>Go ahead (next stage)</Button>
                  <Button variant="accent" className="!bg-emerald-600 hover:!bg-emerald-700" disabled={busy} onClick={() => decide('select')}>Select for offer</Button>
                  <Button variant="danger" disabled={busy} onClick={() => decide('reject')}>Reject</Button>
                </div>
              </>
            )}
            {!readOnly && <Button variant="outline" className="mt-3" onClick={() => { const appId = result.application_id; setResult(null); setAssign({ appId }) }}>Assign the next round to a panelist</Button>}
          </div>
        </Modal>
      )}
    </div>
  )
}
