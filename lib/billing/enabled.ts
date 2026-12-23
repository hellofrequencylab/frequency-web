// Is billing configured? The one fact a price or a gate needs, with no Stripe SDK behind it, so a page
// that only reads prices does not carry the SDK into its server function
// (scripts/check-build-budget.mjs). lib/billing/stripe.ts re-exports it.

// Read once at load, exactly like the client in stripe.ts, so the two always agree.
const HAS_KEY = !!process.env.STRIPE_SECRET_KEY

/** Billing is live as soon as a Stripe key is present (the connector sets it). A price
 *  id is optional — checkout falls back to an inline price. */
export function billingEnabled(): boolean {
  return HAS_KEY
}
