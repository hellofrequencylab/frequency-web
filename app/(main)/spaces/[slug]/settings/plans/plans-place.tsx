'use client'

import { useId, useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { LayoutGrid, Plus, Sparkles } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { chipClasses } from '@/components/ui/chip'
import { Dialog } from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input, labelClasses } from '@/components/ui/field'
import { ProgressTrack } from '@/components/ui/progress-track'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Select } from '@/components/ui/select'
import { HealthPill, StagePill } from '@/components/calendar-suite/suite-plan-bits'
import type { SuiteTeamMember } from '@/components/calendar-suite/suite-types'
import { isError } from '@/lib/action-result'
import { clientStageLabel, type SpacePlan } from '@/lib/calendar/plans'
import type { PlanPlaybook } from '@/lib/calendar/playbooks'
import {
  DEALS_CHIP,
  PLAN_KIND_FILTERS,
  boardFor,
  filterColumns,
  splitClientCards,
  foldPastPencils,
  planKindFilter,
  planKindLabel,
  plansPlaceHref,
  plansView,
  projectsChip,
  type PlanKindFilter,
  type ProjectsChip,
  type PlansCard,
  type PlansColumn,
  type PlansView,
} from '@/lib/calendar/plans-place'
import { formatMoney } from '@/lib/crm/pipeline-core'
import { dealTodoLine, type DealColumn, type ProjectDeal } from '@/lib/crm/project-deals'
import { PlanDrawer, type PlanHeldDate } from '../calendar/plan-drawer'
import { DealDrawer } from './deal-drawer'
import { PlanTemplates } from '../calendar/plan-templates'
import { saveSpacePlan } from '../calendar/plan-actions'

// PLANS, THE PLACE (SCAN-1403). One page for every Plan a Space is working: a Board by stage, a compact
// List, and the Templates that start a Plan. The view, the kind chip and the open Plan all live in the
// address (`?view=`, `?kind=`, `?plan=`), so a link lands exactly here and Back closes the drawer. Every
// Plan opens in the one Plan drawer (plan-drawer.tsx); nothing on this page draws a Plan of its own.

const VIEW_SEGMENTS: { value: PlansView; label: string }[] = [
  { value: 'board', label: 'Board' },
  { value: 'list', label: 'List' },
  { value: 'templates', label: 'Templates' },
]

/** The kinds a new Plan can be started as here. A Client Plan starts from its deal (lib/crm/client-plan.ts). */
const START_KINDS = [
  { value: 'event', label: 'Event' },
  { value: 'program', label: 'Program' },
  { value: 'journey', label: 'Journey' },
  { value: 'maintenance', label: 'Upkeep' },
] as const

const START_KIND_FOR: Partial<Record<PlanKindFilter, (typeof START_KINDS)[number]['value']>> = {
  events: 'event',
  programs: 'program',
  upkeep: 'maintenance',
}

function useUrlState(slug: string) {
  const params = useSearchParams()
  const view = plansView(params.get('view'))
  const chip = projectsChip(params.get('kind'))
  const planId = params.get('plan')
  const dealId = params.get('deal')
  const go = (next: { view?: PlansView; kind?: ProjectsChip; plan?: string | null; deal?: string | null }, push = false) => {
    const href = plansPlaceHref(slug, { view, kind: chip, plan: planId, deal: dealId, ...next })
    // An opened Plan or deal marks its entry, so closing it can step back off that entry (see closeOpen).
    if (push) window.history.pushState({ fqPlan: next.plan ?? next.deal ?? null }, '', href)
    else window.history.replaceState(window.history.state, '', href)
  }
  return { view, chip, planId, dealId, go }
}

/** The header's one primary action. Asks for a title and a kind, starts the Plan, and opens it. */
export function StartPlanButton({ slug, children }: { slug: string; children: string }) {
  const router = useRouter()
  const params = useSearchParams()
  const titleId = useId()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [targetKind, setTargetKind] = useState<string>('event')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const openDialog = () => {
    setTargetKind(START_KIND_FOR[planKindFilter(params.get('kind'))] ?? 'event')
    setError(null)
    setOpen(true)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    start(async () => {
      const res = await saveSpacePlan(slug, null, { title, targetKind })
      if (isError(res)) {
        setError(res.error)
        return
      }
      setOpen(false)
      setTitle('')
      const view = plansView(params.get('view'))
      router.push(plansPlaceHref(slug, { view: view === 'templates' ? 'board' : view, kind: planKindFilter(params.get('kind')), plan: res.data.id }), { scroll: false })
    })
  }

  return (
    <>
      <Button type="button" onClick={openDialog}>
        <Plus aria-hidden className="h-4 w-4" />
        {children}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} ariaLabelledBy={titleId} className="max-w-md" align="center">
        <form onSubmit={submit} className="space-y-4 rounded-card border border-border bg-surface p-5 text-text">
          <div className="space-y-1">
            <h2 id={titleId} className="text-display-h3">
              {children}
            </h2>
            <p className="text-body-sm text-muted">Give it a name. Dates, to-dos and people come next, in the project itself.</p>
          </div>
          <div className="grid gap-1">
            <label htmlFor={`${titleId}-title`} className={labelClasses}>
              Title
            </label>
            <Input id={`${titleId}-title`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Spring retreat" autoFocus />
          </div>
          <div className="grid gap-1">
            <label htmlFor={`${titleId}-kind`} className={labelClasses}>
              Kind
            </label>
            <Select id={`${titleId}-kind`} value={targetKind} onChange={(e) => setTargetKind(e.target.value)} options={START_KINDS} />
          </div>
          {error ? (
            <p role="alert" className="text-body-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Not now
            </Button>
            <Button type="submit" disabled={pending || !title.trim()}>
              {children}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  )
}

export function PlansPlace({
  slug,
  columns,
  clientColumns,
  kindById,
  plans,
  pencilByPlan,
  playbooks,
  team,
  heldByPlan = {},
  deals = null,
}: {
  slug: string
  /** The Space's deals (SCAN-1410, ADR-2001), when it runs CRM: the Deals chip and the Deals board
   *  under All. Null where the Space has no CRM, and then no Deals chip shows. */
  deals?: { columns: DealColumn[]; stages: { id: string; name: string }[]; readOnly: boolean } | null
  /** Each Pencil's candidate dates, for the drawer's Keep this date (SCAN-1404). */
  heldByPlan?: Record<string, PlanHeldDate[]>
  /** The one board model's columns (lib/calendar/planner/board.ts), built on the server. */
  columns: PlansColumn[]
  /** The client Plans in their own stages, Setup to Done (`buildClientBoard`, SCAN-1405). Drawn under
   *  the Clients chip, and as their own board under All. */
  clientColumns?: PlansColumn[]
  /** Each Plan's stored target kind, for the chips. */
  kindById: Record<string, string>
  /** This Space's Plans, open and recently cancelled, for the drawer. */
  plans: SpacePlan[]
  pencilByPlan: Record<string, string>
  playbooks: PlanPlaybook[]
  team: SuiteTeamMember[]
}) {
  const router = useRouter()
  const { view, chip, planId, dealId, go } = useUrlState(slug)
  // The Deals chip keeps no Plan; every Plan helper below reads the Plan kind, All under Deals.
  const kind: PlanKindFilter = chip === DEALS_CHIP.key ? 'all' : chip
  const showDeals = deals !== null && (chip === DEALS_CHIP.key || chip === 'all')
  const openPlan = planId ? (plans.find((p) => p.id === planId) ?? null) : null
  const dealList = deals ? deals.columns.flatMap((c) => c.deals) : []
  const openDeal = dealId ? (dealList.find((d) => d.id === dealId) ?? null) : null
  // The Clients chip draws the client stages (SCAN-1405). All draws the event steps for every other
  // Plan and the client stages as a second board below, so no live client Plan sits on an event step.
  const { shown, clients } = splitClientCards(
    filterColumns(boardFor(kind, { event: columns, client: clientColumns ?? columns }), kindById, kind),
    kind === 'all' ? (clientColumns ?? []) : [],
  )
  const total = columns.reduce((n, c) => n + c.cards.length, 0)
  // Under All, a Space with deals and no Plans yet shows its deals without an empty Plan board above.
  const showPlans = chip !== DEALS_CHIP.key && (total > 0 || dealList.length === 0)
  const shownTotal = (showPlans ? [...shown, ...clients].reduce((n, c) => n + c.cards.length, 0) : 0) + (showDeals ? dealList.length : 0)
  const teamById = new Map(team.map((m) => [m.id, m]))
  // Opening a Plan adds a history entry, so Back closes the drawer; closing one that was opened here
  // steps back off that entry instead of stacking another.
  const onOpen = (id: string) => go({ plan: id, deal: null }, true)
  const onOpenDeal = (id: string) => go({ deal: id, plan: null }, true)
  const closeOpen = () => {
    const state = window.history.state as { fqPlan?: string } | null
    const openId = planId ?? dealId
    if (openId && state?.fqPlan === openId) window.history.back()
    else go({ plan: null, deal: null })
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <SegmentedControl label="Projects views" value={view} onChange={(v) => go({ view: v, plan: null })} segments={VIEW_SEGMENTS} />
        {view !== 'templates' ? (
          <div role="group" aria-label="Kind of project" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible md:pb-0">
            {[...PLAN_KIND_FILTERS, ...(deals ? [DEALS_CHIP] : [])].map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={chip === f.key}
                className={chipClasses(chip === f.key, 'shrink-0')}
                onClick={() => go({ kind: f.key })}
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {view === 'templates' ? (
        <section aria-label="Templates" className="space-y-4">
          <p className="text-body-sm text-muted">A template is a project starter: a title and its to-dos, ready to run again.</p>
          <PlanTemplates
            slug={slug}
            playbooks={playbooks}
            look="cards"
            onStarted={(id) => router.push(plansPlaceHref(slug, { kind, plan: id }), { scroll: false })}
            emptyState={
              <EmptyState
                variant="first-use"
                icon={Sparkles}
                title="No templates yet"
                description="Done something you will do again? Save its to-dos as a template below, and next time it starts with one press."
              />
            }
          />
        </section>
      ) : total === 0 && dealList.length === 0 ? (
        <EmptyState
          variant="first-use"
          icon={LayoutGrid}
          title="No projects yet"
          description="A project holds the dates, to-dos and people behind something on its way. Start one up top, or start from a template."
        />
      ) : shownTotal === 0 ? (
        <EmptyState
          variant="no-results"
          title={chip === DEALS_CHIP.key ? 'No deals right now' : `No ${PLAN_KIND_FILTERS.find((f) => f.key === kind)?.label ?? ''} projects right now`}
          description="Try All to see every project."
          action={
            <Button type="button" variant="secondary" size="sm" onClick={() => go({ kind: 'all' })}>
              Show all
            </Button>
          }
        />
      ) : view === 'list' ? (
        <div className="space-y-5">
          {showPlans ? <PlansList columns={[...shown, ...clients]} kindById={kindById} teamById={teamById} onOpen={onOpen} /> : null}
          {showDeals && dealList.length ? <DealsList deals={dealList} columns={deals?.columns ?? []} onOpen={onOpenDeal} /> : null}
        </div>
      ) : (
        <div className="space-y-5">
          {showPlans ? (
            <PlansBoard
              columns={shown}
              label={kind === 'clients' ? 'Client projects by stage' : 'Projects by stage'}
              teamById={teamById}
              onOpen={onOpen}
            />
          ) : null}
          {showPlans && clients.length ? (
            <section aria-label="Client projects" className="space-y-3">
              <h2 className="text-body-sm font-semibold text-text">Client projects</h2>
              <PlansBoard columns={clients} label="Client projects by stage" teamById={teamById} onOpen={onOpen} />
            </section>
          ) : null}
          {showDeals && dealList.length ? (
            <section aria-label="Deals" className="space-y-3">
              {chip === 'all' ? <h2 className="text-body-sm font-semibold text-text">Deals</h2> : null}
              <DealsBoard columns={deals?.columns ?? []} onOpen={onOpenDeal} />
            </section>
          ) : null}
        </div>
      )}

      {deals ? (
        <DealDrawer
          slug={slug}
          deal={openDeal}
          stages={deals.stages}
          team={team}
          readOnly={deals.readOnly}
          onClose={closeOpen}
          onSaved={() => router.refresh()}
        />
      ) : null}

      <PlanDrawer
        slug={slug}
        plan={openPlan}
        entryId={openPlan ? (pencilByPlan[openPlan.id] ?? null) : null}
        heldDates={openPlan ? (heldByPlan[openPlan.id] ?? []) : []}
        open={openPlan !== null}
        onClose={closeOpen}
        onSaved={() => router.refresh()}
        onArchived={() => {
          closeOpen()
          router.refresh()
        }}
      />
    </div>
  )
}

function OwnerAvatar({ id, teamById }: { id: string | undefined; teamById: ReadonlyMap<string, SuiteTeamMember> }) {
  const m = id ? teamById.get(id) : undefined
  if (!m) return <span className="text-meta text-subtle">No owner</span>
  return <Avatar src={m.avatarUrl} name={m.name} size="xs" />
}

function PlanCard({ card, teamById, onOpen }: { card: PlansCard; teamById: ReadonlyMap<string, SuiteTeamMember>; onOpen: (id: string) => void }) {
  const cancelled = card.stage === 'cancelled'
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(card.id)}
        className="group flex w-full flex-col gap-2 rounded-card border border-border bg-surface p-3 text-left transition-colors hover:border-border-strong focus-visible:border-border-strong"
      >
        <span className="flex items-start justify-between gap-2">
          <span className={`min-w-0 text-body-sm font-semibold text-text ${cancelled ? 'line-through text-muted' : ''}`}>{card.title}</span>
          <span className="shrink-0 text-meta text-subtle">{card.target}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <HealthPill health={card.health} />
          {card.invitePending ? <span className="text-meta text-subtle">Invite waiting</span> : null}
        </span>
        <span className="text-meta text-muted">{card.when}</span>
        <span className="flex items-center gap-2 text-meta text-muted">
          <span className="shrink-0">{card.tasks}</span>
          {card.todoCount ? <ProgressTrack value={card.pct} label={`${card.pct}% of to-dos done`} size="sm" /> : null}
        </span>
        {card.hold ? <span className="text-meta text-subtle">{card.hold}</span> : null}
        {card.team[0] ? (
          <span className="flex items-center gap-2">
            <OwnerAvatar id={card.team[0]} teamById={teamById} />
          </span>
        ) : null}
      </button>
    </li>
  )
}

function PassedFold({ count, children }: { count: number; children: ReactNode }) {
  if (count === 0) return null
  return (
    <details className="group rounded-control border border-dashed border-border px-3 py-2">
      <summary className="cursor-pointer list-none text-meta text-muted marker:hidden">
        {count === 1 ? '1 Pencil whose dates passed' : `${count} Pencils whose dates passed`}
        <span className="ml-1 text-subtle group-open:hidden">Show</span>
        <span className="ml-1 hidden text-subtle group-open:inline">Hide</span>
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  )
}

function PlansBoard({
  columns,
  label,
  teamById,
  onOpen,
}: {
  columns: PlansColumn[]
  label: string
  teamById: ReadonlyMap<string, SuiteTeamMember>
  onOpen: (id: string) => void
}) {
  // Five event columns or four client ones (SCAN-1405): the widest grid matches the board.
  const wide = columns.length === 4 ? '2xl:grid-cols-4' : '2xl:grid-cols-5'
  return (
    <div role="group" aria-label={label} className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${wide}`}>
      {columns.map((col) => {
        const { live, passed } = foldPastPencils(col.cards)
        return (
          <section key={col.key} aria-label={`${col.label}, ${col.cards.length}`} className="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-canvas p-3">
            <header className="space-y-1">
              <div className="flex items-center gap-2">
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-pill" style={{ background: col.dot }} />
                <h2 className="text-body-sm font-semibold text-text">{col.label}</h2>
                <span className="ml-auto text-meta text-subtle">{col.cards.length}</span>
              </div>
              <p className="text-meta text-muted">{col.hint}</p>
            </header>
            {col.cards.length === 0 ? <p className="py-3 text-center text-meta text-subtle">Nothing here</p> : null}
            {live.length ? (
              <ul className="space-y-2">
                {live.map((card) => (
                  <PlanCard key={card.id} card={card} teamById={teamById} onOpen={onOpen} />
                ))}
              </ul>
            ) : null}
            <PassedFold count={passed.length}>
              <ul className="space-y-2">
                {passed.map((card) => (
                  <PlanCard key={card.id} card={card} teamById={teamById} onOpen={onOpen} />
                ))}
              </ul>
            </PassedFold>
          </section>
        )
      })}
    </div>
  )
}

function ListRow({
  card,
  kindById,
  teamById,
  onOpen,
  stageLabel,
}: {
  card: PlansCard
  kindById: Readonly<Record<string, string>>
  teamById: ReadonlyMap<string, SuiteTeamMember>
  onOpen: (id: string) => void
  stageLabel: string
}) {
  const done = card.todoDone
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(card.id)}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-3 text-left transition-colors hover:bg-canvas md:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.1fr)_2.5rem_minmax(0,1.4fr)_minmax(0,1fr)]"
      >
        <span className={`min-w-0 truncate text-body-sm font-semibold text-text ${card.stage === 'cancelled' ? 'line-through text-muted' : ''}`}>{card.title}</span>
        <span className="justify-self-end md:hidden">
          <StagePill stage={card.stage} label={stageLabel} />
        </span>
        <span className="hidden text-meta text-muted md:block">{planKindLabel(kindById[card.id])}</span>
        <span className="hidden md:block">
          <StagePill stage={card.stage} label={stageLabel} />
        </span>
        <span className="hidden md:block">
          <OwnerAvatar id={card.team[0]} teamById={teamById} />
        </span>
        <span className="col-span-2 flex flex-wrap gap-x-3 text-meta text-muted md:col-span-1 md:block">
          <span className="md:hidden">{planKindLabel(kindById[card.id])}</span>
          <span>{card.nextDate ? card.when : 'No date yet'}</span>
          <span className="md:hidden">{card.todoCount ? `${done}/${card.todoCount} to-dos` : 'No to-dos'}</span>
        </span>
        <span className="hidden text-meta text-muted md:block">{card.todoCount ? `${done}/${card.todoCount}` : '0/0'}</span>
      </button>
    </li>
  )
}

function PlansList({
  columns,
  kindById,
  teamById,
  onOpen,
}: {
  columns: PlansColumn[]
  kindById: Readonly<Record<string, string>>
  teamById: ReadonlyMap<string, SuiteTeamMember>
  onOpen: (id: string) => void
}) {
  // A client Plan reads its own stage word (Setup, Launch, Running, Done), whichever column holds it.
  const rows = columns.flatMap((c) =>
    c.cards.map((card) => ({ card, label: card.clientStage && card.stage !== 'cancelled' ? clientStageLabel(card.clientStage) : c.label })),
  )
  const { live, passed } = foldPastPencils(rows.map((r) => r.card))
  const labelOf = new Map(rows.map((r) => [r.card.id, r.label]))
  const row = (card: PlansCard) => (
    <ListRow key={card.id} card={card} kindById={kindById} teamById={teamById} onOpen={onOpen} stageLabel={labelOf.get(card.id) ?? card.stage} />
  )
  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface">
      <div
        aria-hidden
        className="hidden grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.1fr)_2.5rem_minmax(0,1.4fr)_minmax(0,1fr)] gap-x-3 border-b border-border px-3 py-2 text-meta text-subtle md:grid"
      >
        <span>Project</span>
        <span>Kind</span>
        <span>Stage</span>
        <span>Owner</span>
        <span>Next date</span>
        <span>To-dos</span>
      </div>
      <ul aria-label="Projects" className="divide-y divide-border">
        {live.map(row)}
      </ul>
      {passed.length ? (
        <div className="border-t border-border p-3">
          <PassedFold count={passed.length}>
            <ul className="divide-y divide-border">{passed.map(row)}</ul>
          </PassedFold>
        </div>
      ) : null}
    </div>
  )
}

function DealCard({ deal, onOpen }: { deal: ProjectDeal; onOpen: (id: string) => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(deal.id)}
        className="flex w-full flex-col gap-2 rounded-card border border-border bg-surface p-3 text-left transition-colors hover:border-border-strong focus-visible:border-border-strong"
      >
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 text-body-sm font-semibold text-text">{deal.title}</span>
          <span className="shrink-0 text-meta text-subtle">{formatMoney(deal.value, deal.currency)}</span>
        </span>
        {deal.contactName ? <span className="text-meta text-muted">{deal.contactName}</span> : null}
        <span className="text-meta text-muted">{dealTodoLine(deal.todos)}</span>
        <span className="text-meta text-subtle">{deal.ownerName ?? 'No owner'}</span>
      </button>
    </li>
  )
}

/** The Deals board (SCAN-1410): one column per pipeline stage, each deal a card that opens the drawer. */
function DealsBoard({ columns, onOpen }: { columns: DealColumn[]; onOpen: (id: string) => void }) {
  return (
    <div role="group" aria-label="Deals by stage" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
      {columns.map((col) => (
        <section key={col.key} aria-label={`${col.label}, ${col.deals.length}`} className="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-canvas p-3">
          <header className="flex items-center gap-2">
            <h3 className="text-body-sm font-semibold text-text">{col.label}</h3>
            <span className="ml-auto text-meta text-subtle">{col.deals.length}</span>
          </header>
          {col.deals.length === 0 ? (
            <p className="py-3 text-center text-meta text-subtle">Nothing here</p>
          ) : (
            <ul className="space-y-2">
              {col.deals.map((d) => (
                <DealCard key={d.id} deal={d} onOpen={onOpen} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}

/** The Deals list (SCAN-1410): one compact row per deal, the stage beside it. */
function DealsList({ deals, columns, onOpen }: { deals: ProjectDeal[]; columns: DealColumn[]; onOpen: (id: string) => void }) {
  const stageOf = new Map(columns.flatMap((c) => c.deals.map((d) => [d.id, c.label] as const)))
  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface">
      <ul aria-label="Deals" className="divide-y divide-border">
        {deals.map((d) => (
          <li key={d.id}>
            <button
              type="button"
              onClick={() => onOpen(d.id)}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-3 text-left transition-colors hover:bg-canvas md:grid-cols-[minmax(0,2.4fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.2fr)]"
            >
              <span className="min-w-0 truncate text-body-sm font-semibold text-text">{d.title}</span>
              <span className="justify-self-end text-meta text-muted md:justify-self-start">{stageOf.get(d.id) ?? ''}</span>
              <span className="text-meta text-muted">{formatMoney(d.value, d.currency)}</span>
              <span className="text-meta text-muted">{dealTodoLine(d.todos)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
