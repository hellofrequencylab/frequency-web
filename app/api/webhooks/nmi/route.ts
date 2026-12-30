// NMI webhook (LIVE-4984). Each Space that takes cards on its own NMI account points a webhook at
// https://<app>/api/webhooks/nmi for Transaction Sale Success. The pay page settles a sale the moment
// NMI approves it (lib/commerce/health-pay.ts); this is the backstop for a sale whose answer was lost
// on the way back (a timeout, a crash), so a charged card never leaves its order unpaid.
//
// Security, in order, before anything is trusted:
//   1. The body names an order (event_body.order_id, set from the sale's orderid) that is a pending or
//      paid health-line NMI order, and only that order's Space's keys are used.
//   2. Webhook-Signature must be HMAC-SHA256(that Space's own webhook signing key, `<nonce>.<raw body>`).
//      Each Space has its own key, so there is no shared secret to leak; a bad signature is a 401.
//   3. The order's provider_txn_id must be this sale's transaction id, or a card claim the pay page left
//      (`claim:...`), which is bound to this transaction id first, guarded on that exact claim.
//   4. The settle is guarded on the order's amount (lib/commerce/health-settle.ts), and idempotent.
//
// A database error is a 500 so NMI retries; every verified outcome is a 200.

import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { openHealthLineKeys } from '@/lib/commerce/providers/accounts'
import { parseSaleEvent, verifyNmiSignature } from '@/lib/commerce/providers/nmi'
import { settleHealthLineOrder } from '@/lib/commerce/health-settle'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function ack(handled: string, status = 200) {
  return NextResponse.json({ ok: status === 200 }, { status, headers: { 'x-frequency-handled': handled } })
}

export async function POST(req: Request) {
  let raw: string
  let parsed: unknown
  try {
    raw = await req.text()
    if (raw.length > 100_000) return ack('too_large', 413)
    parsed = JSON.parse(raw)
  } catch {
    return ack('unreadable', 400)
  }
  const type = (parsed as { event_type?: unknown } | null)?.event_type
  const sale = parseSaleEvent(parsed)
  if (!sale) return ack(typeof type === 'string' ? `ignored_${type.slice(0, 40)}` : 'incomplete', typeof type === 'string' ? 200 : 400)
  if (!UUID_RE.test(sale.orderId)) return ack('not_ours')

  const db = createAdminClient()
  const { data: order, error } = await db
    .from('commerce_orders')
    .select('id, owner_space_id, amount_cents, status, provider_txn_id')
    .eq('id', sale.orderId)
    .eq('payment_provider', 'nmi')
    .maybeSingle()
  if (error) return ack('read_failed', 500)
  if (!order?.owner_space_id) return ack('unknown_order', 401)

  const keys = await openHealthLineKeys(order.owner_space_id, 'nmi')
  if (!keys?.signingKey || !verifyNmiSignature(keys.signingKey, raw, req.headers.get('webhook-signature'))) {
    return ack('bad_signature', 401)
  }

  if (sale.amountCents !== null && sale.amountCents !== order.amount_cents) {
    console.error('[nmi-webhook] sale amount does not match its order', { orderId: order.id, amountCents: sale.amountCents })
    return ack('amount_mismatch')
  }

  const held = order.provider_txn_id ?? ''
  if (order.status === 'pending' && held.startsWith('claim:')) {
    const { error: bindError } = await db
      .from('commerce_orders')
      .update({ provider_txn_id: sale.transactionId })
      .eq('id', order.id)
      .eq('status', 'pending')
      .eq('provider_txn_id', held)
    if (bindError) return ack('bind_failed', 500)
  } else if (held !== sale.transactionId) {
    // A second sale on an order that is already bound to another one: never settle it here.
    console.error('[nmi-webhook] sale does not match the order it names', { orderId: order.id, transactionId: sale.transactionId })
    return ack('txn_mismatch')
  }

  try {
    const settled = await settleHealthLineOrder({
      orderId: order.id,
      provider: 'nmi',
      txnId: sale.transactionId,
      paidCents: order.amount_cents,
    })
    return ack(settled ? 'paid' : 'not_settled')
  } catch {
    return ack('settle_failed', 500)
  }
}
