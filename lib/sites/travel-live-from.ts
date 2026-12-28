// THE TRAVEL BAG, FROM THE SPACE'S ROWS (LIVE-3234). PURE: no React, no Next, no Supabase. `travelLiveFrom` turns the rows the
// server half read (lib/sites/travel-live-load.ts) into the `TravelLive` bag the Travel blocks read off `metadata.space.travel`
// (lib/sites/travel-live.ts). Every number it prints is a row's own:
//   · a trip's "from" price is the event's own price label, which the events reader folds from its active ticket tiers
//     (thousands grouped, as the design prints money);
//   · a room is an active ticket tier of the next trip, with that tier's price, its quantity and what it has sold;
//   · the deposit is a tier named Deposit and the day a tier named Balance stops selling, so both payments are real tickets;
//   · gift amounts are the prices of the Space's gift card products; plans are its membership tiers; the shop its products.
// No rows means an empty bag: nothing here is typed, defaulted or sampled.

import type { CommerceProduct } from '@/lib/commerce/types'
import { formatPriceCents } from '@/lib/commerce/types'
import { readDelivery } from '@/lib/commerce/delivery'
import { ticketOnSale, formatSalesDate } from '@/lib/events/sales-window'
import { tierPricedCents, usd } from '@/lib/events/tier-prices'
import type { MembershipTier } from '@/lib/spaces/memberships'
import type { SpaceEventItem } from '@/lib/spaces/content-data'
import { planPriceLabel } from './new-world-live'
import type { TravelLive, TravelLiveRoom, TravelLiveRow, TravelLiveTrip, TravelStatus } from './travel-live'

/** A ticket tier as the bag reads it (event_ticket_types): the price fields, the count and the sales window. */
export interface TravelTierSource {
  id: string
  name: string
  description: string | null
  pricing_mode: string
  price_cents: number | null
  min_cents: number | null
  suggested_cents: number | null
  quantity: number | null
  sold: number
  sales_start_at: string | null
  sales_starts_days_before: number | null
  sales_end_at: string | null
  active: boolean
}

/** A past event as the bag reads it: the event row and how many went. */
export interface TravelPastSource {
  id: string
  slug: string | null
  title: string
  startsAt: string
  endsAt: string | null
  location: string | null
  going: number
  coverUrl: string | null
  coverFocus: string | null
}

/** A post the Space's team wrote on its public wall. */
export interface TravelPostSource {
  id: string
  body: string | null
  created_at: string
}

export interface TravelLiveInput {
  slug: string | null
  now: Date
  /** The Space's own switches (lib/spaces/functions.ts): memberships, the shop and QR codes. */
  switches: { memberships: boolean; shop: boolean; qr: boolean }
  /** Upcoming events, soonest first, as the Space page reads them. */
  events: readonly SpaceEventItem[]
  past: readonly TravelPastSource[]
  /** The next trip's ticket tiers, in the owner's order. */
  tiers: readonly TravelTierSource[]
  /** How many questions the next trip asks at booking. Only the count: an answer is never read. */
  questions: number
  membershipTiers: readonly MembershipTier[]
  products: readonly CommerceProduct[]
  /** The team's public posts, newest first, or null when nobody outside may read the wall. */
  posts: readonly TravelPostSource[] | null
  /** A trip's own page (LIVE-4910): the slug of the upcoming trip the page is about. Its rooms, deposit and counts are read in
   *  place of the next trip's. A slug that is not an upcoming trip is ignored and the next trip leads. */
  focus?: string | null
}

const DEPOSIT = /\bdeposit\b/i
const BALANCE = /\bbalance\b/i

/** "$1450" as the design prints it, "$1,450": the same amount with its thousands grouped. Never changes a digit. */
const grouped = (label: string) => label.replace(/\d{4,}/g, (n) => Number(n).toLocaleString('en-US'))

/** A tier's own price label: "$1,450" for a fixed price, "From $900" when the buyer may pay more, "Free" when it costs nothing. */
function tierPrice(t: TravelTierSource): string {
  const cents = tierPricedCents({ event_id: '', pricing_mode: t.pricing_mode, price_cents: t.price_cents, min_cents: t.min_cents, suggested_cents: t.suggested_cents })
  if (cents === null) return 'Free'
  return grouped(t.pricing_mode === 'fixed' ? usd(cents) : `From ${usd(cents)}`)
}

const leftOf = (t: TravelTierSource): number | null => (t.quantity === null ? null : Math.max(t.quantity - t.sold, 0))

function roomsOf(next: SpaceEventItem | undefined, tiers: readonly TravelTierSource[], now: Date): { rooms: TravelLiveRoom[]; closed: boolean } {
  // A price is withheld when the trip sells tickets and nobody can be paid for them yet (the events reader's own rule), so
  // the rooms wait too.
  if (!next || (next.ticketsMode && !next.ticketsOnSale)) return { rooms: [], closed: false }
  const sold = tiers.filter((t) => t.active && t.name.trim() && !DEPOSIT.test(t.name) && !BALANCE.test(t.name))
  const windows = sold.map((t) => ({ t, w: ticketOnSale(t, next.startsAt, now) }))
  // A room whose sales have not opened yet is not offered; with none open, the block says rooms open soon.
  const shown = windows.filter(({ w }) => w.reason !== 'not_yet')
  const rooms = shown.map(({ t, w }): TravelLiveRoom => {
    const left = leftOf(t)
    const status: TravelStatus = left === 0 ? 'soldout' : !w.open ? 'closed' : left !== null && left <= 2 ? 'few' : 'open'
    return { id: t.id, name: t.name.trim(), meta: (t.description ?? '').trim(), price: tierPrice(t), left, of: t.quantity, status, image: null, href: next.slug ? `/events/${next.slug}` : null }
  })
  return { rooms, closed: rooms.length > 0 && rooms.every((r) => r.status === 'closed') }
}

/** The next trip's "from" price when it takes a deposit: the cheapest ROOM, never the deposit. The events reader folds every
 *  active tier into one floor, and a Deposit or Balance tier is a payment toward a room, so left alone a $1,450 trip with a
 *  $400 deposit prints "From $400" (LIVE-3262). Null when the trip has no such tier or no room to price: the reader's label stands. */
function roomFloorLabel(tiers: readonly TravelTierSource[], rooms: readonly TravelLiveRoom[]): string | null {
  if (rooms.length === 0 || !tiers.some((t) => t.active && (DEPOSIT.test(t.name) || BALANCE.test(t.name)))) return null
  const shown = new Set(rooms.map((r) => r.id))
  const priced = tiers.filter((t) => shown.has(t.id))
  const cents = priced
    .map((t) => tierPricedCents({ event_id: '', pricing_mode: t.pricing_mode, price_cents: t.price_cents, min_cents: t.min_cents, suggested_cents: t.suggested_cents }))
    .filter((c): c is number => c !== null)
  if (cents.length === 0) return 'Free'
  const floor = usd(Math.min(...cents))
  return grouped(priced.length > 1 || priced.some((t) => t.pricing_mode !== 'fixed') ? `From ${floor}` : floor)
}

function depositOf(next: SpaceEventItem | undefined, tiers: readonly TravelTierSource[]): TravelLive['deposit'] {
  const off = { on: false, amount: '', due: '' }
  if (!next || (next.ticketsMode && !next.ticketsOnSale)) return off
  const deposit = tiers.find((t) => t.active && DEPOSIT.test(t.name))
  const balance = tiers.find((t) => t.active && BALANCE.test(t.name) && t.sales_end_at)
  const cents = deposit ? tierPricedCents({ event_id: '', pricing_mode: deposit.pricing_mode, price_cents: deposit.price_cents, min_cents: deposit.min_cents, suggested_cents: deposit.suggested_cents }) : null
  const due = balance?.sales_end_at ? new Date(balance.sales_end_at) : null
  if (cents === null || !due || Number.isNaN(due.getTime())) return off
  return { on: true, amount: grouped(usd(cents)), due: formatSalesDate(due, next.timeZone) }
}

const shortDate = (iso: string): string => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

/** PURE: the bag from the Space's rows and switches. */
/** The Space's gift cards and products as every Travel surface reads them: the website bag here and the Space's Travel Spotlight
 *  (LIVE-4913), so the two cannot drift. `cards` are the active gift card products with a price, cheapest first, and `amounts`
 *  their prices as printed; `shop` the other active products. A journey product is never a shop row. */
export function travelShopRows(products: readonly CommerceProduct[]): { cards: CommerceProduct[]; amounts: string[]; shop: TravelLiveRow[] } {
  const active = products.filter((p) => p.status === 'active' && p.productKind !== 'journey' && p.title.trim())
  const isGift = (p: CommerceProduct) => readDelivery(p.productKind, p.metadata)?.mode === 'gift_card'
  const cards = active.filter((p) => isGift(p) && p.priceCents > 0).sort((a, b) => a.priceCents - b.priceCents)
  const amounts = [...new Set(cards.map((p) => formatPriceCents(p.priceCents, p.currency)))]
  const shop: TravelLiveRow[] = active
    .filter((p) => !isGift(p))
    .map((p) => ({ id: p.id, name: p.title.trim(), body: (p.description ?? '').trim(), price: p.priceCents > 0 ? formatPriceCents(p.priceCents, p.currency) : 'Free', meta: p.category ?? '', href: `/market/${p.id}`, image: p.images[0] ?? null }))
  return { cards, amounts, shop }
}

export function travelLiveFrom(input: TravelLiveInput): TravelLive {
  const upcoming = input.events.filter((e) => !e.isCancelled)
  // On a trip's own page the trip in the address takes the next trip's place; anywhere else the soonest trip leads.
  const focused = input.focus ? upcoming.findIndex((e) => e.slug === input.focus) : -1
  const lead = focused >= 0 ? focused : 0
  const next = upcoming[lead]
  const { rooms, closed } = roomsOf(next, input.tiers, input.now)
  // The next trip's count comes from its rooms when every room is counted; any other trip keeps its own capacity and going.
  const counted = rooms.length > 0 && rooms.every((r) => r.left !== null)
  const roomsLeft = counted ? rooms.reduce((n, r) => n + (r.left ?? 0), 0) : null
  const nextPrice = roomFloorLabel(input.tiers, rooms)
  const trips: TravelLiveTrip[] = upcoming.map((e, i) => ({
    id: e.id, slug: e.slug, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt ?? null, location: e.location ?? null, description: e.description ?? null,
    capacity: e.capacity ?? null, going: e.going, priceLabel: e.priceLabel ? (i === lead && nextPrice ? nextPrice : grouped(e.priceLabel)) : null, coverUrl: e.coverUrl ?? null, coverFocus: e.coverFocus ?? null, isCancelled: false,
    ...(i === lead && roomsLeft !== null ? { left: roomsLeft } : {}),
    ...(i === lead && rooms.length > 0 && (closed || roomsLeft === 0) ? { status: roomsLeft === 0 ? ('soldout' as const) : ('closed' as const) } : {}),
  }))
  // A past trip prints how many went, so its group is the count of people who went, never the room it had.
  const past: TravelLiveTrip[] = input.past
    .filter((e) => e.title.trim())
    .map((e) => ({ id: e.id, slug: e.slug ?? undefined, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, location: e.location, capacity: e.going > 0 ? e.going : null, going: e.going, coverUrl: e.coverUrl, coverFocus: e.coverFocus, status: 'past' }))

  const plansHref = input.slug ? `/spaces/${input.slug}/memberships` : null
  const plans: TravelLiveRow[] = input.membershipTiers
    .filter((t) => t.isActive !== false && t.name.trim())
    .map((t, i) => ({ id: t.id ?? `tier-${i}`, name: t.name.trim(), body: (t.description ?? '').trim() || t.benefits.filter(Boolean).slice(0, 3).join(' · '), price: planPriceLabel(t), meta: '', href: plansHref, image: null }))

  const { cards, amounts, shop } = travelShopRows(input.products)

  const wallHref = input.slug ? `/spaces/${input.slug}/community` : null
  const posts: TravelLiveRow[] = (input.posts ?? [])
    .map((r) => ({ r, lines: (r.body ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean) }))
    .filter(({ lines }) => lines.length > 0)
    .map(({ r, lines }) => ({ id: r.id, name: lines[0]!, body: lines.slice(1).join(' '), price: '', meta: shortDate(r.created_at), href: wallHref, image: null }))

  return {
    trips,
    ...(focused >= 0 && next ? { focus: next.id } : {}),
    past,
    rooms: { on: rooms.length > 0, rows: rooms },
    deposit: depositOf(next, input.tiers),
    travelerForm: { on: !!next && input.questions > 0 },
    checkin: { on: !!next && input.switches.qr },
    gift: { on: input.switches.shop && amounts.length > 0, amounts: input.switches.shop ? amounts : [], href: input.switches.shop && cards[0] ? `/market/${cards[0].id}` : null },
    plans: { on: input.switches.memberships && plans.length > 0, rows: input.switches.memberships ? plans : [] },
    shop: { on: input.switches.shop && shop.length > 0, rows: input.switches.shop ? shop : [] },
    posts: { on: posts.length > 0, rows: posts },
  }
}

/** Does this doc (a page doc or a block list) carry a Travel block? Cheap string test, like docHasNewWorldBlocks. */
export function docHasTravelBlocks(doc: unknown): boolean {
  return /"type":"Travel[A-Z0-9]/.test(JSON.stringify(doc ?? null))
}
