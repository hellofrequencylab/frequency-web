'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input, Textarea, labelClasses } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import { draftDealEmailWithVera, loadDealEmail, sendDealEmail } from './deal-email-actions'

// "DRAFT EMAIL" ON A DEAL'S PROJECT (owner ask 2026-12-02: "draft an email to the person from the deal,
// directly from Project management. Have a Vera option that writes a well targeted email").
//
// A closed button until pressed, then a small composer: To (the deal's contact, else an address from the
// project notes, always editable), Subject and Message. "Write with Vera" fills Subject and Message from
// what the deal holds; the person reads, edits and presses Send. Nothing goes without that press. Send
// runs the Space's own conversation path, so consent, unsubscribes and suppressions still refuse it.

export function DealEmailComposer({ slug, planId, onSent }: { slug: string; planId: string; onSent?: () => void }) {
  const [open, setOpen] = useState(false)
  const [to, setTo] = useState('')
  const [name, setName] = useState<string | null>(null)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, startLoad] = useTransition()
  const [drafting, startDraft] = useTransition()
  const [sending, startSend] = useTransition()
  const id = `deal-email-${planId}`

  const openComposer = () => {
    setError(null)
    setNotice(null)
    setOpen(true)
    startLoad(async () => {
      const res = await loadDealEmail(slug, planId)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setTo((current) => current || res.data.email || '')
      setName(res.data.name)
    })
  }

  const writeWithVera = () => {
    setError(null)
    setNotice(null)
    startDraft(async () => {
      const res = await draftDealEmailWithVera(slug, planId)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setSubject(res.data.subject)
      setBody(res.data.body)
      setNotice('Vera wrote a draft. Read it, make it yours, then send.')
    })
  }

  const send = () => {
    setError(null)
    setNotice(null)
    startSend(async () => {
      const res = await sendDealEmail(slug, planId, { email: to, subject, body })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setSubject('')
      setBody('')
      setOpen(false)
      setNotice(`Sent to ${to}. It is logged on the deal, and the reply lands in your conversations.`)
      onSent?.()
    })
  }

  if (!open) {
    return (
      <div className="space-y-1" data-deal-email>
        <Button type="button" size="sm" variant="secondary" onClick={openComposer}>
          Draft email
        </Button>
        {notice ? <p role="status" className="text-meta text-muted">{notice}</p> : null}
      </div>
    )
  }

  const busy = loading || drafting || sending
  return (
    <div className="space-y-3 rounded-control border border-border p-3" data-deal-email>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-body-sm font-semibold text-text">{name ? `Email ${name}` : 'Email this person'}</h4>
        <Button type="button" size="sm" variant="secondary" onClick={writeWithVera} disabled={busy}>
          {drafting ? 'Vera is writing' : 'Write with Vera'}
        </Button>
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-to`} className={labelClasses}>To</label>
        <Input id={`${id}-to`} type="email" autoComplete="off" value={to} disabled={sending} placeholder={loading ? 'Finding their email' : 'name@example.com'} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-subject`} className={labelClasses}>Subject</label>
        <Input id={`${id}-subject`} value={subject} maxLength={200} disabled={sending} onChange={(e) => setSubject(e.target.value)} />
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-body`} className={labelClasses}>Message</label>
        <Textarea id={`${id}-body`} rows={9} value={body} disabled={sending} onChange={(e) => setBody(e.target.value)} />
      </div>
      {notice && !error ? <p role="status" className="text-meta text-muted">{notice}</p> : null}
      {error ? <p role="alert" className="text-body-sm text-danger">{error}</p> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={sending}>
          Cancel
        </Button>
        <Button type="button" size="sm" onClick={send} disabled={busy || !to.trim() || !subject.trim() || !body.trim()}>
          {sending ? 'Sending' : 'Send'}
        </Button>
      </div>
    </div>
  )
}
