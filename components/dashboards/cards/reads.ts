import 'server-only'

// THE DASHBOARD CARDS' OWN READS (LIVE-3730). Only what no existing loader answers; a card that has a loader
// calls it directly. Counts, titles and names for staff on console Today, nothing else. Never events.location.
//
// authz-delegated: every caller is a card on /admin/today, rendered only after the card's `need` gate in
// lib/dashboards/cards.ts passed (role-dashboard.tsx visibleCards). Nothing here takes an id from a person.

import { createAdminClient } from '@/lib/supabase/admin'
import { HOUSE_SPACE_SLUG } from '@/lib/courses/tracks'
import { hostingSpaceId } from '@/lib/events/belonging'
import { CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'
import { SERIES_COLUMNS, SERIES_WIDE_READ, countSeries } from '@/lib/events/series'
import { readEmail, readPayments } from '@/lib/site-watch/collect'
import { HOME_TZ } from '@/lib/time/home-zone'
import { dayInZone, zonedWallClockToInstant } from '@/lib/time/zone'

const DAY = 86_400_000
const iso = (ms: number) => new Date(ms).toISOString()
const db = () => createAdminClient()

function chunks<T>(list: T[], size = 150): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/** Seats taken per event (each going RSVP and its plus-ones), for the given events. */
async function goingByEvent(eventIds: string[]): Promise<Map<string, number>> {
  const by = new Map<string, number>()
  for (const ids of chunks(eventIds)) {
    const { data, error } = await db().from('event_rsvps').select('event_id, plus_ones').in('event_id', ids).eq('status', 'going').limit(5000)
    if (error) throw new Error(error.message)
    for (const r of data ?? []) by.set(r.event_id, (by.get(r.event_id) ?? 0) + 1 + (r.plus_ones ?? 0))
  }
  return by
}

interface AheadEvent {
  id: string
  title: string
  starts_at: string | null
  time_zone: string
  host_id: string | null
  host_space_id: string | null
  space_id: string | null
  is_cancelled: boolean | null
  recurrence_type: string | null
  recurrence_until: string | null
  parent_event_id: string | null
}

/** Published events that start in the next `days` days, soonest first, cancelled and removed ones left out. */
async function eventsAhead(days: number): Promise<AheadEvent[]> {
  const now = Date.now()
  const { data, error } = await db()
    .from('events')
    .select(`id, title, starts_at, time_zone, host_id, host_space_id, space_id, is_cancelled, ${SERIES_COLUMNS}`)
    .eq('status', 'published')
    .is('removed_at', null)
    .gte('starts_at', iso(now))
    .lte('starts_at', iso(now + days * DAY))
    .order('starts_at', { ascending: true })
    .limit(SERIES_WIDE_READ)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as AheadEvent[]).filter((e) => !e.is_cancelled)
}

/** The next seven days: gatherings (a repeating event counts once), seats taken, and the next few events. */
export async function readWeekEvents() {
  const events = await eventsAhead(7)
  const going = await goingByEvent(events.map((e) => e.id))
  return {
    gatherings: countSeries(events),
    rsvps: [...going.values()].reduce((a, b) => a + b, 0),
    next: events.slice(0, 5).map((e) => ({ id: e.id, title: e.title, startsAt: e.starts_at, timeZone: e.time_zone, going: going.get(e.id) ?? 0 })),
  }
}

/** Accounts made in the last seven days and in the seven before. System accounts are left out. */
export async function readSignupWeeks(): Promise<{ last7: number; prior7: number }> {
  const now = Date.now()
  const count = async (from: number, to: number) => {
    const { count: n, error } = await db().from('profiles').select('id', { count: 'exact', head: true }).eq('is_system', false).gte('created_at', iso(from)).lt('created_at', iso(to))
    if (error || n === null) throw new Error(error?.message ?? 'count failed')
    return n
  }
  const [last7, prior7] = await Promise.all([count(now - 7 * DAY, now), count(now - 14 * DAY, now - 7 * DAY)])
  return { last7, prior7 }
}

/** Failed payments and disputes in the last seven days (Site Watch's own read). */
export async function readPaymentTrouble() {
  return (await readPayments(db(), Date.now())) ?? { failed: 0, disputes: 0 }
}

/** Sent, bounced and complained in the last seven days (Site Watch's own read). */
export async function readEmailWeek() {
  return (await readEmail(db(), Date.now())) ?? { sent: 0, bounced: 0, complained: 0, delayed: 0 }
}

/** Member reports waiting for a moderator: the count and when the oldest came in. */
export async function readPendingReports(): Promise<{ count: number; oldestAt: string | null }> {
  const { data, count, error } = await db().from('reports').select('created_at', { count: 'exact' }).eq('status', 'pending').order('created_at', { ascending: true }).limit(1)
  if (error) throw new Error(error.message)
  return { count: count ?? 0, oldestAt: data?.[0]?.created_at ?? null }
}

/** The Frequency house: the root Space, its owner, and every Space that is Frequency's own or its owner's. */
async function houseSpaces(): Promise<{ rootId: string | null; ownerId: string | null; ids: Set<string> }> {
  const { data: root } = await db().from('spaces').select('id, owner_profile_id').eq('type', 'root').eq('status', 'active').maybeSingle()
  const ownerId = root?.owner_profile_id ?? null
  let q = db().from('spaces').select('id')
  q = ownerId ? q.or(`slug.in.(${HOUSE_SPACE_SLUG},${CREATOR_CALL_SPACE_SLUG}),owner_profile_id.eq.${ownerId}`) : q.in('slug', [HOUSE_SPACE_SLUG, CREATOR_CALL_SPACE_SLUG])
  const { data } = await q.limit(500)
  const ids = new Set((data ?? []).map((s) => s.id))
  if (root?.id) ids.add(root.id)
  return { rootId: root?.id ?? null, ownerId, ids }
}

/**
 * OUTSIDE HOSTS WITH RSVPS THIS WEEK (the COO outcome "20 outside hosts with weekly RSVPs").
 *
 * The rule, decided here from the data model:
 *   - a host is the Space that hosts the event (events.host_space_id, else space_id, the root Space left out:
 *     lib/events/belonging.ts hostingSpaceId), else the person who hosts it (events.host_id);
 *   - the host is OUTSIDE when it is not a Frequency house Space (the root Space, the `hq` and `frequency`
 *     Spaces, or any Space the root Space's owner owns) and not the root Space's owner hosting in person;
 *   - the host counts when one of its events got a going RSVP made in the last seven days.
 * An event with no host on record (a poster nobody has claimed) counts for nobody. Null when unreadable.
 */
export async function readOutsideHostsWithRsvps(): Promise<number | null> {
  try {
    const { data: rsvps, error } = await db().from('event_rsvps').select('event_id').eq('status', 'going').gte('created_at', iso(Date.now() - 7 * DAY)).limit(5000)
    if (error) return null
    const eventIds = [...new Set((rsvps ?? []).map((r) => r.event_id))]
    if (eventIds.length === 0) return 0
    const house = await houseSpaces()
    const hosts = new Set<string>()
    for (const ids of chunks(eventIds)) {
      const { data: events, error: readError } = await db().from('events').select('host_id, host_space_id, space_id').in('id', ids)
      if (readError) return null
      for (const e of events ?? []) {
        const spaceId = hostingSpaceId({ hostSpaceId: e.host_space_id, spaceId: e.space_id }, house.rootId)
        if (spaceId) {
          if (!house.ids.has(spaceId)) hosts.add(`space:${spaceId}`)
        } else if (e.host_id && e.host_id !== house.ownerId) {
          hosts.add(`person:${e.host_id}`)
        }
      }
    }
    return hosts.size
  } catch {
    return null
  }
}

interface QuietHost {
  key: string
  name: string
  events: Array<{ id: string; title: string; startsAt: string | null; timeZone: string }>
}

/** Events in the next 14 days nobody has RSVPed to, grouped by host (the hosting Space, else the person).
 *  An event with no host on record is left out: there is nobody to nudge. Most quiet events first. */
export async function readQuietHosts(): Promise<{ events: number; hosts: QuietHost[] }> {
  const events = await eventsAhead(14)
  const going = await goingByEvent(events.map((e) => e.id))
  const { data: root } = await db().from('spaces').select('id').eq('type', 'root').eq('status', 'active').maybeSingle()
  const by = new Map<string, QuietHost>()
  for (const e of events) {
    if ((going.get(e.id) ?? 0) > 0) continue
    const spaceId = hostingSpaceId({ hostSpaceId: e.host_space_id, spaceId: e.space_id }, root?.id ?? null)
    const key = spaceId ? `space:${spaceId}` : e.host_id ? `person:${e.host_id}` : null
    if (!key) continue
    const host = by.get(key) ?? { key, name: '', events: [] }
    host.events.push({ id: e.id, title: e.title, startsAt: e.starts_at, timeZone: e.time_zone })
    by.set(key, host)
  }
  const idsOf = (prefix: string) => [...by.keys()].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length))
  const [spaces, people] = await Promise.all([
    idsOf('space:').length ? db().from('spaces').select('id, name').in('id', idsOf('space:').slice(0, 300)) : null,
    idsOf('person:').length ? db().from('profiles').select('id, display_name').in('id', idsOf('person:').slice(0, 300)) : null,
  ])
  for (const s of spaces?.data ?? []) { const h = by.get(`space:${s.id}`); if (h) h.name = s.name }
  for (const p of people?.data ?? []) { const h = by.get(`person:${p.id}`); if (h) h.name = p.display_name ?? '' }
  const hosts = [...by.values()].map((h) => ({ ...h, name: h.name || 'A host' })).sort((a, b) => b.events.length - a.events.length)
  return { events: hosts.reduce((n, h) => n + h.events.length, 0), hosts }
}

/** Spaces made in the last 30 days, newest first, and whether each has hosted or placed an event yet. */
export async function readNewSpaces(): Promise<Array<{ id: string; name: string; createdAt: string; hasEvent: boolean }>> {
  const { data, error } = await db().from('spaces').select('id, name, created_at').neq('type', 'root').gte('created_at', iso(Date.now() - 30 * DAY)).order('created_at', { ascending: false }).limit(200)
  if (error) throw new Error(error.message)
  const spaces = data ?? []
  const withEvent = new Set<string>()
  for (const ids of chunks(spaces.map((s) => s.id), 60)) {
    const list = ids.join(',')
    const { data: events } = await db().from('events').select('host_space_id, space_id').or(`host_space_id.in.(${list}),space_id.in.(${list})`).limit(2000)
    for (const e of events ?? []) {
      if (e.host_space_id) withEvent.add(e.host_space_id)
      if (e.space_id) withEvent.add(e.space_id)
    }
  }
  return spaces.map((s) => ({ id: s.id, name: s.name, createdAt: s.created_at, hasEvent: withEvent.has(s.id) }))
}

interface SalesWindow { orders: number; cents: number }

/** Paid, unrefunded shop orders: today (the Pacific day), the last 7 days and the last 30 days. `capped` is
 *  true when the 30 day read hit its row ceiling, so the totals are a floor. */
export async function readSales(): Promise<{ today: SalesWindow; week: SalesWindow; month: SalesWindow; capped: boolean }> {
  const now = new Date()
  const [y, m, d] = dayInZone(now, HOME_TZ).split('-').map(Number)
  const dayStart = zonedWallClockToInstant(y, m, d, 0, 0, 0, HOME_TZ).getTime()
  const CEILING = 1000
  const { data, error } = await db().from('commerce_orders').select('amount_cents, paid_at').not('paid_at', 'is', null).is('refunded_at', null).gte('paid_at', iso(now.getTime() - 30 * DAY)).order('paid_at', { ascending: false }).limit(CEILING)
  if (error) throw new Error(error.message)
  const rows = data ?? []
  const since = (ms: number): SalesWindow => {
    const hit = rows.filter((r) => r.paid_at && Date.parse(r.paid_at) >= ms)
    return { orders: hit.length, cents: hit.reduce((n, r) => n + (r.amount_cents ?? 0), 0) }
  }
  return { today: since(dayStart), week: since(now.getTime() - 7 * DAY), month: since(now.getTime() - 30 * DAY), capped: rows.length >= CEILING }
}
