// WHAT NEEDS YOU, the pure half (SCAN-1399, the "four places" plan, ADR-1994). Five lists used to count
// "needs you" by five rules (the calendar pill, Space Home, the CRM Cockpit, the Inbox, Console Work). This
// is the one model they read. Today in the Space console renders it; the Console's Today renders the same
// thing over every Space you are on; the morning digest (lib/work/today-digest.ts) mails it.
//
// TODAY IN THREE SECTIONS (owner 2026-12-01, the simplify audit: "Three: Do now, Decide, Later"). Seven
// headings sat over one person's list and three of them were almost always empty. Every row is still
// sorted into one of seven buckets (overdue, today, tagged, waiting, unscheduled, decide, soon), and the
// counts still name each bucket, so the summary line and the morning digest say what is late and what is
// due. The page draws three sections over them: Do now (overdue, due today, tags), Decide, and Later
// (coming up, not scheduled yet, waiting on others), so nothing handed to you drops off the page.
// Decide holds decisions only: a to-do nobody has is counted (`unclaimed`) and listed by its day under
// Everyone, where it can be claimed, so sixteen ownerless to-dos never bury a co-host offer. A project's own
// status reads here too: an owner's project past its due day and not Done is overdue (the automatic
// flag), and one its owner marked At risk or Blocked waits under Decide.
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
import { diffDays, monthDayLabel, weekdayName } from '@/lib/calendar/planner/days'
import { holdDaysLeft } from '@/lib/calendar/planner/hold'
import { isPastPencil } from '@/lib/calendar/past-pencil'
import { dealHref } from '@/lib/crm/deal-href'
import { plansPlaceHref } from '@/lib/calendar/plans-place'
import { planHref } from './rollup-core'

/** A Pencil ending within this many days is a decision to make now. */
const PENCIL_SOON_DAYS = 7

export type NeedsYouWho = 'mine' | 'everyone'

/** The seven buckets a row is sorted into. The counts name each one. */
type NeedsYouBucket = 'overdue' | 'today' | 'tagged' | 'waiting' | 'unscheduled' | 'decide' | 'soon'

/** The three sections the page draws. */
type NeedsYouSectionKey = 'now' | 'decide' | 'later'

/** The project status an owner picks (Phase 2). Overdue is never picked: it is worked out from the due day. */
type ProjectStatus = 'on_track' | 'at_risk' | 'blocked' | 'done'

/** The project fields Phase 2 adds to space_plans, read when present so Today lights up the day they land. */
type ProjectExtras = { status?: string | null; dueOn?: string | null }

/** One unread tag on a project, as the loader read it from the viewer's own notices. */
export interface NeedsYouTagInput {
  /** The notice id. */
  id: string
  planId: string
  actorId: string | null
  body: string | null
  createdAt: string
}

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
  /** The viewer's unread tags on this Space's projects. */
  tags?: readonly NeedsYouTagInput[]
}

export interface NeedsYouInput {
  spaces: readonly NeedsYouSpaceInput[]
  /** Everyone a to-do may name, by profile id. */
  people?: Readonly<Record<string, NeedsYouPerson>>
  /** The Frequency root Space, whose deals open on the Console Pipeline board. */
  rootSpaceId?: string | null
}

type NeedsYouDecisionKind = 'invite' | 'pencil-ending' | 'pencil-ended' | 'publish' | 'project-overdue' | 'blocked' | 'at-risk'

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
  /** Minutes after midnight it is blocked out on the due day (the Week time grid), or null for all day. */
  startMin: number | null
  /** The estimate in minutes, or null: how long its block on Week runs. */
  estMinutes: number | null
  space: NeedsYouSpace
}

export interface NeedsYouTag {
  kind: 'tag'
  /** The notice id: marking it done archives that notice. */
  id: string
  /** The project's title. */
  title: string
  /** "Maya tagged you: can you call the venue?" */
  sub: string
  /** "Today", "Yesterday", "Nov 28". */
  whenLabel: string
  href: string
  space: NeedsYouSpace
}

type NeedsYouRow = NeedsYouDecision | NeedsYouTodo | NeedsYouTag

interface NeedsYouSection {
  key: NeedsYouSectionKey
  title: string
  rows: NeedsYouRow[]
}

export interface NeedsYouModel {
  /** The three sections in order, empty ones included. */
  sections: NeedsYouSection[]
  /** How many rows sit in each bucket, and in all. */
  counts: Record<NeedsYouBucket, number> & { total: number }
  /** Open to-dos nobody has. Everyone lists them by their day with a Claim button; Mine only counts them. */
  unclaimed: number
  /** One plain line: "3 overdue · 1 due today · 2 tags · 4 to decide". Empty when nothing is waiting. */
  summary: string
  /** The viewer's day key (the first Space's zone), where the Week strip on Today starts. Empty with no Space. */
  today: string
}

const NEEDS_YOU_BUCKETS: readonly NeedsYouBucket[] = ['overdue', 'today', 'tagged', 'waiting', 'unscheduled', 'decide', 'soon']

const NEEDS_YOU_SECTIONS: readonly NeedsYouSectionKey[] = ['now', 'decide', 'later']

const SECTION_TITLE: Record<NeedsYouSectionKey, string> = {
  now: 'Do now',
  decide: 'Decide',
  later: 'Later',
}

/** Which buckets each section holds, in the order their rows print. */
const SECTION_BUCKETS: Record<NeedsYouSectionKey, readonly NeedsYouBucket[]> = {
  now: ['overdue', 'today', 'tagged'],
  decide: ['decide'],
  later: ['soon', 'unscheduled', 'waiting'],
}

/** Where a project row opens: its drawer on the Projects page (Phase 4, 2026-12-01). A loose to-do with
 *  no project opens the calendar. PURE. */
function projectHref(slug: string, planId: string | null | undefined): string {
  return planId ? plansPlaceHref(slug, { plan: planId }) : planHref(slug, null)
}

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

/** Which date bucket a to-do with someone on it falls in. PURE. */
export function dueSection(due: string | null, today: string): 'overdue' | 'today' | 'unscheduled' | 'soon' {
  if (!due) return 'unscheduled'
  if (due < today) return 'overdue'
  if (due === today) return 'today'
  return 'soon'
}

/** A project's status as its owner picked it, or null when unset or unknown. PURE. */
function projectStatus(raw: string | null | undefined): ProjectStatus | null {
  return raw === 'on_track' || raw === 'at_risk' || raw === 'blocked' || raw === 'done' ? raw : null
}

/** The automatic Overdue flag: a due day before today on a project not Done. PURE. */
export function isProjectOverdue(plan: ProjectExtras, today: string): boolean {
  const due = plan.dueOn ? plan.dueOn.slice(0, 10) : null
  return !!due && due < today && projectStatus(plan.status) !== 'done'
}

/** The projects that need their owner: past due (Overdue), or marked Blocked or At risk (Decide). Mine
 *  keeps the viewer's own projects; Everyone keeps every project. PURE. */
export function projectRows(input: NeedsYouSpaceInput, viewerId: string | null, who: NeedsYouWho): NeedsYouDecision[] {
  const out: NeedsYouDecision[] = []
  const { space, today } = input
  for (const p of input.plans) {
    if (p.archivedAt) continue
    if (who === 'mine' && (!viewerId || p.ownerProfileId !== viewerId)) continue
    const extra = p as SpacePlan & ProjectExtras
    const href = projectHref(space.slug, p.id)
    if (isProjectOverdue(extra, today)) {
      out.push({ kind: 'decision', id: `project-overdue-${p.id}`, decision: 'project-overdue', title: p.title, sub: `Project was due ${monthDayLabel(extra.dueOn!.slice(0, 10))}`, action: 'Open', href, late: true, space })
    }
    const status = projectStatus(extra.status)
    if (status === 'blocked' || status === 'at_risk') {
      out.push({
        kind: 'decision',
        id: `project-${status}-${p.id}`,
        decision: status === 'blocked' ? 'blocked' : 'at-risk',
        title: p.title,
        sub: status === 'blocked' ? 'Marked Blocked' : 'Marked At risk',
        action: 'Open',
        href,
        late: status === 'blocked',
        space,
      })
    }
  }
  return out
}

/** "Today", "Yesterday", else "Nov 28", for when a tag arrived. PURE. */
function whenLabel(createdAt: string, today: string): string {
  const day = createdAt.slice(0, 10)
  const n = diffDays(day, today)
  if (n <= 0) return 'Today'
  if (n === 1) return 'Yesterday'
  return monthDayLabel(day)
}

/** The viewer's unread tags on this Space's projects, newest first. A tag on a project this Space does
 *  not hold is left to the Space that does. PURE. */
export function tagRows(input: NeedsYouSpaceInput, people: Readonly<Record<string, NeedsYouPerson>>): NeedsYouTag[] {
  const titles = new Map(input.plans.map((p) => [p.id, p.title]))
  return [...(input.tags ?? [])]
    .filter((t) => titles.has(t.planId))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map((t) => {
      const who = (t.actorId && people[t.actorId]?.name) || 'Someone'
      const said = (t.body ?? '').replace(/\s+/g, ' ').trim()
      return {
        kind: 'tag' as const,
        id: t.id,
        title: titles.get(t.planId)!,
        sub: said ? `${who} tagged you: ${said.length > 120 ? `${said.slice(0, 119)}…` : said}` : `${who} tagged you`,
        whenLabel: whenLabel(t.createdAt, input.today),
        href: projectHref(input.space.slug, t.planId),
        space: input.space,
      }
    })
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
      title: offer.planTitle ?? 'A shared project',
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
        href: projectHref(space.slug, plan.id),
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
        href: projectHref(space.slug, plan.id),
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
        href: projectHref(space.slug, plan.id),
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
      href: projectHref(space.slug, p.id),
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

const DECISION_ORDER: Record<NeedsYouDecisionKind, number> = { blocked: 0, invite: 1, 'pencil-ended': 2, 'at-risk': 3, 'pencil-ending': 4, publish: 5, 'project-overdue': 6 }

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** The one plain line under the title. Empty when nothing waits. PURE. */
export function needsYouSummary(counts: Record<NeedsYouBucket, number>): string {
  const parts: string[] = []
  if (counts.overdue) parts.push(`${counts.overdue} overdue`)
  if (counts.today) parts.push(`${counts.today} due today`)
  if (counts.tagged) parts.push(plural(counts.tagged, 'tag', 'tags'))
  if (counts.decide) parts.push(`${counts.decide} to decide`)
  if (!parts.length && (counts.waiting || counts.unscheduled || counts.soon)) {
    if (counts.unscheduled) parts.push(`${counts.unscheduled} not scheduled yet`)
    if (counts.soon) parts.push(`${counts.soon} coming up`)
    if (counts.waiting) parts.push(`${counts.waiting} waiting on others`)
  }
  return parts.join(' · ')
}

/**
 * THE MODEL. Do now, Decide, Later, over the seven buckets.
 * Mine keeps the viewer's own to-dos and projects; Everyone keeps everyone's. Decisions (a Space's are
 * its team's) show either way, under Decide. A to-do nobody has is counted, and listed by its day under
 * Everyone only. Waiting on others is Mine only: the
 * open to-dos the viewer handed out, or that sit on a project they own, with someone else on them. They
 * close Later, after what is coming up and what has no day yet.
 * Done and snoozed to-dos are left out. A to-do read twice (a shared Plan's to-do seen from both Spaces)
 * is kept once. PURE.
 */
export function buildNeedsYou(input: NeedsYouInput, viewerId: string | null, who: NeedsYouWho = 'mine'): NeedsYouModel {
  const rows = Object.fromEntries(NEEDS_YOU_BUCKETS.map((k) => [k, [] as NeedsYouRow[]])) as Record<NeedsYouBucket, NeedsYouRow[]>
  const seen = new Set<string>()
  const seenTag = new Set<string>()
  const people = input.people ?? {}
  let unclaimed = 0

  for (const s of input.spaces) {
    rows.decide.push(...spaceDecisions(s))
    for (const r of projectRows(s, viewerId, who)) rows[r.decision === 'project-overdue' ? 'overdue' : 'decide'].push(r)
    for (const t of tagRows(s, people)) {
      if (seenTag.has(t.id)) continue
      seenTag.add(t.id)
      rows.tagged.push(t)
    }
    const planTitle = new Map(s.plans.map((p) => [p.id, p.title]))
    const planOwner = new Map(s.plans.map((p) => [p.id, p.ownerProfileId]))
    for (const t of s.tasks) {
      if (t.status !== 'open' || seen.has(t.id)) continue
      // A to-do on a project that is archived (or gone) left with its project. Only a to-do shared in from
      // another Space's project may name a project this Space does not hold.
      if (t.planId && !planTitle.has(t.planId) && !t.sharedFrom) continue
      seen.add(t.id)
      const due = t.dueAt ? t.dueAt.slice(0, 10) : null
      const deal = !t.planId && t.dealId ? t.dealId : null
      const href = deal ? dealHref(deal, s.space, input.rootSpaceId ?? null) : projectHref(s.space.slug, t.planId)
      const parentTitle = t.planId ? (planTitle.get(t.planId) ?? (t.sharedFrom ? 'A shared project' : null)) : deal ? (s.dealTitles?.[deal] ?? 'A deal') : null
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
        startMin: due && t.startMinute != null ? t.startMinute : null,
        estMinutes: t.estMinutes ?? null,
        space: s.space,
      }
      if (!t.assigneeProfileId) unclaimed += 1
      if (who === 'everyone' || todo.mine) rows[dueSection(due, s.today)].push(todo)
      else if (t.assigneeProfileId && viewerId && (t.createdBy === viewerId || (t.planId && planOwner.get(t.planId) === viewerId))) rows.waiting.push(todo)
    }
  }

  const decideOrder = (r: NeedsYouRow): number => (r.kind === 'decision' ? DECISION_ORDER[r.decision] : 10)
  rows.decide.sort((a, b) => decideOrder(a) - decideOrder(b) || a.title.localeCompare(b.title))
  const todoFirst = (a: NeedsYouRow, b: NeedsYouRow) =>
    a.kind === 'todo' && b.kind === 'todo' ? byDue(a, b) : a.kind === 'decision' && b.kind !== 'decision' ? -1 : b.kind === 'decision' && a.kind !== 'decision' ? 1 : a.title.localeCompare(b.title)
  for (const key of ['overdue', 'today', 'waiting', 'unscheduled', 'soon'] as const) rows[key].sort(todoFirst)

  const counts = Object.fromEntries(NEEDS_YOU_BUCKETS.map((k) => [k, rows[k].length])) as Record<NeedsYouBucket, number>
  const total = NEEDS_YOU_BUCKETS.reduce((n, k) => n + counts[k], 0)
  return {
    sections: NEEDS_YOU_SECTIONS.map((key) => ({ key, title: SECTION_TITLE[key], rows: SECTION_BUCKETS[key].flatMap((b) => rows[b]) })),
    counts: { ...counts, total },
    unclaimed,
    summary: needsYouSummary(counts),
    today: input.spaces[0]?.today ?? '',
  }
}
