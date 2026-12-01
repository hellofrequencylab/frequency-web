// PLANS, THE PLACE (SCAN-1403, four places plan, ADR-1994). The pure half of /spaces/<slug>/settings/plans:
// which view is open, which kind of Plan the chips keep, and how a column folds its Pencils whose dates
// all passed (SCAN-1340). No React, no Supabase. The columns themselves come from the one board model,
// lib/calendar/planner/board.ts `buildBoard`, so this page, the calendar's Kanban and its List never
// disagree about a Plan's stage, health or next date.

import type { buildBoard, buildClientBoard } from './planner/board'
import type { SpacePlan } from './plans'

/** A column of the event board (Pencil to Cancelled) or of the client board (Setup to Done, SCAN-1405). */
export type PlansColumn = ReturnType<typeof buildBoard>[number] | ReturnType<typeof buildClientBoard>[number]
export type PlansCard = PlansColumn['cards'][number]

const PLANS_VIEWS = ['board', 'list', 'templates'] as const
export type PlansView = (typeof PLANS_VIEWS)[number]

/** The view a link asked for, else the Board. */
export function plansView(raw: string | null | undefined): PlansView {
  return (PLANS_VIEWS as readonly string[]).includes(raw ?? '') ? (raw as PlansView) : 'board'
}

type TargetKind = SpacePlan['targetKind']

/** The kind chips, in the order they show. Each names the `space_plans.target_kind` values it keeps
 *  (lib/calendar/plans.ts PLAN_TARGETS). A Journey is a path people take over time, so it sits with
 *  Programs; Maintenance is the team's own upkeep. Every target lands under exactly one chip. */
export const PLAN_KIND_FILTERS = [
  { key: 'all', label: 'All', targets: null },
  { key: 'events', label: 'Events', targets: ['event'] },
  { key: 'programs', label: 'Programs', targets: ['program', 'journey'] },
  { key: 'clients', label: 'Clients', targets: ['client'] },
  { key: 'upkeep', label: 'Upkeep', targets: ['maintenance'] },
] as const satisfies readonly { key: string; label: string; targets: readonly TargetKind[] | null }[]

export type PlanKindFilter = (typeof PLAN_KIND_FILTERS)[number]['key']

/** The Deals chip (SCAN-1410, ADR-2001): deals are a kind of project, but they are crm_deals rows, not
 *  Plans, so the chip sits after the Plan kinds and keeps no Plan. Shown only where the Space runs CRM. */
export const DEALS_CHIP = { key: 'deals', label: 'Deals' } as const

/** Every chip the Projects page can keep: a Plan kind, or Deals. */
export type ProjectsChip = PlanKindFilter | typeof DEALS_CHIP.key

/** The chip a link asked for, Deals included, else All. */
export function projectsChip(raw: string | null | undefined): ProjectsChip {
  return raw === DEALS_CHIP.key ? DEALS_CHIP.key : planKindFilter(raw)
}

/** The chip a link asked for, else All. */
export function planKindFilter(raw: string | null | undefined): PlanKindFilter {
  return PLAN_KIND_FILTERS.some((f) => f.key === raw) ? (raw as PlanKindFilter) : 'all'
}

/** True when a Plan of this target kind shows under the chip. An unknown kind shows under All only. */
export function matchesPlanKind(targetKind: string | null | undefined, filter: PlanKindFilter): boolean {
  const def = PLAN_KIND_FILTERS.find((f) => f.key === filter)
  if (!def || def.targets === null) return true
  return (def.targets as readonly string[]).includes(targetKind ?? '')
}

/** The chip's word for a target kind, for the List's kind column ("Events" chip, "Event" row). */
export function planKindLabel(targetKind: string | null | undefined): string {
  const def = PLAN_KIND_FILTERS.find((f) => f.targets !== null && (f.targets as readonly string[]).includes(targetKind ?? ''))
  return def ? def.label : 'Other'
}

/** A column split into the cards that lead it and the Pencils whose dates all passed (SCAN-1340), which
 *  fold away under the column so the live work leads. Order inside each half is kept. */
export function foldPastPencils(cards: readonly PlansCard[]): { live: PlansCard[]; passed: PlansCard[] } {
  const live: PlansCard[] = []
  const passed: PlansCard[] = []
  for (const c of cards) (c.health.key === 'date-passed' ? passed : live).push(c)
  return { live, passed }
}

/** The board a chip draws (SCAN-1405): the Clients chip draws the client stages, Setup, Launch,
 *  Running and Done; every other chip draws the event steps. */
export function boardFor<C>(filter: PlanKindFilter, boards: { event: C; client: C }): C {
  return filter === 'clients' ? boards.client : boards.event
}

/** The columns with only the cards whose Plan the chip keeps. `kindById` is each Plan's target kind. */
export function filterColumns<C extends PlansColumn>(
  columns: readonly C[],
  kindById: Readonly<Record<string, string>>,
  filter: PlanKindFilter,
): C[] {
  return columns.map((col) => ({ ...col, cards: col.cards.filter((c) => matchesPlanKind(kindById[c.id], filter)) }))
}

/**
 * Take the live client Plans off the event board when they get a board of their own (SCAN-1405).
 * `clientColumns` is that board (empty when it is not drawn, and then nothing moves). A client Plan
 * that was called off stays in the event board's Cancelled column, which is where the client board
 * leaves it.
 */
export function splitClientCards<C extends PlansColumn, K extends PlansColumn>(
  columns: readonly C[],
  clientColumns: readonly K[],
): { shown: C[]; clients: K[] } {
  const onClientBoard = new Set(clientColumns.flatMap((c) => c.cards.map((card) => card.id)))
  if (onClientBoard.size === 0) return { shown: [...columns], clients: [] }
  return {
    shown: columns.map((col) => ({ ...col, cards: col.cards.filter((card) => !onClientBoard.has(card.id)) })),
    clients: [...clientColumns],
  }
}

/** The Plans page's own address with a view, a chip and an open Plan, leaving out the defaults so the
 *  plain link stays plain. */
export function plansPlaceHref(
  slug: string,
  opts: { view?: PlansView; kind?: ProjectsChip; plan?: string | null; deal?: string | null } = {},
): string {
  const q = new URLSearchParams()
  if (opts.view && opts.view !== 'board') q.set('view', opts.view)
  if (opts.kind && opts.kind !== 'all') q.set('kind', opts.kind)
  if (opts.plan) q.set('plan', opts.plan)
  if (opts.deal) q.set('deal', opts.deal)
  const s = q.toString()
  return `/spaces/${slug}/settings/plans${s ? `?${s}` : ''}`
}
