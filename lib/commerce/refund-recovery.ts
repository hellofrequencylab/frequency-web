import 'server-only'
import { holdPendingRefund } from '@/lib/queue/outbox'
import { stripe } from '@/lib/billing/stripe'
import { TerminalQueueError } from '@/lib/queue/terminal-error'

export const ORDER_REFUND_KIND = 'commerce_order_refund'

export function review(): never {
  throw new TerminalQueueError('Refund needs payment review. Check the original charge before retrying.')
}

export function cents(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
}

interface RefundTarget {
  orderId: string
  intent: string
  paid: number
  prior: number
  target: number
  destination: boolean
}

// Reconcile before writing, even after a lost response or manual refund. The
// target is cumulative. A retry cannot increase it or change the previous key.
export async function confirmRefund(plan: RefundTarget, recorded: number): Promise<number> {
  const { orderId, intent, paid, prior, target, destination } = plan
  if (!intent || !orderId || !cents(paid) || !cents(prior) || !cents(target) || !target ||
    !cents(recorded) || target > paid || prior > paid || typeof destination !== 'boolean') review()
  if (!stripe) throw Error('Payments unavailable')
  const history = await stripe.refunds.list({ payment_intent: intent, limit: 100 })
  if (history.has_more !== false || !Array.isArray(history.data)) review()
  let returned = 0
  for (const refund of history.data) {
    if (refund.payment_intent !== intent || !cents(refund.amount)) review()
    if (refund.status === 'pending') throw Error('Waiting for refund confirmation')
    if (refund.status !== 'succeeded') review()
    returned += refund.amount
  }
  if (recorded > returned || returned > paid) review()
  if (returned >= target) return returned
  if (returned !== prior || recorded !== returned) review()
  const amount = target - returned
  const receipt = await stripe.refunds.create({
    payment_intent: intent,
    ...(amount < paid ? { amount } : {}),
    ...(destination ? { reverse_transfer: true, refund_application_fee: true } : {}),
    metadata: { kind: 'commerce_order', order_id: orderId },
  }, { idempotencyKey: `commerce-refund:${orderId}:${returned}:${amount}` })
  if (receipt.status === 'pending') throw Error('Waiting for refund confirmation')
  if (receipt.status !== 'succeeded' || receipt.amount !== amount || receipt.payment_intent !== intent) review()
  return target
}

export async function holdRefund(key: string): Promise<void> {
  if (key.startsWith('booking_refund:')) return holdPendingRefund('booking_refund', key)
  if (key.startsWith('order-refund:')) return holdPendingRefund(ORDER_REFUND_KIND, key)
  review()
}

export async function safeRefundJob(run: () => Promise<void>): Promise<void> {
  try {
    await run()
  } catch (error) {
    if (error instanceof TerminalQueueError) throw error
    throw Error('Refund or reconciliation still pending')
  }
}
