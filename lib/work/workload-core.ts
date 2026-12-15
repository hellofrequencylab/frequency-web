// TEAM WORKLOAD, the pure half (Phase 5 of the Projects, Calendar and Team plan, owner 2026-12-01).
// Each teammate's open to-dos and the hours they have planned this week, so nobody carries more than
// their week holds without the team seeing it. Read on Today and on Projects.
//
// No second store: the rows are the same to-dos (crm_tasks: Plan to-dos and deal to-dos alike) that
// Today and the calendar read, and the hours are each to-do's own estimate (est_minutes). "This week"
// is the same window Today's "This week" section uses: overdue plus the next seven days, in the
// Space's own zone. A to-do with no estimate counts as a to-do but adds no hours.
//
// Pure: no React, no Supabase, no clock. `today` is a day key (YYYY-MM-DD) in the Space's zone.

import type { CrmTask } from '@/lib/crm/tasks-core'
import { addDays } from '@/lib/calendar/planner/days'
import { isOpenTask } from '@/lib/crm/tasks-core'

/** The hours one person's week holds before the strip warns: a standard working week. */
export const WEEK_CAPACITY_MINUTES = 40 * 60

/** Days in the "this week" window, today included (the same seven Today's week section shows). */
const WEEK_DAYS = 7

export interface WorkloadPerson {
  id: string
  name: string
  avatarUrl: string | null
}

interface WorkloadRow extends WorkloadPerson {
  /** Every open to-do this person has, any date. */
  open: number
  /** Open to-dos due before today. */
  overdue: number
  /** Open to-dos due from today through the next six days. */
  thisWeek: number
  /** Estimated minutes of the overdue and this-week to-dos. */
  plannedMinutes: number
  /** plannedMinutes is past what a week holds. */
  over: boolean
}

export interface WorkloadModel {
  rows: WorkloadRow[]
  /** Open to-dos nobody has yet. */
  unassigned: number
  /** People past what their week holds. */
  overCount: number
  /** People who hold at least one open to-do. The strip waits for two: one person is not a team to balance. */
  holders: number
}

/** "6h", "1h 30m", "45m", "0h". PURE. */
export function hoursLabel(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  const h = Math.floor(m / 60)
  const r = m % 60
  if (h === 0) return r === 0 ? '0h' : `${r}m`
  return r === 0 ? `${h}h` : `${h}h ${r}m`
}

/**
 * Build the workload for a team. Everyone on the team gets a row (an empty week is worth seeing too),
 * plus anyone outside the team who holds an open to-do here (a guest from a shared Space). Rows sort
 * by planned hours, then open to-dos, then name. PURE.
 */
export function buildWorkload(input: {
  tasks: readonly Pick<CrmTask, 'assigneeProfileId' | 'status' | 'dueAt' | 'estMinutes'>[]
  team: readonly WorkloadPerson[]
  /** Names for people outside the team, when known. */
  people?: Readonly<Record<string, WorkloadPerson>>
  today: string
  capacityMinutes?: number
}): WorkloadModel {
  const capacity = input.capacityMinutes ?? WEEK_CAPACITY_MINUTES
  const weekEnd = addDays(input.today, WEEK_DAYS - 1)
  const rows = new Map<string, WorkloadRow>()
  const rowFor = (id: string): WorkloadRow => {
    let row = rows.get(id)
    if (!row) {
      const p = input.people?.[id]
      row = { id, name: p?.name ?? 'Someone', avatarUrl: p?.avatarUrl ?? null, open: 0, overdue: 0, thisWeek: 0, plannedMinutes: 0, over: false }
      rows.set(id, row)
    }
    return row
  }
  for (const p of input.team) rows.set(p.id, { ...p, open: 0, overdue: 0, thisWeek: 0, plannedMinutes: 0, over: false })

  let unassigned = 0
  for (const t of input.tasks) {
    if (!isOpenTask(t.status)) continue
    if (!t.assigneeProfileId) {
      unassigned++
      continue
    }
    const row = rowFor(t.assigneeProfileId)
    row.open++
    const due = t.dueAt ? t.dueAt.slice(0, 10) : null
    if (!due || due > weekEnd) continue
    if (due < input.today) row.overdue++
    else row.thisWeek++
    const est = typeof t.estMinutes === 'number' && Number.isFinite(t.estMinutes) && t.estMinutes > 0 ? t.estMinutes : 0
    row.plannedMinutes += est
  }

  const list = [...rows.values()]
  for (const r of list) r.over = r.plannedMinutes > capacity
  list.sort((a, b) => b.plannedMinutes - a.plannedMinutes || b.open - a.open || a.name.localeCompare(b.name))
  return { rows: list, unassigned, overCount: list.filter((r) => r.over).length, holders: list.filter((r) => r.open > 0).length }
}

/** One plain line for a person: "3 to-dos · 6h this week · 1 overdue". PURE. */
export function workloadLine(row: Pick<WorkloadRow, 'open' | 'plannedMinutes' | 'overdue'>): string {
  const parts = [row.open === 0 ? 'Nothing open' : `${row.open} to-do${row.open === 1 ? '' : 's'}`]
  if (row.plannedMinutes > 0) parts.push(`${hoursLabel(row.plannedMinutes)} this week`)
  if (row.overdue > 0) parts.push(`${row.overdue} overdue`)
  return parts.join(' · ')
}
