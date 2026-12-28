'use client'

import Link from 'next/link'
import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Clock, GitBranch, Mail, OctagonX, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Select } from '@/components/ui/select'
import { StatusChip } from '@/components/admin/status'
import { isError, type ActionResult } from '@/lib/action-result'
import {
  addSequenceCondition,
  addSequenceStep,
  sendSequenceStepTest,
  setSequenceConditionSkip,
  setSpaceSequenceEnabled,
  updateSequenceStep,
  updateSpaceSequenceSettings,
} from '@/lib/spaces/automation-actions'
import type { SpaceDripSequence } from '@/lib/spaces/automation-types'
import type { FlowItem } from '@/lib/spaces/sequence-flow'
import { stepCardLine, type StepStat } from '@/lib/spaces/sequence-step-stats'

// ONE SEQUENCES BUILDER (EMAIL-166, plan 4.5, screens D6 / P7). One sequence, top to bottom: what starts it,
// each email with the wait before it, and the stop rules that apply to every step. Each email opens in place
// to change its words and wait. EMAIL-181 (D6): the flow is a column of cards joined by a line, and the email
// you pick opens in a panel beside it with Sends as; on a phone the panel sits under the flow. Every write is an existing automation action (canEditProfile on the
// server; the runner's consent, caps, quiet hours and stop rules are unchanged).

const ICON = { trigger: Zap, wait: Clock, email: Mail, condition: GitBranch, stop: OctagonX } as const

export function SequenceBuilder({
  spaceId,
  slug,
  sequence,
  flow,
  readOnly = false,
  people,
  stats,
}: {
  spaceId: string
  slug: string
  sequence: SpaceDripSequence
  flow: FlowItem[]
  readOnly?: boolean
  /** EMAIL-181 (D6): how many people are in it, and how many wait for each email (step id to count). */
  people?: { inIt: number; waiting: Record<string, number> }
  /** EMAIL-188 (D6c): each email step with how many it went to, clicked and replied (step id to numbers). */
  stats?: Record<string, StepStat>
}) {
  const router = useRouter()
  const ids = useId()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [draft, setDraft] = useState({ subject: '', body: '', days: '0' })
  const disabled = readOnly || pending
  const emails = sequence.steps.filter((s) => s.kind !== 'condition').length
  const firstEmail = flow.find((f) => f.kind === 'email')
  const [picked, setPicked] = useState<string | null>(firstEmail && firstEmail.kind === 'email' ? firstEmail.stepId : null)
  const pickedItem = flow.find((f) => f.kind === 'email' && f.stepId === picked) as Extract<FlowItem, { kind: 'email' }> | undefined

  function run(fn: () => Promise<ActionResult<unknown>>, done?: string) {
    setError(null)
    setNote(null)
    start(async () => {
      const res = await fn()
      if (isError(res)) {
        setError(res.error)
        return
      }
      if (done) setNote(done)
      router.refresh()
    })
  }

  function openEmail(stepId: string | 'new') {
    const s = sequence.steps.find((x) => x.id === stepId)
    setDraft(s ? { subject: s.subject, body: s.body, days: String(Math.round((s.delayHours / 24) * 10) / 10) } : { subject: '', body: '', days: emails ? '2' : '0' })
    setOpen(stepId)
  }

  function saveEmail() {
    const delayHours = Math.max(0, Math.round(Number(draft.days || 0) * 24))
    const input = { subject: draft.subject, body: draft.body, delayHours }
    const which = open
    if (!which) return
    run(async () => {
      const res: ActionResult<unknown> =
        which === 'new'
          ? await addSequenceStep(spaceId, slug, sequence.id, input)
          : await updateSequenceStep(spaceId, slug, which, { ...input, replyInThread: sequence.steps.find((x) => x.id === which)?.replyInThread })
      if (!isError(res)) setOpen(null)
      return res
    }, which === 'new' ? 'Email added.' : 'Saved.')
  }

  const editor = (
    <div className="mt-3 space-y-3 rounded-card border border-border bg-canvas p-4">
      <div>
        <Label htmlFor={`${ids}-days`}>Wait before it, in days</Label>
        <Input id={`${ids}-days`} type="number" min={0} step={0.5} inputMode="decimal" value={draft.days} onChange={(e) => setDraft((d) => ({ ...d, days: e.target.value }))} className="mt-1 max-w-32 text-body" />
      </div>
      <div>
        <Label htmlFor={`${ids}-subject`}>Subject</Label>
        <Input id={`${ids}-subject`} value={draft.subject} maxLength={200} onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))} className="mt-1 text-body" />
      </div>
      <div>
        <Label htmlFor={`${ids}-body`}>The email</Label>
        <Textarea id={`${ids}-body`} rows={8} value={draft.body} onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))} className="mt-1 text-body" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={saveEmail} disabled={disabled || !draft.subject.trim() || !draft.body.trim()} className="min-h-11">Save</Button>
        <Button variant="ghost" onClick={() => setOpen(null)} className="min-h-11">Cancel</Button>
      </div>
    </div>
  )

  const sendsAs = (
    <section className="space-y-2" aria-labelledby={`${ids}-sends`}>
      <h3 id={`${ids}-sends`} className="text-body-sm font-semibold text-text">Sends as</h3>
      <SegmentedControl
        label="Sends as"
        value={sequence.mode}
        onChange={(mode) => run(() => updateSpaceSequenceSettings(spaceId, slug, sequence.id, { mode, fromName: sequence.fromName, dailyCap: sequence.dailyCap }), 'Saved.')}
        size="md"
        segments={[
          { value: 'marketing', label: 'Newsletter' },
          { value: 'personal', label: 'Personal' },
        ]}
      />
      <p className="text-body-sm text-muted">
        {sequence.mode === 'personal'
          ? `Personal sends one to one${sequence.fromName ? ` from ${sequence.fromName}` : ''}, warm contacts first, up to ${sequence.dailyCap ?? 30} a day. Replies land in Messages.`
          : 'Newsletter sends from your Space with your footer and a one-click unsubscribe, to people who said yes to your emails.'}
      </p>
    </section>
  )

  // EMAIL-181 (D6): the flow is a column of cards joined by a line; the email you pick opens on the right.
  const joiner = <span aria-hidden="true" className="mx-auto block h-8 w-0.5 bg-border-strong" />

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center gap-3">
        <Link href={`/spaces/${slug}/settings/automation#drip-sequences`} aria-label="Back to all sequences" className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-muted hover:text-text">
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-card-title font-semibold text-text">{sequence.name}</h2>
          <p className="text-body-sm text-muted">
            {emails} {emails === 1 ? 'email' : 'emails'}
            {people ? `, ${people.inIt.toLocaleString()} ${people.inIt === 1 ? 'person' : 'people'} in it` : ''}
          </p>
        </div>
        <StatusChip tone={sequence.enabled ? 'success' : 'neutral'}>{sequence.enabled ? 'On' : 'Paused'}</StatusChip>
        <Button
          variant="secondary"
          disabled={disabled}
          onClick={() => run(() => setSpaceSequenceEnabled(spaceId, slug, sequence.id, !sequence.enabled), sequence.enabled ? 'Paused. Nobody new gets these.' : 'On.')}
          className="min-h-11"
        >
          {sequence.enabled ? 'Pause' : 'Turn on'}
        </Button>
      </header>

      {error && <p role="alert" className="rounded-card bg-danger-bg px-3 py-2 text-body-sm text-danger">{error}</p>}
      {note && !error && <p role="status" className="rounded-card bg-success-bg px-3 py-2 text-body-sm text-success">{note}</p>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <ol className="mx-auto w-full max-w-[32.5rem]" aria-label="What this sequence does, in order">
          {flow.map((item, i) => {
            const Icon = ICON[item.kind]
            const isEmail = item.kind === 'email'
            const on = isEmail && item.stepId === picked
            return (
              <li key={`${item.kind}-${i}`}>
                {i > 0 && joiner}
                <div className={`rounded-card border p-4 ${item.kind === 'wait' ? 'border-border bg-canvas' : 'border-border bg-surface lift-1'} ${on ? 'ring-2 ring-text' : ''}`}>
                  <div className="flex items-start gap-3">
                    <Icon className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
                    <div className="min-w-0 flex-1">
                      {item.kind === 'trigger' && (
                        <>
                          <p className="text-body font-semibold text-text">{item.label}</p>
                          <p className="text-body-sm text-muted">Starts the sequence</p>
                        </>
                      )}
                      {item.kind === 'wait' && <p className="text-body-sm text-muted">{item.label}</p>}
                      {item.kind === 'condition' && (
                        <>
                          <p className="text-body font-semibold text-text">{item.label}</p>
                          <div className="mt-3 grid grid-cols-2 gap-3">
                            <div className="rounded-control bg-canvas px-3 py-2">
                              <p className="text-body-sm font-semibold text-text">Yes</p>
                              {readOnly ? (
                                <p className="text-meta text-muted">{item.yes}</p>
                              ) : (
                                <>
                                  <Label htmlFor={`${ids}-skip-${item.stepId}`} className="sr-only">If yes</Label>
                                  <Select
                                    id={`${ids}-skip-${item.stepId}`}
                                    value={item.skipTo ? String(item.skipTo) : ''}
                                    disabled={disabled}
                                    onChange={(e) => run(() => setSequenceConditionSkip(spaceId, slug, item.stepId, e.target.value ? Number(e.target.value) : null), 'Saved.')}
                                    wrapperClassName="mt-1"
                                  >
                                    <option value="">They are done</option>
                                    {item.later.map((l) => (
                                      <option key={l.order} value={String(l.order)}>Skip to {l.label}</option>
                                    ))}
                                  </Select>
                                </>
                              )}
                            </div>
                            <div className="rounded-control bg-canvas px-3 py-2">
                              <p className="text-body-sm font-semibold text-text">No</p>
                              <p className="text-meta text-muted">Keep going</p>
                            </div>
                          </div>
                        </>
                      )}
                      {item.kind === 'stop' && (
                        <>
                          <p className="text-body font-semibold text-text">{item.label}</p>
                          <p className="text-body-sm text-muted">Applies to every step, so nobody gets a follow up after they already answered.</p>
                        </>
                      )}
                      {isEmail && (
                        <button type="button" onClick={() => setPicked(item.stepId)} aria-pressed={on} className="flex w-full min-h-11 items-center gap-2 text-left">
                          <span className="min-w-0 flex-1 truncate text-body text-text">
                            <span className="font-semibold">Email {item.n}</span> · {item.subject}
                          </span>
                          {!item.enabled && <StatusChip tone="neutral">Off</StatusChip>}
                          {stepCardLine(stats?.[item.stepId]) && <span className="shrink-0 text-body-sm text-muted">{stepCardLine(stats?.[item.stepId])}</span>}
                        </button>
                      )}
                    </div>
                  </div>
                  {item.kind === 'stop' && !readOnly && open !== 'new' && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button variant="secondary" onClick={() => openEmail('new')} className="min-h-11">Add an email</Button>
                      <Button variant="ghost" disabled={disabled} onClick={() => run(() => addSequenceCondition(spaceId, slug, sequence.id, null), 'Check added. Pick where a yes goes once there is an email after it.')} className="min-h-11">
                        Add a check: if they RSVP
                      </Button>
                    </div>
                  )}
                  {item.kind === 'stop' && open === 'new' && editor}
                </div>
              </li>
            )
          })}
        </ol>

        <aside aria-label={pickedItem ? `Email ${pickedItem.n}` : 'Sequence'} className="space-y-6 rounded-card border border-border bg-surface p-5 lift-1 lg:sticky lg:top-24 lg:self-start">
          {pickedItem ? (
            <div className="space-y-3">
              <div>
                <p className="text-meta text-muted">Email {pickedItem.n}</p>
                <h3 className="text-card-title text-text">{pickedItem.subject}</h3>
              </div>
              {!readOnly && open !== pickedItem.stepId && (
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => openEmail(pickedItem.stepId)} className="min-h-11">Edit</Button>
                  {sequence.mode === 'personal' && (
                    <Button
                      variant="ghost"
                      disabled={disabled}
                      onClick={() => run(async () => {
                        const res = await sendSequenceStepTest(spaceId, pickedItem.stepId)
                        if (!isError(res)) setNote(`Test sent to ${res.data.to}.`)
                        return res
                      })}
                      className="min-h-11"
                    >
                      Send me a test
                    </Button>
                  )}
                </div>
              )}
              {open === pickedItem.stepId && editor}
              {people && (
                <p className="text-body-sm text-muted">
                  {(people.waiting[pickedItem.stepId] ?? 0).toLocaleString()} waiting for this email
                </p>
              )}
              {stats?.[pickedItem.stepId] && (
                <div className="space-y-3 border-t border-border pt-5">
                  <p className="text-body-sm font-semibold text-text">How it is doing</p>
                  <dl className="grid grid-cols-3 gap-3">
                    {(['sent', 'clicked', 'replied'] as const).map((k) => (
                      <div key={k} className="flex flex-col-reverse">
                        <dt className="text-body-sm text-muted">{k === 'sent' ? 'Sent' : k === 'clicked' ? 'Clicked' : 'Replied'}</dt>
                        <dd className="text-display-h3 font-semibold tabular-nums text-text">{stats[pickedItem.stepId][k].toLocaleString()}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          ) : (
            <p className="text-body-sm text-muted">Add an email to start this sequence.</p>
          )}
          <div className="border-t border-border pt-5">{sendsAs}</div>
        </aside>
      </div>
    </div>
  )
}
