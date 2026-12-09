'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Sparkles, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Label, Textarea } from '@/components/ui/field'
import { EmptyState } from '@/components/ui/empty-state'
import { isError } from '@/lib/action-result'
import { cleanPersonalLine, holdReason, SKIP_LABELS, type DealSkipReason } from '@/lib/crm/deal-enroll-core'
import type { DealQueue, DealQueueRow } from '@/lib/crm/deal-enroll'
import { dripMergeValues, fillDripMergeFields } from '@/lib/spaces/drip-merge'
import { checkDripDraft, dripStepDraft } from '@/lib/spaces/drip-check'
import { enrollDealsInSequence, loadDealEnrollQueue, writeDealLineWithVera } from '@/lib/spaces/automation-actions'

// ENROLL FROM DEALS (LIVE-2937). The founder outreach review queue inside the Space automation console.
// Pick a personal sequence (and a Deal source), load the lead-stage Deals that fit, then read each
// person's line and their filled first email, edit what is wrong, hold anyone who is not ready, and enroll
// the rest. Enrolling sends nothing: the personal drip runner sends each step later, Tuesday to Thursday
// mornings Pacific, under the daily limit, and a reply, booking, claim or unsubscribe stops it.
// Every action is gated server-side like Start. No em dashes, no hardcoded colours.
// LIVE-3052: each row's first email runs through the email check as it will go out (lib/spaces/drip-check.ts). A
// row the check blocks cannot be enrolled until the person fixes it here, by its fields or by editing the email
// itself; the server checks the same email again before it enrolls anyone.

interface Draft {
  include: boolean
  line: string
  firstName: string
  eventName: string
  /** The person's own edit of the first email, or null to use the step filled in. */
  email: { subject: string; body: string } | null
}

const HOLD_TEXT = {
  no_line: 'Held: nothing in the notes to open with. Write a line about them, or ask Vera.',
  money_words: 'Held: the line talks about money, a trial or a date. Keep it about them.',
  no_event: 'Held: no listed event with a claim link in the notes, so the first email would be missing it.',
  event_passed: 'Held: their event has already happened, so the note would be about something in the past.',
  event_removed: 'Held: their listing was taken down. Leave them be unless they write first.',
} as const

function draftFor(row: DealQueueRow): Draft {
  return {
    include: row.hold === null,
    line: row.line,
    firstName: row.context.first_name ?? '',
    eventName: row.context.event_name ?? '',
    email: null,
  }
}

function contextWith(row: DealQueueRow, d: Draft): Record<string, string> {
  const ctx = { ...row.context }
  if (d.firstName.trim()) ctx.first_name = d.firstName.trim()
  if (d.eventName.trim() && ctx.claim_link) ctx.event_name = d.eventName.trim()
  return ctx
}

/** One row's first email as it will read (the person's edit when they made one) and what the email check says. */
function emailFor(queue: DealQueue, row: DealQueueRow, d: Draft) {
  const step = queue.firstStep ?? { stepOrder: 1, subject: '', body: '' }
  const values = dripMergeValues({ contactName: row.name, personalLine: cleanPersonalLine(d.line), context: contextWith(row, d), callLink: queue.callLink })
  const draft = d.email ?? dripStepDraft(step, values)
  const check = checkDripDraft(draft, { to: row.email, fullName: row.name, orgName: row.title, venue: row.venue, frequencyVoice: queue.frequencyVoice })
  // The read-only preview shows where each link goes; the send turns them into /q short links.
  const preview = { subject: fillDripMergeFields(draft.subject, values, { inline: true }) || draft.subject, body: fillDripMergeFields(draft.body, values) }
  return { draft, check, preview }
}

/** What the email check found: each block holds the row until it is fixed; a warning is for a person to read. */
function EmailCheckNotes({ check }: { check: ReturnType<typeof checkDripDraft> }) {
  if (check.blocks.length === 0 && check.warnings.length === 0) return <p className="text-meta text-success">Passes the email check.</p>
  return (
    <ul className="space-y-0.5">
      {check.blocks.map((b, i) => (
        <li key={`b${i}`} className="text-meta text-danger">Held: {b.detail}</li>
      ))}
      {check.warnings.map((w, i) => (
        <li key={`w${i}`} className="text-meta text-warning">Check: {w.detail}</li>
      ))}
    </ul>
  )
}

export function DealEnrollQueue({
  spaceId,
  slug,
  sequences,
  readOnly = false,
}: {
  spaceId: string
  slug: string
  /** The Space's personal sequences. */
  sequences: { id: string; name: string; enabled: boolean }[]
  readOnly?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [sequenceId, setSequenceId] = useState(sequences[0]?.id ?? '')
  const [source, setSource] = useState('')
  const [queue, setQueue] = useState<DealQueue | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [veraBusy, setVeraBusy] = useState<string | null>(null)

  const key = queue?.sequence.key ?? null
  const ready = useMemo(() => {
    if (!queue) return []
    return queue.rows.filter((r) => {
      const d = drafts[r.dealId]
      return d?.include && holdReason(key, d.line, contextWith(r, d)) === null && emailFor(queue, r, d).check.blocks.length === 0
    })
  }, [queue, drafts, key])

  if (sequences.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No personal sequences yet."
        description="Add a sequence that sends personal, one-to-one emails, then come back here to enroll Deals into it."
      />
    )
  }

  function load(nextSource = source) {
    if (pending || !sequenceId) return
    setError(null)
    setNotice(null)
    start(async () => {
      const res = await loadDealEnrollQueue(spaceId, sequenceId, nextSource || null)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setQueue(res.data)
      setDrafts(Object.fromEntries(res.data.rows.map((r) => [r.dealId, draftFor(r)])))
    })
  }

  function patch(dealId: string, p: Partial<Draft>) {
    setDrafts((all) => ({ ...all, [dealId]: { ...all[dealId], ...p } }))
  }

  function askVera(dealId: string) {
    if (readOnly || veraBusy) return
    setVeraBusy(dealId)
    setError(null)
    void writeDealLineWithVera(spaceId, dealId)
      .then((res) => {
        if (isError(res)) setError(res.error)
        else patch(dealId, { line: res.data.line, include: true })
      })
      .finally(() => setVeraBusy(null))
  }

  function enroll() {
    if (readOnly || pending || !queue || ready.length === 0) return
    setError(null)
    setNotice(null)
    const approvals = ready.map((r) => {
      const d = drafts[r.dealId]
      return {
        dealId: r.dealId,
        personalLine: cleanPersonalLine(d.line),
        firstName: d.firstName.trim() || null,
        eventName: d.eventName.trim() || null,
        subject: d.email?.subject ?? null,
        body: d.email?.body ?? null,
      }
    })
    start(async () => {
      const res = await enrollDealsInSequence(spaceId, slug, queue.sequence.id, approvals)
      if (isError(res)) {
        setError(res.error)
        return
      }
      const { enrolled, leftOut } = res.data
      setNotice(
        `Enrolled ${enrolled} ${enrolled === 1 ? 'person' : 'people'}.` +
          (leftOut > 0 ? ` ${leftOut} no longer fit (already enrolled, unsubscribed, or moved on) and were left out.` : '') +
          ' Nothing has sent yet. The first emails go out Tuesday to Thursday mornings Pacific.',
      )
      setQueue(null)
      setDrafts({})
      router.refresh()
    })
  }

  const skipped = queue
    ? (Object.entries(queue.skipped) as [DealSkipReason, number][]).filter(([, n]) => n > 0)
    : []

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-1">
          <Label htmlFor="deal-enroll-seq">Sequence</Label>
          <Select
            id="deal-enroll-seq"
            value={sequenceId}
            options={sequences.map((s) => ({ value: s.id, label: s.enabled ? s.name : `${s.name} (off)` }))}
            disabled={pending}
            onChange={(e) => {
              setSequenceId(e.target.value)
              setSource('')
              setQueue(null)
            }}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="deal-enroll-source">Deal source</Label>
          <Select
            id="deal-enroll-source"
            value={source}
            emptyLabel="Every source that fits"
            options={(queue?.sources ?? []).map((s) => ({ value: s.source, label: `${s.source} (${s.count})` }))}
            disabled={pending || !queue}
            onChange={(e) => {
              setSource(e.target.value)
              load(e.target.value)
            }}
          />
        </div>
        <Button size="sm" onClick={() => load()} disabled={pending || !sequenceId}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : queue ? 'Reload' : 'Load Deals'}
        </Button>
      </div>

      {error && <p className="text-body-sm text-danger">{error}</p>}
      {notice && <p className="text-body-sm text-success">{notice}</p>}

      {queue && (
        <div className="space-y-3">
          <p className="text-meta text-muted">
            {queue.rows.length} {queue.rows.length === 1 ? 'person fits' : 'people fit'} {queue.sequence.name}
            {skipped.length > 0 && (
              <>. Left out: {skipped.map(([r, n]) => `${n} ${SKIP_LABELS[r]}`).join(', ')}</>
            )}
            .
          </p>
          {!queue.sequence.enabled && (
            <p className="text-body-sm text-warning">This sequence is off. Turn it on before you enroll anyone.</p>
          )}
          {!queue.firstStep && <p className="text-body-sm text-warning">This sequence has no steps yet.</p>}

          {queue.rows.length === 0 ? (
            <EmptyState icon={Users} title="No Deals to enroll." description="Every lead that fits is already enrolled or left out above." />
          ) : (
            <ul className="space-y-3">
              {queue.rows.map((row) => {
                const d = drafts[row.dealId] ?? draftFor(row)
                const ctx = contextWith(row, d)
                const hold = holdReason(key, d.line, ctx)
                const { draft, check, preview } = emailFor(queue, row, d)
                const blocked = check.blocks.length > 0
                return (
                  <li key={row.dealId} className="space-y-3 rounded-card border border-border bg-surface p-4 lift-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-body-sm font-semibold text-text">{row.name ?? row.title}</p>
                        <p className="truncate text-meta text-muted">
                          {row.email}
                          {row.source ? ` · ${row.source}` : ''}
                          {row.name && row.title !== row.name ? ` · ${row.title}` : ''}
                        </p>
                      </div>
                      <Checkbox
                        checked={d.include && !hold && !blocked}
                        disabled={readOnly || pending || !!hold || blocked}
                        onChange={(e) => patch(row.dealId, { include: e.target.checked })}
                        label="Enroll"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor={`line-${row.dealId}`}>Personal line</Label>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => askVera(row.dealId)}
                            disabled={!!veraBusy || pending}
                            className="inline-flex items-center gap-1 text-meta font-medium text-muted transition-colors hover:text-text disabled:opacity-50"
                          >
                            {veraBusy === row.dealId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                            Ask Vera
                          </button>
                        )}
                      </div>
                      <Textarea
                        id={`line-${row.dealId}`}
                        rows={2}
                        value={d.line}
                        onChange={(e) => patch(row.dealId, { line: e.target.value })}
                        placeholder="One true sentence about them."
                        disabled={readOnly || pending}
                      />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor={`first-${row.dealId}`}>First name</Label>
                        <Input
                          id={`first-${row.dealId}`}
                          value={d.firstName}
                          onChange={(e) => patch(row.dealId, { firstName: e.target.value })}
                          placeholder="there"
                          disabled={readOnly || pending}
                        />
                      </div>
                      {row.context.claim_link && (
                        <div className="space-y-1">
                          <Label htmlFor={`event-${row.dealId}`}>Event name</Label>
                          <Input
                            id={`event-${row.dealId}`}
                            value={d.eventName}
                            onChange={(e) => patch(row.dealId, { eventName: e.target.value })}
                            disabled={readOnly || pending}
                          />
                        </div>
                      )}
                    </div>

                    {hold && <p className="text-meta text-warning">{HOLD_TEXT[hold]}</p>}

                    {queue.firstStep && (
                      <div className="space-y-2 rounded-card border border-border bg-surface-elevated/30 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-meta text-muted">First email</p>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => patch(row.dealId, { email: d.email ? null : draft })}
                              disabled={pending}
                              className="text-meta font-medium text-muted transition-colors hover:text-text disabled:opacity-50"
                            >
                              {d.email ? 'Undo my edit' : 'Edit this email'}
                            </button>
                          )}
                        </div>
                        {d.email ? (
                          <div className="space-y-2">
                            <Input
                              aria-label="Subject"
                              value={d.email.subject}
                              onChange={(e) => patch(row.dealId, { email: { subject: e.target.value, body: d.email?.body ?? '' } })}
                              disabled={readOnly || pending}
                            />
                            <Textarea
                              aria-label="Email"
                              rows={9}
                              value={d.email.body}
                              onChange={(e) => patch(row.dealId, { email: { subject: d.email?.subject ?? '', body: e.target.value } })}
                              disabled={readOnly || pending}
                            />
                            <p className="text-meta text-muted">Leave {'{{claim_link}}'} and {'{{call_link}}'} as they are. They become short links when it sends.</p>
                          </div>
                        ) : (
                          <>
                            <p className="text-body-sm font-semibold text-text">{preview.subject}</p>
                            <p className="whitespace-pre-line text-body-sm text-text">{preview.body}</p>
                          </>
                        )}
                        <EmailCheckNotes check={check} />
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {!readOnly && queue.rows.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={enroll} disabled={pending || ready.length === 0 || !queue.sequence.enabled}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : `Enroll ${ready.length} ${ready.length === 1 ? 'person' : 'people'}`}
              </Button>
              <p className="text-meta text-muted">Nothing sends from here. The sequence sends each step on its own schedule.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
