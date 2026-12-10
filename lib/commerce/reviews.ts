// Product / listing-level reviews (ADR-598, Phase 8). A member leaves ONE 1-5 star rating +
// optional note on a commerce_products row (a Market listing or a Space Shop item); the
// aggregate shows on the product card + detail. Mirrors the Space reviews shape
// (lib/spaces/content-data.ts + content-actions.ts) — smallint rating, body, status
// moderation, one-per-author upsert. Server-only (admin client behind app-code authz).
//
// types: regenerated after the 20261112000000_commerce_reviews migration applies. Until then
// db() is annotated as the untyped SupabaseClient so `.from('commerce_reviews')` type-checks
// (same idiom as lib/commerce/reports.ts).

import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { productIdsSharingJourney } from '@/lib/journeys/paid'

function db(): SupabaseClient {
  return createAdminClient()
}

// The average is computed over the most recent REVIEWS_CAP rows (matches space_reviews). An
// early-stage listing never comes close, so this stays exact in practice.
const REVIEWS_CAP = 50

interface ProductReviewItem {
  id: string
  rating: number
  body: string
  verifiedPurchase: boolean
  createdAt: string
  author: { displayName: string; avatarUrl: string | null } | null
}

export interface ProductReviewsData {
  average: number | null
  count: number
  latest: ProductReviewItem[]
}

const EMPTY: ProductReviewsData = { average: null, count: 0, latest: [] }

/** The VISIBLE reviews for a product: average, count, and the latest few (newest first).
 *  ONE query, no N+1 (the author display fields ride the embedded select). Fail-safe to empty. */
export async function getProductReviews(productId: string): Promise<ProductReviewsData> {
  if (!productId) return EMPTY
  try {
    const scope = await productIdsSharingJourney(productId)
    const { data } = await db()
      .from('commerce_reviews')
      .select(
        'id, rating, body, verified_purchase, created_at, reviewer_profile_id, reviewer:profiles!reviewer_profile_id ( display_name, avatar_url )',
      )
      .in('product_id', scope)
      .eq('status', 'visible')
      .order('created_at', { ascending: false })
      .limit(REVIEWS_CAP)
    const rows = (data ?? []) as Record<string, unknown>[]
    if (rows.length === 0) return EMPTY
    // One review per member: a re-price can leave a historical pair until the next edit. The wall
    // keeps the newest.
    const seen = new Set<string>()
    const latest: ProductReviewItem[] = []
    for (const r of rows) {
      const key = String(r.reviewer_profile_id || r.id)
      if (seen.has(key)) continue
      seen.add(key)
      const author = r.reviewer as { display_name?: unknown; avatar_url?: unknown } | null
      latest.push({
        id: String(r.id),
        rating: Number(r.rating) || 0,
        body: typeof r.body === 'string' ? r.body : '',
        verifiedPurchase: r.verified_purchase === true,
        createdAt: String(r.created_at),
        author: author
          ? {
              displayName: (author.display_name as string) || 'Member',
              avatarUrl: (author.avatar_url as string) ?? null,
            }
          : null,
      })
    }
    if (latest.length === 0) return EMPTY
    const ratings = latest.map((r) => r.rating)
    const average = Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
    return { average, count: latest.length, latest }
  } catch {
    return EMPTY
  }
}

/** The signed-in viewer's OWN review of a product (rating + body), or null. Prefills the form
 *  so a member edits rather than duplicates. Fail-safe to null. */
export async function getMyProductReview(
  productId: string,
  viewerId: string | null,
): Promise<{ rating: number; body: string } | null> {
  if (!productId || !viewerId) return null
  try {
    const scope = await productIdsSharingJourney(productId)
    const { data } = await db()
      .from('commerce_reviews')
      .select('rating, body')
      .in('product_id', scope)
      .eq('reviewer_profile_id', viewerId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!data) return null
    const row = data as Record<string, unknown>
    return { rating: Number(row.rating) || 0, body: typeof row.body === 'string' ? row.body : '' }
  } catch {
    return null
  }
}

/** The viewer's own reviews of these products, keyed by product id (LIVE-3316): the buyer's Orders page
 *  shows "Edit your review" with their stars on a line they already reviewed. One query. Fail-safe to empty. */
export async function myReviewsFor(
  viewerId: string | null,
  productIds: string[],
): Promise<Map<string, { rating: number; body: string }>> {
  const out = new Map<string, { rating: number; body: string }>()
  const ids = [...new Set(productIds.filter(Boolean))]
  if (!viewerId || ids.length === 0) return out
  try {
    const { data } = await db()
      .from('commerce_reviews')
      .select('product_id, rating, body')
      .in('product_id', ids)
      .eq('reviewer_profile_id', viewerId)
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      out.set(String(row.product_id), { rating: Number(row.rating) || 0, body: typeof row.body === 'string' ? row.body : '' })
    }
  } catch {
    // fail-safe: the button reads "Leave a review" and the upsert still finds the existing row
  }
  return out
}

export interface ProductRating {
  average: number
  count: number
}

/** Batch aggregate ratings for a set of products, for card grids (Market / Space Shop). One
 *  query, grouped in-process. Returns a Map keyed by product_id; a product with no visible
 *  reviews is simply absent. Fail-safe to an empty Map. */
export async function productRatingsFor(productIds: string[]): Promise<Map<string, ProductRating>> {
  const out = new Map<string, ProductRating>()
  const ids = Array.from(new Set(productIds.filter(Boolean)))
  if (ids.length === 0) return out
  try {
    const { data: products } = await db()
      .from('commerce_products')
      .select('id, journey_plan_id')
      .in('id', ids)
    const planIds = [
      ...new Set(
        ((products ?? []) as { journey_plan_id?: string | null }[])
          .map((p) => p.journey_plan_id)
          .filter((id): id is string => !!id),
      ),
    ]
    const planToRequested = new Map<string, string>()
    for (const p of (products ?? []) as { id?: unknown; journey_plan_id?: string | null }[]) {
      if (p.journey_plan_id) planToRequested.set(p.journey_plan_id, String(p.id))
    }
    const productToCanonical = new Map<string, string>()
    for (const id of ids) productToCanonical.set(id, id)
    let scope = ids
    if (planIds.length > 0) {
      const { data: siblings } = await db()
        .from('commerce_products')
        .select('id, journey_plan_id')
        .in('journey_plan_id', planIds)
      for (const s of (siblings ?? []) as { id?: unknown; journey_plan_id?: string | null }[]) {
        const canon = s.journey_plan_id ? planToRequested.get(s.journey_plan_id) : undefined
        if (canon) productToCanonical.set(String(s.id), canon)
      }
      scope = [...new Set([...ids, ...((siblings ?? []) as { id?: unknown }[]).map((s) => String(s.id))])]
    }
    const { data } = await db()
      .from('commerce_reviews')
      .select('product_id, rating, reviewer_profile_id')
      .in('product_id', scope)
      .eq('status', 'visible')
    const sums = new Map<string, { sum: number; count: number }>()
    const seen = new Set<string>()
    for (const r of (data ?? []) as {
      product_id?: unknown
      rating?: unknown
      reviewer_profile_id?: unknown
    }[]) {
      const canon = productToCanonical.get(String(r.product_id))
      if (!canon) continue
      const reviewer = String(r.reviewer_profile_id || `${r.product_id}:${r.rating}`)
      const dedupe = `${canon}:${reviewer}`
      if (seen.has(dedupe)) continue
      seen.add(dedupe)
      const rating = Number(r.rating) || 0
      const acc = sums.get(canon) ?? { sum: 0, count: 0 }
      acc.sum += rating
      acc.count += 1
      sums.set(canon, acc)
    }
    for (const [pid, { sum, count }] of sums) {
      if (count > 0) out.set(pid, { average: Math.round((sum / count) * 10) / 10, count })
    }
    return out
  } catch {
    return out
  }
}

/** Whether a member has a SETTLED order (paid / fulfilled) that includes this product — the
 *  verified-purchase signal, and the gate on review creation (LIVE-697). A Journey sibling
 *  counts (productIdsSharingJourney). Fail-safe to false. */
export async function hasPurchasedProduct(profileId: string, productId: string): Promise<boolean> {
  if (!profileId || !productId) return false
  try {
    const scope = await productIdsSharingJourney(productId)
    const { data } = await db()
      .from('commerce_order_items')
      .select('id, order:commerce_orders!inner ( buyer_profile_id, status )')
      .in('product_id', scope)
      .eq('order.buyer_profile_id', profileId)
      .in('order.status', ['paid', 'fulfilled'])
      .limit(1)
    return (data ?? []).length > 0
  } catch {
    return false
  }
}

/** Insert / update a member's review (upsert on product_id + reviewer_profile_id). The caller
 *  MUST already be authorized (a signed-in member who is not the seller and who has a settled
 *  order). verified_purchase is derived, not client-supplied. Returns true on success. */
export async function upsertProductReview(input: {
  productId: string
  reviewerProfileId: string
  rating: number
  body: string
  verifiedPurchase: boolean
}): Promise<boolean> {
  const rating = Math.trunc(input.rating)
  if (!(rating >= 1 && rating <= 5)) return false
  // Moderation must be DURABLE: if an operator hid this member's review, editing/re-submitting it must
  // NOT flip it back to visible (else moderation is trivially reversible by the author). Preserve an
  // existing 'hidden' status; a brand-new review defaults to 'visible'.
  //
  // DIRECTION — FAIL CLOSED (SCAN-539): `error` is destructured and checked because a PostgREST error
  // arrives in `error`, not as a throw, and an unchecked read left `existing` null, which took the
  // "brand-new review" branch and wrote status 'visible' — silently UN-HIDING a review an operator had
  // moderated, by the author's own edit. On an unreadable prior status we do not know whether this
  // review is hidden, so we refuse the WRITE rather than guess. Refusing is safer than either guess:
  // defaulting to 'visible' reverses moderation, and defaulting to 'hidden' would silently bury a
  // first-time reviewer's honest review with no signal to them. `false` is the caller's existing
  // "could not save, try again" arm, so a transient blip is retryable and nothing is lost.
  const scope = await productIdsSharingJourney(input.productId)
  const ids = scope.length > 0 ? scope : [input.productId]
  const { data, error } = await db()
    .from('commerce_reviews')
    .select('status, product_id')
    .in('product_id', ids)
    .eq('reviewer_profile_id', input.reviewerProfileId)
    .order('updated_at', { ascending: false })
    .limit(1)
  if (error) {
    console.error('[reviews] prior moderation status unreadable, refusing upsert:', error.message)
    return false
  }
  const existing = (Array.isArray(data) ? data[0] : data) as { status?: string; product_id?: string } | null
  const status = existing?.status === 'hidden' ? 'hidden' : 'visible'
  const payload = {
    product_id: existing?.product_id || input.productId,
    reviewer_profile_id: input.reviewerProfileId,
    rating,
    body: input.body.trim().slice(0, 2000),
    verified_purchase: input.verifiedPurchase,
    status,
    updated_at: new Date().toISOString(),
  }
  // Stay on the row that already exists, even if it hangs off an archived product. Moving it onto
  // the live uuid would leave a second review from the same member after the next re-price.
  if (existing?.product_id) {
    const { error: updateErr } = await db()
      .from('commerce_reviews')
      .update(payload)
      .eq('product_id', existing.product_id)
      .eq('reviewer_profile_id', input.reviewerProfileId)
    return !updateErr
  }
  const { error: upsertErr } = await db()
    .from('commerce_reviews')
    .upsert(payload, { onConflict: 'product_id,reviewer_profile_id' })
  return !upsertErr
}

/** Hide a review (operator moderation; reversible, sets status hidden rather than deleting). */
export async function hideProductReview(id: string): Promise<void> {
  const { error } = await db()
    .from('commerce_reviews')
    .update({ status: 'hidden', updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error(error.message)
}

/** Un-hide a review (operator moderation; the reverse of hideProductReview). */
export async function unhideProductReview(id: string): Promise<void> {
  const { error } = await db()
    .from('commerce_reviews')
    .update({ status: 'visible', updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error(error.message)
}

// ── Operator moderation queue (the /admin/marketplace/reviews console) ──────────────────────────────
// The one place an operator SEES every product review, visible AND hidden, to spot-check and moderate.
// Reads through the admin client behind the platform-staff gate (RLS's public policy only exposes
// VISIBLE reviews on active products, which is deliberately too narrow for oversight). Mirrors
// listMarketplaceReports.

export interface ModeratedReview {
  id: string
  productId: string
  productTitle: string
  rating: number
  body: string
  status: 'visible' | 'hidden'
  createdAt: string
  reviewer: string
}

const MODERATION_CAP = 200

/** Every product review for the operator queue, newest first (visible + hidden). Carries the product
 *  title + reviewer name for the row. ONE query, no N+1 (both ride embedded selects). Fail-safe to []. */
export async function listReviewsForModeration(): Promise<ModeratedReview[]> {
  try {
    const { data } = await db()
      .from('commerce_reviews')
      .select(
        'id, product_id, rating, body, status, created_at, product:commerce_products!product_id ( title ), reviewer:profiles!reviewer_profile_id ( display_name )',
      )
      .order('created_at', { ascending: false })
      .limit(MODERATION_CAP)
    return ((data ?? []) as Record<string, unknown>[]).map((r) => {
      const product = r.product as { title?: unknown } | null
      const reviewer = r.reviewer as { display_name?: unknown } | null
      return {
        id: String(r.id),
        productId: String(r.product_id),
        productTitle: (product?.title as string) || 'Untitled listing',
        rating: Number(r.rating) || 0,
        body: typeof r.body === 'string' ? r.body : '',
        status: r.status === 'hidden' ? 'hidden' : 'visible',
        createdAt: String(r.created_at),
        reviewer: (reviewer?.display_name as string) || 'Member',
      }
    })
  } catch {
    return []
  }
}

/** How many reviews are visible vs hidden, for the console's stat cards. Fail-safe to zeros. */
export async function reviewStatusCounts(): Promise<{ visible: number; hidden: number }> {
  try {
    const { data } = await db().from('commerce_reviews').select('status')
    const counts = { visible: 0, hidden: 0 }
    for (const r of (data ?? []) as { status?: unknown }[]) {
      if (r.status === 'hidden') counts.hidden += 1
      else counts.visible += 1
    }
    return counts
  } catch {
    return { visible: 0, hidden: 0 }
  }
}
