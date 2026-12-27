'use client'

import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from 'react'
import { Link2, Loader2, Mail, Newspaper } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { isError } from '@/lib/action-result'
import { createSpaceCampaign, scheduleSpaceCampaign } from '@/lib/spaces/campaigns-actions'
import { createWallPost } from '@/app/(main)/spaces/[slug]/(profile)/community/actions'
import { writeTellPeopleNote } from '@/lib/spaces/tell-people-actions'
import type { TellPeoplePlan } from '@/lib/spaces/tell-people-rules'

// TELL YOUR PEOPLE (EMAIL-144, EMAIL-145; design screens S3, S3a, S3b, S3c, S3e). When a Space's event or product is live, its host gets one
// sheet: a short note already written, an email to everyone who said yes to hearing from them (scheduled for a
// good morning), the same words as a post on their page, and the link to copy. One button does it. "Not now" closes
// it for this item on this device. People who unsubscribed, bounced or marked the Space as spam are never counted
// or emailed (the count is the campaign's own audience). 44px targets, 16px inputs on phone, no hex, no em dashes.

const seenKey = (itemId: string) => `frequency.tellPeople.${itemId}`

function readSeen(itemId: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(itemId)) !== null
  } catch {
    return false
  }
}

function markSeen(itemId: string, value: 'done' | 'dismissed') {
  try {
    window.localStorage.setItem(seenKey(itemId), value)
  } catch {
    // Blocked storage: the sheet may open once more on a later visit. Harmless.
  }
}

/** `autoOpen` false keeps the sheet behind its button (a product opens on its own only right after it is added). */
export function TellPeopleSheet({ plan, autoOpen = true }: { plan: TellPeoplePlan; autoOpen?: boolean }) {
  const titleId = useId()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [subject, setSubject] = useState(plan.subject)
  const [body, setBody] = useState(plan.body)
  const [email, setEmail] = useState(plan.count > 0)
  const [post, setPost] = useState(true)
  const [copied, setCopied] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  // VERA WRITES THE NOTE (EMAIL-149, screen S3d): asked once, the first time the sheet opens. The plain note
  // shows meanwhile, and Vera's words replace it only if the host has not started changing it.
  const [writing, setWriting] = useState(false)
  const [asked, setAsked] = useState(false)
  const touched = useRef(false)

  function openSheet() {
    setOpen(true)
    if (!plan.vera || asked) return
    setAsked(true)
    setWriting(true)
    writeTellPeopleNote(plan.spaceId, plan.kind, plan.itemId)
      .then((res) => {
        if (isError(res)) return
        if (touched.current) return
        setSubject(res.data.subject)
        setBody(res.data.body)
      })
      .catch(() => {})
      .finally(() => setWriting(false))
  }

  // Opens on its own once per item per device; the button opens it any time.
  const openOnItsOwn = useEffectEvent(() => openSheet())
  useEffect(() => {
    if (!autoOpen || readSeen(plan.itemId)) return
    const t = window.setTimeout(() => openOnItsOwn(), 400)
    return () => window.clearTimeout(t)
  }, [autoOpen, plan.itemId])

  function close() {
    if (!done) markSeen(plan.itemId, 'dismissed')
    setOpen(false)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(plan.url)
      setCopied(true)
    } catch {
      setError('Could not copy. Press and hold the link to copy it.')
    }
  }

  function go() {
    setError(null)
    start(async () => {
      const parts: string[] = []
      if (email && plan.count > 0 && plan.sendAt) {
        const created = await createSpaceCampaign(plan.spaceId, plan.spaceSlug, { subject, body })
        if (isError(created)) return setError(created.error)
        const scheduled = await scheduleSpaceCampaign(plan.spaceId, plan.spaceSlug, created.data.id, plan.sendAt, {})
        if (isError(scheduled)) return setError(`${scheduled.error} Your note is saved as a draft under Email.`)
        parts.push(`Email goes ${plan.sendLabel === 'in a few minutes' ? 'in a few minutes' : plan.sendLabel}, to ${plan.count} ${plan.count === 1 ? 'person' : 'people'}.`)
      }
      if (post) {
        const posted = await createWallPost({ spaceId: plan.spaceId, slug: plan.spaceSlug, body: `${subject}\n\n${body}`, kind: 'announcement' })
        if (isError(posted)) return setError(parts.length ? `${parts.join(' ')} The post did not go up: ${posted.error}` : posted.error)
        parts.push('Posted on your page.')
      }
      markSeen(plan.itemId, 'done')
      setDone(parts.join(' ') || 'Nothing to send yet.')
    })
  }

  const emailing = email && plan.count > 0
  const primary = emailing
    ? `Schedule ${plan.buttonWhen}, to ${plan.count} ${plan.count === 1 ? 'person' : 'people'}`
    : post
      ? 'Post on my page'
      : null

  return (
    <>
      <Button size="sm" variant="secondary" onClick={openSheet}>
        <Mail className="h-4 w-4" aria-hidden="true" />
        Tell your people
      </Button>
      <Dialog open={open} onClose={close} ariaLabelledBy={titleId} className="max-w-lg" align="bottom">
        <div className="w-full rounded-card border border-border bg-surface p-6 lift-3">
          <h2 id={titleId} className="text-card-title font-semibold text-text">
            {done ? 'Done' : `Your ${plan.kind} is live. Tell your people?`}
          </h2>

          {done ? (
            <div className="mt-4 space-y-4">
              <p className="text-body text-text" role="status">{done}</p>
              <p className="text-body-sm text-muted">You can change or cancel the email under Email before it goes.</p>
              <Button size="lg" className="w-full" onClick={() => setOpen(false)}>Done</Button>
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              {editing ? (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor={`${titleId}-s`}>Subject</Label>
                    <Input id={`${titleId}-s`} value={subject} maxLength={150} onChange={(e) => { touched.current = true; setSubject(e.target.value) }} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${titleId}-b`}>Note</Label>
                    <Textarea id={`${titleId}-b`} rows={6} value={body} onChange={(e) => { touched.current = true; setBody(e.target.value) }} />
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Looks good</Button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-busy={writing}
                  onClick={() => { touched.current = true; setEditing(true) }}
                  className="flex w-full items-start gap-3 rounded-card border border-border bg-canvas p-4 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold text-text">{subject}</span>
                    <span className="line-clamp-2 block text-body-sm text-muted">{writing ? 'Vera is writing your note…' : body.split('\n')[0]}</span>
                  </span>
                  <span className="text-body-sm font-semibold text-primary-strong">Edit</span>
                </button>
              )}

              {plan.count === 0 && (
                <p className="rounded-card border border-border bg-canvas p-4 text-body-sm text-text">
                  <b>Nobody has said yes to email yet.</b> Share the link, and everyone who comes can join your list.
                </p>
              )}

              <ul className="divide-y divide-border">
                {plan.count > 0 && (
                  <li className="flex min-h-16 items-center gap-3 py-3">
                    <Mail className="h-5 w-5 text-muted" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-semibold text-text">Email, {plan.count} {plan.count === 1 ? 'person' : 'people'}</span>
                      <span className="block text-body-sm text-muted">Everyone who said yes to hearing from you. {plan.sendLabel}</span>
                    </span>
                    <Switch checked={email} onCheckedChange={setEmail} aria-label="Email" />
                  </li>
                )}
                <li className="flex min-h-16 items-center gap-3 py-3">
                  <Newspaper className="h-5 w-5 text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold text-text">Post on your page</span>
                    <span className="block text-body-sm text-muted">The same words, right away</span>
                  </span>
                  <Switch checked={post} onCheckedChange={setPost} aria-label="Post on your page" />
                </li>
                <li className="flex min-h-16 items-center gap-3 py-3">
                  <Link2 className="h-5 w-5 text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold text-text">Link</span>
                    <span className="block text-body-sm text-muted">For Instagram, or the front desk</span>
                  </span>
                  <Button size="sm" variant="secondary" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
                </li>
              </ul>

              {error && <p className="text-body-sm text-danger" role="alert">{error}</p>}

              <div className="space-y-2">
                {primary && (
                  <Button size="lg" className="w-full" disabled={pending || !subject.trim() || !body.trim()} onClick={go}>
                    {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : primary}
                  </Button>
                )}
                <Button size="lg" variant="ghost" className="w-full" disabled={pending} onClick={close}>Not now</Button>
              </div>
            </div>
          )}
        </div>
      </Dialog>
    </>
  )
}
