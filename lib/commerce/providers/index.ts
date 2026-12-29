// THE PAYMENT PROVIDER SEAM (LIVE-4982). One place decides which gateway takes a cart.
//
// Owner 2026-12-29 ("ROBUST and super simple", three layers, "Every Space's shop too"): Stripe takes
// every ordinary cart. A health-line product (supplements, herbs, CBD: commerce_products.health_line)
// never goes to Stripe. It goes to the Space's OWN health-line gateway (NMI card or OpenNode Bitcoin,
// commerce_payment_accounts), never a shared Frequency account: a merchant account may only sell its
// holder's own goods. While HEALTH_LINE_PAYMENTS_ENABLED is off there is no health-line gateway at all,
// so a health-line cart refuses instead of quietly falling back to Stripe.
//
// PURE except for the env read, so the routing is unit-tested.

import { envFlag } from '@/lib/env/string'

type PaymentProvider = 'stripe' | 'nmi' | 'opennode'

/** The rollout switch. Off = no health-line gateway anywhere. */
function healthLinePaymentsOn(): boolean {
  return envFlag('HEALTH_LINE_PAYMENTS_ENABLED')
}

type CartRoute =
  | { ok: true; provider: PaymentProvider }
  | { ok: false; error: string }

/** Buyer-facing words for a cart that cannot be paid here. One string so every arm agrees. */
const HEALTH_LINE_NOT_OPEN = 'This shop cannot take payment for these items yet.'
const MIXED_CART = 'Please check out health items on their own, separately from the rest of your cart.'

/**
 * PURE (plus the switch). Which gateway takes this cart.
 *  - no health-line items       → Stripe
 *  - health-line mixed with not → refused (one cart, one gateway: one receipt, one refund path)
 *  - all health-line            → the Space's live health-line gateway, else refused
 */
export function routeCart(
  items: { health_line?: boolean | null }[],
  liveHealthLineProviders: ('nmi' | 'opennode')[] = [],
): CartRoute {
  const health = items.filter((i) => i.health_line === true).length
  if (health === 0) return { ok: true, provider: 'stripe' }
  if (health !== items.length) return { ok: false, error: MIXED_CART }
  if (!healthLinePaymentsOn()) return { ok: false, error: HEALTH_LINE_NOT_OPEN }
  const provider = liveHealthLineProviders.includes('nmi') ? 'nmi' : liveHealthLineProviders[0]
  return provider ? { ok: true, provider } : { ok: false, error: HEALTH_LINE_NOT_OPEN }
}
