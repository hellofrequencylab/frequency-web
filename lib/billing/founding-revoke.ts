import 'server-only'

// REVOKE FOUNDER STATUS ON A FULL REFUND OR A LOST CHARGEBACK (LIVE-2721).
//
// The owner's rule: Founding recognition is permanent, and only a full refund or a chargeback of the
// purchase that earned it takes it away. Before this, nothing in the refund or dispute paths touched
// founding_members, so a Founder who got every cent back kept the badge AND the paid terms.
//
// HOW A CHARGE FINDS ITS FOUNDER. charge -> payment intent -> the invoice it paid (invoicePayments) ->
// the invoice's subscription metadata (`kind: space_plan` + `space_id`, or `profile_id` for a member).
// It revokes only when that invoice is the purchase that EARNED the status: the subscription's FIRST
// invoice, on a subscription created before the founding cutoff (lifecycle.ts isEarningInvoice). A
// refunded renewal, a ticket, a donation or a shop order is not that, and changes nothing here.
//
// NEVER THROWS. A founding write must not bounce a refund or a dispute event back into a Stripe retry.
// Stripe redelivery is safe: revokeFoundingRecognition is idempotent.

import type Stripe from 'stripe'
import { stripe } from '@/lib/billing/stripe'
import { revokeFoundingRecognition } from '@/lib/founding/status'
import {
  isEarningInvoice,
  isFullRefund,
  isLostChargeback,
  type RecognitionRevokedReason,
} from '@/lib/founding/lifecycle'

type Ref = string | { id: string } | null | undefined

function idOf(ref: Ref): string | null {
  if (!ref) return null
  return typeof ref === 'string' ? ref : ref.id ?? null
}

/** Who a founding purchase belongs to, from the subscription metadata stamped at checkout. PURE. */
export function foundingSubjectFromMetadata(
  meta: Record<string, string> | null | undefined,
): { spaceId: string | null; profileId: string | null } | null {
  if (!meta) return null
  if (meta.kind === 'space_plan') return meta.space_id ? { spaceId: meta.space_id, profileId: null } : null
  // A bundle subscription seats several members and never earned a personal founding grant.
  if (meta.kind === 'household_bundle') return null
  return meta.profile_id ? { spaceId: null, profileId: meta.profile_id } : null
}

/** Resolve the founding subject a payment intent EARNED, or null. Never throws. */
async function earningSubjectFor(
  paymentIntentId: string,
): Promise<{ spaceId: string | null; profileId: string | null } | null> {
  if (!stripe) return null
  const payments = await stripe.invoicePayments.list({
    payment: { type: 'payment_intent', payment_intent: paymentIntentId },
    limit: 10,
  })
  for (const p of payments.data) {
    const invoiceId = idOf(p.invoice as Ref)
    if (!invoiceId) continue
    const invoice = await stripe.invoices.retrieve(invoiceId)
    const details = invoice.parent?.subscription_details
    const subject = foundingSubjectFromMetadata(details?.metadata as Record<string, string> | undefined)
    if (!subject) continue
    // The grant fixed the cutoff at the SUBSCRIPTION's creation instant; read the same instant here.
    let createdMs: number | null = typeof invoice.created === 'number' ? invoice.created * 1000 : null
    const subId = idOf(details?.subscription as Ref)
    if (subId) {
      try {
        const sub = await stripe.subscriptions.retrieve(subId)
        if (typeof sub.created === 'number') createdMs = sub.created * 1000
      } catch {
        // Fall back to the first invoice's own creation instant, seconds from the subscription's.
      }
    }
    if (isEarningInvoice({ billingReason: invoice.billing_reason, subscriptionCreatedMs: createdMs })) return subject
  }
  return null
}

async function revokeFor(paymentIntent: Ref, reason: RecognitionRevokedReason, ref: string): Promise<boolean> {
  const piId = idOf(paymentIntent)
  if (!piId) return false
  try {
    const subject = await earningSubjectFor(piId)
    if (!subject) return false
    const res = await revokeFoundingRecognition({ ...subject, reason, ref, fromStripe: true })
    const revoked = 'data' in res && res.data?.revoked === true
    if (revoked) console.info('[founding-revoke] revoked', { reason, ref, ...subject })
    return revoked
  } catch (err) {
    console.error('[founding-revoke] failed:', { reason, ref, err })
    return false
  }
}

/** charge.refunded: a FULL refund of the purchase that earned founding status revokes it. A partial
 *  refund changes nothing. Never throws. */
export async function revokeFoundingOnRefund(charge: Stripe.Charge): Promise<boolean> {
  if (!isFullRefund({ amount: charge.amount, amountRefunded: charge.amount_refunded, refunded: charge.refunded })) {
    return false
  }
  return revokeFor(charge.payment_intent as Ref, 'refund', charge.id)
}

/** charge.dispute.closed: a chargeback LOST on the purchase that earned founding status revokes it. A
 *  won or withdrawn dispute changes nothing. Never throws. */
export async function revokeFoundingOnChargeback(dispute: Stripe.Dispute): Promise<boolean> {
  if (!isLostChargeback(dispute.status)) return false
  return revokeFor(dispute.payment_intent as Ref, 'chargeback', dispute.id)
}
