import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { getPracticeStreak } from '@/lib/practice-streak'
import { briefError, log } from '@/lib/log'
import type { DestinationId } from '@/lib/apps/products'

// The live numbers on My apps (LIVE-5099). Every figure is a real count of the member's own rows.
// Tables with a member read policy go through the session client (RLS). Four have no member read policy
// (card_taps, member_spotlight_link_clicks, journey_enrollments, course_credentials: service-role only), so
// those reads use the service client, always filtered to the signed-in caller's own profile id, and return
// counts only. A source that fails or is slow drops out (null), so a broken read never blanks the launcher.

export type TileStat = {
  /** The big number, already formatted. */
  value: string
  /** What it counts, in a few words. */
  label: string
  /** Eight weekly counts, oldest first, for the mini bar chart. */
  weeks?: number[]
  /** 0..100 for a progress meter. */
  meter?: number
}
export type TileStats = Partial<Record<DestinationId, TileStat>>
export type HomePulse = { streak: number | null; going: number | null; circles: number | null; unread: number | null }

const WEEK = 7 * 864e5
const WEEKS = 8
const n = (v: number) => v.toLocaleString('en-US')

/** Bucket timestamps into the last eight weeks, oldest first. Pure; exported for tests. */
export function weekly(stamps: (string | null | undefined)[], now = Date.now()): number[] {
  const out = Array<number>(WEEKS).fill(0)
  for (const s of stamps) {
    const t = s ? Date.parse(s) : NaN
    if (!Number.isFinite(t) || t > now) continue
    const ago = Math.floor((now - t) / WEEK)
    if (ago < WEEKS) out[WEEKS - 1 - ago] += 1
  }
  return out
}

async function safe<T>(name: string, read: () => PromiseLike<T> | T): Promise<T | null> {
  try {
    return await Promise.race([
      Promise.resolve(read()),
      new Promise<null>((done) => setTimeout(() => done(null), 2500)),
    ])
  } catch (error) {
    log.warn('apps.tile_stats', { source: name, error: briefError(error) })
    return null
  }
}

/** Live counts for the personal My apps page. Never throws. */
export async function personalTileStats(profileId: string, now = Date.now()): Promise<{ tiles: TileStats; pulse: HomePulse }> {
  const [db, admin] = await Promise.all([createClient(), createAdminClient()])
  const since = new Date(now - WEEKS * WEEK).toISOString()
  const month = now - 30 * 864e5

  const [rsvps, circles, marketLive, mine, taps, clicks, journeys, credentials, orders, unread, streak] = await Promise.all([
    safe('events', async () => {
      const { data, error } = await db.from('event_rsvps').select('event_id, created_at')
        .eq('profile_id', profileId).eq('status', 'going').neq('approval_status', 'pending')
        .order('created_at', { ascending: false }).limit(400)
      if (error) throw error
      const ids = [...new Set((data ?? []).map(r => r.event_id as string))]
      let upcoming = 0
      if (ids.length) {
        const { count, error: e2 } = await db.from('events').select('id', { count: 'exact', head: true })
          .in('id', ids.slice(0, 200)).gte('starts_at', new Date(now).toISOString()).eq('is_cancelled', false)
        if (e2) throw e2
        upcoming = count ?? 0
      }
      return { upcoming, weeks: weekly((data ?? []).map(r => r.created_at as string), now) }
    }),
    safe('circles', async () => {
      const { data, error } = await db.from('memberships').select('joined_at')
        .eq('profile_id', profileId).eq('status', 'active').limit(500)
      if (error) throw error
      return { count: data?.length ?? 0, weeks: weekly((data ?? []).map(r => r.joined_at as string), now) }
    }),
    safe('market', async () => {
      const { count, error } = await db.from('market_listings').select('id', { count: 'exact', head: true }).eq('status', 'active')
      if (error) throw error
      return count ?? 0
    }),
    safe('market.mine', async () => {
      const { count, error } = await db.from('market_listings').select('id', { count: 'exact', head: true })
        .eq('author_id', profileId).eq('status', 'active')
      if (error) throw error
      return count ?? 0
    }),
    safe('cards', async () => {
      const { data, error } = await admin.from('card_taps').select('created_at')
        .eq('owner_profile_id', profileId).gte('created_at', since).limit(2000)
      if (error) throw error
      return (data ?? []).map(r => r.created_at as string)
    }),
    safe('spot', async () => {
      const { data, error } = await admin.from('member_spotlight_link_clicks').select('clicked_at')
        .eq('profile_id', profileId).gte('clicked_at', since).limit(2000)
      if (error) throw error
      return (data ?? []).map(r => r.clicked_at as string)
    }),
    safe('learn', async () => {
      const { data, error } = await admin.from('journey_enrollments').select('completed_at').eq('profile_id', profileId).limit(500)
      if (error) throw error
      const total = data?.length ?? 0
      return { total, done: (data ?? []).filter(r => r.completed_at).length }
    }),
    safe('academy', async () => {
      const { count, error } = await admin.from('course_credentials').select('id', { count: 'exact', head: true })
        .eq('profile_id', profileId).is('revoked_at', null)
      if (error) throw error
      return count ?? 0
    }),
    safe('orders', async () => {
      const { data, error } = await db.from('commerce_orders').select('created_at')
        .eq('buyer_profile_id', profileId).in('status', ['paid', 'fulfilled']).limit(1000)
      if (error) throw error
      return (data ?? []).map(r => r.created_at as string)
    }),
    safe('chat', async () => {
      const { data: seats, error } = await db.from('conversation_participants').select('conversation_id, last_read_at')
        .eq('profile_id', profileId).limit(300)
      if (error) throw error
      if (!seats?.length) return 0
      const read = new Map(seats.map(s => [s.conversation_id as string, s.last_read_at ? Date.parse(s.last_read_at as string) : 0]))
      const { data: msgs, error: e2 } = await db.from('messages').select('conversation_id, created_at')
        .in('conversation_id', [...read.keys()]).neq('sender_id', profileId)
        .gte('created_at', new Date(now - 90 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(1000)
      if (e2) throw e2
      return (msgs ?? []).filter(m => Date.parse(m.created_at as string) > (read.get(m.conversation_id as string) ?? 0)).length
    }),
    safe('streak', async () => (await getPracticeStreak(profileId)).current),
  ])

  const tiles: TileStats = {}
  if (rsvps) tiles.events = { value: n(rsvps.upcoming), label: rsvps.upcoming === 1 ? 'gathering ahead' : 'gatherings ahead', weeks: rsvps.weeks }
  if (circles) tiles.circles = { value: n(circles.count), label: circles.count === 1 ? 'circle joined' : 'circles joined', weeks: circles.weeks }
  if (marketLive !== null) tiles.market = { value: n(marketLive), label: 'live listings' + (mine ? ' · ' + n(mine) + ' yours' : '') }
  if (taps) tiles.cards = { value: n(taps.filter(t => Date.parse(t) >= month).length), label: 'card taps in 30 days', weeks: weekly(taps, now) }
  if (clicks) tiles.spot = { value: n(clicks.filter(t => Date.parse(t) >= month).length), label: 'link clicks in 30 days', weeks: weekly(clicks, now) }
  if (journeys) tiles.learn = {
    value: n(journeys.done) + '/' + n(journeys.total),
    label: 'Journeys finished',
    meter: journeys.total ? Math.round(journeys.done / journeys.total * 100) : 0,
  }
  if (credentials !== null) tiles.academy = { value: n(credentials), label: credentials === 1 ? 'credential earned' : 'credentials earned' }
  if (orders) tiles.orders = { value: n(orders.length), label: orders.length === 1 ? 'purchase' : 'purchases', weeks: weekly(orders, now) }
  if (unread !== null) tiles.chat = { value: n(unread), label: 'unread' }

  return {
    tiles,
    pulse: { streak, going: rsvps?.upcoming ?? null, circles: circles?.count ?? null, unread },
  }
}
