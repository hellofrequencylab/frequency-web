'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Clock, Loader2, Pencil, Plus, Trash2, Layers, Play, UserRound, Send, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Label, Textarea } from '@/components/ui/field'
import { EmptyState } from '@/components/ui/empty-state'
import { isError } from '@/lib/action-result'
import type { SequenceReview } from '@/lib/spaces/automation'
import type { AudienceFilter } from '@/lib/spaces/audiences'
import type { SpaceDripSequence, SpaceDripStep } from '@/lib/spaces/automation-types'
import { DRIP_MERGE_FIELDS } from '@/lib/spaces/drip-merge'
import {
  createSpaceSequence,
  updateSpaceSequenceSettings,
  addSequenceStep,
  updateSequenceStep,
  deleteSequenceStep,
  setSpaceSequenceEnabled,
  setSpaceSequenceApproval,
  deleteSpaceSequence,
  previewSequenceAudience,
  startSequenceForAudience,
  sendSequenceStepTest,
  loadFounderSequences,
} from '@/lib/spaces/automation-actions'
import { CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'
import { AudienceSelect, audienceLabel } from './audience-select'

// SEQUENCES PANEL (R5). Create ordered drip sequences (a named series of timed email steps to a chosen
// audience) and manage their steps: add, edit (LIVE-2936, with merge fields) and delete. Client component over the server-fetched sequences; every mutation
// calls a gated server action then refreshes. A staff preview is read-only. No em/en dashes.

// How a sequence sends (LIVE-2930). Personal = one to one from a person, through Conversations, at the
// transactional bar, Tue to Thu mornings Pacific, from the outreach address, capped per day.
type SendMode = 'marketing' | 'personal'
const MODE_OPTIONS = [
  { value: 'marketing', label: 'Newsletter style (from your Space)' },
  { value: 'personal', label: 'Personal (one-to-one, from a person)' },
] as const
const CAP_MAX = 30

interface SendSettings {
  mode: SendMode
  fromName: string
  dailyCap: string
}
const DEFAULT_SETTINGS: SendSettings = { mode: 'marketing', fromName: '', dailyCap: '' }

function settingsPayload(s: SendSettings) {
  const cap = s.dailyCap.trim()
  return {
    mode: s.mode,
    fromName: s.mode === 'personal' ? s.fromName.trim() || null : null,
    dailyCap: s.mode === 'personal' && cap ? Number(cap) : null,
  }
}

function modeLabel(seq: SpaceDripSequence): string | null {
  if (seq.mode !== 'personal') return null
  const who = seq.fromName ? `from ${seq.fromName}` : 'from your Space'
  return `Personal, ${who}, up to ${seq.dailyCap ?? CAP_MAX} a day`
}

// The mode picker, plus the From name and daily limit a personal sequence takes.
function SendSettingsFields({
  idPrefix,
  value,
  onChange,
  disabled,
}: {
  idPrefix: string
  value: SendSettings
  onChange: (v: SendSettings) => void
  disabled: boolean
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-mode`}>How it sends</Label>
        <Select
          id={`${idPrefix}-mode`}
          value={value.mode}
          options={MODE_OPTIONS}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, mode: e.target.value === 'personal' ? 'personal' : 'marketing' })}
        />
      </div>
      {value.mode === 'personal' && (
        <>
          <p className="text-meta text-muted">
            Each step goes out as a plain one-to-one email in Conversations, Tuesday to Thursday mornings
            Pacific. A reply, a booking, a claim or an unsubscribe stops it for that person.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-from`}>From name</Label>
              <Input
                id={`${idPrefix}-from`}
                value={value.fromName}
                onChange={(e) => onChange({ ...value, fromName: e.target.value })}
                placeholder="Your name"
                disabled={disabled}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${idPrefix}-cap`}>Daily limit</Label>
              <Input
                id={`${idPrefix}-cap`}
                type="number"
                min={1}
                max={CAP_MAX}
                value={value.dailyCap}
                onChange={(e) => onChange({ ...value, dailyCap: e.target.value })}
                placeholder={String(CAP_MAX)}
                disabled={disabled}
              />
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function delayLabel(hours: number): string {
  if (hours === 0) return 'right away'
  if (hours % 24 === 0) {
    const days = hours / 24
    return days === 1 ? 'after 1 day' : `after ${days} days`
  }
  return hours === 1 ? 'after 1 hour' : `after ${hours} hours`
}

export function SequencesPanel({
  spaceId,
  slug,
  sequences,
  tags,
  segments,
  readOnly = false,
}: {
  spaceId: string
  slug: string
  sequences: SpaceDripSequence[]
  tags: string[]
  segments: { id: string; name: string }[]
  readOnly?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [review, setReview] = useState<{ id: string; plan: SequenceReview } | null>(null)

  function onReview(id: string) {
    if (readOnly || pending) return
    setReview(null)
    setError(null)
    setNotice(null)
    start(async () => {
      try {
        const res = await previewSequenceAudience(spaceId, id)
        if (isError(res)) setError(res.error)
        else setReview({ id, plan: res.data })
      } catch {
        setError('Could not check this audience. Try again.')
      }
    })
  }

  // New-sequence form.
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [audience, setAudience] = useState<AudienceFilter>({})
  const [settings, setSettings] = useState<SendSettings>(DEFAULT_SETTINGS)
  // The sequence whose send settings are open for editing, with its draft.
  const [editing, setEditing] = useState<{ id: string; draft: SendSettings } | null>(null)

  function onCreateSequence() {
    if (readOnly || pending) return
    setError(null)
    start(async () => {
      const res = await createSpaceSequence(spaceId, slug, { name, audience, ...settingsPayload(settings) })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setName('')
      setAudience({})
      setSettings(DEFAULT_SETTINGS)
      setShowForm(false)
      router.refresh()
    })
  }

  function onSaveSettings() {
    if (readOnly || pending || !editing) return
    setError(null)
    const { id, draft } = editing
    start(async () => {
      const res = await updateSpaceSequenceSettings(spaceId, slug, id, settingsPayload(draft))
      if (isError(res)) {
        setError(res.error)
        return
      }
      setEditing(null)
      router.refresh()
    })
  }

  function onToggle(id: string, enabled: boolean) {
    if (readOnly || pending) return
    setReview(null)
    start(async () => {
      const res = await setSpaceSequenceEnabled(spaceId, slug, id, enabled)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  function onApproval(id: string, ask: boolean) {
    if (readOnly || pending) return
    start(async () => {
      const res = await setSpaceSequenceApproval(spaceId, slug, id, ask)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  function onDeleteSequence(id: string) {
    if (readOnly || pending) return
    start(async () => {
      const res = await deleteSpaceSequence(spaceId, slug, id)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  // START a sequence over its saved audience: enroll every matching contact at step one. The runner cron
  // then drips each step on schedule. Gated server-side on the automation entitlement + editor role.
  function onStart(id: string) {
    if (readOnly || pending || review?.id !== id || !review.plan.count) return
    const revision = review.plan.revision
    setReview(null)
    setError(null)
    setNotice(null)
    start(async () => {
      const res = await startSequenceForAudience(spaceId, slug, id, revision)
        .catch(() => ({ error: 'Could not confirm enrollment. Check the sequence before trying again.' }))
      if (isError(res)) {
        setError(res.error)
        return
      }
      const { enrolled } = res.data
      setNotice(
        enrolled === 0
          ? 'No new enrollments confirmed. Check existing enrollments and the sequence settings.'
          : `Started. Enrolled ${enrolled} ${enrolled === 1 ? 'contact' : 'contacts'}.`,
      )
      router.refresh()
    })
  }

  // LIVE-2938: load Daniel's founder sequences, paused, into the Frequency Space. Safe to press twice.
  function onLoadFounder() {
    if (readOnly || pending) return
    setError(null)
    setNotice(null)
    start(async () => {
      const res = await loadFounderSequences(spaceId, slug)
      if (isError(res)) {
        setError(res.error)
        return
      }
      const { added } = res.data
      setNotice(
        added === 0
          ? 'The founder sequences are already here.'
          : `Added ${added} founder ${added === 1 ? 'sequence' : 'sequences'}, turned off. Read them, then switch one on.`,
      )
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      {!readOnly && slug === CREATOR_CALL_SPACE_SLUG && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-3">
          <p className="text-body-sm text-muted">
            Daniel&apos;s founder outreach sequences, personal and paused until you turn one on.
          </p>
          <Button size="sm" variant="secondary" onClick={onLoadFounder} disabled={pending}>
            <Download className="h-4 w-4" /> Load founder sequences
          </Button>
        </div>
      )}
      {sequences.length === 0 && !showForm ? (
        <EmptyState
          icon={Layers}
          title="No sequences yet."
          description="Create a sequence, then add timed steps to drip a series of emails to your contacts."
        />
      ) : (
        <ul className="space-y-4">
          {sequences.map((seq) => (
            <li
              key={seq.id}
              className="space-y-3 rounded-card border border-border bg-surface p-4 lift-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="truncate text-body-sm font-semibold text-text">{seq.name}</p>
                  <p className="truncate text-meta text-muted">
                    To {audienceLabel(seq.audience, segments)} · {seq.steps.length}{' '}
                    {seq.steps.length === 1 ? 'step' : 'steps'}
                  </p>
                  {modeLabel(seq) && (
                    <p className="inline-flex items-center gap-1 truncate text-meta text-muted">
                      <UserRound className="h-3 w-3" /> {modeLabel(seq)}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditing(
                          editing?.id === seq.id
                            ? null
                            : {
                                id: seq.id,
                                draft: {
                                  mode: seq.mode,
                                  fromName: seq.fromName ?? '',
                                  dailyCap: seq.dailyCap ? String(seq.dailyCap) : '',
                                },
                              },
                        )
                      }
                      disabled={pending}
                      className="text-meta font-medium text-muted transition-colors hover:text-text disabled:opacity-50"
                    >
                      How it sends
                    </button>
                  )}
                  {/* ASK ME FIRST (EMAIL-132): hold each email for the owner's OK before it goes out. */}
                  <label className="inline-flex items-center gap-1.5 text-meta font-medium text-muted">
                    <Checkbox
                      checked={seq.approvalMode === 'ask'}
                      onChange={(e) => onApproval(seq.id, e.target.checked)}
                      disabled={readOnly || pending}
                      aria-label={`Ask me first before each email of ${seq.name}`}
                    />
                    Ask me first
                  </label>
                  {!readOnly && seq.enabled && seq.steps.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onReview(seq.id)}
                      disabled={pending}
                      className="tap-target inline-flex items-center gap-1 text-meta font-medium text-primary-strong transition-colors hover:text-text disabled:opacity-50"
                      aria-expanded={review?.id === seq.id}
                      aria-label={`Review audience for ${seq.name}`}
                    >
                      <Play className="h-3.5 w-3.5" /> Review
                    </button>
                  )}
                  <Switch
                    checked={seq.enabled}
                    onCheckedChange={(v) => onToggle(seq.id, v)}
                    disabled={readOnly || pending}
                    aria-label={seq.enabled ? 'Turn sequence off' : 'Turn sequence on'}
                  />
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => onDeleteSequence(seq.id)}
                      disabled={pending}
                      className="tap-target px-2 text-muted transition-colors hover:text-danger disabled:opacity-50"
                      aria-label={`Delete sequence ${seq.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {!readOnly && seq.enabled && review?.id === seq.id && (
                <section aria-label="Check enrollment" className="space-y-2 rounded-card bg-surface-elevated p-3 text-body-sm">
                  <p role="status" className="font-semibold break-words">
                    {audienceLabel(review.plan.audience, segments)} · {review.plan.count.toLocaleString()} matching
                    {review.plan.count === 1 ? ' address' : ' addresses'}
                  </p>
                  <p className="text-muted">
                    {review.plan.count ? 'Only new contacts enroll. Consent and delivery checks can reduce sends.' : 'No contacts match. Check your audience before starting.'}
                  </p>
                  <ol className="list-inside list-decimal space-y-1">
                    {review.plan.steps.map((step, index) => (
                      <li key={index} className="break-words">
                        {delayLabel(step.delayHours)} · {step.subject}
                      </li>
                    ))}
                  </ol>
                  <p className="text-meta text-muted">
                    Each wait starts after the previous step or enrollment.
                    {review.plan.mode === 'personal' && ` Personal delivery allows up to ${review.plan.cap} per day.`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => onStart(seq.id)} disabled={!review.plan.count || pending}>Confirm enrollment</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setReview(null)} disabled={pending}>Cancel</Button>
                  </div>
                </section>
              )}

              {editing?.id === seq.id && (
                <div className="space-y-3 rounded-card border border-border bg-surface-elevated/30 p-3">
                  <SendSettingsFields
                    idPrefix={`seq-${seq.id}`}
                    value={editing.draft}
                    onChange={(draft) => setEditing({ id: seq.id, draft })}
                    disabled={pending}
                  />
                  <div className="flex items-center gap-2">
                    <Button size="sm" onClick={onSaveSettings} disabled={pending}>
                      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)} disabled={pending}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              <StepList
                spaceId={spaceId}
                slug={slug}
                sequence={seq}
                readOnly={readOnly}
                pending={pending}
                start={start}
                setError={setError}
                setNotice={setNotice}
              />
            </li>
          ))}
        </ul>
      )}

      {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}
      {notice && <p role="status" className="text-body-sm text-muted">{notice}</p>}

      {!readOnly &&
        (showForm ? (
          <div className="space-y-4 rounded-card border border-border bg-surface p-4 lift-1">
            <div className="space-y-1">
              <Label htmlFor="seq-name">Sequence name</Label>
              <Input
                id="seq-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="New member welcome"
              />
            </div>
            <AudienceSelect
              id="seq-audience"
              label="Send to"
              filter={audience}
              tags={tags}
              segments={segments}
              onChange={setAudience}
              disabled={pending}
            />
            <SendSettingsFields idPrefix="seq-new" value={settings} onChange={setSettings} disabled={pending} />
            <div className="flex items-center gap-2">
              <Button onClick={onCreateSequence} disabled={pending}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create sequence'}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setShowForm(false)
                  setName('')
                  setAudience({})
                  setSettings(DEFAULT_SETTINGS)
                }}
                disabled={pending}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4" /> Add a sequence
          </Button>
        ))}
    </div>
  )
}

// One step's draft, shared by the add form and the edit form (LIVE-2936).
interface StepDraft {
  subject: string
  body: string
  delayHours: number
  replyInThread: boolean
}
const EMPTY_STEP: StepDraft = { subject: '', body: '', delayHours: 24, replyInThread: false }

// The merge fields a step can use, filled per contact when it sends (lib/spaces/drip-merge.ts).
const MERGE_HINT = `You can use ${DRIP_MERGE_FIELDS.map((f) => `{{${f}}}`).join(', ')}. First name falls back to "there". A line whose field is empty is left out.`

// The fields of one step: wait, subject, message (with the merge-field hint) and, for a personal
// follow-up, reply in the same thread.
function StepFields({
  idPrefix,
  value,
  onChange,
  showThread,
  disabled,
}: {
  idPrefix: string
  value: StepDraft
  onChange: (v: StepDraft) => void
  showThread: boolean
  disabled: boolean
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-delay`}>Wait (hours)</Label>
          <Input
            id={`${idPrefix}-delay`}
            type="number"
            min={0}
            value={value.delayHours}
            onChange={(e) => onChange({ ...value, delayHours: Number(e.target.value) })}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-subject`}>Subject</Label>
          <Input
            id={`${idPrefix}-subject`}
            value={value.subject}
            onChange={(e) => onChange({ ...value, subject: e.target.value })}
            placeholder="Your first week"
            disabled={disabled}
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-body`}>Message</Label>
        <Textarea
          id={`${idPrefix}-body`}
          value={value.body}
          onChange={(e) => onChange({ ...value, body: e.target.value })}
          rows={6}
          placeholder="Hi {{first_name}}, write this step. Blank lines become paragraphs."
          aria-describedby={`${idPrefix}-merge`}
          disabled={disabled}
        />
        <p id={`${idPrefix}-merge`} className="text-meta text-muted">
          {MERGE_HINT}
        </p>
      </div>
      {showThread && (
        <Checkbox
          checked={value.replyInThread}
          onChange={(e) => onChange({ ...value, replyInThread: e.target.checked })}
          label="Send as a reply in the same thread"
          hint="It answers the first email, so it reads as a follow-up, not a new message."
          disabled={disabled}
        />
      )}
    </>
  )
}

// The steps of one sequence, with an inline "add step" form and an inline edit form per step. Its own
// component so each sequence keeps its own drafts.
function StepList({
  spaceId,
  slug,
  sequence,
  readOnly,
  pending,
  start,
  setError,
  setNotice,
}: {
  spaceId: string
  slug: string
  sequence: SpaceDripSequence
  readOnly: boolean
  pending: boolean
  start: (cb: () => void) => void
  setError: (e: string | null) => void
  setNotice: (n: string | null) => void
}) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<StepDraft>(EMPTY_STEP)
  // The step open for editing, with its draft (LIVE-2936).
  const [editing, setEditing] = useState<{ id: string; draft: StepDraft } | null>(null)
  const personal = sequence.mode === 'personal'

  function onAddStep() {
    if (readOnly || pending) return
    setError(null)
    start(async () => {
      const res = await addSequenceStep(spaceId, slug, sequence.id, {
        ...draft,
        replyInThread: personal && draft.replyInThread,
      })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setDraft(EMPTY_STEP)
      setAdding(false)
      router.refresh()
    })
  }

  function onEditStep(step: SpaceDripStep) {
    setAdding(false)
    setEditing(
      editing?.id === step.id
        ? null
        : {
            id: step.id,
            draft: {
              subject: step.subject,
              body: step.body,
              delayHours: step.delayHours,
              replyInThread: step.replyInThread === true,
            },
          },
    )
  }

  function onSaveStep() {
    if (readOnly || pending || !editing) return
    setError(null)
    const { id, draft: next } = editing
    start(async () => {
      const res = await updateSequenceStep(spaceId, slug, id, {
        ...next,
        replyInThread: personal && next.replyInThread,
      })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setEditing(null)
      router.refresh()
    })
  }

  // LIVE-2938: send this one step to the editor's own email, filled with sample values. Works while paused.
  function onTestStep(stepId: string) {
    if (readOnly || pending) return
    setError(null)
    setNotice(null)
    start(async () => {
      const res = await sendSequenceStepTest(spaceId, stepId)
      if (isError(res)) setError(res.error)
      else
        setNotice(
          res.data.emailOff
            ? `Test sent to ${res.data.to}. Email is switched off for this Space, so real sends will wait until it is on.`
            : `Test sent to ${res.data.to}.`,
        )
    })
  }

  function onDeleteStep(stepId: string) {
    if (readOnly || pending) return
    start(async () => {
      const res = await deleteSequenceStep(spaceId, slug, stepId)
      if (isError(res)) setError(res.error)
      else router.refresh()
    })
  }

  return (
    <div className="space-y-2 border-t border-border pt-3">
      {sequence.steps.length > 0 && (
        <ol className="space-y-1">
          {sequence.steps.map((step, i) => (
            <li key={step.id} className="space-y-2 rounded-card bg-surface-elevated/50 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-body-sm">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-pill bg-surface text-meta font-semibold text-muted">
                    {i + 1}
                  </span>
                  <span className="inline-flex items-center gap-1 text-meta text-muted">
                    <Clock className="h-3 w-3" /> {delayLabel(step.delayHours)}
                  </span>
                  <span className="min-w-0 break-words text-text">{step.subject}</span>
                  {personal && step.replyInThread && <span className="shrink-0 text-meta text-muted">in thread</span>}
                </div>
                {!readOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => onEditStep(step)}
                      disabled={pending}
                      aria-expanded={editing?.id === step.id}
                      aria-label={`Edit step ${i + 1}`}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    {personal && (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => onTestStep(step.id)}
                        disabled={pending}
                        aria-label={`Send me a test of step ${i + 1}`}
                      >
                        <Send className="h-3.5 w-3.5" /> Send me a test
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteStep(step.id)}
                      disabled={pending}
                      className="tap-target shrink-0 px-2 text-muted transition-colors hover:text-danger disabled:opacity-50"
                      aria-label={`Delete step ${i + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              {!readOnly && editing?.id === step.id && (
                <div className="space-y-3 rounded-card border border-border bg-surface p-3">
                  <StepFields
                    idPrefix={`step-edit-${step.id}`}
                    value={editing.draft}
                    onChange={(d) => setEditing({ id: step.id, draft: d })}
                    showThread={personal && i > 0}
                    disabled={pending}
                  />
                  <div className="flex items-center gap-2">
                    <Button size="sm" onClick={onSaveStep} disabled={pending}>
                      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save step'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)} disabled={pending}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {!readOnly &&
        (adding ? (
          <div className="space-y-3 rounded-card border border-border bg-surface-elevated/30 p-3">
            <StepFields
              idPrefix={`step-${sequence.id}`}
              value={draft}
              onChange={setDraft}
              showThread={personal && sequence.steps.length > 0}
              disabled={pending}
            />
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={onAddStep} disabled={pending}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add step'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setAdding(false)} disabled={pending}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setEditing(null)
              setAdding(true)
            }}
            className="inline-flex items-center gap-1.5 text-meta font-medium text-muted hover:text-text"
          >
            <Plus className="h-3.5 w-3.5" /> Add step
          </button>
        ))}
    </div>
  )
}
