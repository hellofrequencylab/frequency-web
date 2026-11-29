// WHAT NEEDS YOU, the pure half (SCAN-1399, the "four places" plan, ADR-1992). Five lists used to count
// "needs you" by five rules (the calendar pill, Space Home, the CRM Cockpit, the Inbox, Console Work). This
// is the one model they read: the decisions waiting on you first, then the to-dos by when they are due,
// then the ones nobody has. Today in the Space console renders it; the Console's Today renders the same
// thing over every Space you are on.
//
// No second store. The rows are the same Plans (space_plans), Plan shares and to-dos (crm_tasks: Plan
// to-dos and deal to-dos alike) the calendar writes. Which Plans wait on a decision is the calendar's own
// rule (lib/calendar/planner/needs-you.ts `needsYou`), read here, never restated; this file only words
// it and groups it. lib/work/needs-you.ts does the reads.
//
// Pure: no React, no Supabase, no clock. `today` is a day key in the Space's own zone, passed in.

import type { SpacePlan } from '@/lib/calendar/plans'
import type { CrmTask } from '@/lib/crm/tasks-core'
import type { IncomingPlanShare } from '@/lib/calendar/plan-shares'
import type { PlannerData, PlannerPlan } from '@/lib/calendar/planner/types'
import { needsYou } from '@/lib/calendar/planner/needs-you'
import { addDays, diffDays, monthDayLabel, weekdayName } from '@/lib/calendar/planner/days'
import { holdDaysLeft } from '@/lib/calendar/planner/hold'
import { isPastPencil } from '@/lib/calendar/past-pencil'
import { dealHref } from '@/lib/crm/deal-href'
import { planHref } from './rollup-core'

/** A Pencil ending within this many days is a decision to make now. */
export const PENCIL_SOON_DAYS = 7

export type NeedsYouWho = 'mine' | 'everyone'

export type NeedsYouSectionKey = 'decide' | 'overdue' | 'week' | 'later' | 'undated' | 'nobody'

export interface NeedsYouSpace {
  id: string
  slug: string
  name: string
}

export interface NeedsYouPerson {
  id: string
  name: string
  avatarUrl: string | null
}

/** One Space's rows, as the loader read them. */
export interface NeedsYouSpaceInput {
  space: NeedsYouSpace
  /** The Space's own today, as a day key in its zone. */
  today: string
  /** Live (not archived) Plans this Space hosts. */
  plans: readonly SpacePlan[]
  /** This Space's to-dos plus the to-dos of Plans shared with it. */
  tasks: readonly CrmTask[]
  /** Offers other Spaces made this one. Only pending ones wait on an answer. */
  incoming?: readonly IncomingPlanShare[]
  /** Each Pencil Plan's unpublished dates, as day keys. */
  pencilDays?: Readonly<Record<string, readonly string[]>>
  /** Production Plans with at least one date already published as an event. */
  publishedPlanIds?: readonly string[]
  /** Deal titles by id, for a deal to-do's quiet link. */
  dealTitles?: Readonly<Record<string, string>>
}

export interface NeedsYouInput {
  spaces: readonly NeedsYouSpaceInput[]
  /** Everyone a to-do may name, by profile id. */
  people?: Readonly<Record<string, NeedsYouPerson>>
  /** The Frequency root Space, whose deals open on the Console Pipeline board. */
  rootSpaceId?: string | null
}

export type NeedsYouDecisionKind = 'invite' | 'pencil-ending' | 'pencil-ended' | 'publish'

export interface NeedsYouDecision {
  kind: 'decision'
  id: string
  decision: NeedsYouDecisionKind
  title: string
  /** The plain line under the title: "Pencil ends Dec 3". */
  sub: string
  /** The button word. */
  action: string
  href: string
  /** True when the line is late (an ended Pencil), so it reads in the warning tone. */
  late: boolean
  space: NeedsYouSpace
}

export interface NeedsYouTodo {
  kind: 'todo'
  id: string
  title: string
  /** Due day key, or null. */
  due: string | null
  /** "Today", "Thu", "Dec 3", or null when undated. */
  dueLabel: string | null
  overdue: boolean
  assignee: NeedsYouPerson | null
  /** True when the to-do is handed to the viewer. */
  mine: boolean
  /** The Plan or deal it belongs to, as a quiet link. */
  parent: { kind: 'plan' | 'deal'; title: string; href: string } | null
  /** Where the row opens: its Plan drawer, or its deal. */
  href: string
  /** Only a Plan to-do can be claimed here; a deal to-do is handed out on the deal. */
  claimable: boolean
  /** The host Space's name when the to-do belongs to a Plan another Space shared. */
  sharedFrom: string | null
  space: NeedsYouSpace
}

export type NeedsYouRow = NeedsYouDecision | NeedsYouTodo

export interface NeedsYouSection {
  key: NeedsYouSectionKey
  title: string
  rows: NeedsYouRow[]
}

export interface NeedsYouModel {
  /** Every section in order, empty ones included, so a caller can count any of them. */
  sections: NeedsYouSection[]
  counts: Record<NeedsYouSectionKey, number> & { total: number }
  /** One plain line: "3 overdue · 2 waiting on you · 4 nobody has yet". Empty when nothing is waiting. */
  summary: string
}

const SECTION_TITLE: Record<NeedsYouSectionKey, string> = {
  decide: 'Decide',
  overdue: 'Overdue',
  week: 'This week',
  later: 'Later',
  undated: 'No date',
  nobody: 'Nobody has these',
}

export const NEEDS_YOU_SECTIONS: readonly NeedsYouSectionKey[] = ['decide', 'overdue', 'week', 'later', 'undated', 'nobody']

/** The deep link that answers a co-host offer: the Shared tab under the calendar. */
function sharedHref(slug: string): string {
  return `/spaces/${slug}/settings/calendar?desk=shared`
}

/** "Today", "Tomorrow", "Yesterday", a weekday inside the coming week, else "Dec 3". PURE. */
export function dueLabel(due: string, today: string): string {
  const n = diffDays(today, due)
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n === -1) return 'Yesterday'
  if (n > 1 && n < PENCIL_SOON_DAYS) return weekdayName(due).slice(0, 3)
  return monthDayLabel(due)
}

/** Which date section a to-do with someone on it falls in. PURE. */
export function dueSection(due: string | null, today: string): Exclude<NeedsYouSectionKey, 'decide' | 'nobody'> {
  if (!due) return 'undated'
  if (due < today) return 'overdue'
  if (due <= addDays(today, PENCIL_SOON_DAYS - 1)) return 'week'
  return 'later'
}

/** The calendar's stage for a Plan with no items read: a Production whose date is already published is an event. */
function plannerStage(plan: SpacePlan, published: ReadonlySet<string>): PlannerPlan['stage'] {
  if (plan.archivedAt) return 'cancelled'
  if (plan.stage === 'production') return published.has(plan.id) ? 'event' : 'production'
  if (plan.stage === 'plan') return 'planning'
  return plan.stage
}

/** The Space's Plans and pending offers in the planner's shape, so `needsYou` decides what waits. PURE. */
function plannerData(input: NeedsYouSpaceInput): { data: PlannerData; spaceNames: Record<string, string> } {
  const published = new Set(input.publishedPlanIds ?? [])
  const spaceNames: Record<string, string> = {}
  const plans: PlannerPlan[] = input.plans.map((p): PlannerPlan => ({
    id: p.id,
    title: p.title,
    stage: plannerStage(p, published),
    target: p.targetKind,
    owner: p.ownerProfileId,
    team: p.ownerProfileId ? [p.ownerProfileId] : [],
    hold: p.holdUntil ?? null,
    spaces: [{ id: input.space.id, role: 'Host', status: 'accepted' }],
  }))
  for (const offer of input.incoming ?? []) {
    if (offer.status !== 'pending' || !offer.hostSpaceId || plans.some((p) => p.id === offer.planId)) continue
    if (offer.hostName) spaceNames[offer.hostSpaceId] = offer.hostName
    plans.push({
      id: offer.planId,
      title: offer.planTitle ?? 'A shared Plan',
      stage: 'pencil',
      target: 'event',
      team: [],
      hold: null,
      spaces: [
        { id: offer.hostSpaceId, role: 'Host', status: 'accepted' },
        { id: input.space.id, role: 'Co-host', status: 'pending', shareId: offer.id },
      ],
    })
  }
  return { data: { items: [], tasks: [], plans }, spaceNames }
}

/** The decisions one Space is waiting on: co-host offers, Pencils ending within a week or ended, and
 *  Productions not yet public. Worded by NAMING (a Pencil ends; nothing is a hold). PURE. */
export function spaceDecisions(input: NeedsYouSpaceInput): NeedsYouDecision[] {
  const { space, today } = input
  const { data, spaceNames } = plannerData(input)
  const plans = new Map(data.plans.map((p) => [p.id, p]))
  const out: NeedsYouDecision[] = []
  const seen = new Set<string>()

  for (const entry of needsYou(data, today, space.id, spaceNames)) {
    const plan = plans.get(entry.ref)
    if (!plan) continue
    if (entry.kind === 'invite') {
      out.push({
        kind: 'decision',
        id: `invite-${plan.id}`,
        decision: 'invite',
        title: plan.title,
        sub: `${spaceNames[plan.spaces.find((s) => s.role === 'Host')?.id ?? ''] || 'Another Space'} asked you to co-host`,
        action: 'Answer',
        href: sharedHref(space.slug),
        late: false,
        space,
      })
    } else if (entry.kind === 'lapsed' && plan.hold) {
      seen.add(plan.id)
      out.push({
        kind: 'decision',
        id: `pencil-${plan.id}`,
        decision: 'pencil-ended',
        title: plan.title,
        sub: `Pencil ended ${monthDayLabel(plan.hold)}`,
        action: 'Pick a date',
        href: planHref(space.slug, plan.id),
        late: true,
        space,
      })
    } else if (entry.kind === 'hold' && plan.hold && holdDaysLeft(plan.hold, today) <= PENCIL_SOON_DAYS) {
      seen.add(plan.id)
      const left = holdDaysLeft(plan.hold, today)
      out.push({
        kind: 'decision',
        id: `pencil-${plan.id}`,
        decision: 'pencil-ending',
        title: plan.title,
        sub: left === 0 ? 'Pencil ends today' : left === 1 ? 'Pencil ends tomorrow' : `Pencil ends ${monthDayLabel(plan.hold)}`,
        action: 'Pick a date',
        href: planHref(space.slug, plan.id),
        late: false,
        space,
      })
    } else if (entry.kind === 'publish') {
      out.push({
        kind: 'decision',
        id: `publish-${plan.id}`,
        decision: 'publish',
        title: plan.title,
        sub: 'Production · not public yet',
        action: 'Publish',
        href: planHref(space.slug, plan.id),
        late: false,
        space,
      })
    }
  }

  // A Pencil whose dates have all passed (SCAN-1340) ended too, even with no end day set.
  for (const p of input.plans) {
    if (seen.has(p.id) || p.archivedAt || !isPastPencil(p.stage, input.pencilDays?.[p.id] ?? [], today)) continue
    out.push({
      kind: 'decision',
      id: `pencil-${p.id}`,
      decision: 'pencil-ended',
      title: p.title,
      sub: 'Every penciled date has passed',
      action: 'Pick a date',
      href: planHref(space.slug, p.id),
      late: true,
      space,
    })
  }
  return out
}

function byDue(a: NeedsYouTodo, b: NeedsYouTodo): number {
  if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1
  if (a.due && !b.due) return -1
  if (!a.due && b.due) return 1
  return a.title.localeCompare(b.title)
}

const DECISION_ORDER: Record<NeedsYouDecisionKind, number> = { invite: 0, 'pencil-ended': 1, 'pencil-ending': 2, publish: 3 }

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** The one plain line under the title. Empty when nothing waits. PURE. */
export function needsYouSummary(counts: Record<NeedsYouSectionKey, number>): string {
  const parts: string[] = []
  if (counts.overdue) parts.push(`${counts.overdue} overdue`)
  if (counts.decide) parts.push(`${counts.decide} waiting on you`)
  if (counts.week) parts.push(`${counts.week} due this week`)
  if (counts.nobody) parts.push(`${counts.nobody} nobody has yet`)
  if (!parts.length && (counts.later || counts.undated)) parts.push(plural(counts.later + counts.undated, 'to-do later on', 'to-dos later on'))
  return parts.join(' · ')
}

/**
 * THE MODEL. Decide first (the same for Mine and Everyone: a Space's decisions are its team's), then
 * the to-dos someone has, by when they are due (Mine keeps only the viewer's), then the ones nobody has.
 * Done and snoozed to-dos are left out. A to-do read twice (a shared Plan's to-do seen from both Spaces)
 * is kept once. PURE.
 */
export function buildNeedsYou(input: NeedsYouInput, viewerId: string | null, who: NeedsYouWho = 'mine'): NeedsYouModel {
  const rows: Record<NeedsYouSectionKey, NeedsYouRow[]> = { decide: [], overdue: [], week: [], later: [], undated: [], nobody: [] }
  const seen = new Set<string>()
  const people = input.people ?? {}

  for (const s of input.spaces) {
    rows.decide.push(...spaceDecisions(s))
    const planTitle = new Map(s.plans.map((p) => [p.id, p.title]))
    for (const t of s.tasks) {
      if (t.status !== 'open' || seen.has(t.id)) continue
      seen.add(t.id)
      const due = t.dueAt ? t.dueAt.slice(0, 10) : null
      const deal = !t.planId && t.dealId ? t.dealId : null
      const href = deal ? dealHref(deal, s.space, input.rootSpaceId ?? null) : planHref(s.space.slug, t.planId)
      const parentTitle = t.planId ? (planTitle.get(t.planId) ?? (t.sharedFrom ? 'A shared Plan' : null)) : deal ? (s.dealTitles?.[deal] ?? 'A deal') : null
      const assignee = t.assigneeProfileId ? (people[t.assigneeProfileId] ?? { id: t.assigneeProfileId, name: 'Someone on the team', avatarUrl: null }) : null
      const todo: NeedsYouTodo = {
        kind: 'todo',
        id: t.id,
        title: t.title,
        due,
        dueLabel: due ? dueLabel(due, s.today) : null,
        overdue: !!due && due < s.today,
        assignee,
        mine: !!viewerId && t.assigneeProfileId === viewerId,
        parent: parentTitle ? { kind: deal ? 'deal' : 'plan', title: parentTitle, href } : null,
        href,
        claimable: !t.assigneeProfileId && !!t.planId,
        sharedFrom: t.sharedFrom ?? null,
        space: s.space,
      }
      if (!t.assigneeProfileId) rows.nobody.push(todo)
      else if (who === 'everyone' || todo.mine) rows[dueSection(due, s.today)].push(todo)
    }
  }

  ;(rows.decide as NeedsYouDecision[]).sort((a, b) => DECISION_ORDER[a.decision] - DECISION_ORDER[b.decision] || a.title.localeCompare(b.title))
  for (const key of ['overdue', 'week', 'later', 'undated', 'nobody'] as const) (rows[key] as NeedsYouTodo[]).sort(byDue)

  const counts = Object.fromEntries(NEEDS_YOU_SECTIONS.map((k) => [k, rows[k].length])) as Record<NeedsYouSectionKey, number>
  const total = NEEDS_YOU_SECTIONS.reduce((n, k) => n + counts[k], 0)
  return {
    sections: NEEDS_YOU_SECTIONS.map((key) => ({ key, title: SECTION_TITLE[key], rows: rows[key] })),
    counts: { ...counts, total },
    summary: needsYouSummary(counts),
  }
}
