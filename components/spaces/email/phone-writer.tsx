'use client'

import Link from 'next/link'
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronLeft, LayoutTemplate, ListChecks, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { Dialog } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { StatusChip } from '@/components/admin/status'
import { isError } from '@/lib/action-result'
import { notReachedNote } from '@/lib/spaces/send-limit-note'
import {
  cancelScheduledSpaceCampaign,
  createSpaceCampaign,
  scheduleSpaceCampaign,
  sendSpaceCampaign,
  sendSpaceCampaignTest,
  updateSpaceCampaign,
} from '@/lib/spaces/campaigns-actions'
import type { AudienceFilter } from '@/lib/spaces/audiences'
import { AudiencePicker } from '@/components/spaces/email/audience-picker'
import { TemplatePicker } from '@/components/spaces/email/template-picker'
import { EMAIL_TOPIC_OPTIONS, DEFAULT_EMAIL_TOPIC } from '@/lib/spaces/email-topics'
import type { NotificationTopic } from '@/lib/notification-preferences'
import {
  UNDO_SECONDS,
  checksSummary,
  finalButtonLabel,
  tomorrowAtEight,
  whenLabel,
  writerChecks,
  type CheckState,
} from '@/lib/spaces/email-writer-core'

// THE PHONE EMAIL WRITER (EMAIL-163, plan 4.1 + 4.4, screens P3 / P3e-h / P4 / P6 / P6a-g, components C04 / C07).
// Below 768px, behind EMAIL_EDITOR_V2_ENABLED, a Space's email writer is the email itself: the envelope (To,
// Subject) at the top, the words below, a fixed bar at the bottom (Templates, Checks, Review). It saves as you
// type. Review says who gets it, when, what the checks found, and one button that says what it will do and to
// how many. Sending holds for 10 seconds with Undo before anything is handed off; a schedule can be undone the
// same way. It runs on the SAME actions as the desktop composer (create / update / schedule / send / test /
// cancel), so every server gate (consent, caps, kill switch, email check, footer, unsubscribe) is unchanged.

type SaveState = 'idle' | 'saving' | 'saved' | 'offline' | 'failed'
type WhenChoice = 'now' | 'tomorrow' | 'pick'

const STATE_TONE: Record<CheckState, 'success' | 'warning' | 'danger'> = { pass: 'success', look: 'warning', fix: 'danger' }
const STATE_WORD: Record<CheckState, string> = { pass: 'Passed', look: 'Worth a look', fix: 'Must fix' }
const SAVE_WORDS: Record<SaveState, string> = {
  idle: 'Not saved yet',
  saving: 'Saving',
  saved: 'Saved',
  offline: 'Offline. Changes are kept',
  failed: 'Could not save. Trying again',
}

export interface PhoneWriterProps {
  spaceId: string
  slug: string
  brandName: string
  tags: string[]
  segments?: { id: string; name: string }[]
  memberSegments?: { key: string; label: string }[]
  templates?: { id: string; name: string; subject: string; body: string }[]
  canSend: boolean
  readOnly?: boolean
  initial?: { id?: string; subject: string; body: string; topic: NotificationTopic; filter: AudienceFilter }
  /** The owner asked to reopen an email that can no longer be edited. */
  unavailable?: boolean
}

export function PhoneWriter({
  spaceId,
  slug,
  brandName,
  tags,
  segments = [],
  memberSegments = [],
  templates = [],
  canSend,
  readOnly = false,
  initial,
  unavailable = false,
}: PhoneWriterProps) {
  const router = useRouter()
  const ids = useId()
  const [subject, setSubject] = useState(initial?.subject ?? '')
  const [body, setBody] = useState(initial?.body ?? '')
  const [topic, setTopic] = useState<NotificationTopic>(initial?.topic ?? DEFAULT_EMAIL_TOPIC)
  const [filter, setFilter] = useState<AudienceFilter>(initial?.filter ?? { tag: null })
  const [count, setCount] = useState<number | null>(null)
  const [save, setSave] = useState<SaveState>(initial?.id ? 'saved' : 'idle')
  const [toOpen, setToOpen] = useState(false)
  const [sheet, setSheet] = useState<'templates' | 'checks' | 'review' | null>(null)
  const [whenChoice, setWhenChoice] = useState<WhenChoice>('now')
  const [picked, setPicked] = useState('')
  const [note, setNote] = useState<string | null>(unavailable ? 'That email can no longer be edited. Start a new one here.' : null)
  const [error, setError] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ kind: 'send' | 'schedule'; left: number; label: string } | null>(null)
  const [pending, start] = useTransition()

  const memberAudience = Boolean(filter.memberSegment)
  const effectiveTopic: NotificationTopic = memberAudience ? 'marketing' : topic
  const checks = useMemo(() => writerChecks({ subject, body, count, canSend }), [subject, body, count, canSend])
  const summary = checksSummary(checks)
  const blocked = summary.state === 'fix'
  const disabled = readOnly || pending

  // Save as you type: one row per composition (SCAN-703), created on the first save that has a subject.
  const latest = useRef({ subject, body, topic: effectiveTopic, filter })
  useEffect(() => {
    latest.current = { subject, body, topic: effectiveTopic, filter }
  }, [subject, body, effectiveTopic, filter])
  const draftRef = useRef<string | null>(initial?.id ?? null)
  const saving = useRef<Promise<string | null> | null>(null)

  const persist = useCallback(async (): Promise<string | null> => {
    if (saving.current) await saving.current
    const run = (async () => {
      const v = latest.current
      if (!v.subject.trim()) return draftRef.current
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setSave('offline')
        return null
      }
      setSave('saving')
      if (draftRef.current) {
        const upd = await updateSpaceCampaign(spaceId, slug, draftRef.current, v)
        if (isError(upd)) {
          setSave('failed')
          setError(upd.error)
          return null
        }
      } else {
        const made = await createSpaceCampaign(spaceId, slug, v)
        if (isError(made)) {
          setSave('failed')
          setError(made.error)
          return null
        }
        draftRef.current = made.data.id
      }
      setSave('saved')
      setError(null)
      return draftRef.current
    })()
    saving.current = run
    try {
      return await run
    } finally {
      saving.current = null
    }
  }, [spaceId, slug])

  const edited = useRef(false)
  useEffect(() => {
    if (readOnly || !edited.current || undo) return
    const t = setTimeout(() => void persist(), 1200)
    return () => clearTimeout(t)
  }, [subject, body, effectiveTopic, filter, persist, readOnly, undo])
  useEffect(() => {
    const back = () => {
      if (edited.current) void persist()
    }
    window.addEventListener('online', back)
    return () => window.removeEventListener('online', back)
  }, [persist])
  const touch = () => {
    edited.current = true
  }

  // The send time picked on Review.
  const [tomorrow] = useState(() => tomorrowAtEight(Date.now()))
  const whenAt: Date | null =
    whenChoice === 'now' ? null : whenChoice === 'tomorrow' ? tomorrow : picked ? new Date(picked) : null
  const pickMissing = whenChoice === 'pick' && (!whenAt || !Number.isFinite(whenAt.getTime()))

  function reset() {
    edited.current = false
    draftRef.current = null
    setSubject('')
    setBody('')
    setSave('idle')
    setWhenChoice('now')
    setPicked('')
  }

  // Send now: hold 10 seconds with Undo, then hand off (plan 4.4). Nothing leaves before the count ends.
  useEffect(() => {
    if (!undo) return
    if (undo.left <= 0) {
      if (undo.kind === 'schedule') {
        const t = setTimeout(() => {
          setUndo(null)
          reset()
          router.refresh()
        }, 0)
        return () => clearTimeout(t)
      }
      const t = setTimeout(() => {
        setUndo(null)
        start(async () => {
          const id = await persist()
          if (!id) return
          const res = await sendSpaceCampaign(spaceId, slug, id, latest.current.filter)
          if (isError(res)) {
            setError(res.error)
            return
          }
          const n = res.data.recipientCount
          setNote(`Sent to ${n.toLocaleString()} ${n === 1 ? 'person' : 'people'}.${notReachedNote(res.data.notReached)}`)
          reset()
          router.refresh()
        })
      }, 0)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setUndo((u) => (u ? { ...u, left: u.left - 1 } : u)), 1000)
    return () => clearTimeout(t)
  }, [undo, persist, router, slug, spaceId])

  function confirm() {
    if (blocked || disabled || pickMissing) return
    setError(null)
    setNote(null)
    if (!whenAt) {
      setSheet(null)
      setUndo({ kind: 'send', left: UNDO_SECONDS, label: `Sending to ${(count ?? 0).toLocaleString()} people` })
      return
    }
    start(async () => {
      const id = await persist()
      if (!id) return
      const res = await scheduleSpaceCampaign(spaceId, slug, id, whenAt.toISOString(), latest.current.filter)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setSheet(null)
      setUndo({ kind: 'schedule', left: UNDO_SECONDS, label: `Set for ${whenLabel(whenAt)}` })
    })
  }

  function undoIt() {
    const u = undo
    setUndo(null)
    if (!u) return
    if (u.kind === 'send') {
      setNote('Not sent. It is still here.')
      return
    }
    start(async () => {
      const id = draftRef.current
      if (!id) return
      const res = await cancelScheduledSpaceCampaign(spaceId, slug, id)
      if (isError(res)) setError(res.error)
      else setNote('Not scheduled. It is a draft again.')
    })
  }

  function test() {
    setError(null)
    start(async () => {
      const res = await sendSpaceCampaignTest(spaceId, { subject, body })
      if (isError(res)) setError(res.error)
      else setNote(`Test sent to ${res.data.to}. Look in a minute.`)
    })
  }

  const audienceName = memberAudience
    ? memberSegments.find((m) => m.key === filter.memberSegment)?.label ?? 'Members'
    : filter.segmentId
      ? segments.find((s) => s.id === filter.segmentId)?.name ?? 'A saved group'
      : filter.tag
        ? `Tagged ${filter.tag}`
        : 'Everyone who said yes'

  return (
    <div className="relative flex min-h-[calc(100dvh-8rem)] flex-col bg-canvas">
      {/* Header: back, the email's name and the save state. Stays at the top. */}
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-surface px-2 py-2">
        <Link href={`/spaces/${slug}/settings/email?view=emails`} aria-label="Back to Emails" className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-muted hover:text-text">
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-semibold text-text">{subject.trim() || 'New email'}</p>
          <p className="text-meta text-muted" role="status">{SAVE_WORDS[save]}</p>
        </div>
      </header>

      <fieldset disabled={disabled} className="contents">
        <div className="flex-1 space-y-4 px-4 pb-32 pt-4">
          {/* The envelope is the top of the email, not a form above it (C04). */}
          <div className="rounded-card border border-border bg-surface">
            <button
              type="button"
              aria-expanded={toOpen}
              aria-controls={`${ids}-to`}
              onClick={() => setToOpen((v) => !v)}
              className="flex min-h-12 w-full items-center gap-3 border-b border-border px-4 text-left"
            >
              <span className="w-16 shrink-0 text-body-sm text-muted">To</span>
              <span className="min-w-0 flex-1 truncate text-body text-text">{audienceName}</span>
              <span className="text-body-sm text-muted">{count === null ? 'Counting' : count.toLocaleString()}</span>
              <ChevronDown className={`size-4 text-muted transition-transform motion-reduce:transition-none ${toOpen ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            <div id={`${ids}-to`} hidden={!toOpen} className="space-y-4 border-b border-border p-4">
              <AudiencePicker
                spaceId={spaceId}
                slug={slug}
                tags={tags}
                segments={segments}
                memberSegments={memberSegments}
                filter={filter}
                onFilterChange={(f) => {
                  touch()
                  setFilter(f)
                }}
                onCountChange={setCount}
                pickedTopic={effectiveTopic}
                disabled={disabled}
              />
              <div>
                <Label htmlFor={`${ids}-topic`} className="font-semibold">Topic</Label>
                <Select
                  id={`${ids}-topic`}
                  value={effectiveTopic}
                  disabled={memberAudience || disabled}
                  onChange={(e) => {
                    touch()
                    setTopic(e.target.value as NotificationTopic)
                  }}
                  wrapperClassName="mt-1"
                >
                  {EMAIL_TOPIC_OPTIONS.map((o) => (
                    <option key={o.key} value={o.key}>{o.label}</option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="flex items-center gap-3 px-4 py-1">
              <Label htmlFor={`${ids}-subject`} className="w-16 shrink-0 text-body-sm font-normal text-muted">Subject</Label>
              <Input
                id={`${ids}-subject`}
                value={subject}
                maxLength={200}
                placeholder="What is this about?"
                onChange={(e) => {
                  touch()
                  setSubject(e.target.value)
                }}
                variant="seamless"
                className="min-h-11 flex-1 text-body"
              />
            </div>
          </div>

          {/* The email. */}
          <div className="rounded-card border border-border bg-surface p-4">
            <Label htmlFor={`${ids}-body`} className="sr-only">Your email</Label>
            <Textarea
              id={`${ids}-body`}
              value={body}
              rows={12}
              placeholder="Write your email. Leave a blank line between paragraphs."
              onChange={(e) => {
                touch()
                setBody(e.target.value)
              }}
              variant="seamless"
              className="min-h-64 w-full resize-none text-body"
            />
            <p className="mt-4 border-t border-border pt-3 text-meta text-subtle">
              Every email ends with your footer, your mailing address and a one-click unsubscribe. We add them.
            </p>
          </div>

          {error && <p role="alert" className="rounded-card bg-danger-bg px-3 py-2 text-body-sm text-danger">{error}</p>}
          {note && !error && <p role="status" className="rounded-card bg-success-bg px-3 py-2 text-body-sm text-success">{note}</p>}
        </div>
      </fieldset>

      {/* The bar stays at the bottom while the email scrolls. Undo takes its place for 10 seconds. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
        {undo ? (
          <div className="flex min-h-12 items-center justify-between gap-3" role="status" aria-live="polite">
            <span className="text-body-sm text-text">
              {undo.kind === 'send' ? `${undo.label} in ${undo.left} seconds` : undo.label}
            </span>
            <Button variant="secondary" onClick={undoIt} className="min-h-11">Undo</Button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <Button variant="ghost" onClick={() => setSheet('templates')} disabled={readOnly} className="min-h-12 flex-col gap-0.5 text-meta">
              <LayoutTemplate className="size-5" aria-hidden /> Templates
            </Button>
            <Button variant="ghost" onClick={() => setSheet('checks')} className="min-h-12 flex-col gap-0.5 text-meta">
              <ListChecks className="size-5" aria-hidden /> Checks
            </Button>
            <Button onClick={() => setSheet('review')} disabled={readOnly} className="min-h-12 flex-col gap-0.5 text-meta">
              <Send className="size-5" aria-hidden /> Review
            </Button>
          </div>
        )}
      </div>

      <Dialog open={sheet === 'templates'} onClose={() => setSheet(null)} ariaLabelledBy={`${ids}-tpl`} className="max-w-lg" align="bottom">
        <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-card border border-border bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] lift-3">
          <h2 id={`${ids}-tpl`} className="text-card-title font-semibold text-text">Templates</h2>
          <div className="mt-4">
            <TemplatePicker
              spaceId={spaceId}
              slug={slug}
              templates={templates}
              currentSubject={subject}
              currentBody={body}
              onLoadTemplate={(s, b) => {
                touch()
                setSubject(s)
                setBody(b)
                setSheet(null)
              }}
              disabled={disabled}
            />
          </div>
        </div>
      </Dialog>

      <Dialog open={sheet === 'checks'} onClose={() => setSheet(null)} ariaLabelledBy={`${ids}-checks`} className="max-w-lg" align="bottom">
        <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-card border border-border bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] lift-3">
          <h2 id={`${ids}-checks`} className="text-card-title font-semibold text-text">Checks</h2>
          <p className="mt-1 text-body-sm text-muted">{summary.line}</p>
          <ul className="mt-4 space-y-2">
            {checks.map((c) => (
              <li key={c.key} className="flex items-start justify-between gap-3">
                <span className="text-body-sm text-text">{c.label}</span>
                <StatusChip tone={STATE_TONE[c.state]}>{STATE_WORD[c.state]}</StatusChip>
              </li>
            ))}
          </ul>
          <Button variant="secondary" onClick={test} disabled={disabled || !subject.trim() || !body.trim()} className="mt-5 min-h-11 w-full">
            Send me a test
          </Button>
        </div>
      </Dialog>

      <Dialog open={sheet === 'review'} onClose={() => setSheet(null)} ariaLabelledBy={`${ids}-review`} className="max-w-lg" align="sheet">
        <div className="flex h-full w-full flex-col overflow-y-auto bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:h-auto sm:rounded-card sm:border sm:border-border">
          <div className="flex items-center gap-2">
            <IconButton label="Back to the email" onClick={() => setSheet(null)}>
              <ChevronLeft className="size-5" aria-hidden />
            </IconButton>
            <h2 id={`${ids}-review`} className="text-card-title font-semibold text-text">Review and send</h2>
          </div>

          <section className="mt-4 space-y-1">
            <h3 className="text-body-sm font-semibold text-muted">Goes to</h3>
            <p className="text-body text-text">{audienceName}</p>
            <p className="text-body-sm text-muted">
              {count === null ? 'Counting' : `${count.toLocaleString()} ${count === 1 ? 'person gets' : 'people get'} it.`} People who unsubscribed, bounced or marked you as spam are always left out.
            </p>
          </section>

          <section className="mt-5 space-y-2">
            <h3 className="text-body-sm font-semibold text-muted">When</h3>
            <SegmentedControl
              label="When it goes"
              value={whenChoice}
              onChange={setWhenChoice}
              size="md"
              segments={[
                { value: 'now', label: 'Now' },
                { value: 'tomorrow', label: 'Tomorrow, 8 AM' },
                { value: 'pick', label: 'Pick a time' },
              ]}
            />
            {whenChoice === 'pick' && (
              <div>
                <Label htmlFor={`${ids}-when`}>Day and time</Label>
                <Input id={`${ids}-when`} type="datetime-local" value={picked} onChange={(e) => setPicked(e.target.value)} className="mt-1 text-body" />
              </div>
            )}
          </section>

          <section className="mt-5 space-y-1">
            <h3 className="text-body-sm font-semibold text-muted">How it looks in the inbox</h3>
            <div className="rounded-card border border-border bg-canvas p-3">
              <p className="text-body-sm font-semibold text-text">{brandName}</p>
              <p className="truncate text-body-sm text-text">{subject.trim() || 'No subject yet'}</p>
              <p className="truncate text-body-sm text-muted">{body.trim().split('\n')[0] || 'No words yet'}</p>
            </div>
          </section>

          <p className={`mt-5 text-body-sm ${blocked ? 'text-danger' : 'text-muted'}`}>{summary.line}</p>
          {blocked && (
            <ul className="mt-1 list-disc pl-5 text-body-sm text-danger">
              {checks.filter((c) => c.state === 'fix').map((c) => <li key={c.key}>{c.label}</li>)}
            </ul>
          )}

          <div className="mt-auto space-y-2 pt-6">
            <Button size="lg" onClick={confirm} disabled={blocked || disabled || pickMissing} className="min-h-14 w-full">
              {finalButtonLabel({ when: whenAt && Number.isFinite(whenAt.getTime()) ? whenAt : null, count })}
            </Button>
            <Button variant="secondary" onClick={test} disabled={disabled || !subject.trim() || !body.trim()} className="min-h-11 w-full">
              Send me a test
            </Button>
            <p className="text-center text-meta text-muted">
              {blocked ? 'Fix the checks above to turn this on.' : pickMissing ? 'Pick a day and time.' : `You get ${UNDO_SECONDS} seconds to undo.`}
            </p>
            {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}
          </div>
        </div>
      </Dialog>
    </div>
  )
}
