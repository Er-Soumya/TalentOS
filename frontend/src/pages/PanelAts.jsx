import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, FileText, Loader2, ScanSearch, ShieldCheck } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Button, Card, Dropzone, Field, PageHeader, cx, inputCls } from '../components/ui'
import { scoreTone } from '../data/utils'

// ATS check for a panelist: a candidate you were assigned, or any resume file. Nothing is saved.
export default function PanelAts() {
  const { toast } = useApp()
  const [mine, setMine] = useState([])
  const [pick, setPick] = useState('')
  const [file, setFile] = useState(null)
  const [role, setRole] = useState('')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState(null)
  useEffect(() => { api.get('/api/panel/assignments').then(setMine).catch(() => {}) }, [])
  const candidates = Object.values(Object.fromEntries(mine.map((r) => [r.id, r])))

  const analyze = async () => {
    if (!pick && !file) return toast('Choose a candidate or upload a resume first')
    setBusy(true); setRes(null)
    try {
      const fd = new FormData()
      if (pick) fd.append('assignment_id', pick); else fd.append('file', file)
      fd.append('target_role', role.trim())
      setRes(await api.upload('/api/panel/ats', fd))
    } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  const rep = res?.report
  const t = rep ? scoreTone(rep.score) : null

  return (
    <div className="flex h-full min-h-[460px] flex-col gap-4">
      <PageHeader eyebrow="Resume intelligence" title="ATS Score Checker" subtitle="Check how well a resume would pass applicant-tracking filters. Nothing is saved to the Resume Database." />
      <div className="grid min-h-0 flex-1 grid-cols-12 gap-4">
        <Card className="col-span-4 flex min-h-0 flex-col p-4">
          <div className="min-h-0 flex-1 overflow-auto">
            <Field label="A candidate you interviewed">
              <select className={inputCls} value={pick} onChange={(e) => { setPick(e.target.value); setFile(null) }}>
                <option value="">Select candidate</option>{candidates.map((r) => <option key={r.id} value={r.id}>{r.candidate} — {r.role}</option>)}
              </select>
            </Field>
            <div className="my-3 text-center text-xs font-semibold text-muted">or</div>
            <Dropzone onFiles={(f) => { setFile(f[0]); setPick('') }} title="Upload a resume" hint="PDF or DOCX (max 10 MB)" className="py-5" />
            {file && <div className="mt-2 flex items-center gap-2 rounded-lg bg-surface px-3 py-2 text-sm font-medium"><FileText size={15} className="text-brand-600" /><span className="truncate">{file.name}</span></div>}
            <Field label="Target role (optional)" className="mt-4"><input className={inputCls} placeholder="e.g. Data Scientist" value={role} onChange={(e) => setRole(e.target.value)} /></Field>
          </div>
          <Button variant="accent" className="mt-3 h-11 w-full shrink-0" disabled={busy || (!pick && !file)} onClick={analyze}>{busy ? <><Loader2 size={16} className="animate-spin" />Analysing...</> : <><ScanSearch size={16} />Calculate ATS score</>}</Button>
        </Card>

        <Card className="col-span-8 min-h-0 overflow-auto p-5">
          {!rep ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted"><ShieldCheck size={34} className="mb-2 text-gray-300" />Your ATS report will appear here.</div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-5">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-[7px] text-3xl font-extrabold" style={{ borderColor: t.hex }}>{rep.score}</div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-muted">{res.candidate}</div>
                  <p className="mt-1 text-sm leading-relaxed">Scored <b>{rep.score}/100</b>, rated <b className={t.text}>{rep.grade}</b>. {rep.score >= 80 ? 'It should pass most ATS filters.' : 'Formatting and keyword gaps may block it in strict filters.'}</p>
                </div>
              </div>
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">Section breakdown</div>
                <div className="grid grid-cols-5 gap-2">
                  {rep.sections.map((s) => { const x = scoreTone(s.score); return (
                    <div key={s.label} className="rounded-lg border border-line p-2"><div className="flex items-baseline justify-between gap-1"><span className="truncate text-[11px] font-semibold text-muted">{s.label}</span><span className={cx('text-sm font-extrabold', x.text)}>{s.score}</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface"><div className={cx('h-full rounded-full', x.bar)} style={{ width: `${s.score}%` }} /></div></div>
                  ) })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-xl border border-rose-100 bg-rose-50/40 p-4"><div className="mb-2 flex items-center gap-2 text-sm font-bold"><AlertTriangle size={15} className="text-rose-500" />Limitations</div><ul className="space-y-1.5 text-[13px]">{rep.limitations.map((l) => <li key={l} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />{l}</li>)}</ul></div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4"><div className="mb-2 flex items-center gap-2 text-sm font-bold"><CheckCircle2 size={15} className="text-emerald-500" />Improvements</div><ul className="space-y-1.5 text-[13px]">{rep.improvements.map((l) => <li key={l} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />{l}</li>)}</ul></div>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
