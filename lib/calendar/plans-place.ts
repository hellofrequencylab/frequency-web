// PLANS, THE PLACE (SCAN-1403, four places plan, ADR-1994). The pure half of /spaces/<slug>/settings/plans:
// which view is open, which kind of Plan the chips keep, and how a column folds its Pencils whose dates
// all passed (SCAN-1340). No React, no Supabase. The columns themselves come from the one board model,
// lib/calendar/planner/board.ts `buildBoard`, so this page, the calendar's Kanban and its List never
// disagree about a Plan's stage, health or next date.

import type { SpacePlan } from './plans'
import type { StatusColumn } from './project-status-board'
import { hiddenColumnsWord, PROJECT_WORK_GROUPS, workViewQuery, type WorkGroup, type WorkView } from '@/lib/work-views/view'

/** A column of the one project board: Active, Deferred or Done (owner 2026-12-01 23:01Z, LIVE-2653).
 *  Deals sit on it too. */
export type PlansColumn = StatusColumn
export type PlansCard = PlansColumn['cards'][number]

// Three views (owner 2026-12-01: "List and Board"; owner 2026-12-02: "List, Board and Messages"). The List opens first. Dated projects
// draw as bars on the Calendar, and Templates live inside Start a project, so neither is a tab here.
// Cards and the Timeline joined on 2026-12-15 (owner: "list views with all the details, card views, Kanban
// views, timeline views"), which reverses the 2026-12-01 call to leave the Timeline to the Calendar.
const PLANS_VIEWS = ['list', 'board', 'cards', 'timeline', 'messages'] as const
export type PlansView = (typeof PLANS_VIEWS)[number]

/** The view a link asked for, else the List. An older link's `?view=templates` lands on the List. */
export function plansView(raw: string | null | undefined): PlansView {
  return (PLANS_VIEWS as readonly string[]).includes(raw ?? '') ? (raw as PlansView) : 'list'
}

/** How a layout groups when the address names no grouping: the Board by status, the List and Cards by type. */
export function plansDefaultGroup(view: PlansView): WorkGroup {
  return view === 'board' ? 'status' : 'type'
}

/** The groupings a layout can draw. A Board always has columns, so it has no "No groups". */
export function plansGroups(view: PlansView): readonly WorkGroup[] {
  return view === 'board' ? ['status', 'owner', 'type'] : PROJECT_WORK_GROUPS
}

// THE LIST'S COLUMNS (Projects redesign build brief, step 3: "Show button picks List columns"). The title
// always shows. Type and Labels start hidden: the List already groups by type, and Labels are new.
export const PROJECT_LIST_COLUMNS = ['next', 'owner', 'status', 'dates', 'todos', 'type', 'labels'] as const
export type ProjectListColumn = (typeof PROJECT_LIST_COLUMNS)[number]
export const PROJECT_LIST_COLUMN_LABELS: Record<ProjectListColumn, string> = { next: 'Next to-do', owner: 'Owner', status: 'Status', dates: 'Dates', todos: 'To-dos', type: 'Type', labels: 'Labels' }
export const PROJECT_LIST_HIDDEN: readonly ProjectListColumn[] = ['type', 'labels']

type TargetKind = SpacePlan['targetKind']

/** The type chips, in the order they show: four, so the row reads at a glance (owner 2026-12-01, the
 *  simplify audit: "fully simplify and clarify"; owner 2026-12-02: "All | To Do | Events | Deals"). Each names
 *  the `space_plans.target_kind` values it keeps (lib/calendar/plans.ts PLAN_TARGETS). Events and Deals are the
 *  two types a Space works most; every other type (Program, Journey, Upkeep, Feature request, General) is the
 *  team's own to-do work, so it sits under To Do and still reads as itself on its row. Every target lands
 *  under exactly one chip. */
export const PLAN_KIND_FILTERS = [
  { key: 'all', label: 'Projects', targets: null },
  { key: 'todo', label: 'To Do', targets: ['program', 'journey', 'maintenance', 'feature', 'general'] },
  { key: 'events', label: 'Events', targets: ['event'] },
  { key: 'clients', label: 'Deals', targets: ['client'] },
] as const satisfies readonly { key: string; label: string; targets: readonly TargetKind[] | null }[]

/** The chips an older link may still name, each folded into To Do (`other` was its name until 2026-12-02). */
const RETIRED_CHIPS = ['other', 'programs', 'upkeep', 'features', 'general']

/** THE CATEGORY A PERSON PICKS (owner 2026-12-02: "I need to be able to categorize each project. I want each
 *  category to show here."). The three chips besides All, which the List also groups by and the drawer sets.
 *  A project's category is its stored type folded onto the chips: one source of truth, no second column. */
type ProjectCategory = Exclude<PlanKindFilter, 'all'>
export const PROJECT_CATEGORIES = PLAN_KIND_FILTERS.filter((f) => f.key !== 'all') as readonly { key: ProjectCategory; label: string; targets: readonly TargetKind[] }[]

/** The category a project of this stored type sits under. An unknown type reads as To Do. */
export function projectCategory(targetKind: string | null | undefined): ProjectCategory {
  return PROJECT_CATEGORIES.find((c) => (c.targets as readonly string[]).includes(targetKind ?? ''))?.key ?? 'todo'
}

/** The type to store when a project moves to a category. A project already in that category keeps its own
 *  type (a Program stays a Program under To Do); one that moves in takes the category's plain type. Null for
 *  a category that is not one. */
export function categoryTarget(category: string, current: string | null | undefined): TargetKind | null {
  const def = PROJECT_CATEGORIES.find((c) => c.key === category)
  if (!def) return null
  if ((def.targets as readonly string[]).includes(current ?? '')) return current as TargetKind
  return def.key === 'events' ? 'event' : def.key === 'clients' ? 'client' : 'general'
}

/** What a row calls its own type, whatever chip it sits under. */
const TYPE_LABELS: Record<TargetKind, string> = {
  event: 'Event',
  client: 'Deal',
  program: 'Program',
  journey: 'Journey',
  maintenance: 'Upkeep',
  feature: 'Feature request',
  general: 'General',
}

export type PlanKindFilter = (typeof PLAN_KIND_FILTERS)[number]['key']

/** Every chip the Projects page can keep. Deals are a kind of project (owner 2026-12-01: "Deals are just a
 *  thing you can do with Projects"), so there is no chip outside the Plan kinds any more. */
export type ProjectsChip = PlanKindFilter

/** The chip a link asked for, else All. An older link's `?kind=deals` lands on the Deals kind. */
export function projectsChip(raw: string | null | undefined): ProjectsChip {
  return raw === 'deals' ? 'clients' : planKindFilter(raw)
}

/** The chip a link asked for, else All. */
export function planKindFilter(raw: string | null | undefined): PlanKindFilter {
  if (RETIRED_CHIPS.includes(raw ?? '')) return 'todo'
  return PLAN_KIND_FILTERS.some((f) => f.key === raw) ? (raw as PlanKindFilter) : 'all'
}

/** DEALS LOAD WHEN ASKED FOR (LIVE-4045). The plain Projects view hides deals, so the page does not read or
 *  send them until the address asks: the Deals chip, the Messages layout, or an open project or deal. A Space
 *  with hundreds of deals was sending over a megabyte the opening view never drew. */
export function needsDeals(q: { kind?: string | null; view?: string | null; plan?: string | null; deal?: string | null }): boolean {
  return projectsChip(q.kind) === 'clients' || plansView(q.view) === 'messages' || Boolean(q.plan) || Boolean(q.deal)
}

/** True when a Plan of this target kind shows under the chip. An unknown kind shows under Projects only. */
export function matchesPlanKind(targetKind: string | null | undefined, filter: PlanKindFilter): boolean {
  const def = PLAN_KIND_FILTERS.find((f) => f.key === filter)
  // DEALS KEEP THEIR OWN VIEW (owner 2026-12-15 card: "Deals in their own saved view"): the plain Projects
  // view is the team's own work, and a Space with hundreds of deals no longer buries it. A deal is still a
  // project; it shows under Deals.
  if (!def || def.targets === null) return targetKind !== 'client'
  return (def.targets as readonly string[]).includes(targetKind ?? '')
}

/** A project's own type word for the List's Type column ("Event", "Feature request"). */
export function planKindLabel(targetKind: string | null | undefined): string {
  return TYPE_LABELS[targetKind as TargetKind] ?? 'Other'
}

/** True when a title holds what was typed in the search box. Blank keeps everything. */
export function matchesProjectSearch(title: string | null | undefined, query: string): boolean {
  const q = query.trim().toLowerCase()
  return !q || (title ?? '').toLowerCase().includes(q)
}

/** What the project drawer shows for a project (SCAN-1504): a deal carries its deal, a project that becomes a
 *  Production (an event, a program, a journey) carries its dates and readiness, and everything else is the
 *  plain page: who, when, to-dos, notes and talk. A project that carries a deal reads as a deal whatever its type. */
type ProjectShape = 'deal' | 'event' | 'simple'
const DATED_TYPES: readonly string[] = ['event', 'program', 'journey']
export function projectShape(targetKind: string, carriesDeal: boolean): ProjectShape {
  if (carriesDeal || targetKind === 'client') return 'deal'
  return DATED_TYPES.includes(targetKind) ? 'event' : 'simple'
}

/** True when a live project has nothing on the calendar yet: no due day and no date of its own. A project
 *  that is Done, Deferred or called off is not waiting on a date (owner 2026-12-01 card: "Owner required,
 *  date nudged"). */
export function needsADate(
  card: { stage: string; nextDate: string | null },
  plan: { dueOn?: string | null; status?: string | null; archivedAt?: string | null } | null | undefined,
): boolean {
  if (card.stage === 'cancelled' || card.nextDate) return false
  if (!plan || plan.archivedAt || plan.dueOn) return false
  return plan.status !== 'done' && plan.status !== 'deferred'
}

/** A column split into the cards that lead it and the Pencils whose dates all passed (SCAN-1340), which
 *  fold away under the column so the live work leads. Order inside each half is kept. */
export function foldPastPencils<C extends Pick<PlansCard, 'health'>>(cards: readonly C[]): { live: C[]; passed: C[] } {
  const live: C[] = []
  const passed: C[] = []
  for (const c of cards) (c.health.key === 'date-passed' ? passed : live).push(c)
  return { live, passed }
}

/** The columns with only the cards whose Plan the chip keeps. `kindById` is each Plan's target kind. */
export function filterColumns<C extends { cards: readonly { id: string }[] }>(
  columns: readonly C[],
  kindById: Readonly<Record<string, string>>,
  filter: PlanKindFilter,
): C[] {
  return columns.map((col) => ({ ...col, cards: col.cards.filter((c) => matchesPlanKind(kindById[c.id], filter)) }))
}

/** The Plans page's own address with a view, a chip, the view bar's choices and an open Plan, leaving out the defaults so the
 *  plain link stays plain. */
/** A project's own page. */
export function projectPageHref(slug: string, planId: string): string {
  return `/spaces/${slug}/settings/plans/${planId}`
}

export function plansPlaceHref(
  slug: string,
  opts: { view?: PlansView; kind?: ProjectsChip; plan?: string | null; deal?: string | null; work?: Partial<WorkView> | null; hidden?: readonly ProjectListColumn[] | null } = {},
): string {
  const q = new URLSearchParams()
  if (opts.view && opts.view !== 'list') q.set('view', opts.view)
  if (opts.kind && opts.kind !== 'all') q.set('kind', opts.kind)
  // The view bar's Group, who, status and Sort ride in the address too, so a view is a link (owner 2026-12-15).
  for (const [k, v] of workViewQuery(opts.work, plansDefaultGroup(opts.view ?? 'list'))) q.set(k, v)
  const hide = opts.hidden ? hiddenColumnsWord(opts.hidden, PROJECT_LIST_COLUMNS, PROJECT_LIST_HIDDEN) : null
  if (hide) q.set('hide', hide)
  if (opts.plan) q.set('plan', opts.plan)
  if (opts.deal) q.set('deal', opts.deal)
  const s = q.toString()
  return `/spaces/${slug}/settings/plans${s ? `?${s}` : ''}`
}
