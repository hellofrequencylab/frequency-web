// Local Marketplace (vertical 5, ADR-148): geolocated, no-fee listings members
// swap / give / lend / request. No in-app payment — we connect people (DMs) and
// they arrange offline. Server-only. Writes go through the service-role admin
// client behind app-code authz (callers enforce: author owns the listing); the
// market_listings table is new, so we read/write through an untyped handle until
// `supabase gen types` is re-run (repo convention — see lib/journey-plans.ts).

// ── `import 'server-only'` IS THE POINT OF THE LINE BELOW, NOT DECORATION (LIVE-037) ──────────
// The header above already said "Server-only." A comment enforces nothing: two client components
// imported LISTING_KINDS from here and shipped the service-role client to the browser. The
// directive makes that a BUILD FAILURE that names the importer.
import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { listReadFailClosed } from '@/lib/discover'
import { resolveSeedOwnerProfileId } from '@/lib/listing-seeder/seed-owner'
import type { ListingDetail, ListingPickupPrecision } from '@/lib/listing-seeder/types'
import type { SupabaseClient } from '@supabase/supabase-js'

function db(): SupabaseClient {
  return createAdminClient()
}

// The vocabulary lives in ./marketplace-core (dependency-free) so client components can read
// it without dragging this module's admin client into the browser (LIVE-037). Re-exported here
// so every existing server caller is unchanged.
export { LISTING_KINDS } from './marketplace-core'
export type { ListingKind, ListingStatus, ListingDetailField, ListingPatch } from './marketplace-core'
import { isTakenDownRefusal, TAKEN_DOWN, type ListingKind, type ListingStatus, type ListingDetailField, type ListingPatch } from './marketplace-core'

interface MarketListing {
  id: string
  author_id: string | null
  title: string
  description: string | null
  kind: ListingKind
  category: string | null
  price_note: string | null
  status: ListingStatus
  images: string[]
  neighborhood: string | null
  city: string | null
  latitude: number | null
  longitude: number | null
  /** Ordered [{label, value}] item detail chips (jsonb; defaults to []). */
  details: ListingDetailField[]
  /** The seller's exact pickup address. Private unless pickup_precision === 'exact'. */
  pickup_address: string | null
  /** 'area' (default) shows only the approximate location; 'exact' reveals pickup_address. */
  pickup_precision: 'area' | 'exact'
  circle_id: string | null
  /** True when this listing is still held by the Frequency seed owner AND unclaimed (a live claim
   *  token, no claimed_at). Drives the "Unclaimed" browse-card badge. Fail-soft false when the seed
   *  owner can't be resolved. */
  seededUnclaimed: boolean
  created_at: string
  updated_at: string
}

export interface MarketListingWithAuthor extends MarketListing {
  author: { id: string; display_name: string; handle: string; avatar_url: string | null } | null
}

const COLS =
  'id, author_id, title, description, kind, category, price_note, status, images, ' +
  'neighborhood, city, latitude, longitude, details, pickup_address, pickup_precision, ' +
  'circle_id, claim_token, claimed_at, created_at, updated_at'
const AUTHOR = 'author:profiles!author_id(id, display_name, handle, avatar_url)'

const touch = () => ({ updated_at: new Date().toISOString() })

/** Whether a raw row is a seeded, still-unclaimed listing (owned by the seed owner, live claim token,
 *  no claimed_at). Fail-soft false when the seed owner is unknown. PURE. */
function computeSeededUnclaimed(row: Record<string, unknown>, seedOwnerId: string | null): boolean {
  if (!seedOwnerId) return false
  return (
    (row.author_id as string | null) === seedOwnerId &&
    (row.claim_token as string | null) != null &&
    (row.claimed_at as string | null) == null
  )
}

// --- Reads ----------------------------------------------------------------

/** A JSONB default does not guarantee the shape of older rows. Keep valid chips in
 *  their original order without rewriting the seller's data when a page opens. */
function readListing(row: Record<string, unknown>, seedOwnerId: string | null): MarketListingWithAuthor {
  const details = Array.isArray(row.details)
    ? row.details.filter((entry: unknown): entry is ListingDetailField =>
        typeof entry === 'object' && entry !== null &&
        'label' in entry && typeof entry.label === 'string' &&
        'value' in entry && typeof entry.value === 'string',
      )
    : []
  return {
    ...(row as unknown as MarketListingWithAuthor),
    details,
    seededUnclaimed: computeSeededUnclaimed(row, seedOwnerId),
  }
}

interface ListOpts {
  kind?: ListingKind | null
  q?: string | null
  limit?: number
  /** Rows to skip, for a caller that walks every page (app/sitemap.ts, SCAN-1262). Naming it,
   *  0 included, makes the read a page: ordered by `id` after `created_at` so no row sits on two
   *  pages. Left out, the read is the same query it always was. */
  offset?: number
}

/** Active listings, newest first, with author. Optional kind + text filter. A failed read is
 *  REPORTED as failed (LIVE-331): a database answer logs and resolves `[]`, a transport failure
 *  throws `TransientReadError` after the retry ladder, so app/sitemap.ts abandons that
 *  regeneration rather than emptying the classifieds for an hour. The thunk builds a fresh query
 *  per attempt. */
export async function listListings(opts: ListOpts = {}): Promise<MarketListingWithAuthor[]> {
  const build = () => {
    let query = db()
      .from('market_listings')
      .select(`${COLS}, ${AUTHOR}`)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
    if (opts.kind) query = query.eq('kind', opts.kind)
    if (opts.q && opts.q.trim()) {
      const needle = opts.q.trim().replace(/[%,()]/g, ' ').slice(0, 80)
      if (needle.trim()) query = query.or(`title.ilike.%${needle}%,description.ilike.%${needle}%,category.ilike.%${needle}%`)
    }
    const limit = opts.limit ?? 60
    if (opts.offset === undefined) return query.limit(limit)
    const from = Math.max(Math.floor(opts.offset), 0)
    return query.order('id', { ascending: false }).range(from, from + limit - 1)
  }
  // Resolve the seed owner once per query (process-memoized) so each row can carry seededUnclaimed.
  const [rows, seedOwnerId] = await Promise.all([
    listReadFailClosed<Record<string, unknown>>('classified_listings', build),
    resolveSeedOwnerProfileId(),
  ])
  return rows.map((row) => readListing(row, seedOwnerId))
}

/** Live listings on the whole board, by kind. The board loads one page at a time, so it cannot count them itself. */
export async function countListings(): Promise<{ total: number; free: number; lend: number; request: number }> {
  const count = async (kind?: ListingKind) => {
    let query = db().from('market_listings').select('id', { count: 'exact', head: true }).eq('status', 'active')
    if (kind) query = query.eq('kind', kind)
    return (await query).count ?? 0
  }
  const [total, free, lend, request] = await Promise.all([count(), count('free'), count('lend'), count('request')])
  return { total, free, lend, request }
}

// --- Saves (market_listing_saves), private to the member --------------------

/** THROWS on a failed write, so the button can flip back (the same contract as lib/listings saveListing). */
export async function setClassifiedSaved(profileId: string, listingId: string, saved: boolean): Promise<void> {
  const row = { profile_id: profileId, listing_id: listingId }
  const table = db().from('market_listing_saves')
  const { error } = saved ? await table.upsert(row) : await table.delete().match(row)
  if (error) throw new Error(`Could not update your saved listings: ${error.message}`)
}

/** Which of these the member saved: one read for the whole board. Fail-safe to none. */
export async function listSavedClassifiedIds(profileId: string, listingIds: string[]): Promise<Set<string>> {
  if (listingIds.length === 0) return new Set()
  const { data } = await db().from('market_listing_saves').select('listing_id').eq('profile_id', profileId).in('listing_id', listingIds)
  return new Set(((data ?? []) as { listing_id: string }[]).map((r) => r.listing_id))
}

/** The member's saved listings that are still live, newest saved first. */
export async function listSavedClassifieds(profileId: string, limit = 100): Promise<MarketListingWithAuthor[]> {
  const [{ data }, seedOwnerId] = await Promise.all([
    db()
      .from('market_listing_saves')
      .select(`created_at, listing:market_listings!inner(${COLS}, ${AUTHOR})`)
      .eq('profile_id', profileId)
      .eq('listing.status', 'active')
      .order('created_at', { ascending: false })
      .limit(limit),
    resolveSeedOwnerProfileId(),
  ])
  return ((data ?? []) as unknown as { listing: Record<string, unknown> }[]).map(({ listing }) =>
    readListing(listing, seedOwnerId),
  )
}

/** A single listing with its author. Null if not found. */
export async function getListing(id: string): Promise<MarketListingWithAuthor | null> {
  const [{ data }, seedOwnerId] = await Promise.all([
    db().from('market_listings').select(`${COLS}, ${AUTHOR}`).eq('id', id).maybeSingle(),
    resolveSeedOwnerProfileId(),
  ])
  if (!data) return null
  return readListing(data as Record<string, unknown>, seedOwnerId)
}

export async function listingAuthorId(id: string): Promise<string | null> {
  const { data } = await db().from('market_listings').select('author_id').eq('id', id).maybeSingle()
  return (data as { author_id: string | null } | null)?.author_id ?? null
}

/** The one-time claim token for a seeded, still-unclaimed listing (null when claimed or not seeded).
 *  Reads the secret directly, so the CALLER must gate this to platform staff before surfacing it — it
 *  builds the shareable "claim this listing" link an operator sends the real poster. */
export async function getListingClaimToken(id: string): Promise<string | null> {
  const { data } = await db()
    .from('market_listings')
    .select('claim_token, claimed_at')
    .eq('id', id)
    .maybeSingle()
  const row = data as { claim_token: string | null; claimed_at: string | null } | null
  if (!row || row.claimed_at) return null
  return row.claim_token ?? null
}

// --- Mutations (callers enforce: the author owns the listing) ---------------

/** Normalize image URLs: trim, drop empties, cap at 6. */
function cleanImages(images: string[] | undefined): string[] {
  return (images ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 6)
}

/** Normalize item-detail chips: trim both parts, drop any row missing a label or value, cap at 20.
 *  Order is preserved (the chips render in the given order on the detail rail). ListingDetail and the
 *  detail-view ListingDetailField are the same {label, value} shape, so both write paths share this. */
function cleanDetails(details: ListingDetail[] | undefined): ListingDetail[] {
  return (details ?? [])
    .map((d) => ({ label: (d?.label ?? '').trim().slice(0, 40), value: (d?.value ?? '').trim().slice(0, 160) }))
    .filter((d) => d.label && d.value)
    .slice(0, 20)
}

export interface ListingInput {
  title: string
  description?: string | null
  kind?: ListingKind
  category?: string | null
  priceNote?: string | null
  /** Ordered item-detail chips ({label, value}) for the detail rail. Defaults to []. */
  details?: ListingDetail[]
  /** Pickup precision: 'area' (approximate, default) or 'exact' (reveal pickup_address). */
  pickupPrecision?: ListingPickupPrecision
  neighborhood?: string | null
  city?: string | null
  circleId?: string | null
  images?: string[]
  latitude?: number | null
  longitude?: number | null
}

export async function createListing(authorId: string, input: ListingInput): Promise<MarketListing | null> {
  const { data } = await db()
    .from('market_listings')
    .insert({
      author_id: authorId,
      title: input.title.trim().slice(0, 120),
      description: input.description?.trim() || null,
      kind: input.kind ?? 'offer',
      category: input.category?.trim().slice(0, 40) || null,
      price_note: input.priceNote?.trim().slice(0, 80) || null,
      details: cleanDetails(input.details),
      pickup_precision: input.pickupPrecision ?? 'area',
      neighborhood: input.neighborhood?.trim().slice(0, 80) || null,
      city: input.city?.trim().slice(0, 80) || null,
      circle_id: input.circleId || null,
      images: cleanImages(input.images),
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
    })
    .select(COLS)
    .maybeSingle()
  if (!data) return null
  // A freshly created row is never a "seeded, unclaimed" browse state yet (the seeder mints its claim
  // token in a separate step right after); reads recompute it. Default false keeps the shape honest.
  return { ...(data as unknown as MarketListing), seededUnclaimed: false }
}

export async function updateListing(id: string, patch: ListingPatch): Promise<void> {
  const update: Record<string, unknown> = {}
  if (patch.title !== undefined) update.title = patch.title.trim().slice(0, 120) || 'Untitled'
  if (patch.description !== undefined) update.description = patch.description?.trim() || null
  if (patch.kind !== undefined) update.kind = patch.kind
  if (patch.category !== undefined) update.category = patch.category?.trim().slice(0, 40) || null
  if (patch.priceNote !== undefined) update.price_note = patch.priceNote?.trim().slice(0, 80) || null
  if (patch.neighborhood !== undefined) update.neighborhood = patch.neighborhood?.trim().slice(0, 80) || null
  if (patch.city !== undefined) update.city = patch.city?.trim().slice(0, 80) || null
  if (patch.images !== undefined) update.images = cleanImages(patch.images)
  if (patch.latitude !== undefined) update.latitude = patch.latitude
  if (patch.longitude !== undefined) update.longitude = patch.longitude
  if (patch.details !== undefined) update.details = cleanDetails(patch.details)
  if (patch.pickupAddress !== undefined) update.pickup_address = patch.pickupAddress?.trim() || null
  if (patch.pickupPrecision !== undefined) update.pickup_precision = patch.pickupPrecision === 'exact' ? 'exact' : 'area'
  if (Object.keys(update).length === 0) return
  const { error } = await db().from('market_listings').update({ ...update, ...touch() }).eq('id', id)
  if (error) throw new Error(`Could not update the listing: ${error.message}`)
}

export async function setListingStatus(id: string, status: ListingStatus): Promise<void> {
  const { error } = await db().from('market_listings').update({ status, ...touch() }).eq('id', id)
  if (error) throw new Error(isTakenDownRefusal(error) ? TAKEN_DOWN : `Could not update the listing status: ${error.message}`)
}

export async function deleteListing(id: string): Promise<void> {
  const { error } = await db().from('market_listings').delete().eq('id', id)
  if (error) throw new Error(`Could not delete the listing: ${error.message}`)
}
