import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api } from '../api'
import { Badge, Button, Card, PageHeader } from '../components/ui'

const Row = ({ k, children }) => <div className="flex items-center justify-between gap-4 border-t border-line py-2.5 text-sm first:border-0"><span className="text-muted">{k}</span><span className="text-right font-semibold">{children}</span></div>
const Ok = ({ ok, yes = 'OK', no = 'Not OK' }) => ok ? <span className="inline-flex items-center gap-1.5 text-emerald-700"><CheckCircle2 size={15} />{yes}</span> : <span className="inline-flex items-center gap-1.5 text-rose-600"><XCircle size={15} />{no}</span>

// Read-only health of the platform. The settings themselves live in the server's .env file.
export default function SuperSystem() {
  const { toast } = useApp()
  const [d, setD] = useState(null)
  const load = useCallback(() => api.get('/api/super/system').then(setD).catch((e) => toast(e.message)), [toast])
  useEffect(() => { load() }, [load])

  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Platform" title="System status" subtitle="What is running, and how the server is configured. Change these in the server's .env file.">
        <Button variant="outline" className="h-10" onClick={load}><RefreshCw size={15} />Refresh</Button>
      </PageHeader>
      {!d ? <p className="py-12 text-center text-sm text-muted">Loading...</p> : (
        <div className="grid grid-cols-2 gap-4">
          <Card className="p-5">
            <div className="mb-1 text-base font-bold">Database</div>
            <Row k="PostgreSQL"><Ok ok={d.database.ok} yes="Connected" no="Not reachable" /></Row>
            <Row k="Response time">{d.database.ms != null ? `${d.database.ms} ms` : '—'}</Row>
            <Row k="Users stored">{d.totals.users}</Row>
            <Row k="Audit log rows">{d.totals.audit_rows}</Row>
          </Card>
          <Card className="p-5">
            <div className="mb-1 text-base font-bold">AI model</div>
            <Row k="Provider">{d.ai.provider}</Row>
            <Row k="Model">{d.ai.model || '—'}</Row>
            <Row k="Status">{d.ai.configured ? <Ok ok={!!d.ai.ready} yes="Ready" no="Not reachable / model missing" /> : <Badge tone="gray">Off (fallback mode)</Badge>}</Row>
            <Row k="Used for">Resume reading, matching, ATS, questions</Row>
          </Card>
          <Card className="p-5">
            <div className="mb-1 text-base font-bold">Login and email</div>
            <Row k="OTP mode">{d.otp_mode === 'fixed' ? <Badge tone="amber">Fixed code (development)</Badge> : <Badge tone="green">Email</Badge>}</Row>
            <Row k="Email (SMTP)"><Ok ok={d.email_configured} yes="Configured" no="Not configured" /></Row>
            <Row k="Public sign-up">{d.signup_open ? <Badge tone="amber">Open</Badge> : <Badge tone="green">Closed (organizations are onboarded by you)</Badge>}</Row>
          </Card>
          <Card className="p-5">
            <div className="mb-1 text-base font-bold">Server</div>
            <Row k="Version">{d.version}</Row>
            <Row k="Running since">{new Date(d.started_at).toLocaleString('en-IN')}</Row>
            <Row k="Max resume size">{d.max_upload_mb} MB</Row>
            <Row k="Max resumes per match">{d.max_match_batch}</Row>
          </Card>
        </div>
      )}
    </div>
  )
}
