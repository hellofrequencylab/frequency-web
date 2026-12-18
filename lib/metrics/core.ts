// THE METRIC DEFINITIONS (LIVE-4519, owner 2026-12-18: "condense and minimize the pages into best practice").
//
// One written definition per headline number, so every admin page, Today card and goal that shows it
// counts it the same way. Before this file the same number was computed in three to five places, each
// with its own filters (density 4 times, money 4 times, the member funnel 5 times), and the raw counts
// mixed bots, seeded listings and our own accounts in with people.
//
// THE RULES (docs/ANALYTICS.md "Metric rules"):
//   1. One definition per number. A page never writes its own query for a scoreboard number; it imports
//      the reading from lib/metrics/scoreboard.ts.
//   2. Real people by default. Staff, our own test addresses, system accounts and sign-ups that never
//      confirmed their email (the sign-up bot) are left out. The raw count rides along for "show all".
//   3. Business numbers from their own tables, visitors from GA4.
//   4. Always a comparison: the 7 days before, or the target when the source keeps no history.
//   5. Small numbers stay honest: under 10 on either side there is no percentage, only the counts.
//   6. Pacific time. Headlines compare the last 7 whole days with the 7 before (so a Monday never
//      reads as a collapse); the 12-week line buckets by Monday-start weeks.
//
// PURE and client-safe: no server imports. The readers live in lib/metrics/people.ts and scoreboard.ts.

import { HOME_TZ } from '@/lib/time/home-zone'
import { dayInZone, zonedWallClockToInstant } from '@/lib/time/zone'

export type MetricKey = 'visitors' | 'new_members' | 'rsvps' | 'active_hosts' | 'mrr'
type MetricUnit = 'count' | 'cents'

export interface MetricDef {
  key: MetricKey
  /** The tile label. */
  label: string
  /** One plain sentence: what the number is. */
  sentence: string
  /** Where it is read from. */
  source: string
  /** What is left out by default. */
  leavesOut: string
  unit: MetricUnit
  /** The page behind the number (rule: every number is a door). */
  href: string
}

/** The five scoreboard numbers, in the order the dashboard shows them. */
export const METRICS: readonly MetricDef[] = [
  {
    key: 'visitors',
    label: 'Real visitors',
    sentence: 'Engaged visits to frequencylocal.com: a visit that lasted 10 seconds, saw two pages or did a key action.',
    source: 'GA4 property 539919559, daily engaged sessions on the production host',
    leavesOut: 'Visits with no engagement, which is where crawler and datacenter traffic lands',
    unit: 'count',
    href: '/admin/insights?tab=traffic',
  },
  {
    key: 'new_members',
    label: 'New members',
    sentence: 'Accounts made by real people.',
    source: 'profiles, checked against sign-in records and the team list',
    leavesOut: 'Staff, our own test addresses, system accounts and sign-ups that never confirmed their email',
    unit: 'count',
    href: '/admin/members',
  },
  {
    key: 'rsvps',
    label: 'RSVPs',
    sentence: 'Going RSVPs made by real people and outside guests.',
    source: 'event_rsvps, status going, not waiting for host approval',
    leavesOut: 'RSVPs from staff, test and unconfirmed accounts, and guest RSVPs from our own addresses',
    unit: 'count',
    href: '/admin/hosts',
  },
  {
    key: 'active_hosts',
    label: 'Active hosts',
    sentence: 'Outside hosts with at least one RSVP in 3 of the last 4 weeks, against the year-one target.',
    source: 'Host health (lib/ops/host-health)',
    leavesOut: 'Our own hosts and Spaces, unclaimed listings, and the host\'s own and the team\'s RSVPs',
    unit: 'count',
    href: '/admin/hosts',
  },
  {
    key: 'mrr',
    label: 'Monthly recurring revenue',
    sentence: 'What paying Spaces and members bring in each month, with a prepaid Founding Year spread over 12 months.',
    source: 'Money (lib/ops/money): Stripe subscriptions, Founding Years and agreements',
    leavesOut: 'One-off sales such as tickets and courses, which show on Money',
    unit: 'cents',
    href: '/admin/money',
  },
] as const

const BY_KEY = new Map(METRICS.map((m) => [m.key, m]))
export function metricDef(key: MetricKey): MetricDef {
  return BY_KEY.get(key)!
}

// ── Who counts as a real person ─────────────────────────────────────────────────────────────────

export type PersonClass = 'real' | 'staff' | 'test' | 'system' | 'unconfirmed'

interface PersonFacts {
  isSystem: boolean
  /** profiles.web_role */
  webRole: string | null
  /** True for the two spanning team tiers (team_members owner or admin). */
  superStaff: boolean
  /** True when the sign-in address is one of ours (lib/comms/internal-addresses) or a test domain. */
  testAddress: boolean
  /** False when the sign-in record says the email was never confirmed. Null when unknown. */
  emailConfirmed: boolean | null
}

/** The order matters: a staff test account is staff, a system account is never "unconfirmed". */
export function classifyPerson(p: PersonFacts): PersonClass {
  if (p.isSystem) return 'system'
  if (p.webRole === 'admin' || p.webRole === 'janitor' || p.superStaff) return 'staff'
  if (p.testAddress) return 'test'
  if (p.emailConfirmed === false) return 'unconfirmed'
  return 'real'
}

/** Domains that only ever hold made-up addresses (sandbox seeds, fixtures). */
const TEST_DOMAINS = ['example.com', 'example.org', 'example.net', 'example.test']
export function isTestDomain(email: string | null | undefined): boolean {
  const domain = (email ?? '').trim().toLowerCase().split('@')[1]
  if (!domain) return false
  return domain.endsWith('.test') || domain.endsWith('.invalid') || domain.endsWith('.localhost') || TEST_DOMAINS.includes(domain)
}

// ── Time windows (Pacific) ──────────────────────────────────────────────────────────────────────

export interface Window {
  /** Inclusive start, ISO. */
  from: string
  /** Exclusive end, ISO. */
  to: string
  /** First Pacific day in the window, YYYY-MM-DD. */
  startDay: string
  /** Short label for a chart axis, e.g. "Dec 14". */
  label: string
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** YYYY-MM-DD plus n days (calendar arithmetic, no zone involved). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** The instant a Pacific calendar day starts. */
export function dayStart(day: string, timeZone: string = HOME_TZ): Date {
  const [y, m, d] = day.split('-').map(Number)
  return zonedWallClockToInstant(y, m, d, 0, 0, 0, timeZone)
}

export function dayLabel(day: string): string {
  return `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`
}

function windowOf(startDay: string, days: number, timeZone: string): Window {
  return { from: dayStart(startDay, timeZone).toISOString(), to: dayStart(addDays(startDay, days), timeZone).toISOString(), startDay, label: dayLabel(startDay) }
}

/** The last 7 whole Pacific days (yesterday back) and the 7 before them. */
export function rollingWeeks(now: Date, timeZone: string = HOME_TZ): { current: Window; previous: Window } {
  const today = dayInZone(now, timeZone)
  return { current: windowOf(addDays(today, -7), 7, timeZone), previous: windowOf(addDays(today, -14), 7, timeZone) }
}

/** `count` Monday-start Pacific weeks, oldest first; the last one is the week in progress. */
export function weekBuckets(now: Date, count = 12, timeZone: string = HOME_TZ): Window[] {
  const today = dayInZone(now, timeZone)
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay() // 0 Sunday
  const monday = addDays(today, -((weekday + 6) % 7))
  const out: Window[] = []
  for (let i = count - 1; i >= 0; i--) out.push(windowOf(addDays(monday, -7 * i), 7, timeZone))
  return out
}

/** How many of the instants fall in each window. Unparseable or missing instants are skipped. */
export function countInWindows(instants: ReadonlyArray<string | null | undefined>, windows: readonly Window[]): number[] {
  const bounds = windows.map((w) => [Date.parse(w.from), Date.parse(w.to)] as const)
  const counts = windows.map(() => 0)
  for (const at of instants) {
    const t = at ? Date.parse(at) : NaN
    if (Number.isNaN(t)) continue
    for (let i = 0; i < bounds.length; i++) if (t >= bounds[i][0] && t < bounds[i][1]) { counts[i]++; break }
  }
  return counts
}

/** Sum of per-day values (keyed YYYY-MM-DD) whose day falls in the window. */
export function sumDays(byDay: ReadonlyMap<string, number>, w: Window): number {
  let total = 0
  for (let i = 0; i < 7; i++) total += byDay.get(addDays(w.startDay, i)) ?? 0
  return total
}

// ── Comparisons ─────────────────────────────────────────────────────────────────────────────────

/** Under this, on either side, a change is shown as counts only (rule 5). */
export const HONEST_MIN = 10

export interface Comparison {
  current: number
  /** The 7 days before, or null when the source keeps no history. */
  previous: number | null
  /** The goal, when the number has one. */
  target: number | null
  direction: 'up' | 'down' | 'flat' | null
  /** Whole-number percent change, or null when either side is under HONEST_MIN. */
  percent: number | null
}

export function compare(current: number, previous: number | null, target: number | null = null): Comparison {
  if (previous === null) return { current, previous, target, direction: null, percent: null }
  const direction = current > previous ? 'up' : current < previous ? 'down' : 'flat'
  const percent = current < HONEST_MIN || previous < HONEST_MIN ? null : Math.round(((current - previous) / previous) * 100)
  return { current, previous, target, direction, percent }
}

/** "+4 on the 7 days before", "-12% on the 7 days before", "same as the 7 days before". */
export function changeLine(c: Comparison): string | null {
  if (c.previous === null || c.direction === null) return null
  if (c.direction === 'flat') return 'Same as the 7 days before'
  if (c.percent !== null) return `${c.percent > 0 ? '+' : ''}${c.percent}% on the 7 days before`
  const diff = c.current - c.previous
  return `${diff > 0 ? '+' : ''}${diff} on the 7 days before`
}

// ── The funnel ──────────────────────────────────────────────────────────────────────────────────

interface FunnelStepIn {
  key: string
  label: string
  /** Null when the step's source did not answer. */
  count: number | null
}

export interface FunnelStep extends FunnelStepIn {
  /** Of the step before, the share that reached this one, whole percent. Null when either side is under
   *  HONEST_MIN (rule 5) or unknown, and for the first step. */
  keptPercent: number | null
  /** Width against the first answered step, 0 to 1, for the bar. */
  width: number
}

/** The step-to-step read of a funnel. Counts are shown as they are; the percentage only when honest. */
export function funnelSteps(steps: readonly FunnelStepIn[]): FunnelStep[] {
  const top = steps.find((s) => s.count !== null && s.count > 0)?.count ?? 0
  return steps.map((s, i) => {
    const before = i > 0 ? steps[i - 1].count : null
    const honest = s.count !== null && before !== null && before >= HONEST_MIN && s.count >= 0 && i > 0
    return {
      ...s,
      keptPercent: honest ? Math.round(((s.count as number) / (before as number)) * 100) : null,
      width: top > 0 && s.count !== null ? Math.min(1, s.count / top) : 0,
    }
  })
}
