'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input, Textarea, labelClasses } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import { draftDealEmailWithVera, loadDealEmail, sendDealEmail } from './deal-email-actions'

// THE MESSAGE BOX ON A DEAL (owner asks 2026-12-02: "draft an email to the person from the deal... Have a
// Vera option that writes a well targeted email", then "include a messaging box... make sure Vera has
// analyzed each deal and has a message ready to send").
//
// Open whenever the deal is: To (the deal's contact, else an address from the project notes, always
// editable), Subject and Message, already holding the note Vera left waiting on the deal (LIVE-2778, written
// each morning). When the deal has none yet, Vera writes one as the box opens. The person reads, edits and presses Send; nothing goes without that press.
// Send runs the Space's own conversation path, so consent, unsubscribes and suppressions still refuse it,
// and replies land in the Space's conversations.

export function DealEmailComposer({ slug, planId, onSent }: { slug: string; planId: string; onSent?: () => void }) {
  const [to, setTo] = useState('')
  const [name, setName] = useState<string | null>(null)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [byVera, setByVera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, startLoad] = useTransition()
  const [drafting, startDraft] = useTransition()
  const [sending, startSend] = useTransition()
  const asked = useRef(false)
  const id = `deal-email-${planId}`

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
      setByVera(true)
    })
  }

  // Open: who it goes to and Vera's waiting note; Vera writes one only when none is waiting. Once per open.
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    startLoad(async () => {
      const res = await loadDealEmail(slug, planId)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setTo((current) => current || res.data.email || '')
      setName(res.data.name)
      if (res.data.draft) {
        setSubject(res.data.draft.subject)
        setBody(res.data.draft.body)
        setByVera(true)
      } else writeWithVera()
    })
    // writeWithVera is stable for this slug and plan; the box asks once per open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, planId])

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
      setByVera(false)
      setNotice(`Sent to ${to}. It is logged on the deal, and the reply lands in your conversations.`)
      onSent?.()
    })
  }

  const busy = loading || drafting || sending
  return (
    <section aria-label="Message" className="space-y-3 rounded-card border border-border p-4" data-deal-email>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body font-semibold text-text">{name ? `Message ${name}` : 'Message'}</h3>
        <Button type="button" size="sm" variant="ghost" onClick={writeWithVera} disabled={busy}>
          {drafting ? 'Vera is writing' : byVera ? 'Rewrite with Vera' : 'Write with Vera'}
        </Button>
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-to`} className={labelClasses}>To</label>
        <Input id={`${id}-to`} type="email" autoComplete="off" value={to} disabled={sending} placeholder={loading ? 'Finding their email' : 'name@example.com'} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-subject`} className={labelClasses}>Subject</label>
        <Input id={`${id}-subject`} value={subject} maxLength={200} disabled={sending || drafting} onChange={(e) => setSubject(e.target.value)} />
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-body`} className={labelClasses}>Message</label>
        <Textarea
          id={`${id}-body`}
          rows={10}
          value={body}
          disabled={sending || drafting}
          placeholder={drafting ? 'Vera is reading the deal and writing a first note.' : 'Write your note.'}
          onChange={(e) => setBody(e.target.value)}
        />
      </div>
      {byVera && !error && !notice ? <p className="text-meta text-muted" data-deal-email-vera>Vera wrote this from the deal. Read it, make it yours, then send.</p> : null}
      {notice && !error ? <p role="status" className="text-meta text-muted">{notice}</p> : null}
      {error ? <p role="alert" className="text-body-sm text-danger">{error}</p> : null}
      <div className="flex items-center justify-end">
        <Button type="button" size="sm" onClick={send} disabled={busy || !to.trim() || !subject.trim() || !body.trim()}>
          {sending ? 'Sending' : 'Send'}
        </Button>
      </div>
    </section>
  )
}
