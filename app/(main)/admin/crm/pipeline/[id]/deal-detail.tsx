'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  Loader2, Trash2, Check, Save, StickyNote, Phone, Mail, Users, CheckSquare, Plus, Sparkles,
} from 'lucide-react'
import { DetailTemplate } from '@/components/templates'
import type { PageHeroSize, HeroOverlayStyle } from '@/components/templates/page-hero'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { StatusChip, Banner, type StatusTone } from '@/components/admin/status'
import { DangerModal } from '@/components/admin/danger-modal'
import { ClientPlanCard, type ClientPlanActions } from '@/components/crm/client-plan-panel'
import { updateDeal, moveDeal, deleteDeal, addActivity, toggleTask, deleteActivity, draftNextTouch, markCreatorCall } from '../../actions'
import { isError, type ActionResult } from '@/lib/action-result'
import { formatMoney, type CrmStage, type CrmDeal, type CrmActivity } from '@/lib/crm/pipeline-core'
import { isCallBookedStage } from '@/lib/crm/creator-deal-core'
import type { TimelineEntry } from '@/lib/crm/timeline'
import { PIPELINE_LANES, laneMeta, type PipelineLane } from '@/lib/crm/stage-templates'
import { getInitials, relativeTime } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'

const ACTIVITY_META: Record<CrmActivity['kind'], { Icon: typeof StickyNote; label: string }> = {
  note: { Icon: StickyNote, label: 'Note' },
  call: { Icon: Phone, label: 'Call' },
  email: { Icon: Mail, label: 'Email' },
  meeting: { Icon: Users, label: 'Meeting' },
  task: { Icon: CheckSquare, label: 'To-do' },
}

/** The writes a deal page uses. The Console's staff actions by default; a Space deal page hands in its
 *  own (app/(main)/spaces/[slug]/crm/deal-actions.ts), bound to the Space slug (SCAN-1407). */
export type DealActions = {
  updateDeal: (
    dealId: string,
    patch: { expectedUpdatedAt?: string; title?: string; contactName?: string | null; value?: number; expectedCloseDate?: string | null; source?: string | null; ownerId?: string | null },
  ) => Promise<ActionResult>
  /** `fromStageId` is the stage on screen, so an old page cannot undo a teammate's move. */
  moveDeal: (dealId: string, stageId: string, fromStageId: string | null) => Promise<ActionResult>
  deleteDeal: (dealId: string) => Promise<ActionResult>
  addActivity: (input: {
    dealId: string
    kind: CrmActivity['kind']
    body: string
    dueAt?: string | null
    assigneeProfileId?: string | null
  }) => Promise<ActionResult>
  toggleTask: (activityId: string, dealId: string, done: boolean) => Promise<ActionResult>
  deleteActivity: (activityId: string, dealId: string) => Promise<ActionResult>
  /** Vera's draft of the next touch (SCAN-1391). The Console only. */
  draftNextTouch?: (dealId: string) => Promise<ActionResult<{ draft: string }>>
  /** Held or No-show on a booked creator call (LIVE-2720). The Console only. */
  markCreatorCall?: (dealId: string, outcome: 'held' | 'no_show', fromStageId: string | null) => Promise<ActionResult>
}

const CONSOLE_DEAL_ACTIONS: DealActions = { updateDeal, moveDeal, deleteDeal, addActivity, toggleTask, deleteActivity, draftNextTouch, markCreatorCall }

export function DealDetail({
  deal,
  stages,
  activities,
  hero,
  team = [],
  timeline = [],
  followUpThreads = [],
  vera = null,
  actions = CONSOLE_DEAL_ACTIONS,
  clientPlanActions,
  board = { href: '/admin/crm/pipeline', label: 'Pipeline' },
  lanes = true,
  readOnly = false,
}: {
  deal: CrmDeal
  stages: CrmStage[]
  activities: CrmActivity[]
  /** The deal's Space team: who a follow-up can be handed to (SCAN-1379). */
  team?: { profileId: string; name: string }[]
  /** The person's conversation timeline (SCAN-1386): emails, campaigns, calls, events. Newest first. */
  timeline?: TimelineEntry[]
  followUpThreads?: { href: string; ref: number }[]
  /** Vera, the system account, as someone a lead can be handed to (SCAN-1391). She drafts; a person approves. */
  vera?: { profileId: string; name: string } | null
  /** The standard entity cover (PROG-P5, ADR-1136), resolved by the SERVER page — this client
   *  island cannot call the server-only resolver, so the page hands it the spreadable bag. */
  hero?: {
    coverImage?: string | null
    coverFocus?: string | null
    coverSize?: PageHeroSize
    coverOverlayStyle?: HeroOverlayStyle
  }
  /** The deal's writes (default: the Console's). */
  actions?: DealActions
  /** The client Plan card's doors (default: the Console's). */
  clientPlanActions?: ClientPlanActions
  /** The board this deal sits on: the back link, and where a deleted deal lands. */
  board?: { href: string; label: string }
  /** The Console's platform lanes (Business upsell, Donations). A Space's deals have none. */
  lanes?: boolean
  /** Show the deal without any way to change it (a viewer who may read the CRM but not edit it). */
  readOnly?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  // editable fields
  const [title, setTitle] = useState(deal.title)
  const [contact, setContact] = useState(deal.contact_name ?? '')
  const [value, setValue] = useState(String(deal.value ?? 0))
  const [close, setClose] = useState(deal.expected_close_date ?? '')
  // A card's lane rides `source`. Default an untagged card to the Business-upsell lane so a saved card is
  // always in one lane (the board can then filter it).
  const [source, setSource] = useState(laneMeta(deal.source)?.id ?? PIPELINE_LANES[0]!.id)
  // Who holds the deal (SCAN-1385). Picked from the Space team; '' is nobody yet.
  const [owner, setOwner] = useState(deal.owner_id ?? '')

  // add-activity
  const [actKind, setActKind] = useState<CrmActivity['kind']>('note')
  const [actBody, setActBody] = useState('')
  const [actDue, setActDue] = useState('')
  // Who does the follow-up. Defaults to the deal's owner when they are on the team.
  const [actAssignee, setActAssignee] = useState(
    deal.owner_id && team.some((p) => p.profileId === deal.owner_id) ? deal.owner_id : '',
  )

  const wonStage = stages.find((s) => s.kind === 'won')
  const lostStage = stages.find((s) => s.kind === 'lost')
  // A booked creator call asks one question once it is over: did it happen? (LIVE-2720)
  const callBooked = isCallBookedStage(stages.find((s) => s.id === deal.stage_id)?.name)

  function run(fn: () => Promise<ActionResult | void>, after?: () => void) {
    setError(null)
    start(async () => {
      const res = await fn()
      if (res && isError(res)) {
        setError(res.error)
        return
      }
      after?.()
      router.refresh()
    })
  }

  const dirty =
    title !== deal.title ||
    contact !== (deal.contact_name ?? '') ||
    value !== String(deal.value ?? 0) ||
    close !== (deal.expected_close_date ?? '') ||
    source !== (laneMeta(deal.source)?.id ?? PIPELINE_LANES[0]!.id) ||
    owner !== (deal.owner_id ?? '')

  const field = 'px-2.5 py-1.5'
  const statusTone: StatusTone = deal.status === 'won' ? 'success' : deal.status === 'lost' ? 'danger' : 'info'

  return (
    <div className="mx-auto w-full max-w-3xl">
      <DetailTemplate
        {...hero}
        back={board}
        title={
          <Input
            variant="seamless"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            readOnly={readOnly}
            className="w-full min-w-0 text-lead font-bold text-text sm:text-page-title"
            aria-label="Deal title"
          />
        }
        badges={
          <StatusChip tone={statusTone}>
            <span className="capitalize">{deal.status}</span>
          </StatusChip>
        }
        actions={
          readOnly ? undefined : <>
            <div className="flex items-center gap-2">
              <label className="text-meta text-muted" htmlFor="deal-stage">Stage</label>
              <Select
                id="deal-stage"
                value={deal.stage_id ?? ''}
                disabled={pending}
                onChange={(e) => run(() => actions.moveDeal(deal.id, e.target.value, deal.stage_id))}
                wrapperClassName="inline-block w-max max-w-full"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            {callBooked && actions.markCreatorCall && (
              <>
                <Button type="button" disabled={pending} onClick={() => run(() => actions.markCreatorCall!(deal.id, 'held', deal.stage_id))} variant="successOutline" size="sm">
                  Call held
                </Button>
                <Button type="button" disabled={pending} onClick={() => run(() => actions.markCreatorCall!(deal.id, 'no_show', deal.stage_id))} variant="secondary" size="sm">
                  No-show
                </Button>
              </>
            )}
            {wonStage && deal.stage_id !== wonStage.id && (
              <Button
                type="button"
                disabled={pending}
                onClick={() => run(() => actions.moveDeal(deal.id, wonStage.id, deal.stage_id))}
                variant="successOutline"
                size="sm"
              >
                <Check className="h-4 w-4" /> Won
              </Button>
            )}
            {lostStage && deal.stage_id !== lostStage.id && (
              <Button
                type="button"
                disabled={pending}
                onClick={() => run(() => actions.moveDeal(deal.id, lostStage.id, deal.stage_id))}
                variant="secondary"
                size="sm"
              >
                Lost
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={pending || !dirty}
              onClick={() =>
                run(() =>
                  actions.updateDeal(deal.id, {
                    title,
                    contactName: contact,
                    value: Number(value) || 0,
                    expectedCloseDate: close || null,
                    ...(lanes ? { source: source || null } : { expectedUpdatedAt: deal.updated_at }),
                    ...(owner !== (deal.owner_id ?? '') ? { ownerId: owner || null } : {}),
                  }),
                )
              }
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
            </Button>
          </>
        }
      >
      <div className="space-y-6">
      {error && <Banner tone="critical" title="That didn’t go through">{error}</Banner>}

      {/* Editable fields */}
      <div className="rounded-card border border-border bg-surface p-5 lift-1">
        {/* A read-only viewer sees the same fields, switched off in one place. */}
        <fieldset disabled={readOnly} className="m-0 min-w-0 border-0 p-0">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-meta text-muted">
            Contact
            <Input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Who" className={field} />
            {deal.member && (
              <Link href={`/people/${deal.member.handle}`} className="text-meta text-primary-strong hover:underline">
                Linked member · @{deal.member.handle}
              </Link>
            )}
          </label>
          <label className="flex flex-col gap-1 text-meta text-muted">
            Value ($)
            <Input type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-meta text-muted">
            Expected close
            <Input type="date" value={close} onChange={(e) => setClose(e.target.value)} className={field} />
          </label>
          {lanes && (
          <label className="flex flex-col gap-1 text-meta text-muted">
            Lane
            <Select value={source} onChange={(e) => setSource(e.target.value as PipelineLane)}>
              {PIPELINE_LANES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </Select>
          </label>
          )}
          {team.length > 0 && (
            <label className="flex flex-col gap-1 text-meta text-muted">
              Who holds it
              <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="">Nobody yet</option>
                {/* A holder from before the team list (e.g. the deal's creator) still shows as picked. */}
                {deal.owner_id && !team.some((p) => p.profileId === deal.owner_id) && deal.owner_id !== vera?.profileId && (
                  <option value={deal.owner_id}>{deal.owner?.display_name ?? 'Current holder'}</option>
                )}
                {team.map((p) => (
                  <option key={p.profileId} value={p.profileId}>
                    {p.name}
                  </option>
                ))}
                {vera && <option value={vera.profileId}>{vera.name} (drafts for your approval)</option>}
              </Select>
            </label>
          )}
        </div>
        </fieldset>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <div className="flex items-center gap-3 text-meta text-muted">
            <span className="text-body font-bold tabular-nums text-text">{formatMoney(Number(value) || 0, deal.currency)}</span>
            {deal.owner && (
              <span className="inline-flex items-center gap-1.5">
                {deal.owner.avatar_url ? (
                  <Image src={avatarSrc(deal.owner.avatar_url)} alt="" width={20} height={20} className="h-5 w-5 rounded-pill object-cover" style={avatarFocusStyle(deal.owner.avatar_url)} />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-pill bg-primary-bg text-2xs font-semibold text-primary-strong">
                    {getInitials(deal.owner.display_name)}
                  </span>
                )}
                {deal.owner.display_name}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Vera has this deal (SCAN-1391): she drafts the next touch, a person approves it. */}
      {deal.veraHolds && actions.draftNextTouch && !readOnly && (
        <div className="rounded-card border border-border bg-surface p-5 lift-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-body-sm font-bold text-text">{vera?.name ?? 'Vera'} has this deal</p>
              <p className="mt-0.5 text-meta text-muted">
                She drafts the next touch. You read it, change it, and save it as a to-do. Nothing is sent for you.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={pending}
              onClick={() => {
                setError(null)
                start(async () => {
                  const res = await actions.draftNextTouch!(deal.id)
                  if (isError(res)) {
                    setError(res.error)
                    return
                  }
                  // Into the follow-up box below, as a to-do, for a person to edit and save.
                  setActKind('task')
                  setActBody(res.data.draft)
                })
              }}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Draft the next touch
            </Button>
          </div>
        </div>
      )}

      {/* Conversations and campaigns (SCAN-1386): what has been sent to, and heard from, this person. */}
      <div className="rounded-card border border-border bg-surface p-5 lift-1">
        <p className="text-body-sm font-bold text-text">Conversations and campaigns</p>
        {followUpThreads.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {followUpThreads.map(({ href, ref }) => (
              <Button key={href} asChild variant="secondary" size="sm">
                <Link href={href}><Mail className="size-4" />Open thread #{ref}</Link>
              </Button>
            ))}
          </div>
        )}
        {timeline.length === 0 && followUpThreads.length === 0 ? (
          <p className="mt-2 text-body-sm text-muted">
            {deal.contact_id || deal.profile_id
              ? 'Nothing sent to this person yet. Emails, campaigns and replies show here as they happen.'
              : 'This deal is not linked to a person yet, so there is no history to show.'}
          </p>
        ) : timeline.length > 0 && (
          <ul className="mt-3 space-y-3">
            {timeline.map((e) => {
              const { Icon } = e.channel === 'email' ? ACTIVITY_META.email : e.channel === 'call' ? ACTIVITY_META.call : e.channel === 'event' || e.channel === 'in_person' ? ACTIVITY_META.meeting : ACTIVITY_META.note
              return (
                <li key={e.id} className="flex items-start gap-2">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-subtle" />
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm text-text">{e.title}</p>
                    {e.detail && <p className="line-clamp-3 whitespace-pre-wrap text-meta text-muted">{e.detail}</p>}
                    <p className="text-meta text-subtle">
                      {e.direction === 'inbound' ? 'From them' : e.direction === 'outbound' ? 'To them' : 'Logged'}
                      {e.at ? ` · ${relativeTime(e.at)}` : ''}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* Activities & tasks */}
      <div className="rounded-card border border-border bg-surface p-5 lift-1">
        <p className="text-body-sm font-bold text-text">Activity &amp; to-dos</p>

        {/* Add */}
        {!readOnly && (
        <div className="mt-3 space-y-2 rounded-card border border-border bg-surface-elevated/40 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={actKind}
              onChange={(e) => setActKind(e.target.value as CrmActivity['kind'])}
              aria-label="Activity type"
              wrapperClassName="inline-block w-max max-w-full"
            >
              {(['note', 'call', 'email', 'meeting', 'task'] as const).map((k) => (
                <option key={k} value={k}>
                  {ACTIVITY_META[k].label}
                </option>
              ))}
            </Select>
            {actKind === 'task' && (
              <Input type="datetime-local" aria-label="Due" value={actDue} onChange={(e) => setActDue(e.target.value)} className={field} title="Due" />
            )}
            {/* A meeting with a time also lands on the team calendar (SCAN-1384). */}
            {actKind === 'meeting' && (
              <Input
                type="datetime-local"
                aria-label="Meeting time (adds it to the team calendar)"
                value={actDue}
                onChange={(e) => setActDue(e.target.value)}
                className={field}
                title="Meeting time (adds it to the team calendar)"
              />
            )}
            {actKind === 'task' && team.length > 0 && (
              <Select
                value={actAssignee}
                onChange={(e) => setActAssignee(e.target.value)}
                aria-label="Who does it"
                wrapperClassName="inline-block w-max max-w-full"
              >
                <option value="">Nobody yet</option>
                {team.map((p) => (
                  <option key={p.profileId} value={p.profileId}>
                    {p.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <Textarea
            aria-label={actKind === 'task' ? 'What needs doing' : 'Activity note'}
            value={actBody}
            onChange={(e) => setActBody(e.target.value)}
            rows={2}
            placeholder={actKind === 'task' ? 'What needs doing?' : 'Log a note, call, email, or meeting…'}
            className={field}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={pending || (!actBody.trim() && actKind !== 'task')}
              onClick={() =>
                run(
                  () => actions.addActivity({
                    dealId: deal.id,
                    kind: actKind,
                    body: actBody,
                    dueAt: actDue ? new Date(actDue).toISOString() : null,
                    assigneeProfileId: actKind === 'task' ? actAssignee || null : null,
                  }),
                  () => {
                    setActBody('')
                    setActDue('')
                  },
                )
              }
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
            </Button>
          </div>
        </div>

        )}

        {/* Timeline */}
        <ul className="mt-4 space-y-2">
          {activities.length === 0 && <li className="py-4 text-center text-body-sm text-subtle">No activity yet.</li>}
          {activities.map((a) => {
            const { Icon, label } = ACTIVITY_META[a.kind]
            const isTask = a.kind === 'task'
            const done = !!a.completed_at
            return (
              <li key={a.id} className="flex items-start gap-3 rounded-card border border-border bg-surface p-3">
                {/* TOUCH TARGET: the floor goes on a WRAPPER, not on the 20px marker itself (same
                    split as components/ui/checkbox.tsx), so the task box stays the same size as the
                    static activity marker it alternates with down the timeline. Growing the flex item
                    keeps `gap-3` intact at every floor, so nothing overlaps the body column; the
                    non-task rows take the same floor as a spacer so the gutter never jumps. */}
                {isTask ? (
                  <button
                    type="button"
                    disabled={pending || readOnly}
                    onClick={() => run(() => actions.toggleTask(a.id, deal.id, !done))}
                    aria-label={done ? 'Mark to-do not done' : 'Mark to-do done'}
                    className="tap-target group/check mt-0.5 inline-flex shrink-0 items-start"
                  >
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                        done ? 'border-success bg-success text-on-success' : 'border-border-strong group-hover/check:border-primary'
                      }`}
                    >
                      {done && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                ) : (
                  <span className="tap-target mt-0.5 inline-flex shrink-0 items-start">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md bg-surface-elevated text-subtle">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="eyebrow text-subtle">{label}</span>
                    {a.due_at && !done && (
                      <StatusChip tone="warning" size="sm">due {new Date(a.due_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</StatusChip>
                    )}
                    {done && <StatusChip tone="success" size="sm">done</StatusChip>}
                    {isTask && a.assignee?.display_name && (
                      <span className="text-meta text-subtle">for {a.assignee.display_name}</span>
                    )}
                  </div>
                  {a.body && <p className={`mt-0.5 whitespace-pre-wrap text-body-sm ${done ? 'text-subtle line-through' : 'text-text'}`}>{a.body}</p>}
                  <p className="mt-0.5 text-meta text-subtle">
                    {a.author?.display_name ? `${a.author.display_name} · ` : ''}
                    {relativeTime(a.created_at)}
                  </p>
                </div>
                {!readOnly && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => actions.deleteActivity(a.id, deal.id))}
                  aria-label="Delete"
                  className="shrink-0 rounded-md p-1 text-subtle transition-colors hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                )}
              </li>
            )
          })}
        </ul>
      </div>

      {/* Client Plan (SCAN-1388). Its doors need edit access, so a read-only viewer does not get it. */}
      {!readOnly && (
      <section aria-label="Client Plan">
        <ClientPlanCard dealId={deal.id} actions={clientPlanActions} />
      </section>
      )}

      {/* Danger */}
      {!readOnly && (
      <div className="flex justify-end">
        <Button
          type="button"
          disabled={pending}
          onClick={() => setConfirmingDelete(true)}
          variant="dangerOutline" size="sm"
        >
          <Trash2 className="h-4 w-4" /> Delete deal
        </Button>
      </div>
      )}
      </div>
      </DetailTemplate>

      <DangerModal
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        title="Delete deal"
        body="This removes the deal and its activity timeline. This cannot be undone."
        confirmLabel="Delete deal"
        onConfirm={() => run(() => actions.deleteDeal(deal.id), () => router.push(board.href))}
      />
    </div>
  )
}
