// PROJECTS ON THE CALENDAR (owner 2026-12-01: projects must "SEAMLESSLY integrate with our calendar";
// SCAN-1414). The pure half of two places a project's days show: the bars on the Space calendar's Month
// and Week, and the Timeline view on the Projects page. PURE: no React, no Supabase, no clock. `today`
// is always passed in, as the Space's own YYYY-MM-DD.
//
// A project shows when it is live (not called off) and has a day. On the calendar that day is its due
// day: a bar runs from its start day to its due day, or sits on the due day alone when there is no
// start. On the Timeline a start day alone is enough to draw a row. Overdue is never stored; it comes
// from isProjectOverdue (lib/calendar/project-status.ts).

import { dayLabel } from './planner/days'
import { bandSegments } from './planner/week-layout'
import { isProjectOverdue, projectDay, projectStatus, PROJECT_STATUS_LABELS, type ProjectStatus } from './project-status'

/** What a project carries for its days. Both SpacePlan and the calendar's own Plan record fit. */
interface DatedProject {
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
  /** True when nobody set these days: they were read off the project's to-dos and dates (LIVE-3892). */
  derived?: boolean
}

// ─── DATES THAT FILL THEMSELVES (LIVE-3892, owner 2026-12-15) ────────────────────────────────
// Almost no project carries a start or a due day, so a bar or a Timeline drawn from those two fields
// alone is empty. A project already knows its days, though: the dates held for it and the days its
// to-dos fall due. Where the owner set neither field, the project's run is read off those, first day
// to last. Three rules keep that honest:
//   · A day the owner set always wins. Deriving never overrides a stored start or due day.
//   · A derived run needs two different days. One day is already on the calendar as its own chip.
//   · A derived run is never Overdue. Overdue means "past the day someone promised"; nobody promised
//     these, so the span reports `dueOn: null` and `derived: true` and the bar draws lighter.

/** The dated things a project owns: `items` are calendar dates, `tasks` are to-dos. */
interface ProjectDays {
  items: readonly { plan?: string | null; date: string; end?: string | null; kind?: string }[]
  tasks: readonly { plan?: string | null; due: string | null }[]
}

/** The first and last day a project's own dates and to-dos touch, or null when they touch fewer than
 *  two different days. Called-off dates do not count. */
export function derivedProjectRun(planId: string, days: ProjectDays): { from: string; to: string } | null {
  let from: string | null = null
  let to: string | null = null
  const see = (raw: string | null | undefined) => {
    const d = projectDay(raw)
    if (!d) return
    if (!from || d < from) from = d
    if (!to || d > to) to = d
  }
  for (const i of days.items) {
    if (i.plan !== planId || i.kind === 'cancelled') continue
    see(i.date)
    see(i.end)
  }
  for (const t of days.tasks) if (t.plan === planId) see(t.due)
  return from && to && from !== to ? { from, to } : null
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
export function projectBarLabel(span: Pick<ProjectSpan, 'title' | 'startOn' | 'dueOn' | 'status' | 'overdue'> & Partial<Pick<ProjectSpan, 'derived' | 'from' | 'to'>>): string {
  const parts = [span.title || 'Untitled project']
  if (span.derived && span.from && span.to) parts.push(`${dayLabel(span.from)} to ${dayLabel(span.to)}, from its dates and to-dos`)
  else if (span.dueOn) parts.push(`due ${dayLabel(span.dueOn)}`)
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
 *  carry the days, so they fall out here. Order is kept. A deal never draws a bar, dated or not
 *  (owner 2026-12-15): its follow-ups already sit on the calendar, and a claim drive that dated thirty
 *  deals for one Saturday stacked thirty bars over that week and pushed the month off the screen. */
export function calendarProjectSpans(
  plans: readonly (DatedProject & { stage?: string | null; targetKind?: string | null })[],
  today: string,
  /** The project's own dates and to-dos. With them, a project nobody dated draws its derived run. */
  days?: ProjectDays,
): ProjectSpan[] {
  const out: ProjectSpan[] = []
  for (const p of plans) {
    if (p.stage === 'cancelled' || p.targetKind === 'client') continue
    const span = projectSpan(p, today, { needDue: true }) ?? (days ? derivedSpan(p, today, days) : null)
    if (span) out.push(span)
  }
  return out
}

/** A project's derived run as a span, or null when it has days of its own, is finished or put off, or is a
 *  deal. A deal's follow-ups already sit on the calendar as their own chips, and a Space can carry hundreds
 *  of deals: a bar for each would bury the month. */
export function derivedSpan(p: DatedProject & { targetKind?: string | null }, today: string, days: ProjectDays): ProjectSpan | null {
  if (projectDay(p.startOn) || projectDay(p.dueOn) || p.targetKind === 'client') return null
  const status = projectStatus(p.status)
  if (status !== 'active') return null
  const run = derivedProjectRun(p.id, days)
  if (!run) return null
  return { id: p.id, title: p.title, from: run.from, to: run.to, startOn: null, dueOn: null, status, overdue: false, done: false, derived: true }
}

/** Every project's run of days for the Timeline, by project id: its own start and due days (a start alone
 *  counts), else the run read off its dates and to-dos. A project with no day at all is left out. */
export function projectRuns(
  plans: readonly (DatedProject & { stage?: string | null; targetKind?: string | null })[],
  today: string,
  days: ProjectDays,
): Record<string, { from: string; to: string; derived?: true }> {
  const out: Record<string, { from: string; to: string; derived?: true }> = {}
  for (const p of plans) {
    const own = projectSpan(p, today)
    if (own) {
      out[p.id] = { from: own.from, to: own.to }
      continue
    }
    const read = derivedSpan(p, today, days)
    if (read) out[p.id] = { from: read.from, to: read.to, derived: true }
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

/** Lanes a month row draws before the rest fold behind a "+N projects" press (owner 2026-12-15): every
 *  lane is a full-width line on every week the projects run through, so five long projects took five lines
 *  off each week of the month. */
export const MONTH_PROJECT_LANES = 2

/** The bars a month row shows, and how many projects wait behind the fold. With the row open, all. */
export function foldProjectLanes<T extends Pick<ProjectBar, 'id' | 'lane'>>(
  bars: readonly T[],
  open: boolean,
  max = MONTH_PROJECT_LANES,
): { shown: T[]; hidden: number; lanes: number } {
  const lanes = laneCount(bars)
  if (open || lanes <= max) return { shown: [...bars], hidden: 0, lanes }
  const shown = bars.filter((b) => b.lane < max)
  const hidden = new Set(bars.filter((b) => b.lane >= max).map((b) => b.id)).size
  return { shown, hidden, lanes: max }
}

/** How many lanes a set of bars needs. */
export function laneCount(bars: readonly Pick<ProjectBar, 'lane'>[]): number {
  return bars.reduce((n, b) => Math.max(n, b.lane + 1), 0)
}
