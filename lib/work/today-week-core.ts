// THE WEEK BESIDE TODAY, the pure half (Phase 4 of the unified Projects, Calendar and Team plan: "Drag
// from Today onto a time on Week"). Today lists the to-dos; beside it sits the coming seven days as a time
// grid, and a to-do dragged from the list onto an hour gets that day as its due day and that time as its
// start. The write is the calendar's own (moveSpaceTodo, the one behind its Week drag), so a to-do planned
// here shows on the calendar's Week in the same place, and the other way round. Nothing is copied.
//
// PURE: no IO, no clock, no React. components/work/today-week.tsx draws it.

import { addDays, clockLabel, dayLabel } from '@/lib/calendar/planner/days'
import type { NeedsYouModel, NeedsYouTodo } from './needs-you-core'

/** The hours the grid shows: 7 AM to 9 PM. A to-do planned earlier or later sits in the first or last row. */
export const WEEK_FIRST_HOUR = 7
export const WEEK_LAST_HOUR = 20

/** A to-do with no estimate holds half an hour, as on the calendar (lib/calendar/planner/inbox-drop.ts). */
const DEFAULT_BLOCK_MINUTES = 30

interface WeekDay {
  key: string
  /** "Wed" */
  weekday: string
  /** "Dec 3" */
  date: string
  isToday: boolean
}

/** Where a to-do sits on the grid once moves are counted. */
export interface WeekPlace {
  due: string | null
  startMin: number | null
}

interface WeekColumn {
  day: WeekDay
  /** Due that day with no time: the strip under the day's name. */
  allDay: NeedsYouTodo[]
  /** Due that day at a time, earliest first, each with the hour row it sits in. */
  timed: { row: NeedsYouTodo; startMin: number; hour: number; lengthMin: number }[]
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

/** The hour row a start minute sits in, held inside the grid. PURE. */
function hourRow(startMin: number): number {
  return Math.max(WEEK_FIRST_HOUR, Math.min(WEEK_LAST_HOUR, Math.floor(startMin / 60)))
}

/**
 * Lay Today's to-dos on the seven days. `moves` holds what a drag just changed and the server has not
 * answered yet, so the grid draws the move at once. A done to-do is left off. PURE.
 */
export function placeOnWeek(model: NeedsYouModel, days: readonly WeekDay[], moves: Readonly<Record<string, WeekPlace>> = {}, done: ReadonlySet<string> = new Set()): WeekColumn[] {
  const cols = new Map(days.map((day) => [day.key, { day, allDay: [], timed: [] } as WeekColumn]))
  for (const row of todosOf(model)) {
    if (done.has(row.id)) continue
    const place = moves[row.id] ?? { due: row.due, startMin: row.startMin }
    const col = place.due ? cols.get(place.due) : undefined
    if (!col) continue
    if (place.startMin == null) col.allDay.push(row)
    else col.timed.push({ row, startMin: place.startMin, hour: hourRow(place.startMin), lengthMin: row.estMinutes && row.estMinutes > 0 ? row.estMinutes : DEFAULT_BLOCK_MINUTES })
  }
  for (const col of cols.values()) col.timed.sort((a, b) => a.startMin - b.startMin || a.row.title.localeCompare(b.row.title))
  return [...cols.values()]
}

/** The minute a drop on an hour row means: the top half is on the hour, the bottom half is half past. PURE. */
export function slotMinute(hour: number, fraction: number): number {
  return hour * 60 + (fraction >= 0.5 ? 30 : 0)
}

/** Whether this viewer may move this to-do from Today: an editor, and not a to-do on another Space's Plan. PURE. */
export function canPlanTodo(row: Pick<NeedsYouTodo, 'sharedFrom'>, canEdit: boolean): boolean {
  return canEdit && !row.sharedFrom
}

/** The line a move says once it is saved: "Planned for Thu, Dec 3 at 10 AM." PURE. */
export function planLine(day: string | null, startMin: number | null): string {
  if (!day) return 'Took it off the calendar.'
  return startMin == null ? `Planned for ${dayLabel(day)}.` : `Planned for ${dayLabel(day)} at ${clockLabel(startMin)}.`
}

/** "10 AM" for an hour row's label. PURE. */
export function hourLabel(hour: number): string {
  return clockLabel(hour * 60)
}
