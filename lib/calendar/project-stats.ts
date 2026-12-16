// A PROJECT'S NUMBERS, for the top of its page (owner 2026-12-16: "Improve the header and show more
// stats"). Counted from the to-dos the page already holds, so the header and the lists never disagree.
// PURE. Days are YYYY-MM-DD in the Space's own zone, the same `today` the page was given.

import { isOpenTask, type CrmTask } from '@/lib/crm/tasks-core'

interface ProjectTodoStats {
  total: number
  done: number
  open: number
  /** Open and due before today. */
  overdue: number
  /** Open and due today or in the six days after. */
  thisWeek: number
  /** Open with no day set. */
  undated: number
  /** The people holding open to-dos, most to-dos first. */
  holders: { id: string; open: number }[]
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function projectTodoStats(todos: readonly Pick<CrmTask, 'status' | 'dueAt' | 'assigneeProfileId'>[], today: string): ProjectTodoStats {
  const weekEnd = addDays(today, 6)
  const held = new Map<string, number>()
  const stats: ProjectTodoStats = { total: todos.length, done: 0, open: 0, overdue: 0, thisWeek: 0, undated: 0, holders: [] }
  for (const t of todos) {
    if (t.status === 'done') {
      stats.done++
      continue
    }
    if (!isOpenTask(t.status)) continue
    stats.open++
    if (t.assigneeProfileId) held.set(t.assigneeProfileId, (held.get(t.assigneeProfileId) ?? 0) + 1)
    const due = t.dueAt ? t.dueAt.slice(0, 10) : null
    if (!due) stats.undated++
    else if (due < today) stats.overdue++
    else if (due <= weekEnd) stats.thisWeek++
  }
  stats.holders = [...held.entries()].map(([id, open]) => ({ id, open })).sort((a, b) => b.open - a.open || a.id.localeCompare(b.id))
  return stats
}

/** "Due in 12 days", "Due today", "3 days late", for the due tile. Null when the project has no due day. */
export function dueDistance(dueOn: string | null | undefined, today: string): string | null {
  if (!dueOn) return null
  const days = Math.round((Date.parse(`${dueOn}T12:00:00.000Z`) - Date.parse(`${today}T12:00:00.000Z`)) / 86_400_000)
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  if (days > 1) return `In ${days} days`
  return days === -1 ? '1 day late' : `${-days} days late`
}
