import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Send, XCircle } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Button, Card, PageHeader, cx } from '../components/ui'
import { RATINGS, SECTIONS, initials, scoreTone } from '../data/utils'

const TAGS = ['Communication', 'Attitude', 'Soft skills', 'Problem solving', 'Team fit']
const eduText = (e) => [e.degree, e.institution, e.end_year ? `(${e.end_year})` : ''].filter(Boolean).join(', ')

export default function PanelInterview() {
  const { id } = useParams()
  const nav = useNavigate()
  const { toast } = useApp()
  const [d, setD] = useState(null)
  const [ratings, setRatings] = useState({})
  const [comments, setComments] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try { const r = await api.get(`/api/panel/assignments/${id}`); setD(r); setRatings(r.ratings || {}); setComments(r.comments || '') }
    catch (e) { toast(e.message); nav('/my-interviews') }
  }, [id, nav, toast])
  useEffect(() => { load() }, [load])

  if (!d) return <div className="py-16 text-center text-sm text-muted">Preparing the interview...</div>
  const editable = d.status === 'assigned'
  const total = d.questions.length
  const answered = Object.keys(ratings).length
  const p = d.profile
  const suggestion = d.score != null && d.score >= 63

  const submit = async () => {
    if (answered < total) return toast('Please rate every question before submitting')
    setBusy(true)
    try { await api.post(`/api/panel/assignments/${id}/submit`, { ratings, comments }); toast('Ratings submitted. Now choose your recommendation'); await load() }
    catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  const recommend = async (yes) => {
    setBusy(true)
    try { await api.post(`/api/panel/assignments/${id}/recommend`, { recommend: yes }); toast(yes ? 'You recommended this candidate' : 'You did not recommend this candidate'); await load() }
    catch (e) { toast(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end gap-3">
        <button onClick={() => nav('/my-interviews')} className="mb-1 rounded-lg border border-line p-2 hover:bg-surface"><ArrowLeft size={16} /></button>
        <div className="flex-1">
          <PageHeader eyebrow={`${SECTIONS[d.round].label} interview`} title={d.candidate} subtitle={`${d.opportunity_code} · ${d.role}`}>
            {editable && <><span className="text-xs font-semibold text-muted">{answered}/{total} rated</span><Button variant="accent" className="h-10" disabled={busy} onClick={submit}><Send size={15} />{busy ? 'Submitting...' : 'Submit ratings'}</Button></>}
          </PageHeader>
        </div>
      </div>

      <div className="grid grid-cols-12 items-start gap-4">
        <div className="col-span-4 space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{initials(p.name)}</span>
              <div className="min-w-0"><div className="truncate text-base font-bold">{p.name}</div><div className="text-xs text-muted">{p.title || '—'}{p.years != null ? ` · ${p.years} yrs experience` : ''}</div></div>
            </div>
            {p.location && <div className="mt-3 text-xs text-muted">Location: <b className="text-ink">{p.location}</b></div>}
            {p.summary && <div className="mt-4"><div className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Profile summary</div><p className="mt-1 text-sm leading-relaxed">{p.summary}</p></div>}
            {p.skills.length > 0 && <div className="mt-4"><div className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Skills</div><div className="mt-1.5 flex flex-wrap gap-1.5">{p.skills.map((s) => <span key={s} className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">{s}</span>)}</div></div>}
            {p.education.length > 0 && <div className="mt-4"><div className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Education</div>{p.education.map((e, i) => <p key={i} className="mt-1 text-sm">{eduText(e)}</p>)}</div>}
            {p.experience.length > 0 && <div className="mt-4"><div className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Experience</div>{p.experience.map((e, i) => <p key={i} className="mt-1 text-sm"><b>{e.title}</b>{e.company ? `, ${e.company}` : ''}<span className="text-xs text-muted"> {e.start}{e.start ? ' – ' : ''}{e.end}</span></p>)}</div>}
          </Card>
          <Card className="p-5">
            <div className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Job being interviewed for</div>
            <div className="mt-1 text-sm font-bold">{d.opportunity.role} <span className="font-medium text-muted">· {d.opportunity.experience}</span></div>
            <div className="mt-2 flex flex-wrap gap-1.5">{d.opportunity.must_skills.map((s) => <span key={s} className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">{s}</span>)}{d.opportunity.nice_skills.map((s) => <span key={s} className="rounded-md bg-surface px-2 py-0.5 text-xs font-medium text-muted">{s}</span>)}</div>
            {d.note && <p className="mt-3 rounded-lg bg-brand-50 p-2.5 text-xs"><b>HR note: </b>{d.note}</p>}
          </Card>
        </div>

        <div className="col-span-8 space-y-4">
          {d.status !== 'assigned' && (
            <Card className="p-5">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-4 text-xl font-extrabold" style={{ borderColor: scoreTone(d.score).hex }}>{Math.round(d.score)}</div>
                <div className="flex-1">
                  <div className={cx('text-base font-extrabold', scoreTone(d.score).text)}>{d.rating}</div>
                  {d.status === 'submitted' ? <p className="text-sm text-ink/80">Based on your ratings this candidate looks <b className={suggestion ? 'text-emerald-700' : 'text-rose-700'}>{suggestion ? 'recommendable' : 'not recommendable'}</b>. The final call is yours.</p>
                    : <p className="text-sm text-ink/80">Your recommendation has been sent to the HR.</p>}
                </div>
                {d.status === 'completed' && <Badge tone={d.recommendation === 'recommended' ? 'green' : 'rose'}>{d.recommendation === 'recommended' ? 'Recommended' : 'Not recommended'}</Badge>}
              </div>
              {d.status === 'submitted' && (
                <div className="mt-4 flex gap-3 border-t border-line pt-4">
                  <Button variant="accent" className="flex-1 !bg-emerald-600 hover:!bg-emerald-700" disabled={busy} onClick={() => recommend(true)}><CheckCircle2 size={16} />Recommend</Button>
                  <Button variant="danger" className="flex-1" disabled={busy} onClick={() => recommend(false)}><XCircle size={16} />Not recommended</Button>
                </div>
              )}
            </Card>
          )}
          <Card className="p-5">
            <div className="mb-1 flex items-center justify-between"><h3 className="text-base font-bold">{SECTIONS[d.round].label} interview questions</h3><Badge tone="brand">{total} questions</Badge></div>
            {d.questions.map((q, i) => (
              <div key={q} className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-0">
                <div className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{i + 1}</span><p className="text-sm font-semibold leading-snug">{q}</p></div>
                <div className="flex shrink-0 gap-1.5">
                  {Object.entries(RATINGS).map(([label, { cls }]) => (
                    <label key={label} className={editable ? 'cursor-pointer' : 'cursor-default'}>
                      <input type="radio" name={`q${i}`} className="sr-only" disabled={!editable} checked={ratings[i] === label} onChange={() => setRatings({ ...ratings, [i]: label })} />
                      <span className={cx('block rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition', ratings[i] === label ? cls : 'border-line text-muted', editable && ratings[i] !== label && 'hover:bg-surface')}>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </Card>
          <Card className="p-5">
            <h3 className="text-base font-bold">Comments</h3>
            <p className="mb-2 text-xs text-muted">Communication, attitude, soft skills, strengths and concerns. Only the HR and Admin can read this.</p>
            {editable && <div className="mb-2 flex flex-wrap gap-1.5">{TAGS.map((t) => <button key={t} type="button" onClick={() => setComments((c) => `${c}${c && !c.endsWith('\n') ? '\n' : ''}${t}: `)} className="rounded-full border border-brand-200 bg-brand-50/60 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100">+ {t}</button>)}</div>}
            <textarea rows={4} readOnly={!editable} value={comments} onChange={(e) => setComments(e.target.value)} placeholder="Write your observations here..." className="w-full resize-none rounded-lg border border-line p-3 text-sm outline-none placeholder:text-gray-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 read-only:bg-surface" />
            {editable && <div className="mt-3 flex justify-end"><Button variant="accent" className="h-11 px-6" disabled={busy} onClick={submit}><Send size={15} />Submit ratings</Button></div>}
          </Card>
        </div>
      </div>
    </div>
  )
}
