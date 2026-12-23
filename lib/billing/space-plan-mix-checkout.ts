// PLAN MIX CHECKOUT (Path B pricing answers 1 and 4). Server-only. THE ONLY DOOR A MIX IS SOLD THROUGH.
//
// 🔴 OFF BY DEFAULT, AND NOT WIRED TO ANY SCREEN. This returns null (a clean no-op, no Stripe call)
// unless ALL of these hold: Stripe is configured, billing is live, the operator turned on
// `plan_mix_enabled` (planMixSellable, lib/pricing/settings.ts), and the plan the mix lands on
// (Business or Collective) has its own sell switch on. No server action, page or button calls it: the
// planner stays an estimate, and its wording that nothing there is billed stays true, until the owner
// both turns the switch on and adds a door.
// Changing a mix already bought is ./space-plan-mix-change.ts, behind the same switches, with its door on
// the Space billing page.
//
// WHAT IT DOES WHEN ON. It takes the owner's planner selection, re-validates it and RECOMPUTES the
// price with the planner's own `quote` (a total from the browser is never read), and opens one
// subscription Checkout for the Space owner. The subscription's metadata carries `kind: 'space_plan'`,
// the Space, the plan label and the compact selection (`plan_mix`, one value of at most 60 characters,
// far inside Stripe's 50 keys and 500 characters a value). When the subscription settles, the webhook
// (./space-subscriptions.ts routeSpaceSubscription) sets the plan and records the allowances in the
// purchased-allowance ledger (./space-plan-allocations.ts). Nothing is granted here.
//
// NO STRIPE PRODUCT OR PRICE WAS CREATED FOR THIS, and none is synced. A mix has 52 price points, so
// the line is priced inline (`price_data`), the way the Founding Year's one-time lines already are in
// ./space-plan-checkout.ts. Stripe then makes the price for that one session, at the moment an owner
// pays, and only once the switch is on. If the owner would rather sell from catalog prices, this is the
// one function to change.
//
// NOT SOLD HERE: a standalone selection (`mode: 'solo'`, the scoped QR, Events and Bookings add-ons). It
// must never set a plan label (answer 4), and a `space_plan` subscription sets one, so it needs its own
// subscription kind before it can be sold. The ledger and the meter seam already accept its `addon`
// rows; only the door is missing, and this function refuses it rather than mislabel a Space.

import { stripe, appUrl } from './stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { planMixSellable } from '@/lib/pricing/settings'
import { isPlan, quote, type Plan } from '@/lib/apps/plan-preview'
import { allocationGrantsForPlan, encodePlanSelection, PLAN_MIX_METADATA_KEY } from '@/lib/pricing/allocation-plan'
import { spaceHasLiveSubscription, spaceLoadoutSellable } from './space-plan-checkout'
import { receiptEmailFor } from './receipt-address'
import { isSandboxSpace } from '@/lib/spaces/sandbox-guard'
import { checkoutGaMetadata } from '@/lib/analytics/ga-client-id'
import { checkoutReturnFields, resolveCheckoutSession, type CheckoutUi } from './checkout-ui'

/** Exactly one of `url` (hosted) or `clientSecret` (on-page) arrives, as ./checkout-ui.ts hands it. */
interface SpacePlanMixCheckoutResult {
  url?: string
  clientSecret?: string
  sessionId: string
}

/** What a valid Space mix selection charges and stamps. PURE: recomputed from the selection alone. */
export interface PlanMixOffer {
  /** The plan label the subscription sets: Collective at its flat price, else Business. */
  plan: 'business' | 'collective'
  interval: 'month' | 'year'
  /** What one bill charges, in cents: the monthly figure, or ten months' worth for a year. */
  unitAmountCents: number
  /** The compact selection for the subscription metadata. */
  planCode: string
  lineName: string
}

/** The offer for a planner selection, or null when it is not a sellable Space mix. PURE. Refuses an
 *  invalid selection, a standalone (`solo`) selection, and a selection that would grant nothing. */
export function planMixOffer(selection: unknown): PlanMixOffer | null {
  if (!isPlan(selection)) return null
  const plan: Plan = selection
  if (plan.mode !== 'space') return null
  const planCode = encodePlanSelection(plan)
  if (!planCode) return null
  let priced: ReturnType<typeof quote>
  try {
    priced = quote(plan)
  } catch {
    return null
  }
  if (!Number.isSafeInteger(priced.invoice) || priced.invoice <= 0) return null
  if (allocationGrantsForPlan(plan).length === 0) return null
  return {
    plan: priced.collective ? 'collective' : 'business',
    interval: plan.annual ? 'year' : 'month',
    unitAmountCents: priced.invoice * 100,
    planCode,
    lineName: `Frequency ${priced.title} plan, your mix`,
  }
}

/**
 * Open a subscription Checkout for a Space owner's plan mix. Returns null when the mix is not on sale,
 * the selection is not a valid Space mix, the Space already pays for a plan, or the Space has no owner.
 *
 * authz-delegated: the caller (an owner-gated server action, when one exists) authorizes the Space;
 * this binds the customer to the resolved Space OWNER and stamps the space_id and selection in the
 * metadata the webhook reconciles from.
 */
export async function createSpacePlanMixCheckout(
  spaceId: string,
  selection: unknown,
  opts: { ui?: CheckoutUi } = {},
): Promise<SpacePlanMixCheckoutResult | null> {
  if (!stripe) return null
  // THE SWITCH, FIRST. While it is off this function does nothing at all.
  if (!(await planMixSellable())) return null
  const offer = planMixOffer(selection)
  if (!offer) return null
  // The plan the mix lands on must itself be on sale (billing live and its own switch).
  if (!(await spaceLoadoutSellable(offer.plan))) return null
  // A Space that already pays changes plan on that subscription, never through a second one (LIVE-3250).
  if (await spaceHasLiveSubscription(spaceId)) return null
  // A practice sandbox never buys a plan (LIVE-3782).
  if (await isSandboxSpace(spaceId)) return null

  const ui: CheckoutUi = opts.ui === 'elements' ? 'elements' : 'hosted'
  const db = createAdminClient()
  const { data: space } = (await db
    .from('spaces')
    .select('id, owner_profile_id, slug, stripe_customer_id')
    .eq('id', spaceId)
    .maybeSingle()) as {
    data: { id?: string; owner_profile_id?: string | null; slug?: string | null; stripe_customer_id?: string | null } | null
  }
  if (!space?.id || !space.owner_profile_id) return null

  let customer = space.stripe_customer_id ?? undefined
  let ownerEmail: string | undefined
  if (!customer) {
    // FAIL CLOSED (SCAN-539, as ./space-plan-checkout.ts): an unreadable owner row is not "no customer
    // yet". Refusing costs one retryable checkout; guessing mints a duplicate Stripe customer.
    const { data: owner, error: ownerErr } = await db
      .from('profiles')
      .select('stripe_customer_id')
      .eq('id', space.owner_profile_id)
      .maybeSingle()
    if (ownerErr) {
      console.error('[space-plan-mix-checkout] owner stripe_customer_id unreadable, refusing checkout:', ownerErr.message)
      return null
    }
    customer = (owner as { stripe_customer_id?: string | null } | null)?.stripe_customer_id ?? undefined
    ownerEmail = await receiptEmailFor(space.owner_profile_id)
  }

  // Five keys of our own, the longest value at most 60 characters. `kind` is written out here, in the
  // creator, because checkout-kind-contract.test.ts reads this file to prove it: a subscription session
  // with no kind is granted a paid member tier by the webhook.
  const metadata: Record<string, string> = {
    kind: 'space_plan',
    space_id: spaceId,
    plan: offer.plan,
    billing_interval: offer.interval,
    [PLAN_MIX_METADATA_KEY]: offer.planCode,
    ...(await checkoutGaMetadata()),
  }
  const billingPath = `${appUrl()}/spaces/${space.slug ?? spaceId}/settings/billing`

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [
      {
        price_data: {
          currency: 'usd',
          unit_amount: offer.unitAmountCents,
          recurring: { interval: offer.interval },
          product_data: { name: offer.lineName },
        },
        quantity: 1,
      },
    ],
    ...(customer ? { customer } : { customer_email: ownerEmail }),
    client_reference_id: spaceId,
    metadata,
    subscription_data: { metadata },
    ...checkoutReturnFields(ui, {
      successUrl: `${billingPath}?plan=upgraded&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: billingPath,
    }),
  })
  const handed = resolveCheckoutSession(session, ui, 'space_plan')
  if (handed.error) return null
  return { url: handed.url, clientSecret: handed.clientSecret, sessionId: session.id }
}
