import 'server-only'

// THE SCOREBOARD READINGS (LIVE-4519). The five headline numbers, each read ONE way, for the Insights
// dashboard and the Today cards. Definitions and rules: lib/metrics/core.ts. Where a page already owns the
// number (Money for MRR, Host health for active hosts) this file calls that page's own loader, so the
// scoreboard and the page can never disagree.
//
// Every reading is fail-safe: a source that does not answer gives `available: false`, never a zero.
//
// authz-delegated: server-only, service-role; callers are staff-gated admin pages and Today cards. The GA4
// reading re-checks the Insights gate itself (lib/analytics/google-data-read.ts).

import { createAdminClient } from '@/lib/supabase/admin'
import { requestNow } from '@/lib/ops/request-now'
import { loadMoneySummary } from '@/lib/ops/money'
import { loadHostHealthSummary } from '@/lib/ops/host-health'
import { googleReportingDate } from '@/lib/analytics/google-data'
import { getGoogleAnalyticsReading } from '@/lib/analytics/google-data-read'
import { compare, countInWindows, metricDef, rollingWeeks, sumDays, weekBuckets, type Comparison, type MetricDef, type MetricKey, type Window } from './core'
import { isOwnOrTestAddress, loadPeopleClasses } from './people'

const PAGE = 1000
const MAX_PAGES = 20

export interface SeriesPoint {
  label: string
  value: number
}

export interface MetricReading {
  def: MetricDef
  available: boolean
  /** Why it is not available, or a caveat on a number that is. */
  note: string | null
  comparison: Comparison | null
  /** The same number with nothing left out, for "show all". Null when it is the same thing. */
  rawCurrent: number | null
  /** Monday-start Pacific weeks, oldest first (the last is the week in progress). Empty when the source keeps no history. */
  series: SeriesPoint[]
}

export interface Scoreboard {
  asOf: string
  current: Window
  previous: Window
  metrics: Record<MetricKey, MetricReading>
}

const unavailable = (key: MetricKey, note: string): MetricReading => ({ def: metricDef(key), available: false, note, comparison: null, rawCurrent: null, series: [] })

async function pages<T>(read: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await read(page * PAGE, page * PAGE + PAGE - 1)
    if (error) throw new Error(error.message)
    const rows = (Array.isArray(data) ? data : []) as T[]
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  return out
}

function seriesOf(counts: number[], buckets: Window[]): SeriesPoint[] {
  return buckets.map((b, i) => ({ label: b.label, value: counts[i] ?? 0 }))
}

/** New members: accounts made by real people, last 7 days against the 7 before, and 12 weeks. */
export async function readNewMembers(now: Date = requestNow()): Promise<MetricReading> {
  try {
    const { current, previous } = rollingWeeks(now)
    const buckets = weekBuckets(now)
    const since = buckets[0].from < previous.from ? buckets[0].from : previous.from
    const db = createAdminClient()
    const [rows, people] = await Promise.all([
      pages<{ id: string; created_at: string }>((a, b) => db.from('profiles').select('id, created_at').gte('created_at', since).order('created_at', { ascending: true }).range(a, b)),
      loadPeopleClasses(),
    ])
    const real = rows.filter((r) => people.byProfile.get(r.id) === 'real').map((r) => r.created_at)
    const [cur, prev] = countInWindows(real, [current, previous])
    const [rawCur] = countInWindows(rows.map((r) => r.created_at), [current])
    return {
      def: metricDef('new_members'),
      available: true,
      note: people.signInsRead ? null : 'Sign-in records did not load, so test and unconfirmed accounts may be counted.',
      comparison: compare(cur, prev),
      rawCurrent: rawCur,
      series: seriesOf(countInWindows(real, buckets), buckets),
    }
  } catch {
    return unavailable('new_members', 'Accounts could not be read just now.')
  }
}

/** RSVPs: going RSVPs by real people and outside guests, made in the window. */
export async function readRsvps(now: Date = requestNow()): Promise<MetricReading> {
  try {
    const { current, previous } = rollingWeeks(now)
    const buckets = weekBuckets(now)
    const since = buckets[0].from < previous.from ? buckets[0].from : previous.from
    const db = createAdminClient()
    const [rows, people] = await Promise.all([
      pages<{ profile_id: string | null; guest_email: string | null; created_at: string; approval_status: string | null }>((a, b) =>
        db.from('event_rsvps').select('profile_id, guest_email, created_at, approval_status').eq('status', 'going').gte('created_at', since).order('created_at', { ascending: true }).range(a, b)),
      loadPeopleClasses(),
    ])
    const counted = rows.filter((r) => r.approval_status !== 'pending')
    const real = counted
      .filter((r) => (r.profile_id ? people.byProfile.get(r.profile_id) === 'real' : !isOwnOrTestAddress(r.guest_email)))
      .map((r) => r.created_at)
    const [cur, prev] = countInWindows(real, [current, previous])
    const [rawCur] = countInWindows(counted.map((r) => r.created_at), [current])
    return {
      def: metricDef('rsvps'),
      available: true,
      note: null,
      comparison: compare(cur, prev),
      rawCurrent: rawCur,
      series: seriesOf(countInWindows(real, buckets), buckets),
    }
  } catch {
    return unavailable('rsvps', 'RSVPs could not be read just now.')
  }
}

/** Real visitors: GA4 engaged sessions on the production host. GA keeps 30 days in this reader, so the
 *  line covers the weeks it can fill and no more. */
export async function readVisitors(now: Date = requestNow()): Promise<MetricReading> {
  try {
    const reading = await getGoogleAnalyticsReading()
    if (reading.state !== 'available') return unavailable('visitors', reading.message)
    const daily = reading.reports.find((r) => r.id === 'daily_activity')
    if (!daily) return unavailable('visitors', 'GA4 did not return the daily report.')
    const engaged = new Map<string, number>()
    const sessions = new Map<string, number>()
    for (const row of daily.rows) {
      const day = googleReportingDate(row.dimensions.date ?? '')
      if (!day) continue
      engaged.set(day, row.metrics.engagedSessions ?? 0)
      sessions.set(day, row.metrics.sessions ?? 0)
    }
    const { current, previous } = rollingWeeks(now)
    // Only the weeks GA's 30 days reach: a week that starts before the first reported day would read short.
    const first = [...engaged.keys()].sort()[0] ?? current.startDay
    const buckets = weekBuckets(now).filter((b) => b.startDay >= first)
    return {
      def: metricDef('visitors'),
      available: true,
      note: daily.warnings.length ? daily.warnings.join(' ') : null,
      comparison: compare(sumDays(engaged, current), sumDays(engaged, previous)),
      rawCurrent: sumDays(sessions, current),
      series: buckets.map((b) => ({ label: b.label, value: sumDays(engaged, b) })),
    }
  } catch {
    return unavailable('visitors', 'GA4 could not be read just now.')
  }
}

/** Active hosts: Host health's own weekly-host count against the year-one target. */
export async function readActiveHosts(): Promise<MetricReading> {
  const s = await loadHostHealthSummary().catch(() => null)
  if (!s?.available || s.outsideHostsWeekly === null) return unavailable('active_hosts', 'Host health could not be read just now.')
  return {
    def: metricDef('active_hosts'),
    available: true,
    note: null,
    comparison: compare(s.outsideHostsWeekly, null, s.outsideHostsWeeklyTarget),
    rawCurrent: s.outsideHosts,
    series: [],
  }
}

/** Monthly recurring revenue: Money's own number against its target. */
export async function readMrr(now: Date = requestNow()): Promise<MetricReading> {
  const m = await loadMoneySummary(now).catch(() => null)
  if (!m?.available) return unavailable('mrr', 'Money could not be read just now.')
  return {
    def: metricDef('mrr'),
    available: true,
    note: m.partial ? `Some sources did not answer (${m.missing.join(', ')}), so this may be short.` : null,
    comparison: compare(m.mrrCents, null, m.mrrTargetCents),
    rawCurrent: null,
    series: [],
  }
}

/** All five, read in parallel. */
export async function loadScoreboard(now: Date = requestNow()): Promise<Scoreboard> {
  const { current, previous } = rollingWeeks(now)
  const [visitors, newMembers, rsvps, activeHosts, mrr] = await Promise.all([
    readVisitors(now), readNewMembers(now), readRsvps(now), readActiveHosts(), readMrr(now),
  ])
  return { asOf: now.toISOString(), current, previous, metrics: { visitors, new_members: newMembers, rsvps, active_hosts: activeHosts, mrr } }
}
