import { formatNumber } from './envelope'

// SMART ELEMENTS (ADR-1739 v2, the Frequency pack's data-bound pieces). A smart element stores its BINDING (which
// of the Space's own numbers it reads) plus the owner's words, never the rendered result: the numbers are read
// from the Space at render time, so they are always real (the package rule "real counts only, people who showed
// up"). Every figure here is computed in code from data the website already loads (SpaceContentData: upcoming
// events and active Circles); nothing names a person, so a public page shows counts only.
// PURE: no React, no I/O. `now` is passed in so the same input always draws the same figure.

export const SMART_BINDINGS = ['weeks', 'months', 'circles'] as const
export type SmartBinding = (typeof SMART_BINDINGS)[number]

/** The six smart kinds, the data each reads, and its label in the Add panel. */
export const SMART_KINDS = {
  streakArc: { binding: 'weeks', label: 'Weeks in a row (arc)', line: 'How many weeks in a row something is on' },
  streakThread: { binding: 'weeks', label: 'Weeks in a row (thread)', line: 'The next eight weeks as a row' },
  layeredBars: { binding: 'months', label: 'Seats by month', line: 'Seats taken and still open, month by month' },
  podium: { binding: 'circles', label: 'Circles podium', line: 'Your three biggest Circles' },
  orbit: { binding: 'circles', label: 'Circles orbit', line: 'Everyone in your Circles, around one number' },
  weave: { binding: 'circles', label: 'Circles weave', line: 'Your Circles side by side, sized by people' },
} as const satisfies Record<string, { binding: SmartBinding; label: string; line: string }>
export type SmartKind = keyof typeof SMART_KINDS
export const SMART_KIND_IDS = Object.keys(SMART_KINDS) as SmartKind[]

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** The block type for a smart kind: `SmartStreakArc` ... `SmartWeave`. */
export const smartType = (kind: SmartKind): string => `Smart${cap(kind)}`
export const smartKindOfType = (type: string): SmartKind | null => SMART_KIND_IDS.find((k) => smartType(k) === type) ?? null

type EventLike = { startsAt: string; going?: number; capacity?: number | null }
type CircleLike = { name: string; memberCount: number }

export interface Week { label: string; on: boolean; count: number }
export interface Month { label: string; going: number; open: number }

const DAY = 86_400_000
/** Monday 00:00 UTC of the week holding `now`. */
function weekStart(now: Date): number {
  const d = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  return d - ((new Date(d).getUTCDay() + 6) % 7) * DAY
}
const shortDate = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** The next `n` weeks from this one, each marked on when a gathering starts in it. */
export function weeksAhead(events: readonly EventLike[], now: Date, n = 8): Week[] {
  const start = weekStart(now)
  return Array.from({ length: n }, (_, i) => {
    const from = start + i * 7 * DAY
    const count = events.filter((e) => { const t = Date.parse(e.startsAt); return t >= from && t < from + 7 * DAY }).length
    return { label: i === 0 ? 'This week' : shortDate(from), on: count > 0, count }
  })
}

/** Weeks in a row with something on, counting from this week. */
export const weeksInARow = (weeks: readonly Week[]): number => { const gap = weeks.findIndex((w) => !w.on); return gap < 0 ? weeks.length : gap }

/** Seats taken and still open per month, for the next `n` months from this one. Events with no cap count as taken only. */
export function monthsAhead(events: readonly EventLike[], now: Date, n = 6): Month[] {
  return Array.from({ length: n }, (_, i) => {
    const y = now.getUTCFullYear(), m = now.getUTCMonth() + i
    const from = Date.UTC(y, m, 1), to = Date.UTC(y, m + 1, 1)
    const inMonth = events.filter((e) => { const t = Date.parse(e.startsAt); return t >= from && t < to })
    const going = inMonth.reduce((s, e) => s + Math.max(0, e.going ?? 0), 0)
    const open = inMonth.reduce((s, e) => s + (typeof e.capacity === 'number' ? Math.max(0, e.capacity - (e.going ?? 0)) : 0), 0)
    return { label: new Date(from).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), going, open }
  })
}

/** Circles with people in them, biggest first. */
export const circlesBySize = (circles: readonly CircleLike[]): CircleLike[] => circles.filter((c) => c.memberCount > 0).sort((a, b) => b.memberCount - a.memberCount)

/** The data one smart element draws, read from the Space. `empty` means nothing real to show yet. */
export type SmartData =
  | { binding: 'weeks'; weeks: Week[]; inARow: number; empty: boolean }
  | { binding: 'months'; months: Month[]; empty: boolean }
  | { binding: 'circles'; circles: CircleLike[]; total: number; empty: boolean }

export function smartData(kind: SmartKind, space: { events?: readonly EventLike[]; community?: readonly CircleLike[] }, now: Date): SmartData {
  const binding = SMART_KINDS[kind].binding
  if (binding === 'weeks') {
    const weeks = weeksAhead(space.events ?? [], now)
    return { binding, weeks, inARow: weeksInARow(weeks), empty: !weeks.some((w) => w.on) }
  }
  if (binding === 'months') {
    const months = monthsAhead(space.events ?? [], now)
    return { binding, months, empty: !months.some((m) => m.going + m.open > 0) }
  }
  const circles = circlesBySize(space.community ?? [])
  return { binding, circles, total: circles.reduce((s, c) => s + c.memberCount, 0), empty: circles.length === 0 }
}

/** The "See the data" rows: every number the figure draws, as text. */
export function smartRows(data: SmartData): [string, string][] {
  if (data.binding === 'weeks') return data.weeks.map((w) => [w.label, w.count ? `${w.count} on` : 'nothing yet'])
  if (data.binding === 'months') return data.months.map((m) => [m.label, `${formatNumber(m.going)} going, ${formatNumber(m.open)} open`])
  return data.circles.map((c) => [c.name, `${formatNumber(c.memberCount)} ${c.memberCount === 1 ? 'person' : 'people'}`])
}

/** The figure's text version, read by screen readers in place of the drawing. */
export function smartDescribe(kind: SmartKind, data: SmartData, title: string): string {
  const head = title ? `${title}. ` : ''
  if (data.binding === 'weeks') return `${head}${data.inARow} ${data.inARow === 1 ? 'week' : 'weeks'} in a row with something on, from this week.`
  if (data.binding === 'months') return `${head}${data.months.map((m) => `${m.label}: ${m.going} going, ${m.open} open`).join('. ')}.`
  if (kind === 'orbit') return `${head}${formatNumber(data.total)} people across ${data.circles.length} ${data.circles.length === 1 ? 'Circle' : 'Circles'}.`
  return `${head}${data.circles.slice(0, kind === 'podium' ? 3 : 6).map((c) => `${c.name}: ${c.memberCount}`).join('. ')}.`
}
