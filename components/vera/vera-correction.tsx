'use client'

import Link from 'next/link'
import { useId, useRef, useState } from 'react'
import { sendVeraCorrection } from '@/app/onboarding/vera-actions'
import type { Feedback } from '@/lib/ai/vera/outcomes'

export function VeraCorrection({ reason, guides, onEditing }: {
  reason: Feedback
  guides?: string[]
  onEditing: (editing: boolean) => void
}) {
  const id = useId()
  const [status, setStatus] = useState<'closed' | 'editing' | 'sending' | 'failed'>('closed')
  const [note, setNote] = useState('')
  const [consent, setConsent] = useState(false)
  const [ticket, setTicket] = useState<{ id: string; confirmed: boolean } | null>(null)
  const sending = useRef(false)
  async function submit() {
    if (sending.current || !consent || !note.trim() || ticket) return
    sending.current = true
    setStatus('sending')
    try {
      const receipt = await sendVeraCorrection(reason, note, consent, guides)
      if (receipt) {
        setTicket(receipt)
        if (receipt.confirmed) setNote('')
      }
      setStatus(receipt ? 'closed' : 'failed')
    } catch {
      setStatus('failed')
    } finally {
      sending.current = false
    }
  }
  if (ticket) return (
    <p role="status" className="w-full">
      {ticket.confirmed ? 'Support received your correction.' : 'Your request opened, but I couldn’t confirm the note. Check the thread before adding it again.'}{' '}
      <Link prefetch={false} className="underline" href={'/support/' + ticket.id}>View request</Link>
      {!ticket.confirmed && <textarea aria-label="Copy your correction" className="block w-full rounded-card border border-border bg-surface p-2" readOnly value={note} />}
    </p>
  )
  if (status === 'closed') return (
    <button className="min-h-8 underline" type="button" onClick={() => { onEditing(true); setStatus('editing') }}>Suggest a correction</button>
  )
  return (
    <div className="w-full min-w-0 space-y-2">
      <label htmlFor={id}>What needs correcting?</label>
      <p id={id + '-hint'} className="text-muted">Leave out personal details. Support gets your note, reason and any verified guide versions. Your chat stays out.</p>
      <textarea id={id} aria-describedby={id + '-hint'} rows={3} className="block w-full rounded-card border border-border bg-surface p-2 text-body-sm"
        disabled={status === 'sending'} maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={consent} disabled={status === 'sending'} onChange={e => setConsent(e.target.checked)} />
        Open a private Support request under my account.
      </label>
      {status === 'failed' && <p role="alert">I couldn’t confirm your request. Check <Link prefetch={false} className="underline" href="/support">Support</Link> before trying again.</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="min-h-8 underline disabled:opacity-50" disabled={!consent || !note.trim() || status === 'sending'} onClick={submit}>
          {status === 'sending' ? 'Sending…' : 'Send to Support'}
        </button>
        <button type="button" className="min-h-8 underline" disabled={status === 'sending'} onClick={() => {
          onEditing(false)
          setNote('')
          setConsent(false)
          setStatus('closed')
        }}>Cancel</button>
      </div>
    </div>
  )
}
