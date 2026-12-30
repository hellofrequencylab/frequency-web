// OpenNode charge webhook (LIVE-4985). Every health-line Bitcoin invoice is created with
// callback_url = https://<app>/api/webhooks/opennode, and OpenNode POSTs a form body here on each
// status change: id, order_id, status, hashed_order, and amounts in satoshis.
//
// Security, in order, before anything is trusted:
//   1. The order named by order_id must be a health-line OpenNode order whose provider_txn_id is this
//      charge id, so a body can only ever speak about the one invoice it was made for.
//   2. hashed_order must equal HMAC-SHA256(that Space's own API key, charge id). Each Space has its own
//      key, so there is no shared secret to leak; a bad signature is a 401.
//   3. The charge is re-read from OpenNode with the same key, and only OpenNode's own status and dollar
//      value decide the outcome. A replayed or forged body can at most settle a payment that happened.
//
// paid → settle (health-settle.ts, idempotent). expired / failed → cancel the pending order.
// Everything else (unpaid, processing, underpaid, refunded) is acknowledged and changes nothing.
// A database error is a 500 so OpenNode retries; every verified outcome is a 200.

import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { openHealthLineKeys } from '@/lib/commerce/providers/accounts'
import { fetchCharge, verifyOpenNodeSignature } from '@/lib/commerce/providers/opennode'
import { cancelHealthLineOrder, settleHealthLineOrder } from '@/lib/commerce/health-settle'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function ack(handled: string, status = 200) {
  return NextResponse.json({ ok: status === 200 }, { status, headers: { 'x-frequency-handled': handled } })
}

export async function POST(req: Request) {
  let form: URLSearchParams
  try {
    const raw = await req.text()
    if (raw.length > 20_000) return ack('too_large', 413)
    form = new URLSearchParams(raw)
  } catch {
    return ack('unreadable', 400)
  }
  const chargeId = (form.get('id') ?? '').trim()
  const orderId = (form.get('order_id') ?? '').trim()
  const hashed = (form.get('hashed_order') ?? '').trim()
  if (!chargeId || !UUID_RE.test(orderId) || !hashed) return ack('incomplete', 400)

  const { data: order, error } = await createAdminClient()
    .from('commerce_orders')
    .select('id, owner_space_id, amount_cents, currency, status')
    .eq('id', orderId)
    .eq('payment_provider', 'opennode')
    .eq('provider_txn_id', chargeId)
    .maybeSingle()
  if (error) return ack('read_failed', 500)
  if (!order?.owner_space_id) return ack('unknown_charge', 401)

  const keys = await openHealthLineKeys(order.owner_space_id, 'opennode')
  const apiKey = keys?.apiKey ?? ''
  if (!apiKey || !verifyOpenNodeSignature(apiKey, chargeId, hashed)) return ack('bad_signature', 401)

  const charge = await fetchCharge(apiKey, chargeId)
  if (!charge || charge.id !== chargeId) return ack('charge_unreadable', 500)
  if (charge.orderId && charge.orderId !== orderId) return ack('order_mismatch', 401)

  try {
    if (charge.status === 'paid') {
      // OpenNode priced the invoice in the order's own dollars; settle only when that value matches.
      if (charge.currency !== String(order.currency).toLowerCase() || charge.fiatCents !== order.amount_cents) {
        console.error('[opennode-webhook] paid charge does not match its order', {
          orderId, chargeId, fiatCents: charge.fiatCents, currency: charge.currency,
        })
        return ack('amount_mismatch')
      }
      await settleHealthLineOrder({ orderId, provider: 'opennode', txnId: chargeId, paidCents: order.amount_cents })
      return ack('paid')
    }
    if (charge.status === 'expired' || charge.status === 'failed') {
      await cancelHealthLineOrder(orderId, 'opennode', chargeId)
      return ack(charge.status)
    }
    return ack(`ignored_${charge.status}`)
  } catch (err) {
    console.error('[opennode-webhook] settle failed; OpenNode will retry', { orderId, chargeId, err })
    return ack('retry', 500)
  }
}
