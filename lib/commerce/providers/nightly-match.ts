import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordOffStripeRefund } from '@/lib/commerce/checkout'
import { settleHealthLineOrder } from '@/lib/commerce/health-settle'
import { openHealthLineKeys, paypalMerchantFor } from './accounts'
import { queryNmi, type NmiTransaction } from './nmi'
import { paypalRefundState } from './paypal'
import { refundOffStripeOrder } from './off-stripe-refund'

// THE MATCH FOR ORDERS PAID ON A SPACE'S OWN GATEWAY (LIVE-4994). Rides the half-hourly reconcile pass
// (app/api/cron/reconcile-transfers). Every step asks the gateway or replays an idempotent step, and every
// write is a compare-and-set on what the row held when it was read, so a run that overlaps a webhook, a
// buyer or a manager changes nothing twice. Five steps, oldest first, each bounded:
//   1. settle   a paid NMI, Bitcoin or PayPal order whose settlement never finished (no health_settled)
//   2. claims   a pending card order still holding claim:<ms>:<id> after 15 minutes: NMI is asked by order
//               id; an approved sale for the right amount is bound and settled, none at all releases it
//   3. stuck    a refund whose answer we could not read (gateway_refund sending, over an hour): the
//               gateway is asked; a refund it shows is recorded, none clears the marker
//   4. unwind   a sent refund whose recording or unwind was cut short (gateway_refund sent, no refund_unwound)
//   5. oversold a paid card or PayPal order that sold out under a late payment is refunded in full (a
//               Bitcoin one goes back to an address only the buyer has: settlement logged it for the Space)
// A stray PayPal capture needs no step: only this server captures, and only the PayPal order the row names.
// Server only. No em dashes.

function db(): SupabaseClient {
  return createAdminClient()
}

const SETTLE_AFTER_MS = 16 * 60_000
const CLAIM_AFTER_MS = 15 * 60_000
const STUCK_AFTER_MS = 60 * 60_000
const OWN = ['nmi', 'opennode', 'paypal']
const REFUNDABLE = ['nmi', 'paypal']

interface Row {
  id: string
  owner_space_id: string | null
  payment_provider: string
  provider_txn_id: string | null
  status: string
  amount_cents: number
  metadata: Record<string, unknown> | null
}
const COLS = 'id, owner_space_id, payment_provider, provider_txn_id, status, amount_cents, metadata'

interface OffStripeMatch {
  settled: number
  claimsBound: number
  claimsReleased: number
  refundsRecorded: number
  markersCleared: number
  unwound: number
  oversoldRefunded: number
  failed: number
}

/** True when NMI shows any money on this sale given back (a void, or any refund or credit). */
function nmiGivenBack(t: NmiTransaction): boolean {
  return t.condition === 'canceled' || t.actions.some((a) => a.success && (a.type === 'refund' || a.type === 'void' || a.type === 'credit'))
}

/**
 * Was this sale given back IN FULL? Voided, or successful refunds and credits that add up to the order.
 * A partial refund is 'unknown': this match only ever records a full refund, so a person looks.
 */
function nmiRefundState(t: NmiTransaction, cents: number): 'refunded' | 'not_refunded' | 'unknown' {
  if (t.condition === 'canceled' || t.actions.some((a) => a.success && a.type === 'void')) return 'refunded'
  const back = t.actions.filter((a) => a.success && (a.type === 'refund' || a.type === 'credit'))
  if (!back.length) return 'not_refunded'
  const total = back.reduce((sum, a) => sum + (a.amountCents ?? 0), 0)
  return back.every((a) => a.amountCents != null) && total >= cents ? 'refunded' : 'unknown'
}

/** An approved sale NMI still stands behind, for exactly this amount. */
function nmiApprovedSale(list: NmiTransaction[], orderId: string, cents: number): NmiTransaction | null {
  return list.find((t) =>
    t.orderId === orderId &&
    /^\d{4,40}$/.test(t.transactionId) &&
    !nmiGivenBack(t) &&
    !['failed', 'abandoned', 'canceled', 'unknown'].includes(t.condition) &&
    t.actions.some((a) => a.type === 'sale' && a.success && a.amountCents === cents),
  ) ?? null
}

async function nmiKey(spaceId: string | null): Promise<string | null> {
  if (!spaceId) return null
  return (await openHealthLineKeys(spaceId, 'nmi'))?.securityKey ?? null
}

async function rows(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const { data, error } = await q
  if (error) throw new Error(`[off-stripe-match] read failed: ${error.message}`)
  return (data ?? []) as Row[]
}

/** Merge one gateway_refund change onto the row as it is now, only while the marker still reads `from`. */
async function moveMarker(id: string, from: string, to: string | null): Promise<boolean> {
  // Fail closed: never write a marker over metadata we could not read.
  const { data: now, error: readError } = await db().from('commerce_orders').select('metadata').eq('id', id).maybeSingle()
  if (readError || !now) return false
  const current = (now as { metadata?: Record<string, unknown> | null }).metadata ?? {}
  if ((current.gateway_refund as { state?: unknown } | undefined)?.state !== from) return false
  const meta = { ...current }
  if (to) meta.gateway_refund = { state: to, at: new Date().toISOString(), by: 'match' }
  else delete meta.gateway_refund
  const { data, error } = await db().from('commerce_orders').update({ metadata: meta }).eq('id', id).eq('metadata->gateway_refund->>state', from).select('id')
  return !error && !!data?.length
}

export async function reconcileOffStripeOrders(opts: { limit: number; exhausted: () => boolean }): Promise<OffStripeMatch> {
  const out: OffStripeMatch = { settled: 0, claimsBound: 0, claimsReleased: 0, refundsRecorded: 0, markersCleared: 0, unwound: 0, oversoldRefunded: 0, failed: 0 }
  const now = Date.now()
  const fail = (step: string, id: string, err?: unknown) => {
    out.failed++
    console.error(`[off-stripe-match] ${step} failed`, { orderId: id, err })
  }

  // 1. SETTLE what was paid but never finished settling.
  for (const r of await rows(db().from('commerce_orders').select(COLS)
    .in('payment_provider', OWN).in('status', ['paid', 'fulfilled'])
    .lt('paid_at', new Date(now - SETTLE_AFTER_MS).toISOString())
    .is('metadata->health_settled', null).is('metadata->oversold', null)
    .order('paid_at', { ascending: true }).limit(opts.limit))) {
    if (opts.exhausted()) return out
    if (!r.provider_txn_id || r.provider_txn_id.startsWith('claim:')) continue
    try {
      if (await settleHealthLineOrder({ orderId: r.id, provider: r.payment_provider as 'nmi' | 'opennode' | 'paypal', txnId: r.provider_txn_id, paidCents: r.amount_cents })) out.settled++
    } catch (err) {
      fail('settle', r.id, err)
    }
  }

  // 2. CLAIMS: a card sale we never heard back from.
  for (const r of await rows(db().from('commerce_orders').select(COLS)
    .eq('payment_provider', 'nmi').eq('status', 'pending').like('provider_txn_id', 'claim:%')
    .order('created_at', { ascending: true }).limit(opts.limit))) {
    if (opts.exhausted()) return out
    const claim = r.provider_txn_id as string
    const at = Number(claim.split(':')[1])
    if (!Number.isFinite(at) || now - at < CLAIM_AFTER_MS) continue
    const key = await nmiKey(r.owner_space_id)
    if (!key) continue
    const list = await queryNmi(key, { orderId: r.id })
    if (!list) continue
    const sale = nmiApprovedSale(list, r.id, r.amount_cents)
    if (sale) {
      const { data: bound } = await db().from('commerce_orders').update({ provider_txn_id: sale.transactionId }).eq('id', r.id).eq('provider_txn_id', claim).select('id')
      if (!bound?.length) continue
      out.claimsBound++
      try {
        await settleHealthLineOrder({ orderId: r.id, provider: 'nmi', txnId: sale.transactionId, paidCents: r.amount_cents })
      } catch (err) {
        fail('claim settle', r.id, err)
      }
    } else if (
      list
        .filter((t) => t.orderId === r.id && t.actions.some((a) => a.type === 'sale' && a.success))
        .every((t) => t.actions
          .filter((a) => a.type === 'sale' && a.success)
          .every((a) => a.amountCents != null && nmiRefundState(t, a.amountCents) === 'refunded'))
    ) {
      // NMI holds no approved sale for this order, or EVERY approved sale was given back in full: no money
      // is held, so the buyer may pay again. Any sale still standing keeps the claim for a person.
      const { data: freed } = await db().from('commerce_orders').update({ provider_txn_id: null }).eq('id', r.id).eq('provider_txn_id', claim).eq('status', 'pending').select('id')
      if (freed?.length) out.claimsReleased++
    } else {
      // An approved sale for another amount: never bind it, never release it. A person looks.
      fail('claim amount mismatch', r.id)
    }
  }

  // 3. STUCK refunds: ask the gateway what really happened.
  for (const r of await rows(db().from('commerce_orders').select(COLS)
    .in('payment_provider', REFUNDABLE).in('status', ['paid', 'fulfilled'])
    .eq('metadata->gateway_refund->>state', 'sending')
    .order('paid_at', { ascending: true }).limit(opts.limit))) {
    if (opts.exhausted()) return out
    const at = Date.parse(String((r.metadata?.gateway_refund as { at?: unknown } | undefined)?.at ?? ''))
    if (!Number.isFinite(at) || now - at < STUCK_AFTER_MS || !r.provider_txn_id || !r.owner_space_id) continue
    let state: 'refunded' | 'not_refunded' | 'unknown' = 'unknown'
    if (r.payment_provider === 'nmi') {
      const key = await nmiKey(r.owner_space_id)
      const list = key ? await queryNmi(key, { transactionId: r.provider_txn_id }) : null
      const t = list?.find((x) => x.transactionId === r.provider_txn_id)
      if (t) state = nmiRefundState(t, r.amount_cents)
    } else {
      const merchant = await paypalMerchantFor(r.owner_space_id)
      if (merchant) state = await paypalRefundState(merchant, r.provider_txn_id)
    }
    if (state === 'unknown') {
      console.warn('[off-stripe-match] refund still unclear at the gateway (pending or partial); left for a person', { orderId: r.id })
      continue
    }
    if (state === 'not_refunded') {
      if (await moveMarker(r.id, 'sending', null)) out.markersCleared++
      continue
    }
    if (!(await moveMarker(r.id, 'sending', 'sent'))) continue
    try {
      await recordOffStripeRefund(r.id, r.payment_provider as 'nmi' | 'paypal')
      out.refundsRecorded++
    } catch (err) {
      fail('stuck refund record', r.id, err)
    }
  }

  // 4. UNWIND: a refund recorded refunded whose unwind did not finish.
  for (const r of await rows(db().from('commerce_orders').select(COLS)
    .in('payment_provider', REFUNDABLE).in('status', ['paid', 'fulfilled', 'refunded'])
    .eq('metadata->gateway_refund->>state', 'sent').is('metadata->refund_unwound', null)
    .order('paid_at', { ascending: true }).limit(opts.limit))) {
    if (opts.exhausted()) return out
    try {
      await recordOffStripeRefund(r.id, r.payment_provider as 'nmi' | 'paypal')
      out.unwound++
    } catch (err) {
      fail('unwind', r.id, err)
    }
  }

  // 5. OVERSOLD: the buyer paid for stock that was gone. Give it all back.
  for (const r of await rows(db().from('commerce_orders').select(COLS)
    .in('payment_provider', REFUNDABLE).eq('status', 'paid')
    .eq('metadata->>oversold', 'true').is('metadata->gateway_refund', null)
    .order('paid_at', { ascending: true }).limit(opts.limit))) {
    if (opts.exhausted()) return out
    const result = await refundOffStripeOrder(r.id)
    if ('ok' in result) out.oversoldRefunded++
    else fail('oversold refund', r.id, result.error)
  }

  return out
}
