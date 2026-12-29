// THE TRAVEL SPOTLIGHT CONTENT (LIVE-3233). PURE: no React, no Next, no Supabase.
// What the six Travel Spotlight layouts (components/spotlight/travel-kit-layouts.tsx) draw. The design export builds its doors
// from one record in the order the feature map sets (ui_kits/spotlight/spotlight.js, frequency/travel-functions.json
// `spotlightDoorOrder`); here the doors come from the same map (lib/sites/travel-functions.ts), one per function that is ON,
// so the website, the Space page and the Spotlight cannot drift. With nothing switched on a Space shows three doors (trips,
// the letter, traveler notes); with everything on it shows all seven.
//
// Nothing here is sample content. The export's sample trips, hosts, shop rows and prices are not carried: a trip is one of the
// Space's own events, a face one of its team, a price a string its gift card or product printed, and a part with no rows is
// not drawn. The export's "Sample content" footer label is not drawn at all.

import { TRAVEL_FUNCTIONS, TRAVEL_SPOTLIGHT_DOOR_ORDER, travelFunctionsFor } from '@/lib/sites/travel-functions'
import type { TravelStatus } from '@/lib/sites/travel-live'

type TravelFunctionRow = (typeof TRAVEL_FUNCTIONS)[number]
/** What a function needs before it is offered (the feature map's `needs`). */
export type TravelSpotlightNeed = NonNullable<TravelFunctionRow['needs']>

/** One way in: the function's door title and the line under it, as the feature map writes them. */
export interface TravelSpotlightDoor {
  /** The function id (`trips`, `call`, `group`, `gift`, `journal`, `letter`, `reviews`). */
  id: string
  icon: TravelFunctionRow['icon']
  label: string
  why: string
  href: string
  /** The kit photo the Card wall prints on this door's postcard, and where it sits in the frame. */
  photo: string
  crop: string
}

/** One upcoming trip on the Calendar first layout: a Space event. The counts are null when the event does not say. */
export interface TravelSpotlightTrip {
  id: string
  title: string
  mon: string
  day: string
  status: TravelStatus
  left: number | null
  group: number | null
  href: string | null
}

export interface TravelSpotlightContent {
  name: string
  /** The Space's one line, or null. */
  line: string | null
  /** The first letter of the name, drawn when there is no logo. */
  initial: string
  logo: string | null
  /** The Story photo: the Space's cover, or null for the kit's empty photo frame. */
  cover: string | null
  /** The Story headline: the Space's line, else the theme's own. */
  headline: string
  /** The Space's own words about itself (Story, Profile), or ''. */
  about: string
  mode: 'day' | 'night'
  doors: TravelSpotlightDoor[]
  trips: TravelSpotlightTrip[]
  /** The Profile faces: the Space's team. */
  hosts: { name: string; init: string; photo: string | null; guide: boolean }[]
  /** The gift card on the Shop front: the lowest amount exactly as the product prints it. Null draws no card. */
  gift: { amount: string; href: string } | null
  /** The first products on the Shop front. Names only, no price. */
  shop: { id: string; name: string; image: string | null; href: string | null }[]
  /** The Space slug the letter sign-up writes to, or null for an inert preview. */
  letterSlug: string | null
}

/** The export's door photos (ui_kits/site/data.js `doors`), by function id. */
const DOOR_PHOTO: Record<string, [string, string]> = {
  trips: ['hero', ''], call: ['host', ''], group: ['fire', ''], gift: ['table', '50,62,1.6'], journal: ['arrival', ''], letter: ['room', ''], reviews: ['cove', ''],
}

/** The theme's own Story headline (the export's spotlight.js), used when the Space has no line of its own. */
export const TRAVEL_SPOTLIGHT_HEADLINE = "Take the time off, we'll handle the rest."

/** The doors of a Travel Spotlight: one per function that is on, in the export's door order. `switchedOn` is the Space's own
 *  switch for a switched function and `has` says whether the rows a function needs exist (both must hold). `hrefOf` says where
 *  a door goes; a door with nowhere to go is not drawn. */
export function travelSpotlightDoors(switchedOn: (id: string) => boolean, has: (need: TravelSpotlightNeed) => boolean, hrefOf: (fn: TravelFunctionRow) => string | null): TravelSpotlightDoor[] {
  const on = travelFunctionsFor(switchedOn, has)
  return TRAVEL_SPOTLIGHT_DOOR_ORDER.flatMap((id) => {
    const fn = on.find((f) => f.id === id)
    const href = fn ? hrefOf(fn) : null
    if (!fn || !fn.door || !href) return []
    const [photo, crop] = DOOR_PHOTO[id] ?? ['cove', '']
    return [{ id, icon: fn.icon, label: fn.door, why: fn.why ?? '', href, photo: `/sites/travel/photos/${photo}.webp`, crop }]
  })
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

/** What a member's own Spotlight read gives the Travel layouts (lib/spotlight/data.ts SpotlightData): who they are and the
 *  upcoming events they host. Nothing else of theirs is read. */
export interface TravelMemberSource {
  name: string
  avatar: string | null
  cover: string | null
  bio: string | null
  /** The member's upcoming hosted events, soonest first (public, published, not cancelled). */
  hosted: readonly { id: string; slug: string; title: string; starts_at: string }[]
  /** 'night' when the member's theme says so. */
  mode?: 'day' | 'night'
}

/** A member's Travel Spotlight (LIVE-4911): the six layouts drawn from the member's own Spotlight. A trip is an event they host,
 *  with no count the event does not carry, so no chip is invented. The only door is the trips door, and only while they host
 *  an upcoming trip; it opens the next one. A member has no letter list, so no letter door and no sign-up is drawn. Hosts,
 *  gift and shop are a Space's parts and stay empty. Nothing here is sample content. */
export function travelMemberSpotlightContent(m: TravelMemberSource): TravelSpotlightContent {
  const name = m.name.trim()
  const bio = (m.bio ?? '').trim()
  const line = bio.split(/\r?\n/)[0]?.trim() || null
  const trips: TravelSpotlightTrip[] = m.hosted.flatMap((e) => {
    const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(e.starts_at)
    const title = e.title.trim()
    if (!d || !title || !e.slug) return []
    return [{ id: e.id, title, mon: MONTHS[Number(d[2]) - 1] ?? '', day: d[3]!, status: 'open' as const, left: null, group: null, href: `/events/${e.slug}` }]
  })
  const doors = travelSpotlightDoors((id) => id === 'trips', () => false, (fn) => (fn.id === 'trips' && trips[0]?.href ? trips[0].href : null))
  return {
    name,
    line,
    initial: name.charAt(0).toUpperCase(),
    logo: m.avatar,
    cover: m.cover,
    headline: line ?? TRAVEL_SPOTLIGHT_HEADLINE,
    about: bio,
    mode: m.mode ?? 'day',
    doors,
    trips,
    hosts: [],
    gift: null,
    shop: [],
    letterSlug: null,
  }
}
