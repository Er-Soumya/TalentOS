import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button, Modal } from './ui'

// Shows a new login (email + temporary password) once, so the Admin can hand it over.
export default function CredentialsModal({ info, onClose }) {
  const [copied, setCopied] = useState(false)
  const text = `TalentOS login\nEmail: ${info.email}\nTemporary password: ${info.password}`
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* clipboard not available */ }
  }
  return (
    <Modal title={info.title || 'Login created'} subtitle={info.name} onClose={onClose}>
      <div className="rounded-xl border border-line bg-surface/60 p-4 text-sm">
        <div className="flex justify-between gap-3 py-1"><span className="text-muted">Login ID (email)</span><b className="break-all text-right">{info.email}</b></div>
        <div className="flex justify-between gap-3 py-1"><span className="text-muted">Temporary password</span><b className="font-mono">{info.password}</b></div>
      </div>
      <p className="mt-3 text-xs text-muted">Share these details with the user. The password is shown only now. They can change it after logging in (profile menu → Change Password).</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={copy}>{copied ? <><Check size={15} />Copied</> : <><Copy size={15} />Copy details</>}</Button>
        <Button variant="accent" onClick={onClose}>Done</Button>
      </div>
    </Modal>
  )
}
