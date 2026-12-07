// READ-ONLY Market projection of ticketed EVENTS into the Tickets rail (ADR-596 / audit #2, and
// NAMING.md "Ticket"). Today the Tickets rail shows only commerce_products with product_kind
// 'ticket' (authored in the Shop console). A ticketed event is "a thin projection of a ticketed
// event": events stay the SOURCE OF TRUTH. This module NEVER writes commerce_products rows and
// adds no schema. It reads listable, upcoming/ongoing events that carry >= 1 ACTIVE ticket tier and
// shapes each into a MarketItem the ProductCard already renders, with an explicit `href` that
// deep-links to the event's ticket flow (/events/<slug>) instead of /market/<id>.
//
// Query shape mirrors the memberCount batching pattern in lib/spaces/discovery.ts: ONE events read
// + ONE grouped ticket-tiers read keyed by event_id (never N+1), plus small batched spaces + host
// reads for owner labels. All columns read here are in the generated DB types, so the typed admin
// client is used throughout (no untyped casts).
//
// FAIL-SOFT by construction: any error yields [] so the rail degrades to "just commerce tickets"
// rather than throwing.

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { posterSignedUrlMap } from '@/lib/events/poster-media'
import { readEventCoverFocus } from '@/lib/events/cover-focus'
import { listableOnly } from '@/lib/events/market-listing'
import { HOME_TZ, dayInZone, eventInstant, resolveZone } from '@/lib/time/zone'
import { formatSalesDate, ticketOnSale } from '@/lib/events/sales-window'
import { getConnectStatus, payoutsLive } from '@/lib/billing/connect'
import { hasTicket } from '@/lib/billing/tickets'
import type { TicketTierView } from '@/app/(main)/events/[slug]/ticket-button'
import type { MarketItem } from './types'

/** One read-only ticketed-event projection. A MarketItem with a guaranteed `href` (the event ticket
 *  flow) and `projected: true`, so the Tickets rail renders it through the shared ProductCard while
 *  it can never route to /market/<id> (which would 404 — there is no commerce_products row). */
type ProjectedTicket = MarketItem & { href: string; projected: true }

/** The active-tier fields we read to compute a "from" price. Mirrors event_ticket_types. */
type TierRow = {
  event_id: string
  pricing_mode: string
  price_cents: number | null
  min_cents: number | null
  suggested_cents: number | null
}

/** The active-tier fields that decide whether anything is still buyable. `quantity` is NULLABLE in
 *  the schema and null means UNLIMITED, not zero — the distinction is the whole helper. */
type TierStockRow = { quantity: number | null; sold: number | null }

/** The event fields the projection reads. */
type EventRow = {
  id: string
  slug: string
  title: string
  description: string | null
  currency: string | null
  starts_at: string
  cover_image_path: string | null
  theme?: unknown
  poster_path: string | null
  space_id: string | null
  host_id: string | null
  organizer_name: string | null
}

/**
 * The cheapest active tier's effective price, in whole cents, or `null` when the event is free (no
 * tier carries a positive price). Per-tier effective price: a `fixed` tier uses `price_cents`; a
 * buyer-chosen mode (pwyc / sliding_scale / donation) uses `suggested_cents` then `min_cents`; a
 * `free` tier contributes nothing. The "from" price is the minimum positive effective price across
 * the active tiers. PURE — the unit under test.
 *
 * Takes only the PRICING fields it actually reads (not the whole `TierRow`), so any caller holding
 * active tiers can reuse it as the one pricing authority — the event Detail page passes its own
 * tier rows straight in to price the page's JSON-LD.
 */
export function ticketFromPriceCents(
  tiers: Pick<TierRow, 'pricing_mode' | 'price_cents' | 'min_cents' | 'suggested_cents'>[],
): number | null {
  const priced = tiers
    .map((t) =>
      t.pricing_mode === 'free' ? 0 : t.price_cents ?? t.suggested_cents ?? t.min_cents ?? 0,
    )
    .filter((c): c is number => typeof c === 'number' && c > 0)
  return priced.length ? Math.min(...priced) : null
}

/**
 * Is every ACTIVE tier exhausted — i.e. is there nothing left to buy? PURE, and the companion to
 * `ticketFromPriceCents`: the same rows that price an event also say whether it can still be sold,
 * so the two answers cannot drift apart the way a second hand-rolled check would.
 *
 * Three rules, and each one is a bug this returns `false` for rather than guessing:
 *  - **No active tiers → `false`.** An untiered event is not "sold out", it is un-ticketed; its
 *    capacity lives on `events.capacity` and only a caller holding the RSVP count can speak to it.
 *  - **Any tier with `quantity === null` → `false`.** Null is UNLIMITED in `event_ticket_types`,
 *    so one uncapped tier keeps the event buyable no matter how many capped ones ran out. Reading
 *    null as 0 would publish "sold out" for the common uncapped case, which is the worse error:
 *    a wrong SoldOut suppresses the rich result's ticket action entirely.
 *  - Otherwise sold out only when EVERY capped tier has `sold >= quantity`.
 *
 * `sold` is NOT NULL in the schema; the `?? 0` is for callers holding a partial projection of the
 * row, and matches how app/(main)/events/[slug] computes the same number for its own badges.
 */
export function ticketsSoldOut(tiers: TierStockRow[]): boolean {
  if (tiers.length === 0) return false
  return tiers.every((t) => t.quantity != null && (t.sold ?? 0) >= t.quantity)
}

/**
 * List READ-ONLY Market projections of ticketed events for the Tickets rail. Returns listable
 * (`visibility='public'`, `status='published'`, not cancelled, and NOT opted out of public listing
 * via ADR-844's `marketListed`) events that are upcoming OR ongoing
 * and carry >= 1 ACTIVE ticket tier, soonest first. Each item is shaped for the shared ProductCard:
 * a synthetic id (`event:<id>`), the event title/description, a cover image (uploaded cover, else the
 * scanned poster), a "from" price (null when free), an explicit `href` to /events/<slug>, the owner
 * label (hosting Space name if space-owned, else the host / organizer) surfaced as the card's context
 * line, `productKind: 'ticket'`, and `projected: true`. FAIL-SOFT: `[]` on any error.
 */
export async function listTicketedEventProjections(
  opts: { limit?: number } = {},
): Promise<ProjectedTicket[]> {
  try {
    const limit = Math.min(Math.max(opts.limit ?? 40, 1), 100)
    const now = new Date()
    const nowIso = now.toISOString()
    // "Upcoming" floors at the start of TODAY in the community HOME zone (starts_at stores the
    // wall-clock as UTC parts) so an event later today still lists; "ongoing" is any event whose
    // end is still in the future. One OR captures both (mirrors app/(main)/events/index-data.ts).
    const listableFrom = `${dayInZone(now, HOME_TZ)}T00:00:00.000Z`
    const admin = createAdminClient()

    // ── ONE events read ──────────────────────────────────────────────────────────────
    const { data: eventData, error: eventErr } = await admin
      .from('events')
      .select(
        'id, slug, title, description, currency, starts_at, cover_image_path, poster_path, space_id, host_id, organizer_name, theme',
      )
      .eq('visibility', 'public')
      .eq('status', 'published')
      .eq('is_cancelled', false)
      .or(`starts_at.gte.${listableFrom},ends_at.gte.${nowIso}`)
      .order('starts_at', { ascending: true })
      // Read WIDE, then cap after the listing filter below. `marketListed` cannot be a SQL
      // predicate (lib/events/market-listing.ts explains why: a jsonb ->> miss is NULL, so the
      // obvious .not(...) drops every event that never set the key, which is all of them), so the
      // filter runs in app code — and a filter applied after `.limit()` lets an opted-out event
      // eat a visible event's card slot. Mirrors the wide read app/(main)/events/index-data.ts
      // does for the same rule.
      .limit(Math.min(limit * 2, 200))
      .returns<EventRow[]>()
    if (eventErr || !eventData || eventData.length === 0) return []

    // THE HOST'S CHOICE (ADR-844, LIVE-069). A host can keep an event fully public and linkable
    // while opting out of being merchandised alongside everyone else's. That was honoured on the
    // /events browse surface and nowhere else, so an opted-out ticketed event still surfaced on the
    // Market Tickets rail — the one listing the host had actually said no to. Applied here, before
    // the tier read, so the batched reads below also do less work.
    const events = listableOnly(eventData).slice(0, limit)
    if (events.length === 0) return []

    // ── ONE grouped ticket-tiers read keyed by event_id (batched, never N+1) ──────────
    const eventIds = events.map((e) => e.id)
    const { data: tierData } = await admin
      .from('event_ticket_types')
      .select('event_id, pricing_mode, price_cents, min_cents, suggested_cents')
      .in('event_id', eventIds)
      .eq('active', true)
      .returns<TierRow[]>()
    const tiersByEvent = new Map<string, TierRow[]>()
    for (const t of tierData ?? []) {
      const list = tiersByEvent.get(t.event_id) ?? []
      list.push(t)
      tiersByEvent.set(t.event_id, list)
    }

    // Only events that actually have an active tier are ticketed events worth projecting.
    const ticketed = events.filter((e) => (tiersByEvent.get(e.id)?.length ?? 0) > 0)
    if (ticketed.length === 0) return []

    // Owner labels: batched spaces + host-profile reads (fail-soft to no names).
    const spaceIds = [...new Set(ticketed.map((e) => e.space_id).filter((id): id is string => !!id))]
    const spaceNames = new Map<string, string>()
    if (spaceIds.length > 0) {
      const { data: spaceRows } = await admin.from('spaces').select('id, name, brand_name').in('id', spaceIds)
      for (const s of spaceRows ?? []) {
        spaceNames.set(s.id, s.brand_name?.trim() || s.name?.trim() || '')
      }
    }
    const hostIds = [...new Set(ticketed.map((e) => e.host_id).filter((id): id is string => !!id))]
    const hostNames = new Map<string, string>()
    if (hostIds.length > 0) {
      const { data: hostRows } = await admin.from('profiles').select('id, display_name').in('id', hostIds)
      for (const h of hostRows ?? []) {
        if (h.display_name?.trim()) hostNames.set(h.id, h.display_name.trim())
      }
    }

    // Cover images: uploaded cover (public event-media URL) leads; else the scanned poster (a
    // short-lived signed URL from the private bucket, batch-signed in one storage call).
    const posterPaths = ticketed
      .filter((e) => !e.cover_image_path && e.poster_path)
      .map((e) => e.poster_path as string)
    const posterUrlByPath = posterPaths.length ? await posterSignedUrlMap(posterPaths) : new Map<string, string>()

    return ticketed.map((e): ProjectedTicket => {
      let cover: string | null = null
      if (e.cover_image_path) {
        cover = admin.storage.from('event-media').getPublicUrl(e.cover_image_path).data?.publicUrl ?? null
      } else if (e.poster_path) {
        cover = posterUrlByPath.get(e.poster_path) ?? null
      }
      const spaceName = e.space_id ? spaceNames.get(e.space_id) : ''
      const hostName = e.host_id ? hostNames.get(e.host_id) : ''
      const ownerLabel = spaceName || hostName || e.organizer_name?.trim() || 'Frequency'
      return {
        id: `event:${e.id}`,
        ownerKind: e.space_id ? 'space' : 'profile',
        ownerProfileId: e.host_id ?? null,
        ownerSpaceId: e.space_id ?? null,
        entityId: '',
        // A projected ticket is an Event wearing a product's shape; it sells no Journey.
        journeyPlanId: null,
        productKind: 'ticket',
        vertical: 'shop',
        title: e.title,
        description: e.description ?? null,
        images: cover ? [cover] : [],
        // The host's chosen crop travels with the cover, so the Market tile frames the poster the
        // same way the event's own hero does (ADR-845).
        coverFocus: readEventCoverFocus(e.theme),
        priceCents: ticketFromPriceCents(tiersByEvent.get(e.id) ?? []),
        currency: e.currency ?? 'usd',
        stock: null,
        category: ownerLabel,
        status: 'active',
        bookingSpaceId: null,
        condition: null,
        marketPublished: true,
        tags: [],
        metadata: {},
        createdAt: e.starts_at,
        updatedAt: e.starts_at,
        href: `/events/${e.slug}`,
        projected: true,
      }
    })
  } catch {
    return []
  }
}

// THE MARKETPLACE EVENT LISTING'S DATA (design_handoff_marketplace_redesign §3.3, Daniel's ruling
// 2026-12-07: tickets are bought on the Marketplace event page, with the EXISTING ticket checkout).
//
// One read path for /market/events/<slug>: the event (only one the Tickets rail would list, so the
// listing rule is the projection's: public, published, not cancelled or removed, upcoming or
// ongoing, not opted out of the Market by its host, ADR-844), its active ticket tiers shaped for the
// TicketButton the event page mounts, the membership lock the tiers need (ADR-823), and whether the
// payee can take money (ADR-819: a Space-hosted event pays the Space owner, else the host).
//
// Nothing here decides a sale. startTicket re-checks every gate; this is the honest preview, built
// the same way app/(main)/events/[slug]/event-member-page.tsx builds it.
//
// Daniel's ruling 2026-12-07: a view of this page does NOT stamp discovery. The proxy stamps only
// /market/<id> (one segment), and 'events' is reserved there (lib/commerce/marketplace-entry.ts).
interface EventListing {
  id: string
  slug: string
  title: string
  description: string | null
  startsAt: string
  endsAt: string | null
  timeZone: string
  venue: string | null
  city: string | null
  images: string[]
  host: { name: string; avatar: string | null; href: string | null; spaceSlug: string | null } | null
  tiers: TicketTierView[]
  /** Spots left across tiers with inventory, null when unlimited. */
  spotsLeft: number | null
  capacity: number | null
  flatPriceCents: number
  priceLabel: string
  fromCents: number | null
  soldOut: boolean
  hostPayoutReady: boolean
  ownsTicket: boolean
  viewerIsSpaceMember: boolean
  viewerSpaceTierId: string | null
  membershipSpace: { name: string; slug: string } | null
}

type ListingEventRow = {
  id: string
  slug: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  price_cents: number | null
  capacity: number | null
  cover_image_path: string | null
  gallery_image_paths: string[] | null
  space_id: string | null
  host_space_id: string | null
  host_id: string | null
  organizer_name: string | null
  venue_name: string | null
  city: string | null
  time_zone: string | null
  theme: unknown
  removed_at: string | null
}

type ListingTierRow = {
  id: string
  name: string
  description: string | null
  pricing_mode: TicketTierView['pricingMode']
  price_cents: number | null
  min_cents: number | null
  suggested_cents: number | null
  quantity: number | null
  sold: number
  member_only: boolean
  space_members_only: boolean
  space_tier_id: string | null
  sales_start_at: string | null
  sales_starts_days_before: number | null
  sales_end_at: string | null
}

const usd = (cents: number) => (Number.isInteger(cents / 100) ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`)

/** PURE: the cheapest price a buyer can pay, for "From $X" (fixed tiers and buyer-chosen floors). */
function tierFromCents(tiers: Pick<TicketTierView, 'pricingMode' | 'priceCents' | 'minCents'>[], flat: number): number | null {
  const paid = tiers
    .map((t) => (t.pricingMode === 'fixed' ? t.priceCents : t.pricingMode === 'free' ? 0 : (t.minCents ?? 0)))
    .filter((c): c is number => c != null)
  if (paid.length) return Math.min(...paid)
  return flat > 0 ? flat : null
}

export async function loadEventListing(slug: string, viewerProfileId: string | null): Promise<EventListing | null> {
  const admin = createAdminClient()
  const now = new Date()
  const listableFrom = `${dayInZone(now, HOME_TZ)}T00:00:00.000Z`
  const { data } = await admin
    .from('events')
    .select(
      'id, slug, title, description, starts_at, ends_at, price_cents, capacity, cover_image_path, gallery_image_paths, space_id, host_space_id, host_id, organizer_name, venue_name, city, time_zone, theme, removed_at',
    )
    .eq('slug', slug)
    .eq('visibility', 'public')
    .eq('status', 'published')
    .eq('is_cancelled', false)
    .or(`starts_at.gte.${listableFrom},ends_at.gte.${now.toISOString()}`)
    .maybeSingle()
  const row = data as unknown as ListingEventRow | null
  if (!row || row.removed_at || listableOnly([row]).length === 0) return null

  const [{ data: rawTiers }, spaceRes, hostRes] = await Promise.all([
    admin
      .from('event_ticket_types')
      .select(
        'id, name, description, pricing_mode, price_cents, min_cents, suggested_cents, quantity, sold, member_only, space_members_only, space_tier_id, sales_start_at, sales_starts_days_before, sales_end_at, sort_order, created_at',
      )
      .eq('event_id', row.id)
      .eq('active', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    row.space_id
      ? admin.from('spaces').select('id, slug, name, brand_name, brand_logo_url, status, owner_profile_id').eq('id', row.space_id).maybeSingle()
      : Promise.resolve({ data: null }),
    row.host_id ? admin.from('profiles').select('id, handle, display_name, avatar_url').eq('id', row.host_id).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const tierRows = (rawTiers ?? []) as unknown as ListingTierRow[]
  // A Market event listing exists only for a ticketed event (the projection's own rule).
  if (tierRows.length === 0 && !(row.price_cents && row.price_cents > 0)) return null

  const tz = resolveZone(row.time_zone)
  const start = eventInstant(row.starts_at, tz)
  const tiers: TicketTierView[] = tierRows.map((t) => {
    const spotsLeft = t.quantity == null ? null : Math.max(0, t.quantity - (t.sold ?? 0))
    const sale = ticketOnSale(t, start, now)
    return {
      id: t.id,
      name: t.name,
      description: t.description,
      pricingMode: t.pricing_mode,
      priceCents: t.price_cents,
      minCents: t.min_cents,
      suggestedCents: t.suggested_cents,
      spotsLeft,
      soldOut: spotsLeft != null && spotsLeft <= 0,
      memberOnly: t.member_only,
      spaceMembersOnly: t.space_members_only || t.space_tier_id != null,
      spaceTierId: t.space_tier_id,
      membershipPriceLabel: null,
      notYetOnSale: sale.reason === 'not_yet',
      salesClosed: sale.reason === 'closed',
      opensOnLabel: sale.opensAt ? formatSalesDate(sale.opensAt, tz) : null,
    }
  })

  const space = spaceRes.data as
    | { id: string; slug: string; name: string | null; brand_name: string | null; brand_logo_url: string | null; status: string | null; owner_profile_id: string | null }
    | null
  const activeSpace = space && space.status === 'active' ? space : null
  const hostProfile = hostRes.data as { id: string; handle: string | null; display_name: string | null; avatar_url: string | null } | null
  const hostSpaceOwnerId = activeSpace && row.host_space_id === activeSpace.id ? activeSpace.owner_profile_id : null

  // Membership lock (ADR-823): the price a non-member sees and the viewer's own membership.
  let viewerIsSpaceMember = false
  let viewerSpaceTierId: string | null = null
  if (tiers.some((t) => t.spaceMembersOnly) && activeSpace) {
    const { listMembershipTiers } = await import('@/lib/spaces/memberships')
    const membershipTiers = await listMembershipTiers(activeSpace.id)
    for (const t of tiers) {
      if (!t.spaceMembersOnly) continue
      const tier = (t.spaceTierId ? membershipTiers.find((m) => m.id === t.spaceTierId) : null) ?? [...membershipTiers].sort((a, b) => a.priceCents - b.priceCents)[0]
      if (tier) {
        const amount = tier.priceCents <= 0 ? 'Free membership' : usd(tier.priceCents)
        t.membershipPriceLabel = tier.priceCents <= 0 ? amount : tier.interval === 'month' ? `${amount}/mo` : tier.interval === 'year' ? `${amount}/yr` : amount
      }
    }
    if (viewerProfileId) {
      const { data: mine } = await (admin as unknown as {
        from: (t: string) => { select: (c: string) => { eq: (a: string, b: string) => { eq: (a: string, b: string) => { eq: (a: string, b: string) => { maybeSingle: () => Promise<{ data: { tier_id: string } | null }> } } } } }
      })
        .from('space_memberships')
        .select('tier_id')
        .eq('space_id', activeSpace.id)
        .eq('member_profile_id', viewerProfileId)
        .eq('status', 'active')
        .maybeSingle()
      viewerIsSpaceMember = !!mine
      viewerSpaceTierId = mine?.tier_id ?? null
    }
  }

  const flat = row.price_cents ?? 0
  const payee = hostSpaceOwnerId ?? row.host_id
  const [hostPayoutReady, ownsTicket] = await Promise.all([
    (async () => (payee && (await payoutsLive()) ? (await getConnectStatus(payee)).ready : false))(),
    viewerProfileId ? hasTicket(row.id, viewerProfileId) : Promise.resolve(false),
  ])

  const coverUrl = row.cover_image_path ? admin.storage.from('event-media').getPublicUrl(row.cover_image_path).data?.publicUrl ?? null : null
  const gallery = (row.gallery_image_paths ?? [])
    .map((p) => admin.storage.from('event-media').getPublicUrl(p).data?.publicUrl ?? null)
    .filter((u): u is string => !!u)
  const limited = tierRows.filter((t) => t.quantity != null)
  const spotsLeft = limited.length ? limited.reduce((n, t) => n + Math.max(0, (t.quantity ?? 0) - (t.sold ?? 0)), 0) : null
  const fromCents = tierFromCents(tiers, flat)

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    timeZone: tz,
    venue: row.venue_name,
    city: row.city,
    images: [coverUrl, ...gallery].filter((u): u is string => !!u).slice(0, 5),
    host: activeSpace
      ? { name: activeSpace.brand_name ?? activeSpace.name ?? 'Space', avatar: activeSpace.brand_logo_url, href: `/spaces/${activeSpace.slug}`, spaceSlug: activeSpace.slug }
      : hostProfile?.display_name
        ? { name: hostProfile.display_name, avatar: hostProfile.avatar_url, href: hostProfile.handle ? `/people/${hostProfile.handle}` : null, spaceSlug: null }
        : row.organizer_name
          ? { name: row.organizer_name, avatar: null, href: null, spaceSlug: null }
          : null,
    tiers,
    spotsLeft,
    capacity: limited.length ? limited.reduce((n, t) => n + (t.quantity ?? 0), 0) : row.capacity,
    flatPriceCents: flat,
    priceLabel: `$${(flat / 100).toFixed(2)}`,
    fromCents,
    soldOut: tierRows.length > 0 ? ticketsSoldOut(tierRows) : false,
    hostPayoutReady,
    ownsTicket,
    viewerIsSpaceMember,
    viewerSpaceTierId,
    membershipSpace: activeSpace ? { name: activeSpace.brand_name ?? activeSpace.name ?? 'Space', slug: activeSpace.slug } : null,
  }
}
