// A PRICED SERVICE TAKES PAYMENT AT BOOKING (LIVE-2594). Paid booking (startServiceDeposit, ADR-605) runs only for a
// service linked to a commerce product (space_service_types.product_id), and no owner screen ever set that link: an
// owner typed a price on the Availability page and every booking stayed a free request. This module keeps the link in
// step with the price the owner types, so the Availability page IS the owner screen:
//
//   * a price of $3 or more, no link   -> create the Space's own service product at that price, make it active, link it
//   * a price, linked to our product   -> keep the product's price and name in step, and keep it active
//   * no price (free), linked          -> unlink, so the service books free again (the product is left as it is)
//   * a price that is only shown        -> the same as no price: 'shown' and 'from' never take payment (LIVE-3887)
//   * a link to a product this Space does not own is never touched.
//
// The product is NOT published to the Market (market_published false): it exists so the booking can take payment.
// Server-only. Fail-soft per service: a product hiccup never loses the service save, and the next save retries.

import { createAdminClient } from '@/lib/supabase/admin'
import { createProduct, setProductStatus, updateProduct } from '@/lib/commerce/products'
import { PAID_PRICE_MIN_CENTS } from '@/lib/billing/paid-price-floor'

/** The service fields the sync reads. */
export interface PricedService {
  id: string
  name: string
  description: string | null
  durationMinutes: number
  priceCents: number | null
  productId: string | null
  /** LIVE-3887: 'shown' and 'from' prices are only shown, never taken at booking. Absent reads as 'paid'. */
  priceMode?: 'paid' | 'shown' | 'from'
}

/** The product fields the sync reads, for a product the service links to. */
export interface LinkedProduct {
  id: string
  ownerSpaceId: string | null
  priceCents: number
  title: string
  status: string
}

type ServiceProductStep =
  | { kind: 'none' }
  | { kind: 'create' }
  | { kind: 'update'; productId: string; priceCents: number; title: string; activate: boolean }
  | { kind: 'unlink' }

/** Is this a price a booking can charge? $3 or more (the paid floor, lib/billing/paid-price-floor.ts). PURE. */
export function chargeablePrice(cents: number | null | undefined): cents is number {
  return typeof cents === 'number' && Number.isFinite(cents) && Math.round(cents) >= PAID_PRICE_MIN_CENTS
}

/** What to do for one service, given its linked product (null when unlinked or unreadable). PURE. */
export function planServiceProduct(spaceId: string, s: PricedService, linked: LinkedProduct | null): ServiceProductStep {
  // LIVE-3887: a price that is only shown ('shown', 'from') never takes payment, so it holds no product link.
  const paid = chargeablePrice(s.priceCents) && (s.priceMode ?? 'paid') === 'paid'
  if (!s.productId) return paid ? { kind: 'create' } : { kind: 'none' }
  // A link we cannot read, or to another owner's product, is left exactly as it is.
  if (!linked || linked.ownerSpaceId !== spaceId) return { kind: 'none' }
  if (!paid) return { kind: 'unlink' }
  const price = Math.round(s.priceCents as number)
  const title = s.name.trim().slice(0, 200)
  const activate = linked.status !== 'active'
  if (linked.priceCents === price && linked.title === title && !activate) return { kind: 'none' }
  return { kind: 'update', productId: linked.id, priceCents: price, title, activate }
}

type Untyped = {
  from: (t: string) => {
    select: (c: string) => { in: (col: string, v: string[]) => PromiseLike<{ data: unknown[] | null; error: unknown }> }
    update: (v: Record<string, unknown>) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => PromiseLike<{ error: unknown }> } }
  }
}
const db = (): Untyped => createAdminClient() as unknown as Untyped

async function readLinked(ids: string[]): Promise<Map<string, LinkedProduct>> {
  const out = new Map<string, LinkedProduct>()
  if (ids.length === 0) return out
  const { data } = await db().from('commerce_products').select('id, owner_space_id, price_cents, title, status').in('id', ids)
  for (const r of (data ?? []) as { id: string; owner_space_id: string | null; price_cents: number; title: string; status: string }[]) {
    out.set(r.id, { id: r.id, ownerSpaceId: r.owner_space_id, priceCents: r.price_cents, title: r.title, status: r.status })
  }
  return out
}

async function setServiceProduct(spaceId: string, serviceId: string, productId: string | null): Promise<void> {
  await db().from('space_service_types').update({ product_id: productId }).eq('id', serviceId).eq('space_id', spaceId)
}

/** Bring every service's product link in step with its price. Returns how many services changed. Never throws. */
export async function syncServiceProducts(spaceId: string, services: PricedService[]): Promise<number> {
  let changed = 0
  let linked: Map<string, LinkedProduct>
  try {
    linked = await readLinked(services.flatMap((s) => (s.productId ? [s.productId] : [])))
  } catch {
    return 0
  }
  for (const s of services) {
    const step = planServiceProduct(spaceId, s, s.productId ? (linked.get(s.productId) ?? null) : null)
    try {
      if (step.kind === 'create') {
        const product = await createProduct({
          ownerKind: 'space',
          ownerSpaceId: spaceId,
          productKind: 'service',
          vertical: 'service',
          title: s.name,
          description: s.description,
          priceCents: Math.round(s.priceCents as number),
          bookingSpaceId: spaceId,
          marketPublished: false,
          service: { priceModel: 'fixed', durationMin: s.durationMinutes },
        })
        if (!product) continue
        await setProductStatus(product.id, 'active')
        await setServiceProduct(spaceId, s.id, product.id)
        changed++
      } else if (step.kind === 'update') {
        await updateProduct(step.productId, { priceCents: step.priceCents, title: step.title })
        if (step.activate) await setProductStatus(step.productId, 'active')
        changed++
      } else if (step.kind === 'unlink') {
        await setServiceProduct(spaceId, s.id, null)
        changed++
      }
    } catch (err) {
      console.error('[service-product-sync] service', s.id, err instanceof Error ? err.message : err)
    }
  }
  return changed
}
