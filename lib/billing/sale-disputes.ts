// A CHARGEBACK ON A TICKET OR A GIFT, RECORDED (Giving, Marketplace).
//
// The bank takes the money back the day it opens a chargeback, so the sale is held from then: the ticket
// does not open the door and the gift does not count as raised. Won, it comes back as it was. Lost, it is
// recorded through the same refund record a refund uses, so totals, the seat and our fee follow once.
// The database keeps the outcome per dispute (record_sale_dispute, migration 20270404030100), so events may
// repeat or arrive in any order.
//
// Lost, the seller also gives back what they were paid for the disputed amount (LIVE-4674, ADR-2038), in part
// when only part was disputed. Open and won move no money.
//
// Shop orders have their own recorder (recordCommerceDisputeClosed, lib/commerce/checkout.ts). Every error
// throws, so Stripe delivers the event again.
import 'server-only'
import type Stripe from 'stripe'
import { stripe } from '@/lib/billing/stripe'
import { recordLostSpaceDonation } from '@/lib/billing/space-donation-checkout'
import { takeBackLostSale } from '@/lib/commerce/checkout'
import { recordTicketRefund, writeSaleDispute } from '@/lib/billing/tickets'

type DisputeOutcome = 'open' | 'won' | 'lost'

/** How a dispute stands, or null for one that has not taken any money (an inquiry). PURE. */
export function disputeOutcome(status: string | null | undefined): DisputeOutcome | null {
  if (status === 'won' || status === 'lost') return status
  if (status === 'needs_response' || status === 'under_review') return 'open'
  return null
}

export async function recordSaleDispute(dispute: Stripe.Dispute): Promise<void> {
  const outcome = disputeOutcome(dispute.status)
  const paymentIntentId =
    typeof dispute.payment_intent === 'string' ? dispute.payment_intent : dispute.payment_intent?.id ?? null
  if (!outcome || !paymentIntentId) return
  const amount = Math.max(0, dispute.amount ?? 0)
  const write = (cents: number) => writeSaleDispute({ disputeId: dispute.id, paymentIntentId, outcome, amountCents: cents })

  let state = await write(amount)
  if (state === 'partial') {
    // Part of the payment may already have been refunded, and the dispute covers what was left.
    const refunded = await refundedCents(dispute.charge)
    if (refunded > 0) state = await write(amount + refunded)
  }
  // 'none' is not a ticket or a gift. 'clear' is a dispute already recorded as won.
  if (outcome === 'lost' && state !== 'none' && state !== 'clear') await takeBackLostSale(dispute, paymentIntentId)
  if (state !== 'lost') return
  await recordTicketRefund(paymentIntentId, { notify: false })
  await recordLostSpaceDonation(paymentIntentId)
}

async function refundedCents(charge: Stripe.Dispute['charge']): Promise<number> {
  if (charge && typeof charge === 'object') return charge.amount_refunded ?? 0
  if (!charge || !stripe) return 0
  return (await stripe.charges.retrieve(charge)).amount_refunded ?? 0
}
