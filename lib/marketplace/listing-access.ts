import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isMarketplaceOperator, marketplaceVisibility, type MarketArea } from './visibility'

// WHO MAY ACT ON A CLASSIFIED OR HOUSING LISTING. The area switch (lib/marketplace/visibility.ts) used
// to reach only the pages, so while an area was held back its actions still answered to anyone who had
// a listing id: a member could message the lister, ask a question or file a report on a listing no
// member could open. Contact, questions and reports read this one rule.

type ConnectListingKind = 'market_listing' | 'listing'

export interface ConnectListing {
  ownerId: string | null
  title: string
  status: string
  area: MarketArea
  path: string
}

export const LISTING_GONE = 'This listing is no longer available.'

/** The listing row behind a target, or null when there is none. A failed read throws. */
export async function readConnectListing(
  db: SupabaseClient,
  kind: ConnectListingKind,
  id: string,
): Promise<ConnectListing | null> {
  const classified = kind === 'market_listing'
  const { data, error } = await db
    .from(classified ? 'market_listings' : 'listings')
    .select(classified ? 'author_id, title, status' : 'owner_profile_id, title, status, vertical')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`listing read failed: ${error.message}`)
  if (!data) return null
  const row = data as unknown as Record<string, unknown>
  const housing = !classified && row.vertical === 'housing'
  return {
    ownerId: ((classified ? row.author_id : row.owner_profile_id) as string | null) ?? null,
    title: (row.title as string) ?? 'Listing',
    status: row.status as string,
    area: housing ? 'housing' : 'market',
    path: `${housing ? '/housing' : '/classifieds'}/${id}`,
  }
}

/** True when this caller may use the area at all: it is switched on, or they run the marketplace. */
export async function areaOpenToCaller(area: MarketArea): Promise<boolean> {
  const visible = await marketplaceVisibility()
  return visible[area] || (await isMarketplaceOperator())
}

/** The listing when a member may contact its lister or ask about it: live, and in an open area. */
export async function openConnectListing(
  db: SupabaseClient,
  kind: ConnectListingKind,
  id: string,
): Promise<ConnectListing | null> {
  const listing = await readConnectListing(db, kind, id)
  if (!listing || listing.status !== 'active') return null
  return (await areaOpenToCaller(listing.area)) ? listing : null
}
