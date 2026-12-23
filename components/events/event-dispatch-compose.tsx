'use client'

import { useState, useTransition } from 'react'
import { Radio, MessageSquare, Smartphone, Megaphone, Mail } from 'lucide-react'
import { postEventDispatch } from '@/app/(main)/events/[slug]/social-actions'
import { Input, Textarea } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { chipClasses } from '@/components/ui/chip'

// EventDispatchCompose (ADR-255 / EVENTS-DESIGN B2) — the host's "post an update"
// box on the event page. The base action ALWAYS posts to the event page; the host
// may also send it as a Dispatch (rides the existing rail with an event badge +
// push fan-out) and/or text the group (SMS).
//
// SMS is gated on provisioning (ADR-256). Until the owner completes the A2P 10DLC +
// Twilio track, isSmsProvisioned() is false and nothing can text. So the "text the
// group" toggle only renders as a real control when `smsProvisioned` is true; until
// then it shows a disabled "Coming soon" chip so a host is never offered a toggle
// that silently does nothing. When provisioned, the host can mark "text the group"
// to record the intent on the Event Dispatch; the send still rides sendSms(), which
// re-checks member consent + quiet hours. The parent RSC resolves the boolean.
//
// Host/cohost only — the page gates whether this renders at all; the server action
// re-checks authorization.

const MAX_BODY = 2000

export function EventDispatchCompose({
  eventId,
  slug,
  smsProvisioned,
}: {
  eventId: string
  slug: string
  smsProvisioned: boolean
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [toDispatch, setToDispatch] = useState(false)
  const [toSms, setToSms] = useState(false)
  const [toEmail, setToEmail] = useState(false)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  const canSubmit = !!body.trim() && !pending

  function submit() {
    const trimmed = body.trim()
    if (!trimmed || pending) return
    startTransition(async () => {
      const res = await postEventDispatch(eventId, slug, {
        title: title.trim() || null,
        body: trimmed,
        toDispatch,
        // Records intent on the Event Dispatch. The send is gated behind sendSms()
        // (ADR-256): nothing texts until SMS is enabled. Honest copy below.
        toSms,
        toEmail,
      }).catch(() => ({ error: 'We lost the connection before hearing back. Reload the page to see whether your update was posted before you post it again.' }))
      // Surface a failure instead of clearing the box as if it sent (the host would
      // lose their text + think it posted).
      if ('error' in res) {
        setError(res.error)
        return
      }
      // 2026-09-05 (scan2 L5-05, ADR-1212): the page record landed but the send did not; say so and
      // still clear the box, because the post is on the page.
      setError(res.data.status === 'send-failed' ? 'Posted to the event page. The send did not go out; try again.' : '')
      setTitle('')
      setBody('')
      setToDispatch(false)
      setToSms(false)
      setToEmail(false)
    })
  }

  return (
    <div className="rounded-card border border-border bg-surface p-3">
      <p className="mb-2 flex items-center gap-1.5 text-meta font-semibold text-muted">
        <Megaphone className="h-3.5 w-3.5 text-primary" />
        Post an update
      </p>

      <Input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title (optional)"
        aria-label="Update title"
        disabled={pending}
        className="mb-2"
      />

      <Textarea
        variant="seamless"
        value={body}
        onChange={(e) => setBody(e.target.value.slice(0, MAX_BODY))}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit()
        }}
        placeholder="What should guests know? Parking, a time change, what to bring."
        aria-label="Update body"
        rows={3}
        disabled={pending}
        className="w-full px-1 text-body-sm leading-relaxed text-text/90"
      />

      {/* Channel toggles. Page post is always on (the base action). */}
      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
        <span className="inline-flex items-center gap-1.5 rounded-control bg-surface-elevated px-2.5 py-1.5 text-2xs font-medium text-muted">
          <MessageSquare className="h-3.5 w-3.5" />
          On this page
        </span>

        <button
          type="button"
          onClick={() => setToDispatch((v) => !v)}
          disabled={pending}
          aria-pressed={toDispatch}
          className={chipClasses(toDispatch, 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-2xs disabled:opacity-50')}
        >
          <Radio className="h-3.5 w-3.5" />
          Send as a Dispatch
        </button>

        <button
          type="button"
          onClick={() => setToEmail((v) => !v)}
          disabled={pending}
          aria-pressed={toEmail}
          title="Also email this update to your guest list."
          className={chipClasses(toEmail, 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-2xs disabled:opacity-50')}
        >
          <Mail className="h-3.5 w-3.5" />
          Email guests
        </button>

        {/* SMS — only a real toggle once the channel is provisioned (ADR-256). Until
            then, a disabled "Coming soon" chip: never offer a toggle that does nothing. */}
        {smsProvisioned ? (
          <button
            type="button"
            onClick={() => setToSms((v) => !v)}
            disabled={pending}
            aria-pressed={toSms}
            title="Marks this update to also go out by text."
            className={chipClasses(toSms, 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-2xs disabled:opacity-50')}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Text the group
          </button>
        ) : (
          <span
            aria-disabled="true"
            title="Text messages are coming soon."
            className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-control border border-dashed border-border px-2.5 py-1.5 text-2xs font-medium text-muted"
          >
            <Smartphone className="h-3.5 w-3.5" />
            Text the group
            <span className="rounded bg-surface-elevated px-1.5 py-0.5 font-medium text-muted">
              Coming soon
            </span>
          </span>
        )}

        <Button
          type="button"
          onClick={submit}
          disabled={!canSubmit}
          size="sm"
          className="ml-auto shrink-0"
        >
          {pending ? 'Posting…' : 'Post update'}
        </Button>
      </div>

      {error && <p className="mt-2 text-2xs font-medium text-danger">{error}</p>}

      {toDispatch && (
        <p className="mt-2 text-2xs text-muted">
          Guests who RSVP&rsquo;d get this in their Dispatches, unless they muted this event.
        </p>
      )}

      {toEmail && (
        <p className="mt-2 text-2xs text-muted">
          Emails everyone on your guest list who accepts event emails.
        </p>
      )}

      {toSms && (
        <p className="mt-2 text-2xs text-muted">
          Goes out by text to guests who opted in, within their quiet hours.
        </p>
      )}
    </div>
  )
}
