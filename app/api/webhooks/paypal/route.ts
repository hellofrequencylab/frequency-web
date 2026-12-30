// PayPal webhook (LIVE-4992). Frequency's partner app points ONE webhook at https://<app>/api/webhooks/paypal
// for PAYMENT.CAPTURE.COMPLETED. The pay page settles a PayPal payment the moment its capture comes back
// (lib/commerce/health-pay.ts); this is the backstop for a capture whose answer was lost on the way, or
// one PayPal held as PENDING and completed later, so a paid order never stays unpaid.
//
// Security, in order, before anything is trusted:
//   1. PayPal itself checks the signature: POST /v1/notifications/verify-webhook-signature with the
//      transmission headers and PAYPAL_WEBHOOK_ID, and only verification_status SUCCESS passes (401 else).
//   2. The capture names our order (custom_id) and its PayPal order (related_ids.order_id); the order must
//      be a PayPal order whose provider_txn_id is that PayPal order.
//   3. Amount and currency must match the order, and the settle is guarded on them again and idempotent.
//
// A database error is a 500 so PayPal retries; every verified outcome is a 200.

import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { readCaptureEvent, verifyPayPalSignature } from '@/lib/commerce/providers/paypal'
import { settleHealthLineOrder } from '@/lib/commerce/health-settle'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function ack(handled: string, status = 200) {
  return NextResponse.json({ ok: status === 200 }, { status, headers: { 'x-frequency-handled': handled } })
}

export async function POST(req: Request) {
  let event: unknown
  try {
    const raw = await req.text()
    if (raw.length > 200_000) return ack('too_large', 413)
    event = JSON.parse(raw)
  } catch {
    return ack('unreadable', 400)
  }
  if (!(await verifyPayPalSignature(req.headers, event))) return ack('bad_signature', 401)

  const type = (event as { event_type?: unknown } | null)?.event_type
  const capture = readCaptureEvent(event)
  if (!capture) return ack(typeof type === 'string' ? `ignored_${type.slice(0, 40)}` : 'incomplete')
  if (!UUID_RE.test(capture.orderId)) return ack('not_ours')

  const { data: order, error } = await createAdminClient()
    .from('commerce_orders')
    .select('id, amount_cents, currency, status, provider_txn_id')
    .eq('id', capture.orderId)
    .eq('payment_provider', 'paypal')
    .maybeSingle()
  if (error) return ack('read_failed', 500)
  if (!order) return ack('unknown_order')
  if (order.provider_txn_id !== capture.paypalOrderId) {
    // A capture for a PayPal order this order no longer names: the nightly match (LIVE-4986) refunds it.
    console.error('[paypal-webhook] capture does not match the order it names', { orderId: order.id })
    return ack('txn_mismatch')
  }
  if (capture.amountCents !== order.amount_cents || capture.currency !== String(order.currency).toLowerCase()) {
    console.error('[paypal-webhook] capture amount does not match its order', { orderId: order.id, amountCents: capture.amountCents })
    return ack('amount_mismatch')
  }
  if (order.status !== 'pending' && order.status !== 'paid') return ack(`order_${order.status}`)

  try {
    await settleHealthLineOrder({ orderId: order.id, provider: 'paypal', txnId: capture.paypalOrderId, paidCents: order.amount_cents })
  } catch {
    return ack('settle_failed', 500)
  }
  return ack('settled')
}
