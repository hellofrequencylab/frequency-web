'use client'

import { createContext, useContext, useEffect, useId, useRef, useState, useTransition, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { SavedViews } from '@/components/work-views/saved-views'
import { PROJECTS_STARTER_VIEWS, savedViewHref, viewQueryFromParams } from '@/lib/work-views/saved-views'
import { LayoutGrid, MessageSquare, Plus } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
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
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS } from '@/lib/calendar/project-status'
import type { PlanPlaybook } from '@/lib/calendar/playbooks'
import {
  PLAN_KIND_FILTERS,
  PROJECT_CATEGORIES,
  filterColumns,
  foldPastPencils,
  matchesPlanKind,
  needsDeals,
  matchesProjectSearch,
  needsADate,
  planKindFilter,
  planKindLabel,
  plansDefaultGroup,
  plansGroups,
  plansPlaceHref,
  projectPageHref,
  PROJECT_LIST_COLUMNS,
  PROJECT_LIST_COLUMN_LABELS,
  PROJECT_LIST_HIDDEN,
  type ProjectListColumn,
  plansView,
  projectsChip,
  type PlanKindFilter,
  type ProjectsChip,
  type PlansCard,
  type PlansColumn,
  type PlansView,
} from '@/lib/calendar/plans-place'
import { ViewBar } from '@/components/work-views/view-bar'
import { Timeline, type TimelineGroup } from '@/components/work-views/timeline'
import { movedDays } from '@/lib/work-views/timeline'
import { projectDay } from '@/lib/calendar/project-status'
import { groupWorkRows, matchesWorkView, parseHiddenColumns, parseWorkView, PROJECT_WORK_SORTS, sortWorkRows, type WorkRow, type WorkView } from '@/lib/work-views/view'
import { formatMoney } from '@/lib/crm/pipeline-core'
import { dealTodoLine, type ProjectDeal } from '@/lib/crm/project-deals'
import { PlanDrawer, type PlanHeldDate } from '../calendar/plan-drawer'
import { DealDrawer } from './deal-drawer'
import { DealsList, type DealsListRow } from './deals-list'
import type { DealFacts } from '@/lib/crm/deal-facts-core'
import { HOME_TZ } from '@/lib/time/home-zone'
import { PlanTemplates } from '../calendar/plan-templates'
import { deleteSpacePlan, saveSpacePlan, setPlanTodoDone } from '../calendar/plan-actions'
import { askDeleteProject } from '../calendar/project-delete-confirm'
import { setProjectOwner, setProjectSchedule, setProjectStatus } from '../calendar/project-deal-actions'
import { openSpaceClientPlan } from '../../crm/deal-actions'
import { makeProjectADeal } from '../calendar/project-deal-actions'

// PLANS, THE PLACE (SCAN-1403). One page for every Plan a Space is working: a Board by stage, a compact
// List, and the Templates that start a Plan. The view, the kind chip and the open Plan all live in the
// address (`?view=`, `?kind=`, `?plan=`), so a link lands exactly here and Back closes the drawer. Every
// Plan opens in the one Plan drawer (plan-drawer.tsx); nothing on this page draws a Plan of its own.

const VIEW_SEGMENTS: { value: PlansView; label: string }[] = [
  { value: 'list', label: 'List' },
  { value: 'board', label: 'Board' },
  { value: 'cards', label: 'Cards' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'messages', label: 'Messages' },
]

/** The kinds a new Plan can be started as here. A Client Plan starts from its deal (lib/crm/client-plan.ts). */
// Every type a project can be (owner 2026-12-01: "Deals can be a type of project. Event can be another.
// Feature Request another"). A Deal also opens its deal in the pipeline when the Space runs one.
const START_KINDS = [
  { value: 'general', label: 'General' },
  { value: 'event', label: 'Event' },
  { value: 'client', label: 'Deal' },
  { value: 'feature', label: 'Feature request' },
  { value: 'program', label: 'Program' },
  { value: 'journey', label: 'Journey' },
  { value: 'maintenance', label: 'Upkeep' },
] as const

const START_KIND_FOR: Partial<Record<PlanKindFilter, (typeof START_KINDS)[number]['value']>> = {
  events: 'event',
  clients: 'client',
}

// THE LIST'S COLUMNS (build brief, step 3). The columns a view hides ride in the address (`hide`); every
// row and header reads them here, so one choice redraws every table. The tracks are one CSS variable so a
// phone keeps its own two-column row.
const ListHidden = createContext<readonly ProjectListColumn[]>(PROJECT_LIST_HIDDEN)
/** Each project's Labels, by id, for the Labels column. */
const ListLabels = createContext<Readonly<Record<string, readonly string[]>>>({})
const LIST_TRACKS = { type: 'minmax(0,1fr)', status: 'minmax(0,1.1fr)', owner: '2.5rem', dates: 'minmax(0,1.4fr)', todos: 'minmax(0,1fr)', labels: 'minmax(0,1.2fr)' } as const
const LIST_TRACK_ORDER = ['type', 'status', 'owner', 'dates', 'todos', 'labels'] as const
const LIST_GRID_MD = 'md:[grid-template-columns:var(--plan-cols)]'
/** Only the first table names its columns (build brief, step 3): the ones under it line up with it. */
const COLUMN_NAMES_ONCE = '[&>section:not(:first-child)_[data-col-name]]:invisible'
const LIST_COLUMN_OPTIONS = PROJECT_LIST_COLUMNS.map((key) => ({ key, label: PROJECT_LIST_COLUMN_LABELS[key] }))
function useListColumns() {
  const hidden = useContext(ListHidden)
  const has = (c: ProjectListColumn) => !hidden.includes(c)
  const style = { '--plan-cols': ['minmax(0,2.4fr)', ...LIST_TRACK_ORDER.filter(has).map((c) => LIST_TRACKS[c])].join(' ') } as CSSProperties
  return { has, style }
}

/** `fetchDeals` is set while the server still holds the deals back (LIVE-4045): a step to an address that
 *  needs them goes through the router, so the page comes back with them. */
function useUrlState(slug: string, fetchDeals: ((href: string) => void) | null = null) {
  const params = useSearchParams()
  const view = plansView(params.get('view'))
  const chip = projectsChip(params.get('kind'))
  const planId = params.get('plan')
  const dealId = params.get('deal')
  // The view bar's choices (owner 2026-12-15): Group, who, status and Sort, read from the address.
  const work = parseWorkView((k) => params.get(k), plansDefaultGroup(view))
  const hidden = parseHiddenColumns(params.get('hide'), PROJECT_LIST_COLUMNS, PROJECT_LIST_HIDDEN)
  const go = (next: { view?: PlansView; kind?: ProjectsChip; plan?: string | null; deal?: string | null; work?: WorkView; hidden?: readonly ProjectListColumn[] }, push = false) => {
    const href = plansPlaceHref(slug, { view, kind: chip, plan: planId, deal: dealId, work, hidden, ...next })
    const to = { view, kind: chip, ...next }
    if (fetchDeals && needsDeals({ kind: to.kind, view: to.view }) && !next.plan && !next.deal) return fetchDeals(href)
    // An opened Plan or deal marks its entry, so closing it can step back off that entry (see closeOpen).
    if (push) window.history.pushState({ fqPlan: next.plan ?? next.deal ?? null }, '', href)
    // Never hand Next its own history state back: an entry marked as the router's own (`__NA`) is
    // written to the address bar WITHOUT updating useSearchParams, so the drawer's Close and Archive
    // left the project open (owner 2026-12-01). Our own marker is all this entry needs to carry.
    else window.history.replaceState({ fqPlan: (window.history.state as { fqPlan?: string | null } | null)?.fqPlan ?? null }, '', href)
  }
  // A NAMED VIEW (owner 2026-12-15) replaces the layout, the chip and the bar in one step, and closes
  // whatever project was open: it is the screen's own address with nothing else on it.
  const query = viewQueryFromParams((k) => params.get(k))
  const openView = (q: Record<string, string>) => {
    const href = savedViewHref(`/spaces/${slug}/settings/plans`, q)
    if (fetchDeals && needsDeals({ kind: q.kind, view: q.view })) return fetchDeals(href)
    window.history.replaceState({ fqPlan: null }, '', href)
  }
  return { view, chip, planId, dealId, work, hidden, go, query, openView }
}

/** The header's one primary action. Asks for a title and a kind, starts the Plan, and opens it. */
export function StartPlanButton({
  slug,
  children,
  playbooks = [],
  team = [],
  viewerId = null,
}: {
  slug: string
  children: string
  /** The Space's Templates. They live here, inside Start a project, not on a tab of their own (owner
   *  2026-12-01, the simplify audit). */
  playbooks?: PlanPlaybook[]
  /** EVERY PROJECT HAS AN OWNER (owner 2026-12-01 card: "Owner required, date nudged"). The people a
   *  project can be handed to, and who is starting it: the owner is them unless they pick someone. */
  team?: SuiteTeamMember[]
  viewerId?: string | null
}) {
  const router = useRouter()
  const params = useSearchParams()
  const titleId = useId()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [targetKind, setTargetKind] = useState<string>('event')
  // '' is the person starting it, which is who the server makes the owner.
  const [owner, setOwner] = useState('')
  const [dueOn, setDueOn] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const ownerOptions = [{ value: '', label: 'You' }, ...team.filter((m) => m.id !== viewerId).map((m) => ({ value: m.id, label: m.name }))]

  const openDialog = () => {
    setTargetKind(START_KIND_FOR[planKindFilter(params.get('kind'))] ?? 'general')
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
      // A Deal gets its deal in the pipeline straight away. Where the Space runs no pipeline this
      // fails quietly and the drawer's Deal section offers it again.
      if (targetKind === 'client') await makeProjectADeal(slug, res.data.id).catch(() => null)
      // The project exists by now, owned by the person who started it. A hand-over or a due day that
      // will not save is said in the project itself, where both can be set again.
      if (owner) await setProjectOwner(slug, res.data.id, owner).catch(() => null)
      if (dueOn) await setProjectSchedule(slug, res.data.id, { startOn: null, dueOn, status: PROJECT_STATUSES[0] }).catch(() => null)
      setOpen(false)
      setTitle('')
      setOwner('')
      setDueOn('')
      router.push(plansPlaceHref(slug, { view: plansView(params.get('view')), kind: planKindFilter(params.get('kind')), plan: res.data.id }), { scroll: false })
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
            <p className="text-body-sm text-muted">Give it a name, an owner and a due day. To-dos and people come next, in the project itself.</p>
          </div>
          <div className="grid gap-1">
            <label htmlFor={`${titleId}-title`} className={labelClasses}>
              Title
            </label>
            <Input id={`${titleId}-title`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Spring retreat" autoFocus />
          </div>
          <div className="grid gap-1">
            <label htmlFor={`${titleId}-kind`} className={labelClasses}>
              Type
            </label>
            <Select id={`${titleId}-kind`} value={targetKind} onChange={(e) => setTargetKind(e.target.value)} options={START_KINDS} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1">
              <label htmlFor={`${titleId}-owner`} className={labelClasses}>
                Owner
              </label>
              <Select id={`${titleId}-owner`} value={owner} onChange={(e) => setOwner(e.target.value)} options={ownerOptions} />
            </div>
            <div className="grid gap-1">
              <label htmlFor={`${titleId}-due`} className={labelClasses}>
                Due
              </label>
              <Input id={`${titleId}-due`} type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
            </div>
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
          <details className="border-t border-border pt-3" data-start-templates>
            <summary className="cursor-pointer text-body-sm font-semibold text-text">
              {playbooks.length === 0 ? 'Templates' : playbooks.length === 1 ? 'Or start from a template (1)' : `Or start from a template (${playbooks.length})`}
            </summary>
            <div className="mt-3 space-y-3">
              <p className="text-body-sm text-muted">A template is a project starter: a title and its to-dos, ready to run again.</p>
              <PlanTemplates
                slug={slug}
                playbooks={playbooks}
                onError={setError}
                onStarted={(id) => {
                  setOpen(false)
                  router.push(plansPlaceHref(slug, { view: plansView(params.get('view')), kind: planKindFilter(params.get('kind')), plan: id }), { scroll: false })
                }}
              />
            </div>
          </details>
        </form>
      </Dialog>
    </>
  )
}

export function PlansPlace({
  slug,
  columns,
  kindById,
  plans,
  pencilByPlan,
  team,
  heldByPlan = {},
  deals = null,
  heldDeals = 0,
  dealsHeld = false,
  viewerId = null,
  runs = {},
  today = null,
}: {
  /** Each project's run of days for the Timeline: its own start and due days, else the run of its dates and to-dos. */
  runs?: Readonly<Record<string, { from: string; to: string; derived?: true }>>
  /** Today in the Space's own time zone, for the Timeline's window. */
  today?: string | null
  slug: string
  /** DEALS LOAD WHEN ASKED FOR (LIVE-4045): true while the Space runs CRM and the server has not sent its
   *  deals, because the address had not asked for them. `heldDeals` counts the deal projects left out. */
  dealsHeld?: boolean
  heldDeals?: number
  /** Who is looking, so the view bar's "Mine" means them. */
  viewerId?: string | null
  /** DEALS ARE PROJECTS (owner 2026-12-01: "roll everything into Projects. Deals are just a thing you can
   *  do with Projects"; ADR-2001). Where the Space runs CRM: every current deal, its pipeline stages, and
   *  which project carries which deal. A deal with a project shows once, as that project; a deal with no
   *  project yet sits first on the board, in Not started, and opening it starts its project. Null without CRM. */
  deals?: {
    list: ProjectDeal[]
    stages: { id: string; name: string }[]
    readOnly: boolean
    dealByPlan: Record<string, string>
    /** Each deal's source, email, what they do, stage and dates, and the list's order (LIVE-3195). */
    facts?: { byDeal: Record<string, DealFacts>; order: string[] }
    timeZone?: string
  } | null
  /** Each Pencil's candidate dates, for the drawer's Keep this date (SCAN-1404). */
  heldByPlan?: Record<string, PlanHeldDate[]>
  /** The one board model's columns (lib/calendar/planner/board.ts), built on the server. */
  columns: PlansColumn[]
  /** Each Plan's stored target kind, for the chips. */
  kindById: Record<string, string>
  /** This Space's Plans, open and recently cancelled, for the drawer. */
  plans: SpacePlan[]
  pencilByPlan: Record<string, string>
  team: SuiteTeamMember[]
}) {
  const router = useRouter()
  // The deals arrive with the first step that needs them; the chip row says so while they are on the way.
  const [fetchingDeals, startFetch] = useTransition()
  const fetchDeals = dealsHeld ? (href: string) => startFetch(() => router.replace(href, { scroll: false })) : null
  const { view, chip: kind, planId: planParam, dealId, work, hidden, go, query: viewQuery, openView } = useUrlState(slug, fetchDeals)
  // Back or Forward can land on an address that needs the deals while they are still held: ask for them.
  const missingDeals = dealsHeld && needsDeals({ kind, view })
  useEffect(() => {
    if (missingDeals) router.refresh()
  }, [missingDeals, router])
  const [starting, startProject] = useTransition()
  const [startError, setStartError] = useState<string | null>(null)
  // The search box narrows what the chip keeps, by title. It lives on the page, not in the address.
  const [search, setSearch] = useState('')
  const searchId = useId()
  const dealByPlan = deals?.dealByPlan ?? {}
  const planByDeal = new Map(Object.entries(dealByPlan).map(([p, d]) => [d, p] as const))
  // A deal link (the calendar's close dates) opens the deal's own project when it has one.
  const planId = planParam ?? (dealId ? (planByDeal.get(dealId) ?? null) : null)
  const openPlan = planId ? (plans.find((p) => p.id === planId) ?? null) : null
  // The deals with no project yet. They are projects waiting to start: first on the Deals board.
  const allLooseDeals = (deals?.list ?? []).filter((d) => !planByDeal.has(d.id))
  const looseDeals = allLooseDeals.filter((d) => matchesProjectSearch(d.title, search))
  const stageName = new Map((deals?.stages ?? []).map((s) => [s.id, s.name] as const))
  const openDeal = dealId && !planId ? (looseDeals.find((d) => d.id === dealId) ?? null) : null
  // THE CATEGORY IS THE STORED TYPE (owner 2026-12-02: "I need to be able to categorize each project"): the
  // drawer's Category picker sets it, and a project made a deal is typed Deal, so the chips read it alone.
  const filterKinds = kindById
  // THE VIEW BAR NARROWS BY WHO AND STATUS (owner 2026-12-15). A deal with no project yet has no owner and
  // no status of its own, so it shows only while neither is being narrowed.
  const narrowed = work.owner !== 'anyone' || work.status !== 'any'
  const showLoose = looseDeals.length > 0 && kind === 'clients' && !narrowed
  // ONE BOARD FOR EVERYTHING (owner 2026-12-01). Every project, deals included, sits on the same columns;
  // a deal's own stage (Setup, Launch, Running, Done) shows on its card and in the drawer.
  const teamById = new Map(team.map((m) => [m.id, m]))
  const planById = new Map(plans.map((p) => [p.id, p]))
  const todayKey = today ?? new Date().toISOString().slice(0, 10)
  const labelsById = Object.fromEntries(plans.map((p) => [p.id, p.labels ?? []] as const))
  const ownerOf = (c: PlansCard) => planById.get(c.id)?.ownerProfileId ?? c.team[0] ?? null
  const shown = filterColumns(columns, filterKinds, kind).map((col) => ({
    ...col,
    cards: col.cards.filter((c) => matchesProjectSearch(c.title, search) && matchesWorkView({ status: c.status, overdue: c.overdue, ownerId: ownerOf(c) }, work, viewerId)),
  }))
  const total = columns.reduce((n, c) => n + c.cards.length, 0) + allLooseDeals.length + heldDeals
  const shownTotal = shown.reduce((n, c) => n + c.cards.length, 0) + (showLoose ? looseDeals.length : 0)
  // Every project here is a deal (owner 2026-12-15: deals keep their own view): the plain view says so.
  const onlyDeals = kind === 'all' && !narrowed && shownTotal === 0
  // A CUSTOM LIST (owner 2026-12-15): once the bar groups by something other than type, or sorts, the List
  // is one plain table per group in the bar's order. The default view keeps its own tables below.
  const customList = view === 'list' && (work.group !== 'type' || work.sort !== 'default')
  const ownerName = (id: string | null) => (id ? (teamById.get(id)?.name ?? '') : '')
  const workGroups = view === 'messages'
    ? []
    : groupWorkRows(
        sortWorkRows(
          shown.flatMap((col) => col.cards.map((card): WorkRow & { card: PlansCard } => ({ id: card.id, title: card.title, status: card.status, overdue: card.overdue, ownerId: ownerOf(card), nextDate: card.nextDate ?? card.dueOn, todoCount: card.todoCount, todoDone: card.todoDone, labels: planById.get(card.id)?.labels ?? [], updatedAt: planById.get(card.id)?.updatedAt ?? null, card }))),
          work.sort,
          ownerName,
        ),
        work.group,
        {
          ownerName,
          today: todayKey,
          allLabel: 'Projects',
          typeOrder: PROJECT_CATEGORIES.map((c) => c.key),
          typeOf: (row) => {
            const cat = PROJECT_CATEGORIES.find((c) => matchesPlanKind(filterKinds[row.id], c.key)) ?? PROJECT_CATEGORIES[0]
            return { key: cat.key, label: cat.label }
          },
        },
      )
  // THE BOARD GROUPS BY THE BAR TOO (owner 2026-12-15: "Kanban views"). By status in its own order it is the
  // board it always was, hints and all. Any other grouping or order draws the same cards in the bar's
  // columns: by owner every teammate has a column, even an empty one, so a card can be dragged to them.
  const plainBoard = work.group === 'status' && work.sort === 'default'
  const groupByKey = new Map(workGroups.map((g) => [g.key, g] as const))
  const cardsOf = (key: string) => groupByKey.get(key)?.rows.map((r) => r.card) ?? []
  const boardColumns: BoardColumn[] = plainBoard
    ? shown
    : work.group === 'status'
      ? shown.map((col) => {
          const rank = new Map(workGroups.flatMap((g) => g.rows).map((r, i) => [r.id, i] as const))
          return { ...col, cards: [...col.cards].sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0)) }
        })
      : work.group === 'owner'
        ? [
            ...team.map((m) => ({ key: m.id, label: m.name, hint: '', cards: cardsOf(m.id) })),
            ...(cardsOf('nobody').length ? [{ key: 'nobody', label: 'No owner yet', hint: 'Drag a card to a person to hand it over.', cards: cardsOf('nobody') }] : []),
          ]
        : workGroups.map((g) => ({ key: g.key, label: g.label, hint: '', cards: g.rows.map((r) => r.card) }))
  // DRAG A CARD TO A COLUMN (owner 2026-12-15: "easy assignment of tasks"): onto a status it takes that
  // status, onto a person it is theirs. The card's own panel does the same from the keyboard.
  const canDrop = work.group === 'status' || work.group === 'owner'
  const onDropCard = (cardId: string, columnKey: string) => {
    if (!canDrop || columnKey === 'nobody') return
    const card = shown.flatMap((c) => c.cards).find((c) => c.id === cardId)
    if (!card) return
    if (work.group === 'status' ? card.status === columnKey : ownerOf(card) === columnKey) return
    setStartError(null)
    startProject(async () => {
      const res = work.group === 'status' ? await setProjectStatus(slug, cardId, columnKey) : await setProjectOwner(slug, cardId, columnKey)
      if (isError(res)) setStartError(res.error)
      else router.refresh()
    })
  }
  // THE TIMELINE (owner 2026-12-15: "timeline views"). The same projects under the bar's groups, each a bar
  // on its own days. A project with no day of its own draws the run of its dates and to-dos, dashed, or
  // its next date alone; those are read, not set, so only a bar on the project's own days can be dragged.
  const timelineGroups: TimelineGroup[] = view !== 'timeline'
    ? []
    : workGroups.map((g) => ({
        key: g.key,
        label: g.label,
        rows: g.rows.map((r) => {
          const run = runs[r.id] ?? (projectDay(r.card.nextDate) ? { from: projectDay(r.card.nextDate) as string, to: projectDay(r.card.nextDate) as string, derived: true as const } : null)
          return { id: r.id, title: r.title, from: run?.from ?? null, to: run?.to ?? null, derived: run?.derived, tone: r.card.overdue ? ('overdue' as const) : r.card.status, meta: planKindLabel(filterKinds[r.id]) }
        }),
      }))
  const onMoveBar = (id: string, delta: number) => {
    const plan = planById.get(id)
    const card = shown.flatMap((c) => c.cards).find((c) => c.id === id)
    if (!plan || !card) return
    const next = movedDays({ startOn: projectDay(plan.startOn), dueOn: projectDay(plan.dueOn) }, delta)
    setStartError(null)
    startProject(async () => {
      const res = await setProjectSchedule(slug, id, { ...next, status: card.status })
      if (isError(res)) setStartError(res.error)
      else router.refresh()
    })
  }
  const undatedShown = shown.map((col) => ({ ...col, cards: col.cards.filter((c) => needsADate(c, planById.get(c.id))) }))
  const datedShown = shown.map((col) => ({ ...col, cards: col.cards.filter((c) => !needsADate(c, planById.get(c.id))) }))
  // Opening a Plan adds a history entry, so Back closes the drawer; closing one that was opened here
  // steps back off that entry instead of stacking another.
  // A PROJECT HAS ITS OWN PAGE (owner 2026-12-15: "when somebody clicks on the project, it has its own
  // project page with easily managed to-do lists"). A Deal keeps the panel: it is a conversation, and the
  // Messages view is the Deals list with that panel open.
  const onOpen = (id: string) => {
    const opened = planById.get(id)
    if (opened && opened.targetKind !== 'client' && !dealByPlan[id]) router.push(projectPageHref(slug, id))
    else go({ plan: id, deal: null }, true)
  }
  // A deal with no project yet: start its project (the same one the deal page starts) and open it.
  // Someone looking in read-only gets the deal's own drawer instead.
  const onOpenDeal = (id: string) => {
    if (deals?.readOnly) {
      go({ deal: id, plan: null }, true)
      return
    }
    setStartError(null)
    startProject(async () => {
      const res = await openSpaceClientPlan(slug, id)
      if (isError(res)) {
        setStartError(res.error)
        return
      }
      router.push(plansPlaceHref(slug, { view, kind, work, hidden, plan: res.data.planId }), { scroll: false })
    })
  }
  const closeOpen = () => {
    const state = window.history.state as { fqPlan?: string } | null
    const openId = planParam ?? dealId
    if (openId && state?.fqPlan === openId) window.history.back()
    else go({ plan: null, deal: null })
  }
  // THE MESSAGES VIEW (owner 2026-12-02: "List, Board and Messages... about the same layout as our CRM
  // messaging function. Click the user on the left with the full card on the right"). The people are the
  // Deals: every Deal project down the left, the open one's full card, message box included, on the right.
  const messageCards = filterColumns(columns, filterKinds, 'clients').flatMap((c) => c.cards).filter((c) => matchesProjectSearch(c.title, search))
  const dealById = new Map((deals?.list ?? []).map((d) => [d.id, d] as const))
  const contactByPlan = new Map(Object.entries(dealByPlan).map(([p, d]) => [p, dealById.get(d)?.contactName ?? null] as const))
  const listEdit: CardQuick = { slug, team, onChanged: () => router.refresh(), dealByPlan }
  const looseColumn = showLoose ? <LooseDealsColumn deals={looseDeals} stageName={stageName} onOpen={onOpenDeal} pending={starting} /> : null

  return (
    <ListHidden.Provider value={hidden}>
    <ListLabels.Provider value={labelsById}>
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <SegmentedControl label="Projects views" value={view} onChange={(v) => go({ view: v, plan: null, work: { ...work, group: plansDefaultGroup(v) } })} segments={VIEW_SEGMENTS} />
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
          {view === 'messages' ? null : (
          <div role="group" aria-label="Type of project" aria-busy={fetchingDeals || missingDeals || undefined} data-deals-held={dealsHeld || undefined} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible md:pb-0">
            {PLAN_KIND_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={kind === f.key}
                className={chipClasses(kind === f.key, 'shrink-0')}
                onClick={() => go({ kind: f.key })}
              >
                {f.label}
              </button>
            ))}
            {fetchingDeals || missingDeals ? (
              <span role="status" className="shrink-0 self-center text-meta text-muted" data-deals-loading>
                Loading deals
              </span>
            ) : null}
          </div>
          )}
            <div className="md:w-56">
              <label htmlFor={searchId} className="sr-only">
                Search projects
              </label>
              <Input id={searchId} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search projects" />
            </div>
          </div>
      </div>

      {view === 'messages' ? null : (
        <SavedViews slug={slug} screen="projects" query={viewQuery} starters={PROJECTS_STARTER_VIEWS} allLabel="All projects" onOpen={openView} />
      )}

      {view === 'messages' ? null : (
        <ViewBar view={work} onChange={(next) => go({ work: next })} people={team} viewerId={viewerId}
          groups={plansGroups(view)} defaultGroup={plansDefaultGroup(view)}
          sorts={PROJECT_WORK_SORTS}
          columns={view === 'list' ? LIST_COLUMN_OPTIONS : undefined}
          hidden={hidden}
          onHiddenChange={(next) => go({ hidden: PROJECT_LIST_COLUMNS.filter((c) => next.includes(c)) })}
        />
      )}

      {view === 'messages' ? (
        <PlansMessages
          cards={messageCards}
          loose={looseDeals}
          stageName={stageName}
          contactByPlan={contactByPlan}
          teamById={teamById}
          openId={openPlan?.id ?? null}
          onOpen={onOpen}
          onOpenDeal={onOpenDeal}
          pending={starting}
          searching={search.trim()}
          card={
            <PlanDrawer
              inline
              slug={slug}
              plan={openPlan}
              entryId={openPlan ? (pencilByPlan[openPlan.id] ?? null) : null}
              heldDates={openPlan ? (heldByPlan[openPlan.id] ?? []) : []}
              hasDeal={openPlan ? Boolean(dealByPlan[openPlan.id]) : false}
              dealFacts={openPlan && dealByPlan[openPlan.id] ? (deals?.facts?.byDeal[dealByPlan[openPlan.id]] ?? null) : null}
              open={openPlan !== null}
              onClose={closeOpen}
              onSaved={() => router.refresh()}
              onArchived={() => router.refresh()}
            />
          }
        />
      ) : total === 0 ? (
        <EmptyState
          variant="first-use"
          icon={LayoutGrid}
          title="No projects yet"
          description="A project holds the dates, to-dos and people behind something on its way. Start one up top, blank or from a template."
        />
      ) : shownTotal === 0 ? (
        <EmptyState
          variant="no-results"
          title={search.trim() ? `Nothing matches "${search.trim()}"` : onlyDeals ? 'No projects besides your deals' : kind === 'clients' ? 'No deals right now' : kind === 'todo' ? 'Nothing to do right now' : kind === 'all' ? 'No projects match right now' : `No ${PLAN_KIND_FILTERS.find((f) => f.key === kind)?.label ?? ''} projects right now`}
          description={search.trim() ? 'Try a shorter word, or clear the search.' : onlyDeals ? 'Deals keep their own view. Start a project up top for anything else.' : 'Try Projects to see the team\'s work, or Deals for the deals.'}
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('')
                go({ kind: onlyDeals ? 'clients' : 'all', work: { ...work, owner: 'anyone', status: 'any' } })
              }}
            >
              {onlyDeals ? 'Show deals' : 'Show projects'}
            </Button>
          }
        />
      ) : view === 'list' && customList ? (
        <div className={`space-y-5 ${COLUMN_NAMES_ONCE}`} data-custom-list>
          {workGroups.map((g) => {
            const ids = new Set(g.rows.map((r) => r.id))
            return (
              <section key={g.key} aria-label={g.label} data-work-group={g.key}>
                <PlansList
                  heading={g.label}
                  count={g.rows.length}
                  columns={shown.map((col) => ({ ...col, cards: col.cards.filter((c) => ids.has(c.id)) }))}
                  order={g.rows.map((r) => r.id)}
                  kindById={filterKinds}
                  teamById={teamById}
                  onOpen={onOpen}
                  edit={listEdit}
                />
              </section>
            )
          })}
          {showLoose ? (
            <section aria-label="Deals not started" data-work-group="loose-deals">
              <PlansList heading="Deals not started" count={looseDeals.length} columns={[]} kindById={filterKinds} teamById={teamById} onOpen={onOpen} extra={looseDeals.map((d) => <LooseDealRow key={d.id} deal={d} stage={stageName.get(d.stageId ?? '') ?? ''} onOpen={onOpenDeal} pending={starting} />)} />
            </section>
          ) : null}
        </div>
      ) : view === 'list' ? (
        // EACH CATEGORY IS ITS OWN TABLE (owner 2026-12-02: "I want each category to show here" and "The
        // highlighted Project title should be the title of each category type"): To Do, Events, Deals, in the
        // chips' order, each table headed by its category's name. Inside a table the projects that still need
        // a date come first (owner 2026-12-01 card: "Owner required, date nudged"), so "Needs a date" never
        // splits a category in two. A chip shows only its own table.
        <div className={`space-y-5 ${COLUMN_NAMES_ONCE}`}>
          {PROJECT_CATEGORIES.filter((cat) => kind === 'all' || kind === cat.key).map((cat) => {
            const undated = filterColumns(undatedShown, filterKinds, cat.key)
            const dated = filterColumns(datedShown, filterKinds, cat.key)
            const loose = cat.key === 'clients' && showLoose
            if (![...undated, ...dated].some((c) => c.cards.length > 0) && !loose) return null
            if (cat.key === 'clients' && deals?.facts) {
              const facts = deals.facts
              const rank = new Map(facts.order.map((id, i) => [id, i] as const))
              const rows: (DealsListRow & { rank: number })[] = [
                ...[...undated, ...dated].flatMap((c) => c.cards).map((card) => {
                  const dealOf = dealByPlan[card.id]
                  return { key: card.id, title: card.title, facts: dealOf ? (facts.byDeal[dealOf] ?? null) : null, onOpen: () => onOpen(card.id), rank: dealOf ? (rank.get(dealOf) ?? 1e6) : 1e6 }
                }),
                ...(loose ? looseDeals : []).map((d) => ({ key: `deal-${d.id}`, title: d.title, facts: facts.byDeal[d.id] ?? null, onOpen: () => onOpenDeal(d.id), pending: starting, rank: rank.get(d.id) ?? 1e6 })),
              ].sort((a, b) => a.rank - b.rank)
              if (rows.length === 0) return null
              return (
                <section key={cat.key} aria-label={cat.label} data-project-category={cat.key}>
                  <DealsList heading={cat.label} rows={rows} timeZone={deals.timeZone ?? HOME_TZ} />
                </section>
              )
            }
            return (
              <section key={cat.key} aria-label={cat.label} data-project-category={cat.key}>
                <PlansList
                  heading={cat.label}
                  columns={[...undated, ...dated]}
                  undatedIds={new Set(undated.flatMap((c) => c.cards.map((card) => card.id)))}
                  kindById={filterKinds}
                  teamById={teamById}
                  onOpen={onOpen}
                  edit={listEdit}
                  extra={loose ? looseDeals.map((d) => <LooseDealRow key={d.id} deal={d} stage={stageName.get(d.stageId ?? '') ?? ''} onOpen={onOpenDeal} pending={starting} />) : null}
                />
              </section>
            )
          })}
        </div>
      ) : view === 'timeline' ? (
        <Timeline
          groups={timelineGroups}
          today={todayKey}
          label="Projects on a timeline"
          showGroupHeads={work.group !== 'none'}
          onOpen={onOpen}
          onMove={deals?.readOnly ? undefined : onMoveBar}
          busy={starting}
        />
      ) : view === 'cards' ? (
        // CARDS (owner 2026-12-15: "card views"): the same projects as a grid of cards under the bar's
        // groups, in the bar's order. A tap shows the card's panel, the same as on the Board.
        <div className="space-y-5" data-cards-view>
          {workGroups.map((g) => (
            <section key={g.key} aria-label={`${g.label}, ${g.rows.length}`} data-work-group={g.key} className="space-y-2">
              {work.group === 'none' ? null : (
                <h2 className="text-body font-semibold text-text">
                  {g.label} <span className="text-meta font-normal text-subtle">{g.rows.length}</span>
                </h2>
              )}
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {g.rows.map((r) => (
                  <PlanCard key={r.id} card={r.card} teamById={teamById} onOpen={onOpen} quick={listEdit} showOwnerName />
                ))}
              </ul>
            </section>
          ))}
          {showLoose ? (
            <section aria-label={`Deals not started, ${looseDeals.length}`} data-work-group="loose-deals" className="space-y-2">
              <h2 className="text-body font-semibold text-text">
                Deals not started <span className="text-meta font-normal text-subtle">{looseDeals.length}</span>
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {looseDeals.map((d) => (
                  <LooseDealCard key={d.id} deal={d} stage={stageName.get(d.stageId ?? '') ?? ''} onOpen={onOpenDeal} pending={starting} />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : (
        <PlansBoard
          columns={boardColumns}
          label={`Projects by ${work.group === 'owner' ? 'owner' : work.group === 'type' ? 'type' : 'status'}`}
          teamById={teamById}
          onOpen={onOpen}
          lead={looseColumn}
          quick={listEdit}
          onDropCard={canDrop ? onDropCard : undefined}
          busy={starting}
        />
      )}

      {startError ? (
        <p role="alert" className="text-body-sm text-danger">
          {startError}
        </p>
      ) : null}

      {deals ? (
        <DealDrawer
          slug={slug}
          deal={openDeal}
          stages={deals.stages}
          team={team}
          readOnly={deals.readOnly}
          onClose={closeOpen}
          onSaved={() => router.refresh()}
          onStartProject={openDeal && !deals.readOnly ? () => onOpenDeal(openDeal.id) : undefined}
        />
      ) : null}

      <PlanDrawer
        slug={slug}
        plan={openPlan}
        entryId={openPlan ? (pencilByPlan[openPlan.id] ?? null) : null}
        heldDates={openPlan ? (heldByPlan[openPlan.id] ?? []) : []}
        hasDeal={openPlan ? Boolean(dealByPlan[openPlan.id]) : false}
              dealFacts={openPlan && dealByPlan[openPlan.id] ? (deals?.facts?.byDeal[dealByPlan[openPlan.id]] ?? null) : null}
        open={openPlan !== null && view !== 'messages'}
        onClose={closeOpen}
        onSaved={() => router.refresh()}
        // The drawer closes itself after an archive; closing here too would step Back twice.
        onArchived={() => router.refresh()}
      />
    </div>
    </ListLabels.Provider>
    </ListHidden.Provider>
  )
}

function OwnerAvatar({ id, teamById }: { id: string | undefined; teamById: ReadonlyMap<string, SuiteTeamMember> }) {
  const m = id ? teamById.get(id) : undefined
  if (!m) return <span className="text-meta text-subtle">No owner</span>
  return <Avatar src={m.avatarUrl} name={m.name} size="xs" />
}

type CardQuick = { slug: string; team: SuiteTeamMember[]; onChanged: () => void; dealByPlan: Readonly<Record<string, string>> }

// A TAP SHOWS THE CARD'S QUICK PANEL, EDIT OPENS IT (owner 2026-12-01: "click on the card for settings or to
// move it, without it fully opening. Create an Edit button that opens it."). The panel moves the project to
// another stage, hands it to someone, or archives it, right on the board; Edit opens the full drawer.
/** How long a finger rests on a card before its move panel opens. */
const LONG_PRESS_MS = 500

function PlanCard({
  card,
  teamById,
  onOpen,
  quick,
  draggable = false,
  showOwnerName = false,
}: {
  card: PlansCard
  teamById: ReadonlyMap<string, SuiteTeamMember>
  onOpen: (id: string) => void
  quick?: CardQuick
  /** On a Board whose columns take a drop: the card can be dragged to another column. */
  draggable?: boolean
  /** The Cards view has room for the owner's name beside their face. */
  showOwnerName?: boolean
}) {
  const deferred = card.status === 'deferred'
  const [showQuick, setShowQuick] = useState(false)
  const panelId = useId()
  // A LONG PRESS STANDS IN FOR A DRAG (Projects redesign build brief, step 8). A finger cannot drag a card
  // between columns, so holding one opens the same move panel a tap does, and the tap that follows the
  // hold is swallowed so the panel does not close again.
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null)
  const held = useRef(false)
  const endHold = () => {
    if (hold.current) clearTimeout(hold.current)
    hold.current = null
  }
  return (
    <li
      data-plan-card-hold={quick ? 'true' : undefined}
      onPointerDown={
        quick
          ? (e) => {
              if (e.pointerType !== 'touch') return
              held.current = false
              endHold()
              hold.current = setTimeout(() => {
                held.current = true
                setShowQuick(true)
              }, LONG_PRESS_MS)
            }
          : undefined
      }
      onPointerUp={quick ? endHold : undefined}
      onPointerCancel={quick ? endHold : undefined}
      onPointerMove={quick ? (e) => (Math.abs(e.movementX) + Math.abs(e.movementY) > 6 ? endHold() : undefined) : undefined}
      className={`rounded-card border bg-surface transition-colors ${showQuick ? 'border-border-strong' : 'border-border hover:border-border-strong'}`}
      draggable={draggable || undefined}
      data-plan-card={card.id}
      onDragStart={
        draggable
          ? (e) => {
              e.dataTransfer.setData('text/plain', card.id)
              e.dataTransfer.effectAllowed = 'move'
            }
          : undefined
      }
    >
      <button
        type="button"
        onClick={() => {
          if (held.current) {
            held.current = false
            return
          }
          if (quick) setShowQuick((v) => !v)
          else onOpen(card.id)
        }}
        aria-expanded={quick ? showQuick : undefined}
        aria-controls={quick && showQuick ? panelId : undefined}
        className="group flex w-full flex-col gap-2 rounded-card p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="flex items-start justify-between gap-2">
          <span className={`min-w-0 text-body-sm font-semibold ${deferred ? 'text-muted' : 'text-text'}`}>{card.title}</span>
          <span className="shrink-0 text-meta text-subtle">{card.clientStage && card.stage !== 'cancelled' ? `${card.target} · ${clientStageLabel(card.clientStage)}` : card.target}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {card.overdue ? <HealthPill health={card.health} /> : null}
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
            {showOwnerName ? <span className="min-w-0 truncate text-meta text-muted">{teamById.get(card.team[0])?.name}</span> : null}
          </span>
        ) : null}
      </button>
      {quick && showQuick ? (
        <CardQuickPanel id={panelId} card={card} quick={quick} onEdit={() => onOpen(card.id)} onDone={() => setShowQuick(false)} />
      ) : null}
    </li>
  )
}

function CardQuickPanel({
  id,
  card,
  quick,
  onEdit,
  onDone,
}: {
  id: string
  card: PlansCard
  quick: CardQuick
  onEdit: () => void
  onDone: () => void
}) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // ONE WORD PER PROJECT (owner 2026-12-01 23:01Z: Active, Deferred, Done): the card moves by status,
  // deals included. A deal's own stage moves on its deal.
  const statusOptions = PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_LABELS[s] }))
  const ownerNow = card.team[0] ?? ''
  // Every project has an owner: "No owner yet" shows only on one that still has none, and cannot be picked back.
  const ownerOptions = [...(ownerNow ? [] : [{ value: '', label: 'No owner yet' }]), ...quick.team.map((m) => ({ value: m.id, label: m.name }))]

  const run = (work: () => Promise<{ error: string } | { data: unknown }>, after?: () => void) => {
    setError(null)
    start(async () => {
      const res = await work()
      if ('error' in res) {
        setError(res.error)
        return
      }
      after?.()
      quick.onChanged()
    })
  }
  const remove = async () => {
    const asked = await askDeleteProject(Boolean(quick.dealByPlan[card.id]))
    if (!asked) return
    run(() => deleteSpacePlan(quick.slug, card.id, asked.withDeal), onDone)
  }

  return (
    <div id={id} className="space-y-3 border-t border-border p-3" data-plan-card-quick>
      <div className="grid gap-1">
        <label htmlFor={`${id}-status`} className={labelClasses}>Status</label>
        <Select
          id={`${id}-status`}
          value={card.status}
          disabled={pending}
          onChange={(e) => run(() => setProjectStatus(quick.slug, card.id, e.target.value))}
          options={statusOptions}
        />
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-owner`} className={labelClasses}>Owner</label>
        <Select
          id={`${id}-owner`}
          value={ownerNow}
          disabled={pending}
          onChange={(e) => run(() => setProjectOwner(quick.slug, card.id, e.target.value || null))}
          options={ownerOptions}
        />
      </div>
      {error ? <p role="alert" className="text-meta text-danger">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={onEdit} disabled={pending}>
          Edit
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone} disabled={pending}>
          Done
        </Button>
        <Button type="button" size="sm" variant="dangerOutline" onClick={remove} disabled={pending} className="ml-auto">
          Delete
        </Button>
      </div>
    </div>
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

/** A column of the Projects board. By status it is one of the three status columns; by owner or type it is
 *  one of the view bar's groups. */
type BoardColumn = { key: string; label: string; hint: string; dot?: string; cards: PlansCard[] }

function PlansBoard({
  columns,
  label,
  teamById,
  onOpen,
  lead = null,
  quick,
  onDropCard,
  busy = false,
}: {
  /** A card dropped on a column. Absent on a grouping a drop cannot change. */
  onDropCard?: (cardId: string, columnKey: string) => void
  busy?: boolean
  columns: BoardColumn[]
  label: string
  teamById: ReadonlyMap<string, SuiteTeamMember>
  onOpen: (id: string) => void
  /** The card's quick panel: a tap shows Move, Owner, Archive and Edit in place. Without it a tap opens the drawer. */
  quick?: CardQuick
  /** A column drawn before the stages: the deals with no project yet, on the Deals board. */
  lead?: ReactNode
}) {
  // Five event columns, or four deal stages plus the deals not started (SCAN-1405): the widest grid
  // matches the board.
  const wide = columns.length + (lead ? 1 : 0) === 4 ? '2xl:grid-cols-4' : '2xl:grid-cols-5'
  const [over, setOver] = useState<string | null>(null)
  return (
    <div role="group" aria-label={label} aria-busy={busy || undefined} className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${wide}`}>
      {lead}
      {columns.map((col) => {
        const { live, passed } = foldPastPencils(col.cards)
        return (
          <section
            key={col.key}
            aria-label={`${col.label}, ${col.cards.length}`}
            data-board-column={col.key}
            className={`flex min-w-0 flex-col gap-3 rounded-card border bg-canvas p-3 ${over === col.key ? 'border-border-strong' : 'border-border'}`}
            onDragOver={
              onDropCard
                ? (e) => {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    if (over !== col.key) setOver(col.key)
                  }
                : undefined
            }
            onDragLeave={onDropCard ? () => setOver((k) => (k === col.key ? null : k)) : undefined}
            onDrop={
              onDropCard
                ? (e) => {
                    e.preventDefault()
                    setOver(null)
                    const id = e.dataTransfer.getData('text/plain')
                    if (id) onDropCard(id, col.key)
                  }
                : undefined
            }
          >
            <header className="space-y-1">
              <div className="flex items-center gap-2">
                {col.dot ? <span aria-hidden className="h-2 w-2 shrink-0 rounded-pill" style={{ background: col.dot }} /> : null}
                <h2 className="text-body-sm font-semibold text-text">{col.label}</h2>
                <span className="ml-auto text-meta text-subtle">{col.cards.length}</span>
              </div>
              {col.hint ? <p className="text-meta text-muted">{col.hint}</p> : null}
            </header>
            {col.cards.length === 0 ? <p className="py-3 text-center text-meta text-subtle">Nothing here</p> : null}
            {live.length ? (
              <ul className="space-y-2">
                {live.map((card) => (
                  <PlanCard key={card.id} card={card} teamById={teamById} onOpen={onOpen} quick={quick} draggable={Boolean(onDropCard)} />
                ))}
              </ul>
            ) : null}
            <PassedFold count={passed.length}>
              <ul className="space-y-2">
                {passed.map((card) => (
                  <PlanCard key={card.id} card={card} teamById={teamById} onOpen={onOpen} quick={quick} draggable={Boolean(onDropCard)} />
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
  needsADate = false,
  edit,
}: {
  card: PlansCard
  kindById: Readonly<Record<string, string>>
  teamById: ReadonlyMap<string, SuiteTeamMember>
  onOpen: (id: string) => void
  stageLabel: string
  /** A live project with no date yet: it leads its table (owner 2026-12-01 card: "date nudged"). */
  needsADate?: boolean
  /** Status and Owner change in the row, on a screen wide enough to show their columns. */
  edit?: CardQuick
}) {
  const done = card.todoDone
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const ownerNow = card.team[0] ?? ''
  const save = (work: () => Promise<{ error: string } | { data: unknown }>) => {
    if (!edit) return
    setError(null)
    start(async () => {
      const res = await work()
      if ('error' in res) setError(res.error)
      else edit.onChanged()
    })
  }
  const cols = useListColumns()
  const labels = useContext(ListLabels)[card.id] ?? []
  const grid = `grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 ${LIST_GRID_MD}`
  const cells = (
    <>
      <span className="min-w-0">
        <span className={`block truncate text-body-sm font-semibold ${card.status === 'deferred' ? 'text-muted' : 'text-text'}`}>{card.title}</span>
        {/* THE NEXT TO-DO, TICKABLE FROM THE ROW (Projects redesign build brief, step 2). A row that is one
            big button cannot hold a checkbox, so there it reads as words only. */}
        {card.nextTodo && cols.has('next') ? (
          <span className="flex min-w-0 items-center gap-2 text-meta text-muted" data-next-todo={card.nextTodo.id}>
            {edit ? (
              <Checkbox
                checked={false}
                disabled={pending}
                aria-label={`Done: ${card.nextTodo.title}`}
                wrapperClassName="relative shrink-0"
                onChange={() => {
                  const todo = card.nextTodo
                  if (todo) save(() => setPlanTodoDone(edit.slug, card.id, todo.id, true))
                }}
              />
            ) : null}
            <span className="truncate">Next: {card.nextTodo.title}</span>
          </span>
        ) : null}
      </span>
      <span className="justify-self-end md:hidden">
        <StagePill stage={STATUS_TONE[card.status]} label={stageLabel} />
      </span>
      {cols.has('type') ? <span className="hidden text-meta text-muted md:block">{planKindLabel(kindById[card.id])}</span> : null}
    </>
  )
  const tail = (
    <>
      <span className={`col-span-2 flex flex-wrap gap-x-3 text-meta text-muted ${cols.has('dates') ? 'md:col-span-1 md:block' : 'md:hidden'}`}>
        <span className="md:hidden">{planKindLabel(kindById[card.id])}</span>
        <span>{card.nextDate ? card.when : 'No date yet'}</span>
        <span className="md:hidden">{card.todoCount ? `${done}/${card.todoCount} to-dos` : 'No to-dos'}</span>
      </span>
      {cols.has('todos') ? <span className="hidden text-meta text-muted md:block">{card.todoCount ? `${done}/${card.todoCount}` : '0/0'}</span> : null}
      {cols.has('labels') ? (
        <span className="hidden min-w-0 flex-wrap gap-1 md:flex" data-list-labels>
          {labels.map((l) => (
            <Badge key={l} size="sm">
              {l}
            </Badge>
          ))}
        </span>
      ) : null}
    </>
  )
  if (!edit) {
    return (
      <li data-needs-a-date={needsADate || undefined}>
        <button type="button" onClick={() => onOpen(card.id)} style={cols.style} className={`${grid} w-full py-3 text-left transition-colors hover:bg-canvas`}>
          {cells}
          {cols.has('status') ? (
            <span className="hidden md:block">
              <StagePill stage={STATUS_TONE[card.status]} label={stageLabel} />
            </span>
          ) : null}
          {cols.has('owner') ? (
            <span className="hidden md:block">
              <OwnerAvatar id={card.team[0]} teamById={teamById} />
            </span>
          ) : null}
          {tail}
        </button>
      </li>
    )
  }
  // IN THE ROW (owner 2026-12-15): the title opens the project, and Status and Owner are their own
  // controls beside it. They cannot sit inside the title's button, so the row is a grid whose title button
  // stretches under the plain cells and whose two controls sit above it.
  return (
    <li data-needs-a-date={needsADate || undefined} data-row-edit className="relative transition-colors hover:bg-canvas">
      <div style={cols.style} className={`${grid} py-2`}>
        <button type="button" onClick={() => onOpen(card.id)} className="absolute inset-0 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset" aria-label={`Open ${card.title}`} />
        {cells}
        {cols.has('status') ? (
        <span className="relative hidden md:block">
          <Select
            aria-label={`Status of ${card.title}`}
            value={card.status}
            disabled={pending}
            tone={card.overdue ? 'active' : 'default'}
            onChange={(e) => save(() => setProjectStatus(edit.slug, card.id, e.target.value))}
            options={PROJECT_STATUSES.map((s) => ({ value: s, label: s === 'active' && card.overdue ? 'Overdue' : PROJECT_STATUS_LABELS[s] }))}
          />
        </span>
        ) : null}
        {cols.has('owner') ? (
          <span className="relative hidden md:block" title={teamById.get(ownerNow)?.name ?? 'No owner yet'}>
            <OwnerAvatar id={card.team[0]} teamById={teamById} />
          </span>
        ) : null}
        {tail}
      </div>
      {error ? <p role="alert" className="relative px-3 pb-2 text-meta text-danger">{error}</p> : null}
    </li>
  )
}

/** The colour a status borrows from the stage pills: Active works, Deferred steps back, Done is done. */
const STATUS_TONE: Record<PlansCard['status'], PlansCard['stage']> = { active: 'planning', deferred: 'cancelled', done: 'event' }

function PlansList({
  heading = 'Project',
  columns,
  undatedIds,
  kindById,
  teamById,
  onOpen,
  extra = null,
  order,
  count,
  edit,
}: {
  /** The rows' order, by id, when the view bar sorts them (owner 2026-12-15). Absent keeps the board's. */
  order?: readonly string[]
  /** How many rows the table holds, shown beside its title on a grouped view. */
  count?: number
  /** Status and Owner change right in the row (owner 2026-12-15: "controls everywhere"). */
  edit?: CardQuick
  /** The first column's title: the category the table holds (owner 2026-12-02). */
  heading?: string
  /** The rows that still need a date, marked so they read as the nudge they are. */
  undatedIds?: ReadonlySet<string>
  columns: PlansColumn[]
  kindById: Readonly<Record<string, string>>
  teamById: ReadonlyMap<string, SuiteTeamMember>
  onOpen: (id: string) => void
  /** More rows after the projects: the deals with no project yet. */
  extra?: ReactNode
}) {
  // Each row reads its status (Active, Deferred, Done), or Overdue when an Active one is past its due day.
  const rows = columns.flatMap((c) => c.cards.map((card) => ({ card, label: card.overdue ? 'Overdue' : c.label })))
  const rank = order ? new Map(order.map((id, i) => [id, i] as const)) : null
  const inOrder = rank ? [...rows].sort((a, b) => (rank.get(a.card.id) ?? 0) - (rank.get(b.card.id) ?? 0)) : rows
  const { live, passed } = foldPastPencils(inOrder.map((r) => r.card))
  const labelOf = new Map(rows.map((r) => [r.card.id, r.label]))
  const cols = useListColumns()
  const name = (c: ProjectListColumn, label: string) => (cols.has(c) ? <span aria-hidden data-col-name className="hidden self-center md:block">{label}</span> : null)
  const row = (card: PlansCard) => (
    <ListRow key={card.id} card={card} kindById={kindById} teamById={teamById} onOpen={onOpen} stageLabel={labelOf.get(card.id) ?? card.stage} needsADate={undatedIds?.has(card.id) ?? false} edit={edit} />
  )
  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface">
      {/* The table's title stays on a phone too; the other column names only show where the columns do. */}
      <div style={cols.style} className={`grid grid-cols-1 gap-x-3 border-b border-border px-3 py-2 text-meta text-subtle ${LIST_GRID_MD}`}>
        <h2 className="text-body font-semibold text-text" data-list-heading>
          {heading}
          {count == null ? null : <span className="ml-2 text-meta font-normal text-subtle">{count}</span>}
        </h2>
        {name('type', 'Type')}
        {name('status', 'Status')}
        {name('owner', 'Owner')}
        {name('dates', 'Next date')}
        {name('todos', 'To-dos')}
        {name('labels', 'Labels')}
      </div>
      <ul aria-label={heading === 'Project' ? 'Projects' : `${heading} projects`} className="divide-y divide-border">
        {live.map(row)}
        {extra}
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

function LooseDealCard({ deal, stage, onOpen, pending }: { deal: ProjectDeal; stage: string; onOpen: (id: string) => void; pending: boolean }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(deal.id)}
        disabled={pending}
        className="flex w-full flex-col gap-2 rounded-card border border-dashed border-border bg-surface p-3 text-left transition-colors hover:border-border-strong focus-visible:border-border-strong disabled:opacity-60"
      >
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 text-body-sm font-semibold text-text">{deal.title}</span>
          <span className="shrink-0 text-meta text-subtle">{formatMoney(deal.value, deal.currency)}</span>
        </span>
        <span className="text-meta text-muted">{[stage, deal.contactName].filter(Boolean).join(' · ')}</span>
        <span className="text-meta text-muted">{dealTodoLine(deal.todos)}</span>
        <span className="text-meta text-subtle">{deal.ownerName ?? 'No owner'}</span>
      </button>
    </li>
  )
}

/** The deals with no project yet (owner 2026-12-01: "Deals are just a thing you can do with Projects"):
 *  the first column of the Deals board. Opening one starts its project and opens it in the drawer. */
function LooseDealsColumn({
  deals,
  stageName,
  onOpen,
  pending,
}: {
  deals: ProjectDeal[]
  stageName: ReadonlyMap<string, string>
  onOpen: (id: string) => void
  pending: boolean
}) {
  return (
    <section aria-label={`Not started, ${deals.length}`} className="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-canvas p-3">
      <header className="space-y-1">
        <div className="flex items-center gap-2">
          <h2 className="text-body-sm font-semibold text-text">Not started</h2>
          <span className="ml-auto text-meta text-subtle">{deals.length}</span>
        </div>
        <p className="text-meta text-muted">Open one to start its project.</p>
      </header>
      <ul className="space-y-2">
        {deals.map((d) => (
          <LooseDealCard key={d.id} deal={d} stage={stageName.get(d.stageId ?? '') ?? ''} onOpen={onOpen} pending={pending} />
        ))}
      </ul>
    </section>
  )
}

/** A deal with no project yet, as a row of the List. */
function LooseDealRow({ deal, stage, onOpen, pending }: { deal: ProjectDeal; stage: string; onOpen: (id: string) => void; pending: boolean }) {
  const cols = useListColumns()
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(deal.id)}
        disabled={pending}
        style={cols.style}
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-3 text-left transition-colors hover:bg-canvas disabled:opacity-60 ${LIST_GRID_MD}`}
      >
        <span className="min-w-0 truncate text-body-sm font-semibold text-text">{deal.title}</span>
        <span className="justify-self-end text-meta text-muted md:hidden">Not started</span>
        {cols.has('type') ? <span className="hidden text-meta text-muted md:block">Deal</span> : null}
        {cols.has('status') ? <span className="hidden text-meta text-muted md:block">{stage || 'Not started'}</span> : null}
        {cols.has('owner') ? <span aria-hidden className="hidden md:block" /> : null}
        <span className={`col-span-2 text-meta text-muted ${cols.has('dates') ? 'md:col-span-1' : 'md:hidden'}`}>{formatMoney(deal.value, deal.currency)}</span>
        {cols.has('todos') ? <span className="hidden text-meta text-muted md:block">{deal.todos.length ? `${deal.todos.filter((t) => t.done).length}/${deal.todos.length}` : '0/0'}</span> : null}
        {cols.has('labels') ? <span aria-hidden className="hidden md:block" /> : null}
      </button>
    </li>
  )
}

// THE MESSAGES VIEW, the CRM inbox's shape (components/admin/crm/conversation-workspace.tsx): the people on the
// left, the picked one's full card on the right. On a phone the list shows until someone is picked, then the
// card fills the screen and its Close comes back to the list.
function PlansMessages({
  cards,
  loose,
  stageName,
  contactByPlan,
  teamById,
  openId,
  onOpen,
  onOpenDeal,
  pending,
  searching,
  card,
}: {
  cards: PlansCard[]
  loose: ProjectDeal[]
  stageName: ReadonlyMap<string, string>
  contactByPlan: ReadonlyMap<string, string | null>
  teamById: ReadonlyMap<string, SuiteTeamMember>
  openId: string | null
  onOpen: (id: string) => void
  onOpenDeal: (id: string) => void
  pending: boolean
  searching: string
  card: ReactNode
}) {
  if (cards.length === 0 && loose.length === 0) {
    return (
      <EmptyState
        variant={searching ? 'no-results' : 'first-use'}
        icon={MessageSquare}
        title={searching ? `Nobody matches "${searching}"` : 'No deals to message yet'}
        description={searching ? 'Try a shorter word, or clear the search.' : 'Each Deal shows here with its card and message box. Start a project as a Deal, or file one under Deals.'}
      />
    )
  }
  const rowClass = (on: boolean) =>
    `flex w-full items-center gap-3 rounded-control px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? 'bg-surface-elevated' : 'hover:bg-surface-elevated'}`
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_1fr]" data-plans-messages>
      <ul aria-label="Deals to message" className={`max-h-[72vh] space-y-1 overflow-y-auto rounded-card border border-border bg-surface p-1 lg:block lg:h-[calc(100dvh-13rem)] lg:max-h-none ${openId ? 'hidden' : ''}`}>
        {cards.map((c) => {
          const contact = contactByPlan.get(c.id)
          const owner = c.team[0] ? teamById.get(c.team[0]) : undefined
          return (
            <li key={c.id}>
              <button type="button" onClick={() => onOpen(c.id)} aria-current={openId === c.id ? 'true' : undefined} className={rowClass(openId === c.id)} data-message-row>
                <Avatar src={null} name={contact || c.title} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-semibold text-text">{c.title}</span>
                  <span className="block truncate text-meta text-muted">{[contact && contact !== c.title ? contact : null, c.clientStage ? clientStageLabel(c.clientStage) : null].filter(Boolean).join(' · ') || 'Deal'}</span>
                </span>
                {owner ? <Avatar src={owner.avatarUrl} name={owner.name} size="xs" /> : null}
              </button>
            </li>
          )
        })}
        {loose.map((d) => (
          <li key={`deal-${d.id}`}>
            <button type="button" onClick={() => onOpenDeal(d.id)} disabled={pending} className={rowClass(false)} data-message-row>
              <Avatar src={null} name={d.contactName || d.title} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body-sm font-semibold text-text">{d.title}</span>
                <span className="block truncate text-meta text-muted">{[d.contactName, stageName.get(d.stageId ?? '')].filter(Boolean).join(' · ') || 'Deal'}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {openId ? (
        card
      ) : (
        <div className="hidden rounded-card border border-dashed border-border lg:flex lg:h-[calc(100dvh-13rem)] lg:flex-col lg:items-center lg:justify-center lg:p-6">
          <p className="text-body-sm text-muted">Pick someone on the left to see their card and message them.</p>
        </div>
      )}
    </div>
  )
}
