'use client'

import type { CampaignLook } from '@/lib/spaces/campaign-look'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Clock, Loader2, MailCheck, Save, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { isError } from '@/lib/action-result'
import { notReachedNote } from '@/lib/spaces/send-limit-note'
import {
  createSpaceCampaign,
  updateSpaceCampaign,
  scheduleSpaceCampaign,
  sendSpaceCampaign,
  sendSpaceCampaignTest,
} from '@/lib/spaces/campaigns-actions'
import { unfilledBlank } from '@/lib/spaces/email-starter-templates'
import type { AudienceFilter } from '@/lib/spaces/audiences'
import { AudiencePicker } from '@/components/spaces/email/audience-picker'
import { TemplatePicker } from '@/components/spaces/email/template-picker'
import { EMAIL_TOPIC_OPTIONS, DEFAULT_EMAIL_TOPIC } from '@/lib/spaces/email-topics'
import type { NotificationTopic } from '@/lib/notification-preferences'

// CAMPAIGN COMPOSER (ENTITY-SPACES-BUILD §C Phase 3 + ADR-380). Mirrors the global composer pattern
// (app/(main)/admin/marketing/campaigns/campaign-composer.tsx): a subject + a plain-text body where
// blank lines become paragraphs, the same block/compose approach with KIT primitives (Input /
// Textarea / Button). It adds the per-Space AUDIENCE picker (all contacts, by tag, or a saved segment,
// with a live count), reusable email TEMPLATES (prefill the subject + body), and a Send / Schedule
// control.
//
// FLOW: the composer first CREATES a draft (createSpaceCampaign) so the campaign has an id, then SENDS
// or SCHEDULES that id. The send action resolves the audience over the Space's own contacts and hands
// it to the send backbone (which owns the kill-switch, daily cap, suppression, and per-recipient
// unsubscribe). Sending stays disabled until email is enabled for the Space (the enable gate lives on
// the page; this composer is only rendered once email is on, or with sending disabled in preview).
//
// LIVE-293: the audience picker also carries MEMBER SEGMENTS (all members, a membership tier, one of the
// Space's circles, one event's RSVPs), inherited from the retired Space Message center. When one is
// picked the Topic row LOCKS to Marketing and says why. That lock is a report, not the rule: the rule is
// in lib/spaces/audiences.ts (topicForAudience / resolveAudiencePlan), so a hand-rolled call cannot pick
// a softer transactional topic for a tier blast.
//
// Copy passes CONTENT-VOICE: plain labels, concrete, no narrated feelings, no em/en dashes.

export function ComposerShell({
  spaceId,
  slug,
  tags,
  segments = [],
  memberSegments = [],
  templates = [],
  canSend,
  readOnly = false,
  initial,
  unavailable = false,
}: {
  spaceId: string
  slug: string
  /** Tags available to filter the audience by. */
  tags: string[]
  /** Saved audience segments for this Space (ADR-380). */
  segments?: { id: string; name: string }[]
  /** Member segments for this Space (LIVE-293): members, paid tiers, circles, upcoming events' RSVPs. */
  memberSegments?: { key: string; label: string }[]
  /** Saved email templates for this Space (ADR-380). */
  templates?: { id: string; name: string; subject: string; body: string }[]
  /** Whether sending is available (email enabled for the Space). When false, Send/Schedule are off. */
  canSend: boolean
  /** A staff preview renders the whole composer read-only. */
  readOnly?: boolean
  /** A saved draft or failed campaign to reopen, with the audience it was saved with. */
  /** A campaign to edit (with `id`), or a new one with its audience already picked (EMAIL-146, no `id`). */
  initial?: { id?: string; subject: string; body: string; topic: NotificationTopic; filter: AudienceFilter; preheader?: string; look?: CampaignLook }
  /** The owner asked to reopen a campaign that can no longer be edited. Said once, on opening. */
  unavailable?: boolean
}) {
  const router = useRouter()
  const [subject, setSubject] = useState(initial?.subject ?? '')
  const [body, setBody] = useState(initial?.body ?? '')
  const [topic, setTopic] = useState<NotificationTopic>(initial?.topic ?? DEFAULT_EMAIL_TOPIC)
  const [filter, setFilter] = useState<AudienceFilter>(initial?.filter ?? { tag: null })
  const [count, setCount] = useState<number>(0)
  const [when, setWhen] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // SCAN-703: ONE draft row per composition. Every click used to create a fresh campaign row, so a
  // second Send now after a success (the form stayed filled) sent the whole campaign again under a
  // new id, past the server's already-gone-out check and the per-recipient idempotency key.
  const [draftId, setDraftId] = useState<string | null>(initial?.id ?? null)
  const [pending, start] = useTransition()
  // Kept from the first render: sending a reopened campaign must not turn into this message.
  const [missed] = useState(unavailable)

  const ready = subject.trim().length > 0 && body.trim().length > 0
  const disabled = readOnly || pending
  // A starter template's blanks ("[Your name]") never go out to a list. A draft or a test may still hold them.
  const blank = unfilledBlank(subject, body)

  // A member audience is pinned to Marketing at the resolver, so the control shows that instead of
  // offering a choice the send would overrule. `effectiveTopic` is what the server will actually use.
  const memberAudience = Boolean(filter.memberSegment)
  const effectiveTopic: NotificationTopic = memberAudience ? 'marketing' : topic

  // Ensure the draft exists, returning its id (or null on failure, with the error surfaced).
  async function ensureDraft(): Promise<string | null> {
    if (draftId) {
      // A retry (a failed send, a second click) edits the row it already has instead of minting one.
      const upd = await updateSpaceCampaign(spaceId, slug, draftId, { subject, body, topic: effectiveTopic, filter })
      if (isError(upd)) {
        setError(upd.error)
        return null
      }
      return draftId
    }
    const res = await createSpaceCampaign(spaceId, slug, { subject, body, topic: effectiveTopic, filter })
    if (isError(res)) {
      setError(res.error)
      return null
    }
    setDraftId(res.data.id)
    return res.data.id
  }


  function handleSaveDraft() {
    if (!subject.trim() || disabled) return
    setError(null)
    setNotice(null)
    start(async () => {
      if (!(await ensureDraft())) return
      setNotice('Draft saved. It is under Campaigns below.')
      router.refresh()
    })
  }

  function handleTest() {
    if (!ready || disabled) return
    setError(null)
    setNotice(null)
    start(async () => {
      const res = await sendSpaceCampaignTest(spaceId, { subject, body })
      if (isError(res)) setError(res.error)
      else setNotice(`Test on its way to ${res.data.to}.`)
    })
  }

  function handleSend() {
    if (!ready || disabled || blank) return
    setError(null)
    setNotice(null)
    start(async () => {
      const id = await ensureDraft()
      if (!id) return
      const res = await sendSpaceCampaign(spaceId, slug, id, filter)
      if (isError(res)) {
        setError(res.error)
        return
      }
      // SCAN-704: say what actually happened. The server refuses a zero-delivered send, so a success
      // here always carries a real count.
      const n = res.data.recipientCount
      setNotice(`Sent to ${n.toLocaleString()} ${n === 1 ? 'person' : 'people'}.${notReachedNote(res.data.notReached)}`)
      // The campaign is out of the composer's hands: clear it, and the draft id with it, so the next
      // click cannot resend (SCAN-703).
      setSubject('')
      setBody('')
      setWhen('')
      setDraftId(null)
      router.refresh()
    })
  }

  function handleSchedule() {
    if (!ready || disabled || blank || !when) return
    setError(null)
    setNotice(null)
    start(async () => {
      const id = await ensureDraft()
      if (!id) return
      // `when` is the picker's LOCAL wall time with no zone (YYYY-MM-DDTHH:mm). Turn it into a UTC
      // instant HERE, where the owner's zone is known; the server reads a zone-less string as UTC
      // and refuses it (SCAN-702), so a 2:30 PM in Los Angeles can never go out at 2:30 PM UTC.
      const whenMs = new Date(when).getTime()
      if (!Number.isFinite(whenMs)) {
        setError('Pick a send time in the future.')
        return
      }
      const res = await scheduleSpaceCampaign(spaceId, slug, id, new Date(whenMs).toISOString(), filter)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setNotice('Scheduled. We will send it then.')
      setSubject('')
      setBody('')
      setWhen('')
      setDraftId(null)
      router.refresh()
    })
  }

  // A min for the schedule input: a few minutes out (so the picker discourages a past time; the
  // server is the real gate). Computed once via a lazy state initializer (reading the clock during
  // render is impure; the initializer runs once at mount). datetime-local wants a local
  // YYYY-MM-DDTHH:mm with no seconds / zone.
  const [minWhen] = useState(() => {
    const d = new Date(Date.now() + 5 * 60 * 1000)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  })

  return (
    <fieldset disabled={disabled} className="contents">
      <div className="space-y-6">
        {missed && (
          <p className="text-body-sm text-muted" role="status">
            That campaign can no longer be edited. Start a new one here.
          </p>
        )}
        <TemplatePicker
          spaceId={spaceId}
          slug={slug}
          templates={templates}
          currentSubject={subject}
          currentBody={body}
          onLoadTemplate={(s, b) => {
            setSubject(s)
            setBody(b)
          }}
          disabled={disabled}
        />

        <div className="space-y-4 rounded-card border border-border bg-surface p-5 lift-1">
          <div>
            <Label htmlFor="campaign-subject" className="font-semibold">
              Subject
            </Label>
            <Input
              id="campaign-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="What is this about?"
              maxLength={200}
              className="mt-1"
            />
          </div>

          <div>
            <Label htmlFor="campaign-body" className="font-semibold">
              Message
            </Label>
            <Textarea
              id="campaign-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your message. Leave a blank line between paragraphs."
              rows={10}
              className="mt-1 resize-y"
            />
            <p className="mt-1 text-meta text-subtle">
              Blank lines become paragraphs. We add an unsubscribe link to every email.
            </p>
          </div>

          <div>
            <Label htmlFor="campaign-topic" className="font-semibold">
              Topic
            </Label>
            <Select
              id="campaign-topic"
              value={effectiveTopic}
              disabled={memberAudience}
              onChange={(e) => setTopic(e.target.value as NotificationTopic)}
              wrapperClassName="mt-1"
            >
              {EMAIL_TOPIC_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-meta text-subtle">
              {memberAudience
                ? 'A send to your members, a tier, a Circle, or an event stays on Marketing, the strictest consent bar. Pick a tag or saved segment to choose a topic.'
                : EMAIL_TOPIC_OPTIONS.find((o) => o.key === topic)?.help}
            </p>
          </div>
        </div>

        <AudiencePicker
          spaceId={spaceId}
          slug={slug}
          tags={tags}
          segments={segments}
          memberSegments={memberSegments}
          filter={filter}
          onFilterChange={setFilter}
          onCountChange={setCount}
          pickedTopic={topic}
          disabled={disabled}
        />

        {!canSend && (
          <p className="rounded-card border border-dashed border-border px-3 py-3 text-body-sm text-muted">
            Turn email on above to send or schedule.
          </p>
        )}

        <div className="space-y-3 rounded-card border border-border bg-surface p-5 lift-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-body-sm font-semibold text-text">Send</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={handleSaveDraft} disabled={!subject.trim() || disabled}>
                <Save className="h-4 w-4" aria-hidden /> Save draft
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={handleTest} disabled={!ready || disabled}>
                <MailCheck className="h-4 w-4" aria-hidden /> Send me a test
              </Button>
            </div>
          </div>
          {blank && <p className="text-body-sm text-muted">Fill in {blank} before you send this to your list.</p>}

          <div className="flex flex-wrap items-end gap-3">
            <Button
              type="button"
              onClick={handleSend}
              disabled={!ready || disabled || !canSend || !!blank || count === 0}
            >
              {pending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Working
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden /> Send now
                </>
              )}
            </Button>

            <span className="text-meta text-subtle">or</span>

            <label className="flex flex-col gap-1">
              <span className="text-meta font-medium text-muted">Schedule for</span>
              {/* Kit Input carries type="datetime-local" (it forwards all input attrs), so the picker
                  reuses the one focus/border token set instead of re-declaring it. */}
              <Input
                type="datetime-local"
                value={when}
                min={minWhen}
                onChange={(e) => setWhen(e.target.value)}
              />
            </label>

            <Button
              type="button"
              variant="secondary"
              onClick={handleSchedule}
              disabled={!ready || disabled || !canSend || !!blank || !when || count === 0}
            >
              <Clock className="h-4 w-4" aria-hidden /> Schedule
            </Button>
          </div>

          {error && (
            <p className="rounded-card bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger" role="alert">
              {error}
            </p>
          )}
          {notice && !error && (
            <p
              className="inline-flex items-center gap-1.5 rounded-card bg-success-bg px-3 py-2 text-body-sm font-medium text-success"
              role="status"
            >
              <Check className="h-4 w-4" aria-hidden /> {notice}
            </p>
          )}
        </div>
      </div>
    </fieldset>
  )
}
