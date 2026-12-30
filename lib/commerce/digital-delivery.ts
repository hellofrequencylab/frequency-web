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
import { signDownloadDeliveries } from './download-links'
import { planGiftCards, readGiftCards, redeemGiftCard, restoreGiftCard, type GiftCardRecord } from './gift-cards'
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

async function readOrder(client: SupabaseClient, orderId: string, strict = false): Promise<{ order: OrderRow; items: ItemRow[] } | null> {
  const { data: order, error: orderError } = await client
    .from('commerce_orders')
    .select('id, currency, metadata, fulfillment_status, status')
    .eq('id', orderId)
    .maybeSingle()
  if (strict && orderError) throw new Error(`[commerce] delivery order read failed: ${orderError.message}`)
  if (orderError || !order) return null
  const { data: items, error: itemsError } = await client
    .from('commerce_order_items')
    .select('id, title, qty, unit_cents, commerce_products(product_kind, metadata)')
    .eq('order_id', orderId)
  if (strict && itemsError) throw new Error(`[commerce] delivery items read failed: ${itemsError.message}`)
  if (itemsError) return null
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
 * Failed reads and writes leave the settlement step open for a retry.
 */
export async function deliverDigitalOrder(client: SupabaseClient, orderId: string, now: Date = new Date()): Promise<OrderDelivery[]> {
  const read = await readOrder(client, orderId, true)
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
    let issue = client
      .from('commerce_orders')
      .update({ metadata: { ...(order.metadata ?? {}), giftCards: cards } })
      .eq('id', orderId)
      .in('status', ['paid', 'fulfilled'])
    // Refund and redemption writes are independent of the settlement lease.
    issue = order.metadata == null ? issue.is('metadata', null) : issue.eq('metadata', JSON.stringify(order.metadata))
    const { data, error } = await issue.select('metadata')
    if (error) throw new Error(`[commerce] gift card issue failed: ${error.message}`)
    if (!data?.length) throw new Error('[commerce] gift card issue wrote nothing; retry')
  }

  if (orderIsAllDigital(items) && (order.fulfillment_status === 'none' || order.fulfillment_status === 'pending')) {
    const { data, error } = await client
      .from('commerce_orders')
      .update({ fulfillment_status: 'delivered' })
      .eq('id', orderId)
      .in('status', ['paid', 'fulfilled'])
      .in('fulfillment_status', ['none', 'pending'])
      .select('id')
    if (error) throw new Error(`[commerce] delivery write failed: ${error.message}`)
    if (!data?.length) throw new Error('[commerce] order changed during delivery; retry')
  }

  // Downloads in our Storage go out as links that expire (SCAN-1495), signed here and never stored.
  return signDownloadDeliveries(client, deliveriesFor(items, cards))
}

/** Read what an order hands over, writing nothing. For the on-page confirmation after settle. */
export async function readOrderDeliveries(client: SupabaseClient, orderId: string): Promise<OrderDelivery[]> {
  const read = await readOrder(client, orderId)
  if (!read || (read.order.status !== 'paid' && read.order.status !== 'fulfilled')) return []
  return signDownloadDeliveries(client, deliveriesFor(read.items, readGiftCards(read.order.metadata)))
}

// ── THE GIFT CARD DESK (SCAN-1464): a Space looks a code up and takes value off it by hand ──────────

export interface GiftCardLookup {
  code: string
  orderId: string
  title: string
  initialCents: number
  balanceCents: number
  currency: string
  issuedAt: string
  buyer: string | null
  /** False when the order was refunded or cancelled: the code is no longer good. */
  valid: boolean
  redemptions: GiftCardRecord['redemptions']
}

interface DeskOrderRow {
  id: string
  status: string
  metadata: Record<string, unknown> | null
  guest_email: string | null
  buyer_profile_id: string | null
}

async function findOrderForCode(client: SupabaseClient, spaceId: string, code: string): Promise<DeskOrderRow | null> {
  const { data } = await client
    .from('commerce_orders')
    .select('id, status, metadata, guest_email, buyer_profile_id')
    .eq('owner_space_id', spaceId)
    .contains('metadata', { giftCards: [{ code }] })
    .limit(1)
  return ((data ?? [])[0] as DeskOrderRow | undefined) ?? null
}

/** Find one of THIS Space's codes. Another Space's code reads as not found. */
export async function lookupSpaceGiftCard(client: SupabaseClient, spaceId: string, code: string): Promise<GiftCardLookup | null> {
  const order = await findOrderForCode(client, spaceId, code)
  if (!order) return null
  const card = readGiftCards(order.metadata).find((c) => c.code === code)
  if (!card) return null
  const { data: item } = await client.from('commerce_order_items').select('title').eq('id', card.itemId).maybeSingle()
  return {
    code: card.code,
    orderId: order.id,
    title: (item as { title?: string } | null)?.title ?? 'Gift card',
    initialCents: card.initialCents,
    balanceCents: card.balanceCents,
    currency: card.currency,
    issuedAt: card.issuedAt,
    buyer: order.guest_email,
    valid: order.status === 'paid' || order.status === 'fulfilled',
    redemptions: card.redemptions,
  }
}

/**
 * Take `cents` off one of this Space's codes. The write is guarded on the balance it read, so two
 * people at the desk cannot both spend the same value: the second is told to look again.
 */
export async function redeemSpaceGiftCard(
  client: SupabaseClient,
  input: { spaceId: string; code: string; cents: number; by: string | null; note?: string; now?: Date; orderId?: string },
): Promise<{ ok: true; balanceCents: number } | { ok: false; error: string }> {
  const order = await findOrderForCode(client, input.spaceId, input.code)
  if (!order) return { ok: false, error: 'No gift card with that code here.' }
  if (order.status !== 'paid' && order.status !== 'fulfilled') return { ok: false, error: 'This gift card was refunded and is no longer good.' }
  const cards = readGiftCards(order.metadata)
  const card = cards.find((c) => c.code === input.code)
  if (!card) return { ok: false, error: 'No gift card with that code here.' }
  const next = redeemGiftCard(card, input.cents, input.by, (input.now ?? new Date()).toISOString(), input.note, input.orderId)
  if (!next.ok) return next
  const { data, error } = await client
    .from('commerce_orders')
    .update({ metadata: { ...(order.metadata ?? {}), giftCards: cards.map((c) => (c.code === card.code ? next.card : c)) } })
    .eq('id', order.id)
    .in('status', ['paid', 'fulfilled'])
    .eq('metadata', JSON.stringify(order.metadata))
    .contains('metadata', { giftCards: [{ code: card.code, balanceCents: card.balanceCents }] })
    .select('id')
  if (error) {
    console.error('[commerce] gift card redeem failed', { orderId: order.id, error: error.message })
    return { ok: false, error: 'Could not save that. Try again.' }
  }
  if (!data?.length) return { ok: false, error: 'This gift card just changed. Look it up again.' }
  return { ok: true, balanceCents: next.card.balanceCents }
}

/**
 * Put back what an online order took off one of this Space's codes (SCAN-1465): the checkout failed,
 * the buyer walked away, or the order was refunded in full. Idempotent: a second call finds the
 * give-back already written and does nothing. Guarded on the balance it read, like the spend, and
 * retried once when the card changed under it. Returns false only when the write failed, so the caller
 * can log it or throw for a retry.
 */
export async function restoreSpaceGiftCard(
  client: SupabaseClient,
  input: { spaceId: string; code: string; orderId: string; now?: Date },
): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const order = await findOrderForCode(client, input.spaceId, input.code)
    if (!order) return true
    const cards = readGiftCards(order.metadata)
    const card = cards.find((c) => c.code === input.code)
    if (!card) return true
    const next = restoreGiftCard(card, input.orderId, (input.now ?? new Date()).toISOString())
    if (!next) return true
    const { data, error } = await client
      .from('commerce_orders')
      .update({ metadata: { ...(order.metadata ?? {}), giftCards: cards.map((c) => (c.code === card.code ? next : c)) } })
      .eq('id', order.id)
      .contains('metadata', { giftCards: [{ code: card.code, balanceCents: card.balanceCents }] })
      .select('id')
    if (error) {
      console.error('[commerce] gift card give-back failed', { orderId: input.orderId, error: error.message })
      return false
    }
    if (data?.length) return true
  }
  console.error('[commerce] gift card give-back lost a race twice', { orderId: input.orderId })
  return false
}
