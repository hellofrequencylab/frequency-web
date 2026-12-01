// THE WEEK BESIDE TODAY, the pure half (owner 2026-12-01, the simplify audit: "Seven day columns, no
// hours"). Today lists the to-dos; over it on a wide screen sit the coming seven days as seven columns,
// and a to-do dragged from the list onto a day is due that day. It first shipped as an hour grid
// (SCAN-1430), and no to-do was ever given a time of day there, so the hours went. A time set on the
// calendar's own Week is kept when the day changes here. The write is the calendar's own (moveSpaceTodo),
// so the calendar shows the same move. Nothing is copied.
//
// PURE: no IO, no clock, no React. components/work/today-week.tsx draws it.

import { addDays, dayLabel } from '@/lib/calendar/planner/days'
import type { NeedsYouModel, NeedsYouTodo } from './needs-you-core'

interface WeekDay {
  key: string
  /** "Wed" */
  weekday: string
  /** "Dec 3" */
  date: string
  isToday: boolean
}

/** Where a to-do sits once moves are counted: its due day, and the time the calendar gave it (kept). */
export interface WeekPlace {
  due: string | null
  startMin: number | null
}

interface WeekColumn {
  day: WeekDay
  /** The to-dos due that day, in Today's order. */
  rows: NeedsYouTodo[]
}

/** Today and the six days after it. Empty when the model has no day (no Space). PURE. */
export function weekDays(today: string): WeekDay[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return []
  return Array.from({ length: 7 }, (_, i) => {
    const key = addDays(today, i)
    const [weekday, date] = dayLabel(key).split(', ')
    return { key, weekday: weekday ?? key, date: date ?? key, isToday: i === 0 }
  })
}

/** Every to-do on Today once, in the sections' order. PURE. */
function todosOf(model: NeedsYouModel): NeedsYouTodo[] {
  const seen = new Set<string>()
  const out: NeedsYouTodo[] = []
  for (const section of model.sections) {
    for (const row of section.rows) {
      if (row.kind !== 'todo' || seen.has(row.id)) continue
      seen.add(row.id)
      out.push(row)
    }
  }
  return out
}

/**
 * Lay Today's to-dos on the seven days. `moves` holds what a drag just changed and the server has not
 * answered yet, so the column draws the move at once. A done to-do is left off. PURE.
 */
export function placeOnWeek(model: NeedsYouModel, days: readonly WeekDay[], moves: Readonly<Record<string, WeekPlace>> = {}, done: ReadonlySet<string> = new Set()): WeekColumn[] {
  const cols = new Map(days.map((day) => [day.key, { day, rows: [] } as WeekColumn]))
  for (const row of todosOf(model)) {
    if (done.has(row.id)) continue
    const due = (moves[row.id] ?? row).due
    const col = due ? cols.get(due) : undefined
    if (col) col.rows.push(row)
  }
  return [...cols.values()]
}

/** The quick days the Move menu offers, from the Space's own today. PURE. */
export function moveChoices(today: string): { label: string; day: string }[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return []
  return [
    { label: 'Today', day: today },
    { label: 'Tomorrow', day: addDays(today, 1) },
    { label: 'Next week', day: addDays(today, 7) },
  ]
}

/** Whether this viewer may move this to-do from Today: an editor, and not a to-do on another Space's Plan. PURE. */
export function canPlanTodo(row: Pick<NeedsYouTodo, 'sharedFrom'>, canEdit: boolean): boolean {
  return canEdit && !row.sharedFrom
}

/** The line a move says once it is saved: "Moved to Thu, Dec 3." PURE. */
export function planLine(day: string | null): string {
  return day ? `Moved to ${dayLabel(day)}.` : 'Took the day off it.'
}
