import 'server-only'
// Both the immediate cancellation and the outbox use the original, server-owned
// instruction. Never turn a retry of a policy refund into a full refund.
import type { SupabaseClient } from '@supabase/supabase-js'
import { cents, confirmRefund, review } from './refund-recovery'
import { createAdminClient } from '@/lib/supabase/admin'
import { computeBookingRefundCents } from './cancellation'

export const BOOKING_REFUND_KIND = 'booking_refund'

function policyNumber(n: unknown): number | null {
  if (n === null) return null
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) review()
  return n
}

export async function runBookingRefund(payload: Record<string, unknown>): Promise<void> {
  const { bookingId, orderId, bySpace } = payload
  if (typeof bookingId !== 'string' || typeof orderId !== 'string' || typeof bySpace !== 'boolean') review()
  await settleBookingRefund(bookingId, orderId, bySpace)
}

export async function settleBookingRefund(bookingId: string, orderId: string, bySpace: boolean): Promise<void> {
  const db: SupabaseClient = createAdminClient()
  const [job, booking, order] = await Promise.all([
    db.from('notification_queue').select('payload, status').eq('kind', BOOKING_REFUND_KIND)
      .eq('dedupe_key', 'booking_refund:' + bookingId).maybeSingle(),
    db.from('space_bookings').select('order_id, status, refund_by_space, space_id, member_profile_id, cancelled_at, starts_at')
      .eq('id', bookingId).maybeSingle(),
    db.from('commerce_orders').select('owner_kind, owner_space_id, buyer_profile_id, funds_flow, status, amount_cents, stripe_payment_intent_id, metadata, refunded_at')
      .eq('id', orderId).maybeSingle(),
  ])
  if (job.error || booking.error || order.error) throw Error('Could not check the cancellation payment')
  const p = job.data?.payload
  const b = booking.data
  const o = order.data
  if (!p || !b || !o || !['pending', 'processing'].includes(job.data?.status) || p.bookingId !== bookingId || p.orderId !== orderId || p.bySpace !== bySpace ||
    b.status !== 'cancelled' || b.order_id !== orderId || b.refund_by_space !== bySpace ||
    !b.member_profile_id || b.member_profile_id !== o.buyer_profile_id ||
    o.owner_kind !== 'space' || !b.space_id || o.owner_space_id !== b.space_id || o.funds_flow !== 'destination' ||
    !['paid', 'fulfilled', 'refunded'].includes(o.status) ||
    !cents(p.paid) || p.paid !== o.amount_cents || !cents(p.prior) || p.prior > p.paid ||
    !p.intent || p.intent !== o.stripe_payment_intent_id ||
    Date.parse(p.start) !== Date.parse(b.starts_at) || Date.parse(p.cancelled) !== Date.parse(b.cancelled_at)) review()

  const target = bySpace ? p.paid : computeBookingRefundCents({
    paidCents: p.paid, startsAt: p.start, now: p.cancelled,
    cancellationWindowHours: policyNumber(p.window), noShowFeePct: policyNumber(p.fee),
  }).refundCents
  if (!target) return
  const recorded = o.status === 'refunded' ? p.paid : o.metadata?.refund?.refunded_cents ?? 0
  if (o.refunded_at && !recorded) review()
  const returned = await confirmRefund({
    orderId, intent: p.intent, paid: p.paid, prior: p.prior, target, destination: true,
  }, recorded)
  // Replay the idempotent financial and inventory cleanup even if the status
  // stamp landed before the ledger did. Do not repeat the buyer notification.
  const { recordCommerceRefund } = await import('./checkout')
  await recordCommerceRefund(p.intent, { refundedCents: returned, releaseBooking: true })
}
