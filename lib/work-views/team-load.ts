// TEAM LOAD, the pure half (Projects redesign build brief, step 7: "Team load is the To-dos Board by
// owner: due in 7 days, hours, flag over 40"). One column per person, holding the open to-dos that are
// late or due in the next seven days, with the count and the planned hours on top and a flag when the
// hours pass what a week holds. The counting is the one workload model (lib/work/workload-core.ts), so
// this board and "Team this week" on Today never disagree. No React, no Supabase.

import { isOpenTask } from '@/lib/crm/tasks-core'
import { buildWorkload, hoursLabel, WEEK_CAPACITY_MINUTES, type WorkloadPerson } from '@/lib/work/workload-core'
import type { TodoRow } from './todo-view'

/** The address word that opens the board: `?view=load`. */
export const TEAM_LOAD_VIEW = 'load'

type LoadTodo = TodoRow & { estMinutes?: number | null }

interface TeamLoadColumn<T> {
  /** A person's id, or `nobody` for the to-dos no one has yet. */
  key: string
  name: string
  avatarUrl: string | null
  /** Late or due in the next seven days, soonest first. */
  rows: T[]
  /** Open to-dos dated further out, or with no day. */
  later: number
  overdue: number
  plannedMinutes: number
  over: boolean
  /** "4 due in 7 days · 6h", in words. */
  line: string
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The board's columns: everyone on the team, heaviest week first, then the to-dos nobody has. */
export function teamLoadColumns<T extends LoadTodo>(todos: readonly T[], team: readonly WorkloadPerson[], today: string): TeamLoadColumn<T>[] {
  const weekEnd = addDays(today, 6)
  const open = todos.filter((t) => isOpenTask(t.status))
  const model = buildWorkload({
    tasks: open.map((t) => ({ assigneeProfileId: t.assigneeId, status: t.status, dueAt: t.dueDay ? `${t.dueDay}T12:00:00.000Z` : null, estMinutes: t.estMinutes ?? null })),
    team,
    today,
  })
  const soon = (t: T) => t.dueDay !== null && t.dueDay <= weekEnd
  const byDay = (a: T, b: T) => (a.dueDay ?? '').localeCompare(b.dueDay ?? '') || a.title.localeCompare(b.title)
  const line = (due: number, minutes: number) => `${due} due in 7 days${minutes > 0 ? ` · ${hoursLabel(minutes)}` : ''}`

  const columns: TeamLoadColumn<T>[] = model.rows.map((r) => {
    const theirs = open.filter((t) => t.assigneeId === r.id)
    const rows = theirs.filter(soon).sort(byDay)
    return { key: r.id, name: r.name, avatarUrl: r.avatarUrl, rows, later: theirs.length - rows.length, overdue: r.overdue, plannedMinutes: r.plannedMinutes, over: r.over, line: line(rows.length, r.plannedMinutes) }
  })
  const loose = open.filter((t) => !t.assigneeId)
  if (loose.length > 0) {
    const rows = loose.filter(soon).sort(byDay)
    columns.push({ key: 'nobody', name: 'Nobody yet', avatarUrl: null, rows, later: loose.length - rows.length, overdue: rows.filter((t) => t.dueDay! < today).length, plannedMinutes: 0, over: false, line: line(rows.length, 0) })
  }
  return columns
}

/** "40h": what a week holds, for the flag. */
export const TEAM_LOAD_CAPACITY_LABEL = hoursLabel(WEEK_CAPACITY_MINUTES)
