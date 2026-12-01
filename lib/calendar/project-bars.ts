// PROJECTS ON THE CALENDAR (owner 2026-12-01: projects must "SEAMLESSLY integrate with our calendar";
// SCAN-1414). The pure half of two places a project's days show: the bars on the Space calendar's Month
// and Week, and the Timeline view on the Projects page. PURE: no React, no Supabase, no clock. `today`
// is always passed in, as the Space's own YYYY-MM-DD.
//
// A project shows when it is live (not called off) and has a day. On the calendar that day is its due
// day: a bar runs from its start day to its due day, or sits on the due day alone when there is no
// start. On the Timeline a start day alone is enough to draw a row. Overdue is never stored; it comes
// from isProjectOverdue (lib/calendar/project-status.ts).

import { addDays, dayLabel, diffDays, weekStartOnOrBefore } from './planner/days'
import { bandSegments } from './planner/week-layout'
import { isProjectOverdue, projectDay, projectStatus, PROJECT_STATUS_LABELS, type ProjectStatus } from './project-status'

/** What a project carries for its days. Both SpacePlan and the calendar's own Plan record fit. */
export interface DatedProject {
  id: string
  title: string
  startOn?: string | null
  dueOn?: string | null
  status?: string | null
}

/** A project's run of days, read once: where it starts and ends, and how it reads. */
export interface ProjectSpan {
  id: string
  title: string
  /** First day drawn: the start day, or the due day when there is no start (or the start is after it). */
  from: string
  /** Last day drawn: the due day, or the start day for a project with a start and no due day. */
  to: string
  startOn: string | null
  dueOn: string | null
  status: ProjectStatus
  overdue: boolean
  done: boolean
}

/** The span a project draws, or null when it has no day to draw on. `needDue` (the calendar) keeps
 *  only projects with a due day; the Timeline also draws a project that has a start day alone. */
export function projectSpan(p: DatedProject, today: string, opts: { needDue?: boolean } = {}): ProjectSpan | null {
  const startOn = projectDay(p.startOn)
  const dueOn = projectDay(p.dueOn)
  if (!dueOn && (opts.needDue || !startOn)) return null
  const status = projectStatus(p.status)
  // A start after the due day is a typo the drawer guards against; it draws on the due day alone.
  const from = startOn && (!dueOn || startOn <= dueOn) ? startOn : (dueOn as string)
  const to = dueOn ?? (startOn as string)
  return {
    id: p.id,
    title: p.title,
    from,
    to,
    startOn,
    dueOn,
    status,
    overdue: isProjectOverdue({ dueOn, status }, today),
    done: status === 'done',
  }
}

/** What a screen reader hears for a project's bar: "Spring retreat, due Wed, Dec 3, Overdue". */
export function projectBarLabel(span: Pick<ProjectSpan, 'title' | 'startOn' | 'dueOn' | 'status' | 'overdue'>): string {
  const parts = [span.title || 'Untitled project']
  if (span.dueOn) parts.push(`due ${dayLabel(span.dueOn)}`)
  else if (span.startOn) parts.push(`starts ${dayLabel(span.startOn)}`)
  if (span.overdue) parts.push('Overdue')
  else parts.push(PROJECT_STATUS_LABELS[span.status])
  return parts.join(', ')
}

/** One project's piece inside a window of day columns, stacked in lanes. */
export interface ProjectBar extends ProjectSpan {
  /** First and last column covered, zero-based from the window's first day. */
  startCol: number
  endCol: number
  /** True when the project truly starts / ends inside the window (its rounded ends). */
  startsHere: boolean
  endsHere: boolean
  /** Stack row, zero-based. */
  lane: number
}

/** The calendar's projects: live, with a due day. Called-off Plans and Plans of other Spaces never
 *  carry the days, so they fall out here. Order is kept. */
export function calendarProjectSpans(
  plans: readonly (DatedProject & { stage?: string | null })[],
  today: string,
): ProjectSpan[] {
  const out: ProjectSpan[] = []
  for (const p of plans) {
    if (p.stage === 'cancelled') continue
    const span = projectSpan(p, today, { needDue: true })
    if (span) out.push(span)
  }
  return out
}

/** The bars a window of `days` consecutive columns from `windowStart` draws, in lanes so two projects
 *  on the same days never sit on top of each other. The same stacking the all-day row uses
 *  (lib/calendar/planner/week-layout.ts `bandSegments`). */
export function projectBarsIn(spans: readonly ProjectSpan[], windowStart: string, days: number): ProjectBar[] {
  if (days <= 0) return []
  const byId = new Map(spans.map((s) => [s.id, s]))
  const segs = bandSegments(
    spans.map((s) => ({ id: s.id, date: s.from, end: s.to, startMin: null })),
    windowStart,
    days,
  )
  return segs.flatMap((seg) => {
    const span = byId.get(seg.id)
    return span ? [{ ...span, startCol: seg.startCol, endCol: seg.endCol, startsHere: seg.startsHere, endsHere: seg.endsHere, lane: seg.row }] : []
  })
}

/** The bars for one row of a month grid: only the days that belong to the month draw (a week that
 *  crosses into the next month shows there too, so drawing both would say it twice). `week` is the
 *  row's seven day keys; columns stay counted from the row's first day. */
export function projectBarsInWeekRow(spans: readonly ProjectSpan[], week: readonly string[], ym: string): ProjectBar[] {
  const first = week.findIndex((d) => d.slice(0, 7) === ym)
  if (first < 0) return []
  let last = first
  while (last + 1 < week.length && week[last + 1].slice(0, 7) === ym) last += 1
  return projectBarsIn(spans, week[first], last - first + 1).map((b) => ({ ...b, startCol: b.startCol + first, endCol: b.endCol + first }))
}

/** How many lanes a set of bars needs. */
export function laneCount(bars: readonly Pick<ProjectBar, 'lane'>[]): number {
  return bars.reduce((n, b) => Math.max(n, b.lane + 1), 0)
}

// THE TIMELINE (the Projects page's fourth view). A range of whole weeks from this week, one row per
// project with a day, ordered by start then due.

/** This week and the twelve after it. */
export const TIMELINE_WEEKS = 13

export interface TimelineRange {
  /** First day of this week (lib/calendar/week-start.ts decides which weekday). */
  start: string
  /** Last day drawn. */
  end: string
  /** Days drawn, `weeks * 7`. */
  days: number
  /** The first day of each week, for the header. */
  weekStarts: string[]
  /** Today's column, zero-based. */
  todayCol: number
}

export function timelineRange(today: string, weeks: number = TIMELINE_WEEKS): TimelineRange {
  const n = Math.max(1, Math.floor(weeks))
  const start = weekStartOnOrBefore(today)
  return {
    start,
    end: addDays(start, n * 7 - 1),
    days: n * 7,
    weekStarts: Array.from({ length: n }, (_, i) => addDays(start, i * 7)),
    todayCol: diffDays(start, today),
  }
}

export interface TimelineRow extends ProjectSpan {
  startCol: number
  endCol: number
  /** False when the project began before the range (its left end is cut). */
  startsHere: boolean
  /** False when it runs past the range (its right end is cut). */
  endsHere: boolean
  /** Set when the whole project lies outside the range: an overdue one held at the left edge, or one
   *  that starts after the range held at the right edge. */
  pinned: 'before' | 'after' | null
}

/** The Timeline's rows and the projects with no days yet. A project wholly before the range shows only
 *  when it is still open (it is overdue, or it started and has no due day yet): it is pinned to the left
 *  edge so late work is never off screen. A Done project that ended before the range has nothing left
 *  to plan and stays off the Timeline (the Board and List still show it). */
export function projectTimeline<P extends DatedProject>(
  projects: readonly P[],
  today: string,
  range: TimelineRange = timelineRange(today),
): { rows: (TimelineRow & { project: P })[]; undated: P[] } {
  const rows: (TimelineRow & { project: P })[] = []
  const undated: P[] = []
  const lastCol = range.days - 1
  for (const p of projects) {
    const span = projectSpan(p, today)
    if (!span) {
      undated.push(p)
      continue
    }
    if (span.to < range.start) {
      if (span.done) continue
      rows.push({ ...span, project: p, startCol: 0, endCol: 0, startsHere: false, endsHere: true, pinned: 'before' })
      continue
    }
    if (span.from > range.end) {
      rows.push({ ...span, project: p, startCol: lastCol, endCol: lastCol, startsHere: true, endsHere: false, pinned: 'after' })
      continue
    }
    rows.push({
      ...span,
      project: p,
      startCol: Math.max(0, diffDays(range.start, span.from)),
      endCol: Math.min(lastCol, diffDays(range.start, span.to)),
      startsHere: span.from >= range.start,
      endsHere: span.to <= range.end,
      pinned: null,
    })
  }
  const key = (r: TimelineRow) => r.startOn ?? r.dueOn ?? ''
  rows.sort((a, b) => key(a).localeCompare(key(b)) || (a.dueOn ?? '￿').localeCompare(b.dueOn ?? '￿') || a.title.localeCompare(b.title))
  return { rows, undated }
}
