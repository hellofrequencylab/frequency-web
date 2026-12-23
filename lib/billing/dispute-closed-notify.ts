// HOW A CHARGEBACK ENDED, TOLD TO THE SELLER (LIVE-4675). The email that says a dispute opened promises this one.
//
// Once per dispute and seller, on won and on lost: the bell and the email both carry a key for the dispute, so a
// repeated webhook writes neither. It says what happened to the money (ADR-2038) and moves none. When a payment
// paid several sellers, each reads about their own part only. Never throws: the money is already recorded.
import 'server-only'
import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { formatPriceCents } from '@/lib/commerce/types'
import { KIND_WORD, saleForPaymentIntent, tellSeller, type DisputedSale } from './dispute-notify'

/** What the seller reads. PURE. "Comes back out of your payouts" is true whether the reversal has landed or is
 *  still being retried. */
export function sellerDisputeClosedLine(c: { won: boolean; amountLabel: string; kind: DisputedSale['kind']; title: string; part?: boolean }): string {
  const about = c.part
    ? `the disputed payment that includes your ${KIND_WORD[c.kind]} "${c.title}". Your part is ${c.amountLabel}.`
    : `the ${c.amountLabel} dispute on your ${KIND_WORD[c.kind]} "${c.title}".`
  return c.won
    ? `The bank decided in your favor on ${about} You keep the money, and nothing was taken from your payouts.`
    : `The bank sided with the buyer on ${about} The buyer has that money back. What you were paid for it comes back out of your payouts. We return our fee on it and cover the bank’s dispute fee.`
}

/** Called for charge.dispute.closed, after the outcome is recorded. */
export async function notifyChargeDisputeClosed(dispute: Stripe.Dispute, admin: SupabaseClient): Promise<void> {
  try {
    if (dispute.status !== 'won' && dispute.status !== 'lost') return
    const won = dispute.status === 'won'
    const paymentIntentId = typeof dispute.payment_intent === 'string' ? dispute.payment_intent : dispute.payment_intent?.id ?? null
    if (!paymentIntentId) return
    const cents = Math.max(0, dispute.amount ?? 0)
    const sale = await saleForPaymentIntent(admin, paymentIntentId, cents)
    for (const seller of sale?.sellers ?? []) {
      const amountLabel = formatPriceCents(seller.partCents ?? cents, dispute.currency ?? 'usd')
      await tellSeller(admin, seller, {
        line: sellerDisputeClosedLine({ won, amountLabel, kind: sale!.kind, title: seller.title, part: seller.partCents != null }),
        subject: won ? `You won the ${amountLabel} dispute` : `The bank gave the buyer back ${amountLabel}`,
        note: 'You do not need to do anything.',
        dedupeKey: `dispute-closed-seller:${dispute.id}`,
        bell: true,
        bellOnce: true,
      })
    }
  } catch (err) {
    console.error('[disputes] closed-dispute notice failed', { disputeId: dispute?.id, err })
  }
}
