'use server'

import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { getSpaceVerification } from '@/lib/spaces/nonprofit-verification'
import { createSpaceLoadoutCheckout, createSpaceBillingPortal, recordSpacePlanFromSessionId, spaceHasLiveSubscription } from '@/lib/billing/space-plan-checkout'
import { spacePlanEndedUnpaid, UNPAID_PLAN_REFUSAL } from '@/lib/billing/unpaid-plan'
import { type BillingInterval } from '@/lib/billing/pricing-keys'
import { applySpacePlanChange, quoteSpacePlanChange, CHANGEABLE_PLANS, type ChangeablePlan, type PlanChangeQuote } from '@/lib/billing/space-plan-change'
import { applySpacePlanMixChange, quoteSpacePlanMixChange, type PlanMixChangeQuote } from '@/lib/billing/space-plan-mix-change'
import { asAddonKey, asSpacePlan } from '@/lib/pricing/plans'
import { viaStripe } from '@/lib/billing/via-stripe'
import { onPageCheckoutAvailable } from '@/lib/billing/stripe-browser'
import { rateLimitOk } from '@/lib/rate-limit'
import { headers } from 'next/headers'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { track } from '@/lib/analytics/track'

// SPACE PLAN BILLING ACTIONS (Pricing P3, ADR-363; collapsed ADR-552). The client-callable seams for
// the space owner billing surface:
//   startSpaceLoadoutCheckout — begin a Stripe Checkout to buy/upgrade a space plan (GATED on
//     billingLive() + the per-plan switch inside the checkout; returns a clean error while billing is
//     OFF, so the CTA never fires a broken checkout).
//
// Every action re-resolves the space + gates on the OWNER (SCAN-1009; the billing page render still
// opens at the ADMIN floor so an admin can read the bill). These actions mutate the OWNER's live Stripe
// subscription (checkout, portal), so neither an EDITOR (the canManage/canEditProfile level) nor
// an admin reaches them. No em dashes. The retired white-label lead
// capture was removed with the multi-tier UI (ADR-552). startSpacePlanCheckout (the single-item plan
// checkout action) was DELETED by OWNER RULING (LIVE-062 batch 6, 2026-08-20): the ADR-811 loadout
// checkout superseded it and no UI called it; git history keeps the implementation.

/** Authorize the caller as the OWNER of `slug`'s space — the billing floor. Returns { spaceId, brandName }
 *  or null. Billing is not an editor-level action (it changes the owner's bill), and since SCAN-1009
 *  (owner ruling 2026-10-19, "Owner only") it is not an admin-level one either: the Stripe customer is
 *  the owner, so the portal and a plan checkout move the owner's own money. A Network's
 *  central admins (SCAN-983) are admins of the parent and never isOwner, so this is what keeps billing
 *  the owner's. Staff viewing a Space are not its owner either and stay out. */
async function authorizeOwner(slug: string): Promise<{ spaceId: string; brandName: string; profileId: string | null } | null> {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, caller?.id ?? null)
  if (!caps.isOwner) return null
  return { spaceId: space.id, brandName: space.brandName ?? space.name, profileId: caller?.id ?? null }
}

/** Open the Stripe billing portal for a Space owner to MANAGE the Space's subscription (payment method,
 *  plan change/cancel). Owner-gated; returns a clean error when the Space
 *  has no Stripe customer yet (nothing to manage) so the button never routes to a broken URL. */
export async function openSpaceBillingPortal(slug: string): Promise<ActionResult<{ url: string }>> {
  const auth = await authorizeOwner(slug)
  if (!auth) return fail('Only the Space owner can manage billing.')
  const portal = await viaStripe('spaces/billing openSpaceBillingPortal', () =>
    createSpaceBillingPortal(auth.spaceId),
  )
  if ('error' in portal) return fail(portal.error)
  if (!portal.value) return fail('There is no subscription to manage yet.')
  return ok({ url: portal.value })
}

/** The base tiers the multi-item loadout checkout sells (ADR-811, ADR-1709): Business runs on its base
 *  plus the optional AI add-on; Collective and Non Profit Collective bill their own base with Vera AI
 *  included; Independent is the flat standalone white-label base; Nonprofit is the flat per-mission
 *  item. All go through the SAME createSpaceLoadoutCheckout, so the interval threads identically, and
 *  each gates on its own per-plan switch inside the checkout. Seats are included per tier (ADR-1810). */
const LOADOUT_PLANS = ['business', 'nonprofit', 'independent', 'collective', 'nonprofit_collective', 'network'] as const
type LoadoutPlan = (typeof LOADOUT_PLANS)[number]
function asLoadoutPlan(plan: string | undefined): LoadoutPlan {
  const key = asSpacePlan(plan)
  return (LOADOUT_PLANS as readonly string[]).includes(key) ? (key as LoadoutPlan) : 'business'
}

/** Begin a Stripe Checkout for a multi-item LOADOUT (ADR-460/463). Defaults to the Pro base plus its
 *  active add-ons; `plan` also selects the Non Profit, Collective or Network checkout, which ride the
 *  SAME createSpaceLoadoutCheckout so the monthly/yearly interval threads the same way (no parallel path). DOUBLE-GATED: authorizeOwner re-resolves the space + checks canManage
 *  server-side, then createSpaceLoadoutCheckout itself gates on billingLive() AND the per-plan switch, so
 *  this returns a clean error (never a broken URL) while billing is OFF. The charged price is the
 *  FOUNDING price, or the space's grandfathered locked price when it holds one (the lock is honored
 *  inside createSpaceLoadoutCheckout). */
export async function startSpaceLoadoutCheckout(
  slug: string,
  input: {
    plan?: string
    addons?: string[]
    interval?: BillingInterval
    /** Network, yearly only: ten chapters, pay for eight (owner 2026-10-20). */
    networkPackage?: boolean
    forceHosted?: boolean
  },
): Promise<ActionResult<{ url?: string; clientSecret?: string; sessionId?: string }>> {
  const auth = await authorizeOwner(slug)
  if (!auth) return fail('Only the Space owner can manage billing.')
  const plan = asLoadoutPlan(input.plan)
  // SCAN-818: the Non Profit rungs (the discounted price, the 0% network fee, Business depth for member
  // Spaces) are for a verified 501(c)(3). The page only offers them after review, but this action is
  // callable with any plan string, so the check lives here on the server.
  if ((plan === 'nonprofit' || plan === 'nonprofit_collective') && (await getSpaceVerification(auth.spaceId))?.status !== 'verified') {
    return fail('Non Profit plans need a verified 501(c)(3) first.')
  }
  // LIVE-3250: a second checkout would be a second bill. Say so plainly instead of "not available".
  if (await spaceHasLiveSubscription(auth.spaceId)) {
    if (await spacePlanEndedUnpaid(auth.spaceId)) return fail(UNPAID_PLAN_REFUSAL)
    return fail('This Space already has a paid plan. Change it from Plan and usage instead of buying a second one.')
  }
  const addons = (input.addons ?? []).map((a) => asAddonKey(a)).filter((a): a is NonNullable<typeof a> => a !== null)
  const interval: BillingInterval = input.interval === 'year' ? 'year' : 'month'
  // Decided on the SERVER, before a session exists, so a deployment with no publishable key never
  // mints an elements session nothing could render (docs/CHECKOUT.md §3). `forceHosted` is
  // load-bearing: without it a failed mount asks for the same elements session again, finds no url,
  // and dead-ends the buyer.
  const ui = input.forceHosted ? 'hosted' : onPageCheckoutAvailable() ? 'elements' : 'hosted'
  const checkout = await viaStripe('spaces/billing startSpaceLoadoutCheckout', () =>
    createSpaceLoadoutCheckout(
      auth.spaceId,
      { plan, addons, interval, networkPackage: plan === 'network' && input.networkPackage === true },
      { ui },
    ),
  )
  if ('error' in checkout) return fail(checkout.error)
  const handed = checkout.value
  if (!handed) return fail('Plan checkout is not available yet.')
  // SCAN-1366: the Space plan Upgrade click, counted once a session exists (the marketplace and ticket buttons
  // count theirs in the browser). Best effort: a failed write never stops the checkout.
  await track('commerce.checkout_started', { kind: 'space_plan', plan, interval }, auth.profileId).catch(() => false)
  if (handed.clientSecret) return ok({ clientSecret: handed.clientSecret, sessionId: handed.sessionId })
  if (handed.url) return ok({ url: handed.url, sessionId: handed.sessionId })
  return fail('Could not start checkout.')
}

// Settle an on-page Space-plan purchase from its checkout session id (docs/CHECKOUT.md §3).
// authz-ok: Stripe is the authority. recordSpacePlanFromSessionId re-fetches the session FROM STRIPE
// and refuses anything that is not kind='space_plan', complete, and paid (or a trial with
// no_payment_required), so the most a caller can do with someone else's id is grant a plan that
// genuinely happened, which the webhook does unprompted seconds later.
export async function settleSpaceLoadoutAction(
  sessionId: string,
): Promise<ActionResult<{ settled: boolean }>> {
  if (!sessionId || !sessionId.startsWith('cs_')) return fail('Not a checkout session.')

  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await rateLimitOk('settle_space_loadout', ip, 30, '1 m', { whenUnconfigured: 'allow' }))) {
    return fail('Too many attempts. Try again in a minute.')
  }

  try {
    const settled = await recordSpacePlanFromSessionId(sessionId)
    return ok({ settled })
  } catch (e) {
    console.error('[space_plan] on-page settle failed; the webhook is now the only path', e)
    return ok({ settled: false })
  }
}

/** The plans a paying Space switches between here (LIVE-3251). Non Profit needs a verified 501(c)(3). */
function asChangeablePlan(plan: string | undefined): ChangeablePlan | null {
  return (CHANGEABLE_PLANS as readonly string[]).includes(plan ?? '') ? (plan as ChangeablePlan) : null
}

async function authorizePlanChange(slug: string, plan: string | undefined) {
  const auth = await authorizeOwner(slug)
  if (!auth) return { error: 'Only the Space owner can change the plan.' } as const
  const target = asChangeablePlan(plan)
  if (!target) return { error: 'That plan is changed with the crew. Book a walkthrough and we will sort it.' } as const
  if ((target === 'nonprofit' || target === 'nonprofit_collective') && (await getSpaceVerification(auth.spaceId))?.status !== 'verified') {
    return { error: 'Non Profit plans need a verified 501(c)(3) first.' } as const
  }
  return { auth, target } as const
}

/** What switching this paying Space to `plan` at `interval` costs now (LIVE-3251). Changes nothing. Owner only. */
export async function quoteSpacePlanChangeAction(
  slug: string,
  input: { plan?: string; interval?: BillingInterval },
): Promise<ActionResult<PlanChangeQuote>> {
  const gate = await authorizePlanChange(slug, input.plan)
  if ('error' in gate) return fail(gate.error as string)
  const interval: BillingInterval = input.interval === 'year' ? 'year' : 'month'
  const res = await viaStripe('spaces/billing quoteSpacePlanChange', () => quoteSpacePlanChange(gate.auth.spaceId, gate.target, interval))
  if ('error' in res) return fail(res.error)
  return res.value.ok ? ok(res.value.quote) : fail(res.value.error)
}

/** Switch this paying Space's plan or interval on its existing subscription (LIVE-3251). Owner only. An upgrade
 *  is charged the prorated difference before it is granted; a downgrade credits the next bill. */
export async function applySpacePlanChangeAction(
  slug: string,
  input: { plan?: string; interval?: BillingInterval },
): Promise<ActionResult<PlanChangeQuote>> {
  const gate = await authorizePlanChange(slug, input.plan)
  if ('error' in gate) return fail(gate.error as string)
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await rateLimitOk('space_plan_change', ip, 10, '1 h', { whenUnconfigured: 'allow' }))) {
    return fail('Too many plan changes. Try again in a little while.')
  }
  const interval: BillingInterval = input.interval === 'year' ? 'year' : 'month'
  const res = await viaStripe('spaces/billing applySpacePlanChange', () => applySpacePlanChange(gate.auth.spaceId, gate.target, interval))
  if ('error' in res) return fail(res.error)
  if (!res.value.ok) return fail(res.value.error)
  await track('commerce.checkout_started', { kind: 'space_plan_change', plan: gate.target, interval, direction: res.value.quote.direction }, gate.auth.profileId).catch(() => false)
  return ok(res.value.quote)
}

/** What changing this Space's plan mix would cost, and when it would start. Changes nothing. Owner only.
 *  The selection is untrusted: the library re-validates it and recomputes every figure. */
export async function quoteSpacePlanMixChangeAction(slug: string, selection: unknown): Promise<ActionResult<PlanMixChangeQuote>> {
  const auth = await authorizeOwner(slug)
  if (!auth) return fail('Only the Space owner can change the plan.')
  const res = await viaStripe('spaces/billing quoteSpacePlanMixChange', () => quoteSpacePlanMixChange(auth.spaceId, selection))
  if ('error' in res) return fail(res.error)
  return res.value.ok ? ok(res.value.quote) : fail(res.value.error)
}

/** Change this Space's plan mix. More starts now and is charged now; less waits for the end of the paid
 *  period. Owner only, and does nothing while plan mixes are off (plan_mix_enabled). */
export async function applySpacePlanMixChangeAction(slug: string, selection: unknown): Promise<ActionResult<PlanMixChangeQuote>> {
  const auth = await authorizeOwner(slug)
  if (!auth) return fail('Only the Space owner can change the plan.')
  if (!(await rateLimitOk('space_plan_mix_change', auth.spaceId, 10, '1 h', { whenUnconfigured: 'allow' }))) {
    return fail('Too many plan changes. Try again in a little while.')
  }
  const res = await viaStripe('spaces/billing applySpacePlanMixChange', () => applySpacePlanMixChange(auth.spaceId, selection))
  if ('error' in res) return fail(res.error)
  return res.value.ok ? ok(res.value.quote) : fail(res.value.error)
}
