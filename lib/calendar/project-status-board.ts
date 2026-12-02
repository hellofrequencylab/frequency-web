// THE PROJECTS BOARD BY STATUS (owner ruling 2026-12-01 23:01Z: "Active, Deferred, Done" plus an automatic
// Overdue, and the board columns become these three; ADR-2001, LIVE-2653). PURE: no React, no IO.
//
// The cards still come from the one board model (lib/calendar/planner/board.ts buildBoard), so a card's
// dates, to-dos, team and deal stage read the same as on the calendar. Only the grouping changes: a card
// sits in its project's status column instead of a stage column, and its one pill is Overdue.

import type { buildBoard } from './planner/board'
import { HEALTH_TONES, KINDS } from './planner/kinds'
import { isProjectOverdue, projectStatus, type ProjectStatus } from './project-status'

type StageColumn = ReturnType<typeof buildBoard>[number]
type StageCard = StageColumn['cards'][number]

type StatusCard = StageCard & {
  status: ProjectStatus
  /** An Active project past its due day. The only pill a card shows. */
  overdue: boolean
  dueOn: string | null
}

export type StatusColumn = {
  key: ProjectStatus
  label: string
  hint: string
  dot: string
  cards: StatusCard[]
}

/** The three columns, in order. */
const STATUS_COLUMNS: readonly Omit<StatusColumn, 'cards'>[] = [
  { key: 'active', label: 'Active', hint: 'Being worked on now.', dot: KINDS.planning.dot },
  { key: 'deferred', label: 'Deferred', hint: 'Put off for now. Set it to Active when it is on again.', dot: KINDS.cancelled.dot },
  { key: 'done', label: 'Done', hint: 'Finished.', dot: KINDS.event.dot },
]

type PlanFacts = { id: string; status?: string | null; archivedAt?: string | null; dueOn?: string | null }

/** A project's column is the status its owner picked (owner 2026-12-01 23:01Z), and a put-away
 *  (archived) one reads Deferred. The board stage never overrides a project's own status: a project
 *  whose dates were all called off stays where its owner put it, so setting it Active moves it.
 *  Only a card with no project behind it (a loose deal) takes its column from its stage. */
function boardStatusOf(plan: PlanFacts | undefined, stage: string): ProjectStatus {
  if (!plan) return stage === 'cancelled' ? 'deferred' : 'active'
  const stored = projectStatus(plan.status)
  if (stored === 'done') return 'done'
  if (plan.archivedAt) return 'deferred'
  return stored
}

/** The stage columns' cards regrouped into Active, Deferred and Done. Inside a column, Overdue leads,
 *  then the nearest due day, then the order the board model gave. */
export function statusBoard(columns: readonly StageColumn[], plans: readonly PlanFacts[], todayKey: string): StatusColumn[] {
  const byId = new Map(plans.map((p) => [p.id, p] as const))
  const cards: StatusCard[] = []
  for (const col of columns) {
    for (const card of col.cards) {
      const plan = byId.get(card.id)
      const status = boardStatusOf(plan, card.stage)
      const dueOn = plan?.dueOn ?? null
      const overdue = isProjectOverdue({ dueOn, status }, todayKey)
      cards.push({
        ...card,
        status,
        overdue,
        dueOn,
        health: overdue ? { key: 'overdue', label: 'Overdue', ...HEALTH_TONES.overdue } : card.health,
      })
    }
  }
  const rank = (c: StatusCard) => (c.overdue ? 0 : 1)
  return STATUS_COLUMNS.map((def) => ({
    ...def,
    cards: cards
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.status === def.key)
      .sort((a, b) => rank(a.c) - rank(b.c) || (a.c.dueOn ?? '9999').localeCompare(b.c.dueOn ?? '9999') || a.i - b.i)
      .map(({ c }) => c),
  }))
}
