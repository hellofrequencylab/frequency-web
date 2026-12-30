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

const NOT_YET = 'This order is still being set up. Try again in a minute.'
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
  // Settlement (finance, stock, delivery) must finish before a refund unwinds it, or the refund's
  // negative entry and stock give-back can land before the sale's own. An oversold order stops
  // settlement on purpose (finance in, stock never taken) and is exactly the one to refund.
  const settled = row.metadata?.health_settled === true || row.metadata?.oversold === true
  const marked = row.metadata?.gateway_refund as { state?: string } | undefined
  if (marked?.state === 'sent') {
    if (!settled) return { error: NOT_YET }
    await recordOffStripeRefund(row.id, provider)
    return { ok: true }
  }
  if (marked) return { error: UNSURE }
  if (!settled) return { error: NOT_YET }

  // CLAIM, before any money moves.
  const metadata = { ...(row.metadata ?? {}), gateway_refund: { state: 'sending', at: new Date().toISOString() } }
  let claim = db().from('commerce_orders').update({ metadata }).eq('id', row.id).in('status', ['paid', 'fulfilled']).is('metadata->gateway_refund', null).or('metadata->>health_settled.eq.true,metadata->>oversold.eq.true')
  const stock = row.metadata?.inventory_decremented
  claim = stock == null ? claim.is('metadata->>inventory_decremented', null) : claim.eq('metadata->>inventory_decremented', String(stock))
  const { data: claimed, error: claimError } = await claim.select('id')
  if (claimError || !claimed?.length) return { error: 'This order changed while you were looking. Reload the page and try again.' }

  const result = await sendRefund(row, provider)
  // Merge onto the row as it is now (other steps write their own markers), only while ours says sending.
  const set = async (state: string | null): Promise<boolean> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const { data: now } = await db().from('commerce_orders').select('metadata').eq('id', row.id).maybeSingle()
      const fresh = { ...(((now as { metadata?: Record<string, unknown> | null } | null)?.metadata) ?? metadata) }
      if (state) fresh.gateway_refund = { state, at: new Date().toISOString() }
      else delete fresh.gateway_refund
      const { data: done, error: writeError } = await db()
        .from('commerce_orders')
        .update({ metadata: fresh })
        .eq('id', row.id)
        .eq('metadata->gateway_refund->>state', 'sending')
        .select('id')
      if (!writeError && done?.length) return true
    }
    console.error('[off-stripe-refund] could not record the refund marker', { orderId: row.id, state })
    return false
  }

  if (result === 'declined') {
    const cleared = await set(null)
    if (!cleared) return { error: 'The payment provider would not refund this order, and we could not unlock it here. Refund it from your account there instead.' }
    return { error: 'The payment provider would not refund this order. Refund it from your account there instead.' }
  }
  if (result === 'unknown') return { error: UNSURE }
  if (!(await set('sent'))) return { error: 'The refund was sent, but the order did not finish updating. Frequency finishes it on its own. Do not refund again.' }
  try {
    await recordOffStripeRefund(row.id, provider)
  } catch (err) {
    console.error('[off-stripe-refund] refund sent, order unwind failed; the nightly match finishes it', { orderId: row.id, err })
    return { error: 'The refund was sent, but the order did not finish updating. Frequency finishes it on its own. Do not refund again.' }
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
