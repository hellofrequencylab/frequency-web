'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Clock, Loader2, Plus, Trash2, Layers, Play, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Label, Textarea } from '@/components/ui/field'
import { EmptyState } from '@/components/ui/empty-state'
import { isError } from '@/lib/action-result'
import type { AudienceFilter } from '@/lib/spaces/audiences'
import type { SpaceDripSequence } from '@/lib/spaces/automation-types'
import {
  createSpaceSequence,
  updateSpaceSequenceSettings,
  addSequenceStep,
  deleteSequenceStep,
  setSpaceSequenceEnabled,
  deleteSpaceSequence,
  startSequenceForAudience,
} from '@/lib/spaces/automation-actions'
import { AudienceSelect, audienceLabel } from './audience-select'

// SEQUENCES PANEL (R5). Create ordered drip sequences (a named series of timed email steps to a chosen
// audience) and manage their steps. Client component over the server-fetched sequences; every mutation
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
    start(async () => {
      const res = await setSpaceSequenceEnabled(spaceId, slug, id, enabled)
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
    if (readOnly || pending) return
    setError(null)
    setNotice(null)
    start(async () => {
      const res = await startSequenceForAudience(spaceId, slug, id)
      if (isError(res)) {
        setError(res.error)
        return
      }
      const { enrolled } = res.data
      setNotice(
        enrolled === 0
          ? 'No new contacts to enroll (everyone matching is already in this sequence).'
          : `Started. Enrolled ${enrolled} ${enrolled === 1 ? 'contact' : 'contacts'}.`,
      )
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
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
              <div className="flex items-center justify-between gap-4">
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
                <div className="flex shrink-0 items-center gap-3">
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
                  {!readOnly && seq.enabled && seq.steps.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onStart(seq.id)}
                      disabled={pending}
                      className="inline-flex items-center gap-1 text-meta font-medium text-muted transition-colors hover:text-text disabled:opacity-50"
                      aria-label="Start sequence for its audience"
                    >
                      <Play className="h-3.5 w-3.5" /> Start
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
                      className="text-muted transition-colors hover:text-danger disabled:opacity-50"
                      aria-label="Delete sequence"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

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
              />
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-body-sm text-danger">{error}</p>}
      {notice && <p className="text-body-sm text-muted">{notice}</p>}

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

// The steps of one sequence, with an inline "add step" form. Its own component so each sequence keeps
// its own draft-step state.
function StepList({
  spaceId,
  slug,
  sequence,
  readOnly,
  pending,
  start,
  setError,
}: {
  spaceId: string
  slug: string
  sequence: SpaceDripSequence
  readOnly: boolean
  pending: boolean
  start: (cb: () => void) => void
  setError: (e: string | null) => void
}) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [delayHours, setDelayHours] = useState(24)
  const [replyInThread, setReplyInThread] = useState(false)
  const personal = sequence.mode === 'personal'

  function onAddStep() {
    if (readOnly || pending) return
    setError(null)
    start(async () => {
      const res = await addSequenceStep(spaceId, slug, sequence.id, {
        subject,
        body,
        delayHours,
        replyInThread: personal && replyInThread,
      })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setSubject('')
      setBody('')
      setDelayHours(24)
      setReplyInThread(false)
      setAdding(false)
      router.refresh()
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
            <li
              key={step.id}
              className="flex items-center justify-between gap-3 rounded-card bg-surface-elevated/50 px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2 text-body-sm">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-pill bg-surface text-meta font-semibold text-muted">
                  {i + 1}
                </span>
                <span className="inline-flex items-center gap-1 text-meta text-muted">
                  <Clock className="h-3 w-3" /> {delayLabel(step.delayHours)}
                </span>
                <span className="truncate text-text">{step.subject}</span>
                {personal && step.replyInThread && <span className="shrink-0 text-meta text-muted">in thread</span>}
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => onDeleteStep(step.id)}
                  disabled={pending}
                  className="shrink-0 text-muted transition-colors hover:text-danger disabled:opacity-50"
                  aria-label="Delete step"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ol>
      )}

      {!readOnly &&
        (adding ? (
          <div className="space-y-3 rounded-card border border-border bg-surface-elevated/30 p-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor={`step-delay-${sequence.id}`}>Wait (hours)</Label>
                <Input
                  id={`step-delay-${sequence.id}`}
                  type="number"
                  min={0}
                  value={delayHours}
                  onChange={(e) => setDelayHours(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`step-subject-${sequence.id}`}>Subject</Label>
                <Input
                  id={`step-subject-${sequence.id}`}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Your first week"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`step-body-${sequence.id}`}>Message</Label>
              <Textarea
                id={`step-body-${sequence.id}`}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={4}
                placeholder="Write this step. Blank lines become paragraphs."
              />
            </div>
            {personal && sequence.steps.length > 0 && (
              <Checkbox
                checked={replyInThread}
                onChange={(e) => setReplyInThread(e.target.checked)}
                label="Send as a reply in the same thread"
                hint="It answers the first email, so it reads as a follow-up, not a new message."
                disabled={pending}
              />
            )}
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
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1.5 text-meta font-medium text-muted hover:text-text"
          >
            <Plus className="h-3.5 w-3.5" /> Add step
          </button>
        ))}
    </div>
  )
}
