// A ONE-TIME CREW GIFT (LIVE-3814). Its own file, beside lib/billing/checkout.ts, because it is a
// payment-mode creator: it sets payment_intent_data.receipt_email (lib/billing/receipt-address.ts), which
// a subscription creator must never carry, and it stamps a kind, which Crew's subscription must never carry.

import type Stripe from 'stripe'
import { stripe, appUrl } from './stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordFinancialTransaction, ENTITY_ID } from '@/lib/finance/record'
import { receiptEmailFor } from './receipt-address'
import { checkoutGaMetadata } from '@/lib/analytics/ga-client-id'
import { checkoutReturnFields, resolveCheckoutSession, type CheckoutUi } from './checkout-ui'

interface CrewGiftCheckoutResult {
  url?: string
  clientSecret?: string
  sessionId?: string
}

/** The `kind` a one-time Crew gift carries (LIVE-3814). A kind on a payment-mode session is what keeps the
 *  webhook's member-entitlement allowlist (`mode === 'subscription' && !kind`, SCAN-541) from granting a tier:
 *  a gift backs the work once and changes no plan. */
export const CREW_GIFT_KIND = 'crew_gift'

/**
 * A ONE-TIME CREW GIFT (owner card 2026-12-14, "Their pick, once or monthly"; LIVE-3814). The same
 * pay-what-you-want amount as Crew, paid once: `mode: 'payment'` with inline price_data under the Crew
 * Product, so no new Stripe Price exists and the gifts roll up beside the Crew subscriptions.
 *
 * 🔴 IT GRANTS NOTHING. It carries CREW_GIFT_KIND, so neither the webhook nor confirmCheckout reads it as a
 * membership; monthly is what makes someone Crew. Stripe's own receipt goes to the giver (receipt_email on
 * the payment intent). Same default-deny on the amount and the same fail-closed customer read as
 * createMembershipCheckout. Hosted unless the caller asks for the on-page form.
 */
export async function createCrewGiftCheckout(opts: {
  profileId: string
  email?: string | null
  /** The giver's chosen amount in cents (already validated against the operator floor). */
  amountCents: number
  ui?: CheckoutUi
}): Promise<CrewGiftCheckoutResult | null> {
  if (!stripe) return null
  const ui: CheckoutUi = opts.ui === 'elements' ? 'elements' : 'hosted'
  const chosen = Number.isFinite(opts.amountCents) && opts.amountCents > 0 ? Math.round(opts.amountCents) : null
  if (chosen === null) return null

  const { data: profile, error: profileErr } = await createAdminClient()
    .from('profiles')
    .select('stripe_customer_id')
    .eq('id', opts.profileId)
    .maybeSingle()
  if (profileErr) {
    console.error('[billing] stripe_customer_id unreadable, refusing gift checkout:', profileErr.message)
    return null
  }
  const customer = (profile as { stripe_customer_id?: string | null } | null)?.stripe_customer_id ?? undefined
  const crewProductId = process.env.STRIPE_PRODUCT_CREW || null
  const receiptEmail = opts.email ?? (await receiptEmailFor(opts.profileId))
  const gaMeta = await checkoutGaMetadata()
  const metadata = {
    profile_id: opts.profileId,
    kind: CREW_GIFT_KIND,
    pwyw_amount_cents: String(chosen),
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          ...(crewProductId ? { product: crewProductId } : { product_data: { name: 'Frequency Crew (one-time)' } }),
          unit_amount: chosen,
        },
      },
    ],
    ...(customer ? { customer } : { customer_email: receiptEmail ?? undefined }),
    client_reference_id: opts.profileId,
    metadata: { ...metadata, ...gaMeta },
    payment_intent_data: {
      metadata,
      ...(receiptEmail ? { receipt_email: receiptEmail } : {}),
    },
    ...checkoutReturnFields(ui, {
      successUrl: `${appUrl()}/upgrade?gift=thanks`,
      cancelUrl: `${appUrl()}/upgrade`,
    }),
  })
  const handed = resolveCheckoutSession(session, ui, 'crew_gift')
  if (handed.error) return null
  return { url: handed.url, clientSecret: handed.clientSecret, sessionId: session.id }
}

/**
 * THE GIFT'S RECORDER (LIVE-3814). A paid one-time Crew gift is booked once as Crew `dues` under the
 * Foundation entity, like a monthly Crew invoice (there is no donation rail, ADR-1570), keyed on the session id, so `completed` and `async_payment_succeeded` (and any redelivery)
 * write exactly one row. It grants nothing: the gift changes no tier. No-ops on any other session.
 */
export async function recordCrewGiftFromSession(s: Stripe.Checkout.Session): Promise<void> {
  if (s.metadata?.kind === CREW_GIFT_KIND && s.mode === 'payment' && s.payment_status === 'paid') {
    const amount = s.amount_total ?? 0
    if (amount <= 0) return
    const paymentIntent = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null
    await recordFinancialTransaction({
      entityId: ENTITY_ID.foundation,
      revenueType: 'dues',
      amountCents: amount,
      profileId: s.metadata?.profile_id ?? null,
      currency: s.currency ?? 'usd',
      stripePaymentIntentId: paymentIntent,
      sourceTable: 'profiles',
      sourceId: s.id,
      idempotencyKey: `checkout:${s.id}`,
    })
  }
}
