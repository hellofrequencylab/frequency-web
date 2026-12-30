'use client'

import { useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, ChevronLeft, ChevronRight, CalendarClock, Pencil, X } from 'lucide-react'
import { isError, type ActionResult } from '@/lib/action-result'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { formatMoney, pipelineAmounts, MAX_DEAL_VALUE, type CrmStage, type CrmDeal, type PersonLite } from '@/lib/crm/pipeline-core'
import { PIPELINE_LANES, laneMeta, type PipelineLane } from '@/lib/crm/stage-templates'
import { getInitials } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { Button } from '@/components/ui/button'
import { Banner } from '@/components/admin/status'
import { ProgressTrack } from '@/components/ui/progress-track'
import { chipClasses } from '@/components/ui/chip'
import { useDragDeal } from '@/components/crm/use-drag-deal'
import { cn } from '@/lib/utils'

// THE ONE DEALS BOARD (SCAN-1406). The Console Pipeline (/admin/crm/pipeline) and a Space's CRM
// Pipeline tab (modules/crm/components/space-pipeline.tsx) both draw this board, so a deal looks and
// moves the same everywhere. It owns no writes of its own: the page hands in the actions the viewer
// may use, already bound and gated on the server (the Console's staff actions in ./actions.ts, or a
// Space's manage-gated, space-scoped actions in app/(main)/spaces/[slug]/crm/stage-actions.ts).
//
//   moveDeal + addDeal  present: a working board (drag between stages, arrows for touch and keyboard,
//                       Add a deal). Absent: the same columns, read-only.
//   lanes               the Console's platform lanes (Business upsell, Donations): a filter above the
//                       board and a lane pick on Add. A Space's deals have no lanes, so it leaves it off.
//   dealHrefBase        where a deal opens: `${dealHrefBase}/${id}`. Null keeps the title as plain text.
//   editHrefs           the Console's pencil to `${dealHrefBase}/${id}/edit`.
//
// The arrows stay beside drag on purpose: touch screens and keyboards never fire drag events
// (components/crm/use-drag-deal.ts). This layer is fast feedback only; every action re-checks its own
// gate. Semantic tokens only; columns snap one at a time at phone width and sit side by side on a desk.

export type AddDealInput = {
  title: string
  contactName: string
  value: number
  stageId: string
  expectedCloseDate: string | null
  source?: string
  inquiryThreadId?: string
}

type LaneFilter = PipelineLane | 'all'

export function DealsBoard({
  stages,
  deals,
  moveDeal,
  addDeal,
  inquiries = [],
  lanes = false,
  dealHrefBase = null,
  editHrefs = false,
}: {
  stages: CrmStage[]
  inquiries?: { threadId: string; dealId: string; title: string; href: string }[]
  deals: CrmDeal[]
  /** Move a deal to a stage. `fromStageId` is the stage on screen, so an old board cannot undo a
   *  teammate's move. Leave it out for a read-only board. */
  moveDeal?: (dealId: string, stageId: string, fromStageId: string | null) => Promise<ActionResult>
  /** Add a deal. Leave it out and the board has no Add a deal button. */
  addDeal?: (input: AddDealInput) => Promise<ActionResult<{ id: string }>>
  /** Show the platform lanes (the Console board only). */
  lanes?: boolean
  /** Where a deal opens, without the trailing id. */
  dealHrefBase?: string | null
  /** Show the pencil that opens the full edit form (the Console board only). */
  editHrefs?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [threadId, setThreadId] = useState<string | null>(null)
  const tracked = new Set(deals.map(d => d.id))
  const unpriced = inquiries.filter(item => !tracked.has(item.dealId))
  const threads = new Map(inquiries.map(item => [item.dealId, item]))
  const canMove = Boolean(moveDeal)

  // Which lane the board is showing. 'all' shows both motions; a lane id (a crm_deals.source value)
  // narrows to that motion's deals. The stage columns are shared, so the filter only hides deals.
  const [lane, setLane] = useState<LaneFilter>('all')

  // The Add a deal form. `newLane` pre-tags the deal's source so it lands in the right lane.
  const [title, setTitle] = useState('')
  const [contact, setContact] = useState('')
  const [value, setValue] = useState('')
  const [stageId, setStageId] = useState(stages.find((s) => s.kind === 'open')?.id ?? stages[0]?.id ?? '')
  const [close, setClose] = useState('')
  const [newLane, setNewLane] = useState<PipelineLane>(PIPELINE_LANES[0]!.id)

  function run(fn: () => Promise<string | null>, after?: () => void) {
    setError(null)
    start(async () => {
      const err = await fn()
      if (err) {
        setError(err)
        return
      }
      after?.()
      router.refresh()
    })
  }

  function submitNew() {
    if (!addDeal) return
    if (!title.trim()) {
      setError('A deal needs a title.')
      return
    }
    run(
      async () => {
        const res = await addDeal({
          title,
          contactName: contact,
          value: value ? Number(value) : 0,
          stageId,
          expectedCloseDate: close || null,
          ...(threadId ? { inquiryThreadId: threadId } : {}),
          ...(lanes ? { source: newLane } : {}),
        })
        return isError(res) ? res.error : null
      },
      () => {
        setTitle('')
        setContact('')
        setValue('')
        setClose('')
        setThreadId(null)
        setAdding(false)
      },
    )
  }

  const shown = lanes && lane !== 'all' ? deals.filter((d) => d.source === lane) : deals
  // Imported deals can have no stage, or a stage that no longer exists. Keep those
  // cards and their values visible without exposing a made-up drop destination.
  const unstaged: CrmStage = { id: 'no-stage', name: 'No stage', kind: 'open', sort_order: -1 }
  const stageIds = new Set(stages.map(s => s.id))
  const groups = new Map<string, CrmDeal[]>()
  for (const deal of shown) {
    const id = deal.stage_id && stageIds.has(deal.stage_id) ? deal.stage_id : unstaged.id
    const group = groups.get(id) ?? []
    group.push(deal)
    groups.set(id, group)
  }
  const columns = groups.has(unstaged.id) ? [unstaged, ...stages] : stages
  const byStage = (id: string) => groups.get(id) ?? []
  const stageValue = (id: string) => byStage(id).reduce((s, d) => s + (d.value || 0), 0)
  // The biggest column sets the scale for each column's value bar, so the money reads at a glance.
  const topValue = Math.max(1, ...columns.map((s) => stageValue(s.id)))
  const openValue = pipelineAmounts(shown.filter((d) => d.status === 'open'))
  const mixedUnits = new Set(shown.map(d => d.currency || 'USD')).size > 1
  const field = 'px-2.5 py-1.5'

  const stageOf = (dealId: string) => deals.find((d) => d.id === dealId)?.stage_id ?? null
  const moveTo = (dealId: string, sid: string) => {
    if (!moveDeal) return
    run(async () => {
      const res = await moveDeal(dealId, sid, stageOf(dealId))
      return isError(res) ? res.error : null
    })
  }
  // Drag a deal onto another stage (SCAN-1390). The arrows on each deal stay for touch and keyboard.
  const drag = useDragDeal(moveTo)

  return (
    <div className="space-y-4">
      {error && (
        <Banner tone="critical" title="That didn’t go through">
          {error}
        </Banner>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-body-sm text-muted">
            <span className="font-semibold tabular-nums text-text">{shown.length}</span> deal{shown.length === 1 ? '' : 's'}
            <span aria-hidden> · </span>
            <span className="font-semibold tabular-nums text-text">{openValue}</span> open
          </p>
          {lanes && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by lane">
              <LaneTab active={lane === 'all'} onClick={() => setLane('all')}>
                All
              </LaneTab>
              {PIPELINE_LANES.map((l) => (
                <LaneTab key={l.id} active={lane === l.id} onClick={() => setLane(l.id)}>
                  {l.label}
                </LaneTab>
              ))}
            </div>
          )}
        </div>
        {addDeal && (
          <Button type="button" size="sm" variant={adding ? 'secondary' : 'primary'} onClick={() => {
            if (threadId) {
              setThreadId(null)
              setTitle('')
              setValue('')
              setClose('')
            }
            setAdding((v) => !v)
          }} aria-expanded={adding}>
            {adding ? <X className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} {adding ? 'Close' : 'Add a deal'}
          </Button>
        )}
      </div>

      {unpriced.length > 0 && (
        <section aria-label="Guest inquiries" className="space-y-2 rounded-card border border-border bg-surface p-3">
          <h3 className="text-body-sm font-semibold text-text">Awaiting a value ({unpriced.length})</h3>
          <p className="text-meta text-muted">Guest inquiries stay out of totals until you choose a stage and value. No contact is added.</p>
          <ul className="max-h-64 divide-y divide-border overflow-y-auto">
            {unpriced.map(item => (
              <li key={item.threadId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={item.href} prefetch={false} className="tap-target inline-flex items-center text-body-sm font-semibold text-primary-strong hover:underline">{item.title}</Link>
                {addDeal && (stages.length ? (
                  <Button size="sm" type="button" variant="secondary" disabled={pending || adding}
                    aria-label={'Set stage and value for ' + item.title}
                    onClick={() => {
                      setThreadId(item.threadId)
                      setTitle(item.title)
                      setContact('')
                      setValue('')
                      setClose('')
                      setStageId(stages.find(s => s.kind === 'open')?.id ?? stages[0]!.id)
                      setAdding(true)
                    }}>Set stage and value</Button>
                ) : <span className="text-meta text-muted">Add a stage to begin.</span>)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {addDeal && adding && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submitNew()
          }}
          className={cn('grid gap-2 rounded-card border border-border bg-surface p-4 lift-1 sm:grid-cols-2', lanes ? 'lg:grid-cols-6' : 'lg:grid-cols-5')}
        >
          {lanes && (
            <Select value={newLane} onChange={(e) => setNewLane(e.target.value as PipelineLane)} aria-label="Lane">
              {PIPELINE_LANES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.cta}
                </option>
              ))}
            </Select>
          )}
          <Input aria-label="Deal" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Who or what, in a few words" className={`sm:col-span-2 ${field}`} />
          {!threadId && <Input aria-label="Contact" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Contact (optional)" className={field} />}
          <Input type="number" aria-label="Value" min={0} max={MAX_DEAL_VALUE} step="0.01" required={!!threadId} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Value $" className={field} />
          <Select value={stageId} onChange={(e) => setStageId(e.target.value)} aria-label="Stage">
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <div className={cn('flex gap-2 sm:col-span-2', lanes ? 'lg:col-span-6' : 'lg:col-span-5')}>
            <Input type="date" aria-label="Expected close" value={close} onChange={(e) => setClose(e.target.value)} className={`min-w-0 flex-1 ${field}`} title="Expected close" />
            <Button type="submit" size="sm" disabled={pending} className="shrink-0">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} Add
            </Button>
          </div>
        </form>
      )}

      {canMove && stages.length > 1 && (
        <p className="text-meta text-subtle">Drag a deal to another stage, or use its arrows.</p>
      )}

      {/* The board: one column per stage. At phone width each column fills most of the screen and
          snaps into place as you swipe; on a desk they sit side by side. */}
      <div className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-3 sm:snap-none" role="list" aria-label="Stages">
        {columns.map((stage, idx) => {
          const items = byStage(stage.id)
          const total = stageValue(stage.id)
          const amount = pipelineAmounts(items)
          const prev = idx > 0 && columns[idx - 1] !== unstaged ? columns[idx - 1] : null
          const next = stage === unstaged ? stages.find(s => s.kind === 'open') ?? null : columns[idx + 1] ?? null
          return (
            <section
              key={stage.id}
              role="listitem"
              aria-label={`${stage.name}, ${items.length} deal${items.length === 1 ? '' : 's'}`}
              {...(canMove && stage !== unstaged ? drag.columnProps(stage.id, (dealId) => stageOf(dealId) === stage.id) : {})}
              className={cn(
                'flex w-[82%] max-w-80 shrink-0 snap-start flex-col rounded-card border border-border bg-surface-elevated/40 p-3 transition-colors sm:w-72',
                drag.over === stage.id && 'border-primary bg-primary-bg/40',
              )}
            >
              <header className="mb-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn('h-2 w-2 shrink-0 rounded-pill', stageDot(stage.kind))} aria-hidden />
                    <h3 className="truncate text-body-sm font-semibold text-text">{stage.name}</h3>
                    <span className="shrink-0 rounded-pill bg-surface px-1.5 text-meta font-semibold tabular-nums text-muted">{items.length}</span>
                  </div>
                  <span className="max-w-[55%] break-words text-right text-meta font-medium tabular-nums text-muted">{amount}</span>
                </div>
                {!mixedUnits && <ProgressTrack
                  value={total}
                  max={topValue}
                  size="sm"
                  track="surface"
                  tone={stage.kind === 'won' ? 'success' : stage.kind === 'lost' ? 'danger' : 'primary'}
                  label={`${stage.name}: ${amount}`}
                  animate
                />}
              </header>
              <div className="flex-1 space-y-2">
                {items.map((deal) => (
                  <div
                    key={deal.id}
                    {...(canMove ? drag.cardProps(deal.id, !pending) : {})}
                    className={cn(canMove && 'cursor-grab active:cursor-grabbing', drag.dragging === deal.id && 'opacity-50')}
                  >
                    <DealCard
                      deal={deal}
                      inquiry={threads.get(deal.id)}
                      href={dealHrefBase ? `${dealHrefBase}/${deal.id}` : null}
                      editHref={dealHrefBase && editHrefs ? `${dealHrefBase}/${deal.id}/edit` : null}
                      lanes={lanes}
                      move={canMove ? { prev, next, pending, onMove: (sid) => moveTo(deal.id, sid) } : null}
                    />
                  </div>
                ))}
                {items.length === 0 && (
                  <p className="rounded-card border border-dashed border-border px-3 py-6 text-center text-meta text-subtle">
                    {canMove ? 'Drop a deal here' : 'No deals'}
                  </p>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function stageDot(kind: CrmStage['kind']): string {
  return kind === 'won' ? 'bg-success' : kind === 'lost' ? 'bg-danger' : 'bg-primary'
}

/** A date-only value (YYYY-MM-DD) read as a local day, so it never slips back a day west of UTC. */
function localDay(date: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00`) : new Date(date)
}

function LaneTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={chipClasses(Boolean(active))}>
      {children}
    </button>
  )
}

function Avatar({ person }: { person: PersonLite }) {
  return person.avatar_url ? (
    <Image src={avatarSrc(person.avatar_url)} alt={person.display_name} title={person.display_name} width={20} height={20} className="h-5 w-5 rounded-pill object-cover" style={avatarFocusStyle(person.avatar_url)} />
  ) : (
    <span title={person.display_name} className="flex h-5 w-5 items-center justify-center rounded-pill bg-primary-bg text-2xs font-semibold text-primary-strong select-none">
      {getInitials(person.display_name)}
    </span>
  )
}

function DealCard({
  deal,
  inquiry,
  href,
  editHref,
  lanes,
  move,
}: {
  deal: CrmDeal
  inquiry?: { title: string; href: string }
  href: string | null
  editHref: string | null
  lanes: boolean
  move: { prev: CrmStage | null; next: CrmStage | null; pending: boolean; onMove: (stageId: string) => void } | null
}) {
  const who = deal.member?.display_name ?? deal.contact_name
  const lane = lanes ? laneMeta(deal.source) : null
  const closeDay = deal.expected_close_date ? localDay(deal.expected_close_date) : null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const closeLate = Boolean(closeDay && deal.status === 'open' && closeDay < today)
  const titleText = <span className="line-clamp-2 text-body-sm font-semibold text-text">{deal.title}</span>

  return (
    <article className="group rounded-card border border-border bg-surface p-3 lift-1 transition-colors hover:border-border-strong has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary">
      <div className="flex items-start justify-between gap-1">
        {href ? (
          <Link href={href} className="block min-w-0 flex-1 outline-none hover:[&>span]:underline">
            {titleText}
          </Link>
        ) : (
          <div className="min-w-0 flex-1">{titleText}</div>
        )}
        {editHref && (
          <Link
            href={editHref}
            aria-label={`Edit ${deal.title}`}
            className="tap-target -m-1 inline-flex shrink-0 items-center justify-center rounded-md text-subtle transition-colors hover:bg-surface-elevated hover:text-text"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden />
          </Link>
        )}
      </div>
      {inquiry && <Link prefetch={false} href={inquiry.href} className="tap-target inline-flex items-center text-meta text-primary-strong hover:underline">Open {inquiry.title} in Relay</Link>}
      {who && <p className="mt-0.5 truncate text-meta text-muted">{who}</p>}
      {(lane || deal.veraHolds) && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {lane && <span className="rounded-pill bg-surface-elevated px-2 py-0.5 text-2xs font-semibold text-muted">{lane.label}</span>}
          {deal.veraHolds && <span className="rounded-pill bg-primary-bg px-2 py-0.5 text-2xs font-semibold text-primary-strong">Vera drafting</span>}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-body-sm font-bold tabular-nums text-text">{formatMoney(deal.value, deal.currency)}</span>
        <div className="flex items-center gap-2">
          {closeDay && (
            <span className={cn('inline-flex items-center gap-1 text-meta', closeLate ? 'font-semibold text-danger' : 'text-subtle')} title={closeLate ? 'Expected close has passed' : 'Expected close'}>
              <CalendarClock className="h-3 w-3" aria-hidden />
              {closeDay.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </span>
          )}
          {deal.owner && <Avatar person={deal.owner} />}
        </div>
      </div>
      {move && (move.prev || move.next) && (
        <div className="mt-2 flex items-center justify-between gap-1 border-t border-border pt-2">
          <MoveButton dir="prev" stage={move.prev} pending={move.pending} onMove={move.onMove} />
          <MoveButton dir="next" stage={move.next} pending={move.pending} onMove={move.onMove} />
        </div>
      )}
    </article>
  )
}

function MoveButton({
  dir,
  stage,
  pending,
  onMove,
}: {
  dir: 'prev' | 'next'
  stage: CrmStage | null
  pending: boolean
  onMove: (stageId: string) => void
}) {
  const Icon = dir === 'prev' ? ChevronLeft : ChevronRight
  const label = stage ? `Move to ${stage.name}` : dir === 'prev' ? 'First stage' : 'Last stage'
  return (
    <button
      type="button"
      disabled={!stage || pending}
      onClick={() => stage && onMove(stage.id)}
      aria-label={label}
      title={label}
      className={cn(
        'tap-target inline-flex min-w-0 items-center gap-0.5 rounded-md px-1.5 text-meta text-muted transition-colors hover:bg-surface-elevated hover:text-text disabled:opacity-30 disabled:hover:bg-transparent',
        dir === 'next' && 'flex-row-reverse',
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {stage && <span className="truncate">{stage.name}</span>}
    </button>
  )
}
