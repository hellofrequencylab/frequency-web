// THE TRAVEL SITE'S LIVE ROWS (LIVE-3231). The Travel block family (components/page-editor/blocks/travel.tsx) reads the Space's
// events, reviews, questions, team, circles, booking and Journeys off `metadata.space`, the bag every Space content block reads.
// The rows no bag field carries arrive under `metadata.space.travel` in the shapes below: a trip's rooms (ticket tiers), its
// deposit tier, past trips, the gift card amounts, the alumni plans, the shop and the field notes, each with the Space's own
// switch. This module is the contract and the reader only. PURE: no React, no Next, no Supabase. The site render attaches the bag;
// until it does, a block for a switched function draws nothing and a price is never printed (prices are never typed).

export type TravelStatus = 'open' | 'few' | 'soldout' | 'closed' | 'past'

/** A trip: a Space event row (lib/spaces/content-data.ts SpaceEventItem) plus what only the ticket tiers know. Every extra is
 *  optional, so the bag's plain event rows are valid trips. `priceLabel` is the lowest tier's price, never typed copy. */
export interface TravelLiveTrip {
  id: string
  slug?: string
  title: string
  startsAt: string
  endsAt?: string | null
  location?: string | null
  description?: string | null
  capacity?: number | null
  going?: number
  /** Spots left across the tiers, when the tiers say so; otherwise capacity less going. */
  left?: number | null
  priceLabel?: string | null
  coverUrl?: string | null
  coverFocus?: string | null
  isCancelled?: boolean
  /** Sold out, sales closed or past, when the tiers or the sales window say so; otherwise read from the counts and the date. */
  status?: TravelStatus
}

/** One room: a ticket tier of the trip. `price` is the tier's own price label. */
export interface TravelLiveRoom {
  id: string
  name: string
  meta: string
  price: string
  left: number | null
  of: number | null
  status: TravelStatus
  image: string | null
  href: string | null
}

/** One card of a plain list (a plan, a product, a field note): the words only. `href` is app-relative. */
export interface TravelLiveRow {
  id: string
  name: string
  body: string
  price: string
  meta: string
  href: string | null
  image: string | null
}

/** A function's live state: `on` is the Space's own switch, `rows` its rows. Off, or on with no rows, draws nothing. */
interface TravelLiveList<T> {
  on: boolean
  rows: T[]
}

export interface TravelLive {
  trips?: TravelLiveTrip[]
  /** The id of the trip a trip's own page is about (LIVE-4910): the site's `/events/<slug>` on a Travel site draws the kit's
   *  "The trip" page with this trip in place of the next one. Unset on every other page, where the next trip leads. */
  focus?: string
  past?: TravelLiveTrip[]
  /** The next trip's ticket tiers. */
  rooms?: TravelLiveList<TravelLiveRoom>
  /** The deposit tier and the day the balance tier is due, both as the tiers print them. */
  deposit?: { on: boolean; amount: string; due: string }
  /** The next trip asks event questions. Only the switch: an answer never reaches a public surface. */
  travelerForm?: { on: boolean }
  /** QR check-in is on for the next trip. */
  checkin?: { on: boolean }
  /** Gift cards in the shop: the amounts on sale and the product page. */
  gift?: { on: boolean; amounts: string[]; href: string | null }
  plans?: TravelLiveList<TravelLiveRow>
  shop?: TravelLiveList<TravelLiveRow>
  posts?: TravelLiveList<TravelLiveRow>
}

/** The bag as a block reads it off `metadata.space.travel`, or null when the render attached none (the editor canvas, a preview). */
export function readTravelLive(space: unknown): TravelLive | null {
  const bag = (space as { travel?: unknown } | undefined)?.travel
  return bag && typeof bag === 'object' ? (bag as TravelLive) : null
}

/** A list's rows when its function is on, else none. Total: a malformed list reads as off. */
export function travelRows<T>(list: TravelLiveList<T> | undefined): T[] {
  return list && list.on === true && Array.isArray(list.rows) ? list.rows : []
}
