import 'server-only'

// SITE WATCH FIRST-PARTY READS (OPS-SW-1). Each reader returns its slice of Signals or undefined when the
// read failed, so one broken source never hides the others; the runner records which sources answered.
// Read-only. Member identities never leave here: only counts, template paths and town names.

import type { createAdminClient } from '@/lib/supabase/admin'
import { readCronStamps } from '@/lib/observability/cron-last-success'
import { queueHealth } from '@/lib/queue/outbox'
import { isDatacenterTown, p75, REQUIRED_HEADERS, type Signals } from './rules'

type Db = ReturnType<typeof createAdminClient>
const DAY = 86_400_000
const iso = (ms: number) => new Date(ms).toISOString()

// interaction_events / stripe_webhook_events are read through narrow handles (ADR-246 style): only the
// columns this file names.
type Rows<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

async function pagedVitals(db: Db, sinceMs: number, untilMs: number): Promise<Array<{ path: string | null; props: Record<string, unknown> | null }>> {
  const out: Array<{ path: string | null; props: Record<string, unknown> | null }> = []
  for (let page = 0; page < 10; page++) {
    const { data, error } = await (db.from('interaction_events')
      .select('path, props')
      .eq('kind', 'web_vital')
      .gte('occurred_at', iso(sinceMs))
      .lt('occurred_at', iso(untilMs))
      .range(page * 1000, page * 1000 + 999) as unknown as Rows<{ path: string | null; props: Record<string, unknown> | null }>)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  return out
}

function groupVitals(rows: Array<{ path: string | null; props: Record<string, unknown> | null }>): Map<string, number[]> {
  const by = new Map<string, number[]>()
  for (const r of rows) {
    const metric = r.props?.metric
    const value = Number(r.props?.value)
    if ((metric !== 'LCP' && metric !== 'INP' && metric !== 'CLS') || !Number.isFinite(value) || !r.path) continue
    const key = `${metric}\u0000${r.path}`
    const list = by.get(key) ?? []
    list.push(value)
    by.set(key, list)
  }
  return by
}

export async function readVitals(db: Db, now: number): Promise<Signals['vitals']> {
  const [last, prior] = await Promise.all([pagedVitals(db, now - DAY, now), pagedVitals(db, now - 8 * DAY, now - DAY)])
  const lastBy = groupVitals(last)
  const priorBy = groupVitals(prior)
  const out: NonNullable<Signals['vitals']> = []
  for (const [key, values] of lastBy) {
    const [metric, path] = key.split('\u0000') as ['LCP' | 'INP' | 'CLS', string]
    const before = priorBy.get(key)
    out.push({ path, metric, samples: values.length, p75: p75(values), priorP75: before && before.length >= 20 ? p75(before) : null })
  }
  return out
}

export async function readRageClicks(db: Db, now: number): Promise<Signals['rageClicks']> {
  const { data, error } = await (db.from('interaction_events').select('path').eq('kind', 'rage_click').gte('occurred_at', iso(now - DAY)).limit(2000) as unknown as Rows<{ path: string | null }>)
  if (error) throw new Error(error.message)
  const counts = new Map<string, number>()
  for (const r of data ?? []) if (r.path) counts.set(r.path, (counts.get(r.path) ?? 0) + 1)
  return [...counts].map(([path, count]) => ({ path, count })).sort((a, b) => b.count - a.count).slice(0, 10)
}

async function countEmail(db: Db, types: string[], sinceMs: number): Promise<number> {
  const { count, error } = await db.from('email_events').select('id', { count: 'exact', head: true }).in('event_type', types).gte('created_at', iso(sinceMs))
  if (error || count === null) throw new Error(error?.message ?? 'count failed')
  return count
}

export async function readEmail(db: Db, now: number): Promise<Signals['email']> {
  const since = now - 7 * DAY
  const [sent, bounced, complained, delayed] = await Promise.all([
    countEmail(db, ['sent'], since),
    countEmail(db, ['bounced', 'outreach.bounced'], since),
    countEmail(db, ['complained', 'outreach.complained'], since),
    countEmail(db, ['delivery_delayed'], since),
  ])
  return { sent, bounced, complained, delayed }
}

const FAILED_PAYMENT_TYPES = ['invoice.payment_failed', 'payment_intent.payment_failed', 'charge.failed', 'checkout.session.async_payment_failed']

export async function readPayments(db: Db, now: number): Promise<Signals['payments']> {
  const { data, error } = await (db.from('stripe_webhook_events').select('type').gte('received_at', iso(now - 7 * DAY)).in('type', [...FAILED_PAYMENT_TYPES, 'charge.dispute.created']).limit(1000) as unknown as Rows<{ type: string }>)
  if (error) throw new Error(error.message)
  const rows = data ?? []
  return { failed: rows.filter((r) => FAILED_PAYMENT_TYPES.includes(r.type)).length, disputes: rows.filter((r) => r.type === 'charge.dispute.created').length }
}

export async function readSignups(db: Db, now: number): Promise<Signals['signups']> {
  const count = async (from: number, to: number) => {
    const { count: n, error } = await db.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', iso(from)).lt('created_at', iso(to))
    if (error || n === null) throw new Error(error?.message ?? 'count failed')
    return n
  }
  const [last3d, prior14d] = await Promise.all([count(now - 3 * DAY, now), count(now - 17 * DAY, now - 3 * DAY)])
  return { last3d, prior14d }
}

/** HYG-268: the GA4 key events Ads imports, and what the site's own ledger counts for each (last 7 days). */
export const CONVERSION_PAIRS: ReadonlyArray<{ label: string; ga: string; ledger: string }> = [
  { label: 'sign-ups', ga: 'sign_up', ledger: 'account.created' },
  { label: 'leads', ga: 'generate_lead', ledger: 'lead.captured' },
  { label: 'RSVPs', ga: 'event_rsvp', ledger: 'event.rsvp' },
  { label: 'walkthrough bookings', ga: 'walkthrough_booked', ledger: 'walkthrough.booked' },
  { label: 'event claims', ga: 'event_claimed', ledger: 'event.claimed' },
  { label: 'purchases', ga: 'purchase', ledger: 'commerce.purchase' },
]

export async function readConversions(db: Db, now: number): Promise<Signals['conversions']> {
  const since = iso(now - 7 * DAY)
  const counted = await Promise.all(CONVERSION_PAIRS.map(async (p) => {
    const { count, error } = await db.from('engagement_events').select('id', { count: 'exact', head: true }).eq('event_type', p.ledger).gte('created_at', since)
    if (error || count === null) throw new Error(error?.message ?? 'count failed')
    return { label: p.label, ga: p.ga, last7: count }
  }))
  // A signed-out guest's seat has no ledger row (event.rsvp is one per member); it is an event_rsvps row with no profile.
  const { count: guests, error } = await db.from('event_rsvps').select('id', { count: 'exact', head: true }).is('profile_id', null).eq('status', 'going').gte('created_at', since)
  if (error || guests === null) throw new Error(error?.message ?? 'count failed')
  return counted.map((c) => (c.ga === 'event_rsvp' ? { ...c, last7: c.last7 + guests } : c))
}

export async function readQrDatacenter(db: Db, now: number): Promise<Signals['qrDatacenter']> {
  const { data, error } = await db.from('qr_scans').select('city').gte('scanned_at', iso(now - DAY)).limit(2000)
  if (error) throw new Error(error.message)
  const dc = (data ?? []).map((r) => r.city).filter((c): c is string => isDatacenterTown(c))
  return { scans: dc.length, cities: [...new Set(dc)] }
}

export async function readCrons(): Promise<Signals['crons']> {
  const { measured, stamps } = await readCronStamps()
  if (!measured) throw new Error('cron stamps unreadable')
  return stamps
}

export async function readQueue(): Promise<Signals['queue']> {
  const h = await queueHealth()
  if (!h.measured) throw new Error('queue unreadable')
  return { lagMinutes: h.lagMin }
}

/** Live self-check of the pages a stranger lands on: status, server time, security headers. */
// HYG-268: the funnel doors too, so a door that stops answering is a finding the same morning.
export const PROBE_PATHS = ['/', '/events', '/pricing', '/join', '/post-your-event', '/walkthrough', '/discover/events', '/launch-your-business', '/sitemap.xml', '/robots.txt', '/llms.txt'] as const

export async function runProbes(baseUrl: string, request: typeof fetch = fetch): Promise<Signals['probes']> {
  return Promise.all(PROBE_PATHS.map(async (path) => {
    const url = new URL(path, baseUrl).toString()
    const started = Date.now()
    try {
      const res = await request(url, { headers: { 'user-agent': 'FrequencySiteWatch/1.0 (+https://frequencylocal.com)' }, redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
      await res.arrayBuffer().catch(() => undefined)
      const html = (res.headers.get('content-type') ?? '').includes('text/html')
      const missingHeaders = html ? REQUIRED_HEADERS.filter((h) => !res.headers.get(h)) : []
      return { url: path, status: res.status, ms: Date.now() - started, missingHeaders }
    } catch {
      return { url: path, status: 0, ms: Date.now() - started, missingHeaders: [] }
    }
  }))
}
