import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordFinancialTransaction } from '@/lib/finance/record'
import { sendOrderReceipts } from './order-receipt'
import { deliverDigitalOrder, type OrderDelivery } from './digital-delivery'
import { cartCheckoutEnabled } from './cart-checkout-flag'
import { takePaidOutOfStoredCart } from './cart-store'
import type { OrderOwnerKind } from './types'

// SETTLE A HEALTH-LINE ORDER (LIVE-4985). The non-Stripe twin of settleCommerceSession
// (checkout.ts), for an order paid on the Space's OWN gateway (OpenNode today, NMI with LIVE-4984).
//
// AUTHORITY is the gateway: the caller (the OpenNode webhook) has verified the signature AND re-read the
// charge from OpenNode before calling, and passes the gateway's own transaction id and paid amount.
//
// The flip is guarded on payment_provider + provider_txn_id + status 'pending' + amount, so only the one
// real payment can mark the order paid. Every step after it is idempotent on its own, so a redelivery
// resumes rather than repeats: the finance row upserts on `commerce_order:<id>`, the stock decrement is a
// no-op once metadata.inventory_decremented is set, and receipts dedupe on stable recipient keys.
// The health-line scope (checkout.ts) is one Space's physical or digital goods, so there is no booking,
// Journey or split transfer to settle.
//
// Frequency's fee (platform_fee_cents) is recorded as revenue here, as on a Stripe sale, and invoiced
// to the Space monthly (LIVE-4986), because no application fee can ride a charge on the Space's account.

function db(): SupabaseClient {
  return createAdminClient()
}

interface HealthOrderRow {
  id: string
  owner_kind: OrderOwnerKind
  owner_profile_id: string | null
  owner_space_id: string | null
  entity_id: string
  amount_cents: number
  platform_fee_cents: number
  buyer_profile_id: string | null
  currency: string
  status: string
  paid_at: string | null
  metadata: Record<string, unknown> | null
}

/** A replay resumes an unfinished settle only once the first call cannot still be running: longer than
 *  the longest a Vercel function may live (800 s), so the two can never overlap. */
const RESUME_AFTER_MS = 15 * 60_000

const COLS = 'id, owner_kind, owner_profile_id, owner_space_id, entity_id, amount_cents, platform_fee_cents, buyer_profile_id, currency, status, paid_at, metadata'

/** True when the order is (now) paid and settled. Throws on a database error, so the webhook retries. */
export async function settleHealthLineOrder(input: {
  orderId: string
  provider: 'nmi' | 'opennode' | 'paypal'
  txnId: string
  paidCents: number
  buyerEmail?: string | null
}): Promise<boolean> {
  const { data: flipped, error: flipError } = await db()
    .from('commerce_orders')
    .update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', input.orderId)
    .eq('payment_provider', input.provider)
    .eq('provider_txn_id', input.txnId)
    .eq('status', 'pending')
    .eq('amount_cents', input.paidCents)
    .select(COLS)
  if (flipError) throw new Error(`[health-line] paid flip failed (order=${input.orderId}): ${flipError.message}`)
  let row: HealthOrderRow | null = ((flipped ?? []) as HealthOrderRow[])[0] ?? null
  const firstTime = !!row
  if (!row) {
    // A redelivery: resume only for the same verified payment.
    const { data, error } = await db()
      .from('commerce_orders')
      .select(COLS)
      .eq('id', input.orderId)
      .eq('payment_provider', input.provider)
      .eq('provider_txn_id', input.txnId)
      .eq('amount_cents', input.paidCents)
      .in('status', ['paid', 'fulfilled'])
      .maybeSingle()
    if (error) throw new Error(`[health-line] settlement replay read failed: ${error.message}`)
    row = (data as HealthOrderRow | null) ?? null
  }
  if (row && !firstTime) {
    // FENCE (no settlement lease on this path): a redelivery that lands while the first settle is still
    // delivering would issue a second set of gift card codes. So a replay does nothing once the settle
    // finished, and resumes an unfinished one only after the first call has surely ended or died.
    if (row.metadata?.health_settled === true) return true
    // An oversold order stopped here on purpose and waits for the Space's refund: never replay it, or
    // its write would land over the refund's own marker.
    if (row.metadata?.oversold === true) return false
    const paidAt = row.paid_at ? Date.parse(row.paid_at) : 0
    if (Date.now() - paidAt < RESUME_AFTER_MS) throw new Error('[health-line] settlement still in progress; retry later')
  }
  if (!row) {
    console.error('[health-line] a paid charge matches no pending order', { orderId: input.orderId, provider: input.provider, paidCents: input.paidCents })
    return false
  }
  if (firstTime && row.buyer_profile_id && cartCheckoutEnabled()) {
    try {
      const { data } = await db().from('commerce_order_items').select('product_id, variant_id, qty').eq('order_id', row.id)
      const paid = ((data ?? []) as { product_id: string | null; variant_id: string | null; qty: number }[]).flatMap((i) =>
        i.product_id ? [{ productId: i.product_id, variantId: i.variant_id, qty: i.qty }] : [],
      )
      if (paid.length) await takePaidOutOfStoredCart(row.buyer_profile_id, paid)
    } catch (err) {
      console.error('[health-line] could not take a paid order out of the saved cart', { orderId: row.id, err })
    }
  }

  await recordFinancialTransaction({
    entityId: row.entity_id,
    revenueType: 'commerce',
    amountCents: row.platform_fee_cents,
    profileId: row.buyer_profile_id,
    currency: row.currency,
    stripePaymentIntentId: null,
    sourceTable: 'commerce_orders',
    sourceId: row.id,
    idempotencyKey: `commerce_order:${row.id}`,
  })

  const { error: stockError } = await db().rpc('decrement_commerce_stock_atomic', { _order: row.id })
  if (stockError) {
    if (/out_of_stock/i.test(stockError.message ?? '')) {
      // The buyer paid for stock that sold out a moment earlier. The money is on the Space's own account,
      // so the refund is theirs to send (LIVE-4986 adds it to Orders). Never announce a sale that cannot ship.
      console.error('[health-line] oversold paid order; the Space must refund it', { orderId: row.id })
      const { data: cur } = await db().from('commerce_orders').select('metadata').eq('id', row.id).maybeSingle()
      const base = ((cur as { metadata?: Record<string, unknown> | null } | null)?.metadata ?? row.metadata ?? {}) as Record<string, unknown>
      // Only before a refund has claimed the row: once gateway_refund exists, oversold is already set
      // (the refund refuses without it), so there is nothing to write and nothing to erase.
      await db().from('commerce_orders').update({ metadata: { ...base, oversold: true } }).eq('id', row.id).is('metadata->gateway_refund', null)
      return false
    }
    throw new Error(`[health-line] stock decrement failed: ${stockError.message}`)
  }

  let deliveries: OrderDelivery[] = []
  try {
    deliveries = (await deliverDigitalOrder(db(), row.id)) ?? []
  } catch (err) {
    console.error('[health-line] digital delivery failed; the receipt goes without it', { orderId: row.id, err })
  }
  await sendOrderReceipts({
    id: row.id,
    ownerKind: row.owner_kind,
    ownerProfileId: row.owner_profile_id,
    ownerSpaceId: row.owner_space_id,
    buyerProfileId: row.buyer_profile_id,
    amountCents: row.amount_cents,
    currency: row.currency,
    buyerEmail: input.buyerEmail ?? null,
    ...(deliveries.length ? { deliveries } : {}),
  }, { strict: true })
  // Re-read first: delivery and the stock step write their own markers onto metadata.
  const { data: now } = await db().from('commerce_orders').select('metadata').eq('id', row.id).maybeSingle()
  const fresh = ((now as { metadata?: Record<string, unknown> | null } | null)?.metadata ?? row.metadata ?? {}) as Record<string, unknown>
  await db().from('commerce_orders').update({ metadata: { ...fresh, health_settled: true } }).eq('id', row.id)
  return true
}

/** An unpaid invoice that lapsed or failed: its pending order is cancelled, never a paid one. */
export async function cancelHealthLineOrder(orderId: string, provider: 'nmi' | 'opennode', txnId: string): Promise<void> {
  const { error } = await db()
    .from('commerce_orders')
    .update({ status: 'cancelled' })
    .eq('id', orderId)
    .eq('payment_provider', provider)
    .eq('provider_txn_id', txnId)
    .eq('status', 'pending')
  if (error) throw new Error(`[health-line] cancel failed (order=${orderId}): ${error.message}`)
}
