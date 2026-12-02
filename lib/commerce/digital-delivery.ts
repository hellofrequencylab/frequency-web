// HANDING OVER A DIGITAL ORDER THE MOMENT IT IS PAID (SCAN-1463).
//
// A product's delivery (lib/commerce/delivery.ts) says what the buyer gets: a download link, a link
// to a page, or a gift card code. When the order settles, this:
//   1. issues the gift card codes (lib/commerce/gift-cards.ts), stored on the order's metadata,
//      idempotently, so a retried settle never issues a second set;
//   2. marks an all-digital order delivered, so the seller's queue does not ask them to "ship" it;
//   3. returns what the buyer gets, for the receipt and the on-page confirmation.
//
// Takes the caller's client (the settle path's service client) rather than importing one, so this
// module adds no RLS bypass of its own. Every read is keyed on an order id the caller already holds.

import type { SupabaseClient } from '@supabase/supabase-js'
import { readDelivery, type DeliveryMode } from './delivery'
import { planGiftCards, readGiftCards, type GiftCardRecord } from './gift-cards'
import type { ProductKind } from './types'

export interface OrderDelivery {
  title: string
  mode: Exclude<DeliveryMode, 'ship'>
  /** download / link: where the buyer goes. */
  url?: string
  /** link: the button words. */
  label?: string
  note?: string
  /** gift_card: one per unit. */
  codes?: { code: string; cents: number; currency: string }[]
}

interface ItemRow {
  id: string
  title: string
  qty: number
  unit_cents: number
  commerce_products: { product_kind: ProductKind; metadata: Record<string, unknown> | null } | null
}

interface OrderRow {
  id: string
  currency: string
  metadata: Record<string, unknown> | null
  fulfillment_status: string
  status: string
}

async function readOrder(client: SupabaseClient, orderId: string): Promise<{ order: OrderRow; items: ItemRow[] } | null> {
  const { data: order } = await client
    .from('commerce_orders')
    .select('id, currency, metadata, fulfillment_status, status')
    .eq('id', orderId)
    .maybeSingle()
  if (!order) return null
  const { data: items } = await client
    .from('commerce_order_items')
    .select('id, title, qty, unit_cents, commerce_products(product_kind, metadata)')
    .eq('order_id', orderId)
  return { order: order as OrderRow, items: ((items ?? []) as unknown as ItemRow[]) }
}

/** What each line hands over, given the order's gift card records. PURE. */
export function deliveriesFor(items: ItemRow[], cards: GiftCardRecord[]): OrderDelivery[] {
  const out: OrderDelivery[] = []
  for (const it of items) {
    const p = it.commerce_products
    if (!p) continue
    const d = readDelivery(p.product_kind, p.metadata)
    if (!d || d.mode === 'ship') continue
    const base = { title: it.title, ...(d.note ? { note: d.note } : {}) }
    if (d.mode === 'gift_card') {
      out.push({
        ...base,
        mode: 'gift_card',
        codes: cards
          .filter((c) => c.itemId === it.id)
          .sort((a, b) => a.unit - b.unit)
          .map((c) => ({ code: c.code, cents: c.initialCents, currency: c.currency })),
      })
    } else {
      out.push({ ...base, mode: d.mode, ...(d.url ? { url: d.url } : {}), ...(d.label ? { label: d.label } : {}) })
    }
  }
  return out
}

/** True when nothing on the order ships: every line is a download, link or gift card. PURE. */
export function orderIsAllDigital(items: ItemRow[]): boolean {
  return items.length > 0 && items.every((it) => {
    const p = it.commerce_products
    const d = p ? readDelivery(p.product_kind, p.metadata) : null
    return !!d && d.mode !== 'ship'
  })
}

/**
 * Issue codes and mark delivered, then return what the buyer gets. Safe to run more than once.
 * Throws only on a failed write, so the settle step that calls it can retry.
 */
export async function deliverDigitalOrder(client: SupabaseClient, orderId: string, now: Date = new Date()): Promise<OrderDelivery[]> {
  const read = await readOrder(client, orderId)
  if (!read) return []
  const { order, items } = read
  if (order.status !== 'paid' && order.status !== 'fulfilled') return []

  const giftLines = items
    .filter((it) => {
      const p = it.commerce_products
      return !!p && readDelivery(p.product_kind, p.metadata)?.mode === 'gift_card'
    })
    .map((it) => ({ itemId: it.id, qty: it.qty, unitCents: it.unit_cents }))

  const existing = readGiftCards(order.metadata)
  const { cards, added } = planGiftCards(giftLines, existing, { currency: order.currency || 'usd', now: now.toISOString() })
  if (added > 0) {
    // Merge over the row's own metadata (refund records, split shares and checkout markers live
    // beside it). Two settles cannot race here: the caller holds the order's settlement lease
    // (claim_commerce_settlement), and planGiftCards keeps every code already stored.
    const { data, error } = await client
      .from('commerce_orders')
      .update({ metadata: { ...(order.metadata ?? {}), giftCards: cards } })
      .eq('id', orderId)
      .select('metadata')
    if (error) throw new Error(`[commerce] gift card issue failed: ${error.message}`)
    if (!data?.length) throw new Error('[commerce] gift card issue wrote nothing; retry')
  }

  if (orderIsAllDigital(items) && (order.fulfillment_status === 'none' || order.fulfillment_status === 'pending')) {
    const { error } = await client
      .from('commerce_orders')
      .update({ fulfillment_status: 'delivered' })
      .eq('id', orderId)
      .in('fulfillment_status', ['none', 'pending'])
    if (error) console.error('[commerce] could not mark a digital order delivered', { orderId, error: error.message })
  }

  return deliveriesFor(items, cards)
}

/** Read what an order hands over, writing nothing. For the on-page confirmation after settle. */
export async function readOrderDeliveries(client: SupabaseClient, orderId: string): Promise<OrderDelivery[]> {
  const read = await readOrder(client, orderId)
  if (!read || (read.order.status !== 'paid' && read.order.status !== 'fulfilled')) return []
  return deliveriesFor(read.items, readGiftCards(read.order.metadata))
}
