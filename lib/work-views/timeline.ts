// THE TIMELINE'S WINDOW (owner 2026-12-15: "timeline views"). The pure half of the Timeline layout: which
// days the window shows at each zoom, where a run of days sits inside it, where the ticks go, and what a
// drag of so many pixels means in days. No React, no Supabase. Any screen that draws work on a line of
// days (Projects today, To-dos next) reads these, so a bar never sits a day off between two screens.

import { addDays, diffDays, monthDayLabel, weekStartOnOrBefore } from '@/lib/calendar/planner/days'

/** How much time the Timeline shows at once. */
const TIMELINE_ZOOMS = ['weeks', 'month', 'quarter'] as const
/** The picker's choices: one week first (what a phone opens on), then the three wider zooms. */
export const TIMELINE_ZOOM_CHOICES = ['week', ...TIMELINE_ZOOMS] as const
export type TimelineZoom = (typeof TIMELINE_ZOOM_CHOICES)[number]
export const TIMELINE_ZOOM_LABELS: Record<TimelineZoom, string> = { week: '1 week', weeks: '2 weeks', month: '6 weeks', quarter: 'Quarter' }

/** Days on screen, and days one Earlier or Later step moves. Whole weeks, so the ticks never slide. */
const ZOOM_DAYS: Record<TimelineZoom, number> = { week: 7, weeks: 14, month: 42, quarter: 91 }
const ZOOM_STEP: Record<TimelineZoom, number> = { week: 7, weeks: 7, month: 21, quarter: 42 }
const ZOOM_TICK: Record<TimelineZoom, number> = { week: 1, weeks: 7, month: 7, quarter: 14 }

export interface TimelineWindow {
  /** First day shown. Always the first day of a week. */
  start: string
  /** Last day shown. */
  end: string
  days: number
}

/** The zoom a screen opens on: one week on a phone (Projects redesign build brief, step 8: "Timeline opens
 *  on a short week"), six weeks anywhere wider. */
export function defaultTimelineZoom(narrow: boolean): TimelineZoom {
  return narrow ? 'week' : 'month'
}

/** The window around a day: it opens on the week before that day, so what just passed stays in view. The
 *  one-week zoom is that day's own week, since a week of last week would show nothing of this one. */
export function timelineWindow(zoom: TimelineZoom, anchor: string): TimelineWindow {
  const days = ZOOM_DAYS[zoom]
  const start = weekStartOnOrBefore(zoom === 'week' ? anchor : addDays(anchor, -7))
  return { start, end: addDays(start, days - 1), days }
}

/** The day the window is anchored on after one Earlier (-1) or Later (1) step. */
export function shiftTimeline(anchor: string, zoom: TimelineZoom, dir: -1 | 1): string {
  return addDays(anchor, dir * ZOOM_STEP[zoom])
}

/** Where a run of days sits in the window, as percentages of its width. Null when none of it shows.
 *  `startsHere` and `endsHere` are false for an end that runs off the window's edge. */
export function timelineBar(run: { from: string; to: string }, win: TimelineWindow): { left: number; width: number; startsHere: boolean; endsHere: boolean } | null {
  const to = run.to >= run.from ? run.to : run.from
  if (to < win.start || run.from > win.end) return null
  const first = Math.max(0, diffDays(win.start, run.from))
  const last = Math.min(win.days - 1, diffDays(win.start, to))
  return { left: (first / win.days) * 100, width: ((last - first + 1) / win.days) * 100, startsHere: run.from >= win.start, endsHere: to <= win.end }
}

/** Where one day's left edge sits, as a percentage, or null when the day is off the window. */
export function timelineDayLeft(day: string, win: TimelineWindow): number | null {
  if (day < win.start || day > win.end) return null
  return (diffDays(win.start, day) / win.days) * 100
}

/** The labelled lines across the window: a week apart, two weeks apart at the widest zoom. */
export function timelineTicks(win: TimelineWindow, zoom: TimelineZoom): { key: string; label: string; left: number }[] {
  const out: { key: string; label: string; left: number }[] = []
  for (let d = 0; d < win.days; d += ZOOM_TICK[zoom]) {
    const key = addDays(win.start, d)
    out.push({ key, label: monthDayLabel(key), left: (d / win.days) * 100 })
  }
  return out
}

/** How many whole days a drag of `dx` pixels along a track `track` pixels wide moves a bar. */
export function dragDays(dx: number, track: number, days: number): number {
  if (!(track > 0) || !Number.isFinite(dx)) return 0
  const moved = Math.round((dx / track) * days)
  return moved === 0 ? 0 : moved
}

/** A project's own days after its bar moved by whole days. A day nobody set stays unset, so a project
 *  with only a due day still has only a due day. */
export function movedDays(days: { startOn: string | null; dueOn: string | null }, delta: number): { startOn: string | null; dueOn: string | null } {
  return { startOn: days.startOn ? addDays(days.startOn, delta) : null, dueOn: days.dueOn ? addDays(days.dueOn, delta) : null }
}
