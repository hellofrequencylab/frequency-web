// A LOST CHARGEBACK COMES OUT OF THE SELLER'S SHARE (LIVE-4671, LIVE-4674, ADR-2038). MONEY CODE. Server-only.
//
// A single-seller order (paid bookings included), a ticket and a gift are each one DESTINATION charge: Stripe transfers the WHOLE charge to the seller and then
// takes Frequency's fee back out of the seller's account as an application fee. When the buyer wins a
// chargeback, Stripe takes the money and its dispute fee from Frequency's balance, never the seller's. So:
//   * the disputed part of the transfer is reversed, never more than is left on it after earlier refunds;
//   * `refund_application_fee` hands the seller back Frequency's fee on that part in the same call, exactly
//     as a refund does. The seller is down what they were PAID for it, and Frequency keeps no fee;
//   * Stripe's dispute fee stays with Frequency. Nothing here moves it.
// A split order's sellers, and a ticket shared between Collaborator Spaces, were paid by separate transfers; ./split-refund.ts takes those back.
//
// NEVER TWICE. The row (commerce_dispute_reversals, one per dispute) is written before any money moves. A
// worker claims it by a compare-and-set on `attempts` that also moves `next_attempt_at` forward, then reads
// the transfer's own reversals: one that carries this dispute's id already landed, whatever this row says.
// Only then does it reverse, under a key fixed to the dispute. So a replayed webhook, a second delivery at
// the same moment and a lost write all come to one reversal.
//
// NEVER SWALLOWED. A failure stays owed. /api/cron/reconcile-transfers tries again each pass; after
// MAX_TRANSFER_ATTEMPTS staff get a bell, and it goes on trying once a day, because the usual cause is a
// seller balance that fills again with their next sale.
//
// The caller passes the service client in: ./checkout.ts owns it.

import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { stripe } from '@/lib/billing/stripe'
import { notifyDisputeReversalStuck } from '@/lib/billing/dispute-notify'
import { log, briefError } from '@/lib/log'
import { isDeterministicStripeRefusal } from './split-refund'
import { MAX_TRANSFER_ATTEMPTS } from './transfers'

const TABLE = 'commerce_dispute_reversals'
/** How long a claim stands if its worker dies, and how long a failed try waits. */
const RETRY_MS = 10 * 60_000
const STUCK_RETRY_MS = 24 * 60 * 60_000

interface DisputeReversalRow {
  dispute_id: string
  /** Null for a ticket or a gift: those have no order. */
  order_id: string | null
  stripe_charge_id: string
  stripe_payment_intent_id: string
  disputed_cents: number
  currency: string
  status: 'owed' | 'reversed'
  attempts: number
  refusals: number
  next_attempt_at: string
  staff_told_at: string | null
}

const COLS = 'dispute_id, order_id, stripe_charge_id, stripe_payment_intent_id, disputed_cents, currency, status, attempts, refusals, next_attempt_at, staff_told_at'

type DisputeReversalOutcome = 'reversed' | 'failed' | 'skipped'

/**
 * Cents to take back from a seller's transfer for a lost chargeback. PURE. The transfer's share of the
 * disputed part of the charge (the whole of it when the whole charge was disputed), floored so a rounding
 * cent is never the seller's, and never more than is still on the transfer.
 */
export function disputeShareCents(c: { disputedCents: number; chargeCents: number; transferCents: number; alreadyReversedCents: number }): number {
  if (!(c.chargeCents > 0) || !(c.transferCents > 0) || !(c.disputedCents > 0)) return 0
  const disputed = Math.min(c.disputedCents, c.chargeCents)
  const share = Number((BigInt(disputed) * BigInt(c.transferCents)) / BigInt(c.chargeCents))
  return Math.max(0, Math.min(share, c.transferCents - c.alreadyReversedCents))
}

/** Write down that a lost chargeback is owed back, once. Returns everything lost on the order so far, this
 *  one included (a ticket or a gift has no order, so just this one). Throws on a database error, so the webhook redelivers. */
export async function oweDisputeReversal(
  db: SupabaseClient,
  d: { disputeId: string; orderId: string | null; chargeId: string; paymentIntentId: string; disputedCents: number; currency: string },
): Promise<number> {
  const { error } = await db.from(TABLE).insert({
    dispute_id: d.disputeId,
    order_id: d.orderId,
    stripe_charge_id: d.chargeId,
    stripe_payment_intent_id: d.paymentIntentId,
    disputed_cents: d.disputedCents,
    currency: d.currency,
  })
  if (error && error.code !== '23505') throw new Error(`lost dispute ${d.disputeId} not recorded: ${error.message}`)
  if (!d.orderId) return d.disputedCents
  const { data, error: readErr } = await db.from(TABLE).select('disputed_cents').eq('order_id', d.orderId)
  if (readErr) throw new Error(`lost disputes on ${d.orderId} unreadable: ${readErr.message}`)
  const lost = ((data ?? []) as { disputed_cents: number }[]).reduce((n, r) => n + r.disputed_cents, 0)
  return Math.max(lost, d.disputedCents)
}

/** Take back what one lost chargeback owes, now. A Stripe failure never throws: it stays owed on the row. */
export async function settleDisputeReversal(db: SupabaseClient, disputeId: string): Promise<DisputeReversalOutcome> {
  const { data, error } = await db.from(TABLE).select(COLS).eq('dispute_id', disputeId).maybeSingle()
  if (error) throw new Error(`lost dispute ${disputeId} unreadable: ${error.message}`)
  const row = data as DisputeReversalRow | null
  if (!row || row.status !== 'owed') return 'skipped'

  const now = Date.now()
  const { data: claimed, error: claimErr } = await db
    .from(TABLE)
    .update({ attempts: row.attempts + 1, next_attempt_at: new Date(now + RETRY_MS).toISOString(), updated_at: new Date(now).toISOString() })
    .eq('dispute_id', disputeId)
    .eq('status', 'owed')
    .eq('attempts', row.attempts)
    .lte('next_attempt_at', new Date(now).toISOString())
    .select('dispute_id')
  if (claimErr) throw new Error(`lost dispute ${disputeId} not claimed: ${claimErr.message}`)
  if (!(claimed ?? []).length) return 'skipped'

  try {
    const landed = await reverseAtStripe(row)
    const { error: writeErr } = await db
      .from(TABLE)
      .update({
        status: 'reversed',
        reversed_cents: landed.cents,
        stripe_reversal_id: landed.id,
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('dispute_id', disputeId)
      .eq('status', 'owed')
    // The money is back and the row does not say so. The next pass finds this dispute's reversal on the
    // transfer and writes it, without calling for another.
    if (writeErr) log.error('commerce.dispute_reversal.record_failed', { disputeId, orderId: row.order_id, cents: landed.cents, error: writeErr.message })
    else log.info('commerce.dispute_reversal.reversed', { disputeId, orderId: row.order_id, cents: landed.cents, reversalId: landed.id })
    return 'reversed'
  } catch (err) {
    await markFailed(db, row, err)
    return 'failed'
  }
}

async function reverseAtStripe(row: DisputeReversalRow): Promise<{ cents: number; id: string | null }> {
  if (!stripe) throw new Error('payments are not configured')
  const charge = (await stripe.charges.retrieve(row.stripe_charge_id, { expand: ['transfer'] })) as Stripe.Charge
  const transferId = typeof charge.transfer === 'string' ? charge.transfer : charge.transfer?.id
  if (!transferId) throw new Error('the charge carries no transfer to the seller')

  // What this dispute already took back comes first: a reversal whose write here was lost is still there.
  const reversals = await stripe.transfers.listReversals(transferId, { limit: 100 })
  if (reversals.has_more) throw new Error('too many reversals on the transfer to check safely')
  const mine = reversals.data.find((r) => r.metadata?.dispute_id === row.dispute_id)
  if (mine) return { cents: mine.amount, id: mine.id }

  const transfer = typeof charge.transfer === 'object' && charge.transfer ? charge.transfer : await stripe.transfers.retrieve(transferId)
  const cents = disputeShareCents({
    disputedCents: row.disputed_cents,
    chargeCents: charge.amount,
    transferCents: transfer.amount,
    alreadyReversedCents: transfer.amount_reversed,
  })
  if (cents <= 0) return { cents: 0, id: null } // earlier refunds already took the whole transfer back

  const key = `dispute-reversal:${row.dispute_id}:${cents}`
  const reversal = await stripe.transfers.createReversal(
    transferId,
    {
      amount: cents,
      // Stripe refuses this flag on a charge that carried no fee.
      ...((charge.application_fee_amount ?? 0) > 0 ? { refund_application_fee: true } : {}),
      metadata: { kind: 'commerce_dispute_reversal', dispute_id: row.dispute_id, ...(row.order_id ? { order_id: row.order_id } : {}) },
    },
    { idempotencyKey: row.refusals > 0 ? `${key}:r${row.refusals}` : key },
  )
  return { cents: reversal.amount, id: reversal.id }
}

/** Leave it owed and say when to try again. Staff are told once, when the quick tries run out. */
async function markFailed(db: SupabaseClient, row: DisputeReversalRow, err: unknown): Promise<void> {
  const attempts = row.attempts + 1
  const spent = attempts >= MAX_TRANSFER_ATTEMPTS
  const reason = briefError(err)
  const told = spent && !row.staff_told_at
    ? await notifyDisputeReversalStuck({ disputeId: row.dispute_id, paymentIntentId: row.stripe_payment_intent_id, disputedCents: row.disputed_cents, currency: row.currency })
    : false
  const now = Date.now()
  const { error } = await db
    .from(TABLE)
    .update({
      last_error: reason.slice(0, 500),
      next_attempt_at: new Date(now + (spent ? STUCK_RETRY_MS : RETRY_MS)).toISOString(),
      ...(isDeterministicStripeRefusal(err) ? { refusals: row.refusals + 1 } : {}),
      ...(told ? { staff_told_at: new Date(now).toISOString() } : {}),
      updated_at: new Date(now).toISOString(),
    })
    .eq('dispute_id', row.dispute_id)
    .eq('status', 'owed')
  const detail = { disputeId: row.dispute_id, orderId: row.order_id, attempts, reason, ...(error ? { recordError: error.message } : {}) }
  if (spent) log.error('commerce.dispute_reversal.stuck', detail)
  else log.warn('commerce.dispute_reversal.failed', detail)
}

/** The cron: every lost chargeback still owed and due another try, oldest first. */
export async function settleOwedDisputeReversals(
  db: SupabaseClient,
  opts: { limit: number; exhausted?: () => boolean },
): Promise<{ reversed: number; failed: number; skipped: number; remaining: number }> {
  const out = { reversed: 0, failed: 0, skipped: 0, remaining: 0 }
  const { data, error } = await db
    .from(TABLE)
    .select('dispute_id')
    .eq('status', 'owed')
    .lte('next_attempt_at', new Date().toISOString())
    .order('next_attempt_at', { ascending: true })
    .limit(opts.limit)
  if (error) throw new Error(`owed dispute reversals unreadable: ${error.message}`)
  const due = (data ?? []) as { dispute_id: string }[]
  for (const [i, r] of due.entries()) {
    if (opts.exhausted?.()) {
      out.remaining = due.length - i
      break
    }
    out[await settleDisputeReversal(db, r.dispute_id)] += 1
  }
  return out
}
