import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordOffStripeRefund } from '@/lib/commerce/checkout'
import { openHealthLineKeys, paypalMerchantFor } from './accounts'
import { refundCardSale } from './nmi'
import { refundPayPalOrder } from './paypal'

// REFUND AN ORDER PAID ON THE SPACE'S OWN GATEWAY (LIVE-4986). The Orders tab's Refund button, for an
// order paid by NMI card or PayPal / Venmo: the money is on the Space's own account, so the refund is
// sent from that account, then the order is recorded refunded through the same unwind a Stripe refund
// runs (lib/commerce/checkout.ts recordOffStripeRefund). Full refunds only. Bitcoin (OpenNode) has no
// refund API without the buyer's own address, so it is refused with a plain way to do it.
//
// ONE REFUND PER ORDER: a compare-and-set marker (metadata.gateway_refund) is written before any money
// moves, so two presses, two tabs or two managers cannot send two refunds. A decline clears it; an
// answer we cannot read keeps it, so nothing is sent twice, and the message says to check the gateway.
//
// AUTHORITY: the caller (lib/commerce/space-refunds.ts) has already pinned the order to the Space whose
// money manager is asking. Server only. No em dashes.

function db(): SupabaseClient {
  return createAdminClient()
}

interface Row {
  id: string
  owner_space_id: string | null
  payment_provider: string
  provider_txn_id: string | null
  status: string
  amount_cents: number
  metadata: Record<string, unknown> | null
}

type Outcome = { ok: true } | { error: string }

const UNSURE = 'We could not confirm the refund with the payment provider. Do not refund again: check your account there first, then reload this page.'

export async function refundOffStripeOrder(orderId: string): Promise<Outcome> {
  const { data, error } = await db()
    .from('commerce_orders')
    .select('id, owner_space_id, payment_provider, provider_txn_id, status, amount_cents, metadata')
    .eq('id', orderId)
    .maybeSingle()
  if (error) return { error: 'We could not read that order. Try again.' }
  const row = data as Row | null
  if (!row?.owner_space_id) return { error: 'We could not find that order.' }
  const provider = row.payment_provider
  if (provider === 'opennode') {
    return { error: 'Bitcoin payments are refunded from your OpenNode account, to an address the buyer gives you. Frequency cannot send it for you yet.' }
  }
  if (provider !== 'nmi' && provider !== 'paypal') return { error: 'This order is refunded another way.' }
  if (row.status === 'refunded') {
    // A refund already sent whose unwind was cut short: finish it.
    await recordOffStripeRefund(row.id, provider)
    return { ok: true }
  }
  if (row.status !== 'paid' && row.status !== 'fulfilled') return { error: 'Only a paid order can be refunded.' }
  if (!row.provider_txn_id || row.provider_txn_id.startsWith('claim:')) return { error: 'This order has no payment to refund yet.' }
  const marked = row.metadata?.gateway_refund as { state?: string } | undefined
  if (marked?.state === 'sent') {
    await recordOffStripeRefund(row.id, provider)
    return { ok: true }
  }
  if (marked) return { error: UNSURE }

  // CLAIM, before any money moves.
  const metadata = { ...(row.metadata ?? {}), gateway_refund: { state: 'sending', at: new Date().toISOString() } }
  let claim = db().from('commerce_orders').update({ metadata }).eq('id', row.id).in('status', ['paid', 'fulfilled']).is('metadata->gateway_refund', null)
  const stock = row.metadata?.inventory_decremented
  claim = stock == null ? claim.is('metadata->>inventory_decremented', null) : claim.eq('metadata->>inventory_decremented', String(stock))
  const { data: claimed, error: claimError } = await claim.select('id')
  if (claimError || !claimed?.length) return { error: 'This order changed while you were looking. Reload the page and try again.' }

  const result = await sendRefund(row, provider)
  const set = (state: string | null) =>
    db()
      .from('commerce_orders')
      .update({ metadata: state ? { ...metadata, gateway_refund: { state, at: new Date().toISOString() } } : { ...(row.metadata ?? {}) } })
      .eq('id', row.id)
      .eq('metadata->gateway_refund->>state', 'sending')

  if (result === 'declined') {
    await set(null)
    return { error: 'The payment provider would not refund this order. Refund it from your account there instead.' }
  }
  if (result === 'unknown') return { error: UNSURE }
  await set('sent')
  try {
    await recordOffStripeRefund(row.id, provider)
  } catch (err) {
    console.error('[off-stripe-refund] refund sent, order unwind failed; press Refund again to finish it', { orderId: row.id, err })
    return { error: 'The refund was sent, but the order did not finish updating. Press Refund again to finish it. No second refund is sent.' }
  }
  return { ok: true }
}

async function sendRefund(row: Row, provider: 'nmi' | 'paypal'): Promise<'refunded' | 'declined' | 'unknown'> {
  const spaceId = row.owner_space_id as string
  const txn = row.provider_txn_id as string
  if (provider === 'nmi') {
    const keys = await openHealthLineKeys(spaceId, 'nmi')
    if (!keys?.securityKey) return 'declined'
    const r = await refundCardSale(keys.securityKey, txn, row.amount_cents)
    return r.kind === 'approved' ? 'refunded' : r.kind
  }
  const merchantId = await paypalMerchantFor(spaceId)
  if (!merchantId) return 'declined'
  return refundPayPalOrder(merchantId, txn, row.id)
}
