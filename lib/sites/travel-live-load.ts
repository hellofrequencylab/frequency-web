import 'server-only'
import { cache } from 'react'
import { listPublicSpaceCatalog } from '@/lib/commerce/products'
import { listQuestions } from '@/lib/events/questions'
import { listCalendarEngagement, listEventsForSpace } from '@/lib/events/store'
import { listEventTicketTiers } from '@/lib/events/ticket-tiers'
import { readFeedRpc } from '@/lib/feed/load-feed'
import { getSpaceUpcomingEvents, type SpaceEventItem } from '@/lib/spaces/content-data'
import { spaceFunctionDef, spaceFunctionEnabled, type SpaceFunctionKey } from '@/lib/spaces/functions'
import { listMembershipTiers } from '@/lib/spaces/memberships'
import { getSpaceById } from '@/lib/spaces/store'
import { createPublicClient } from '@/lib/supabase/public'
import type { NewWorldWallSource } from './new-world-live'
import { siteToday } from './site-events'
import type { TravelLive } from './travel-live'
import { travelLiveFrom, type TravelPastSource, type TravelPostSource } from './travel-live-from'

// The server half of lib/sites/travel-live-from.ts (LIVE-3234), shaped like lib/sites/new-world-live-load.ts: the Space's
// trips (its events), the next trip's ticket tiers and questions, its past trips, memberships, shop and the team's public posts,
// each through the reader the Space page already trusts and each FAIL-SAFE to empty, plus the Space's own switches read through
// the pure resolver. Request-cached, so the site page and anything else that asks in the same render share one round. Any
// failure returns the empty bag: a Travel block then draws its honest empty state, or nothing, and never a typed price.

const EMPTY: TravelLive = {
  trips: [], past: [], rooms: { on: false, rows: [] }, deposit: { on: false, amount: '', due: '' }, travelerForm: { on: false }, checkin: { on: false },
  gift: { on: false, amounts: [], href: null }, plans: { on: false, rows: [] }, shop: { on: false, rows: [] }, posts: { on: false, rows: [] },
}

/** The Space's past trips, newest first: published events that started before today, with how many went and the cover. */
async function readPastTrips(spaceId: string, today: string): Promise<TravelPastSource[]> {
  const rows = (await listEventsForSpace(spaceId, { limit: 12, toDay: today, newestFirst: true })).filter((e) => !e.is_cancelled)
  if (rows.length === 0) return []
  const engagement = await listCalendarEngagement(rows.map((e) => e.id))
  return rows.map((e) => {
    const eng = engagement.get(e.id)
    const city = [e.city, e.region].map((p) => p?.trim()).filter(Boolean).join(', ')
    return { id: e.id, slug: e.slug ?? null, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at ?? null, location: city || null, going: eng?.going ?? 0, coverUrl: eng?.coverUrl ?? null, coverFocus: eng?.coverFocus ?? null }
  })
}

/** The team's posts as an ANONYMOUS reader sees them: the public client, never the cookie one. `space_wall_feed` is gated in the
 *  database, so a members-only or private wall comes back empty and the field notes say there are none yet. */
async function readTeamPosts(spaceId: string): Promise<TravelPostSource[] | null> {
  const res = await createPublicClient().rpc('space_wall_feed', { _space_id: spaceId, _limit: 12 })
  const loaded = readFeedRpc<NewWorldWallSource>('space_wall_feed', res)
  return loaded.kind === 'ok' ? loaded.items.filter((r) => r.post_type === 'announcement') : null
}

/** `events` are the upcoming events the page already read (the Space content bag's), so the trips are not read twice. `focus` is
 *  the slug of the trip a trip's own page is about (LIVE-4910): its tiers and questions are read in place of the next trip's. */
export const loadTravelLive = cache(async (spaceId: string, slug: string | null, events?: readonly SpaceEventItem[], focus?: string | null): Promise<TravelLive> => {
  try {
    const space = await getSpaceById(spaceId)
    if (!space) return EMPTY
    const on = (fn: SpaceFunctionKey) => {
      const def = spaceFunctionDef(fn)
      return def ? spaceFunctionEnabled(space, def) : false
    }
    const switches = { memberships: on('memberships'), shop: on('shop'), qr: on('qr') }
    const now = new Date()
    const upcoming = events ?? (await getSpaceUpcomingEvents(spaceId))
    const live = upcoming.filter((e) => !e.isCancelled)
    const next = (focus ? live.find((e) => e.slug === focus) : undefined) ?? live[0]
    const [tiers, questions, past, membershipTiers, products, posts] = await Promise.all([
      next ? listEventTicketTiers(next.id).catch(() => []) : Promise.resolve([]),
      next ? listQuestions(next.id).then((q) => q.length).catch(() => 0) : Promise.resolve(0),
      readPastTrips(spaceId, siteToday(now)).catch(() => []),
      switches.memberships ? listMembershipTiers(spaceId).catch(() => []) : Promise.resolve([]),
      switches.shop ? listPublicSpaceCatalog(spaceId).catch(() => []) : Promise.resolve([]),
      readTeamPosts(spaceId).catch(() => null),
    ])
    return travelLiveFrom({ slug, now, switches, events: upcoming, past, tiers, questions, membershipTiers, products, posts, focus: focus ?? null })
  } catch {
    return EMPTY
  }
})
