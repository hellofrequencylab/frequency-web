// SPACE PLAN CHECKOUT (Pricing P2, ADR-363; collapsed ADR-552). A subscription Checkout for a Space
// OWNER to buy a plan (business / nonprofit). The customer is the space owner; the resolved
// Stripe Price comes from pricing_stripe_prices (the synced public price for the plan+period). The
// webhook reconciles the subscription back to setSpacePlan(space_id, plan) once it is active.
//
// GATED: returns null (a no-op) unless billingLive() AND the per-plan `*_enabled` switch is on — so
// nothing charges and no Stripe session is created while billing is OFF (the P1 invariant holds).
// Server-only. Mirrors the existing member checkout (lib/billing/checkout.ts) shape.

import { stripe, appUrl } from './stripe'
import { portalConfigurationId } from './portal-config'
import { createAdminClient } from '@/lib/supabase/admin'
import { BOC_CREDIT_METADATA_KEY, bocCreditOrderFor, creditedYearCents } from '@/lib/courses/boc-credit'
import { BOC_PRICE } from '@/lib/courses/boc-offer'
import { billingLive, getPricingValues, loadPricingFlags, type PricingFlagKey } from '@/lib/pricing/settings'
import { addonOnSale, asAddonKey, asSpacePlan, networkCheckoutOpen, NETWORK_PLAN, type AddonKey, type SpacePlan } from '@/lib/pricing/plans'
import { resolveStripePriceId } from './pricing-prices'
import {
  asCatalogItemKey,
  asSpacePlanKey,
  type BillingInterval,
  type CatalogItemKey,
  type SpacePlanKey,
} from './pricing-keys'
import { itemKeyForCatalogKey, readLockedPriceId } from './space-subscription-items'
import { operatorOfferClosed, operatorOfferLive } from '@/lib/offers/operator-offer-server'
import { WELCOME_OFFER, welcomeSessionExpiresAt } from '@/lib/offers/operator-offer'
import { ensureWelcomeCoupon } from './welcome-coupon'
import { foundingOpenFor, isBetaPricingActive, loadoutChargeArm, loadoutChargePriceKey, networkFoundingOpen } from '@/lib/pricing/beta'
import { spaceHasBetaPriceGrant } from './space-beta-grant'
import { receiptEmailFor } from './receipt-address'
import { isSandboxSpace } from '@/lib/spaces/sandbox-guard'
import { checkoutGaMetadata } from '@/lib/analytics/ga-client-id'
import { checkoutReturnFields, resolveCheckoutSession, type CheckoutUi } from './checkout-ui'
import { routeSpaceSubscription } from './space-subscriptions'
import { getSpaceVerification } from '@/lib/spaces/nonprofit-verification'
import {
  FOUNDING_YEAR,
  FOUNDING_YEAR_METADATA_KEY,
  foundingYearApplies,
  foundingYearCents,
  foundingYearLineName,
  foundingYearRenewsAtUnix,
  type FoundingYearPlan,
} from './founding-year'
import { recordCollectiveCourseSeatFromSession, recordFoundingYearFromSession } from './founding-year-record'
import { FOUNDING_MONTH_METADATA_VALUE, foundingMonthApplies, foundingMonthFirstChargeUnix } from './founding-month'
import { recordFoundingMonthFromSession } from './founding-month-record'
import { founderSeatsTaken } from './founder-seats'

/** How long a Founding Year checkout stays open (SCAN-1365). Just over Stripe's 30-minute minimum (room for clock skew), so the seat count is never much more than half an hour stale. */
const FOUNDING_YEAR_SESSION_SECONDS = 35 * 60

/** The per-plan enable flag for a space plan (must be ON, with billing live, to sell it). */
const PLAN_FLAG: Record<SpacePlanKey, 'plan_business_enabled' | 'plan_nonprofit_enabled'> = {
  business: 'plan_business_enabled',
  nonprofit: 'plan_nonprofit_enabled',
}

/** Is this plan sellable right now? billingLive() AND the per-plan switch. GATED. */
export async function spacePlanSellable(plan: SpacePlan | string): Promise<boolean> {
  const key = asSpacePlanKey(plan)
  if (!key) return false
  if (!(await billingLive())) return false
  const flags = await loadPricingFlags()
  return flags[PLAN_FLAG[key]] === true
}

// ADR-811 / ADR-1709: the paid loadout tiers map onto their per-plan switches. Always GATED on
// billingLive(). Collective and Non Profit Collective share ONE sell switch, `plan_collective_enabled`
// (Founding Collective, OWN-096): neither sells until member Spaces and the network home work.
// Network (SCAN-980) sells once its Stripe price exists (networkCheckoutOpen) and rides the Collective
// switch: it is the rung above Collective, so it never sells while Collective is held back.
type LoadoutPlan = Exclude<SpacePlan, 'free'>
const LOADOUT_FLAG: Record<LoadoutPlan, PricingFlagKey> = {
  business: 'plan_business_enabled',
  nonprofit: 'plan_nonprofit_enabled',
  independent: 'plan_independent_enabled',
  collective: 'plan_collective_enabled',
  nonprofit_collective: 'plan_collective_enabled',
  network: 'plan_collective_enabled',
}

function asLoadoutPlan(plan: string): LoadoutPlan | null {
  const key = asSpacePlan(plan)
  if (key === 'network' && !networkCheckoutOpen()) return null
  return key === 'free' ? null : key
}

/** Is a loadout tier sellable right now? billingLive() AND its mapped per-plan switch. GATED,
 *  FAIL-SAFE FALSE. */
export async function spaceLoadoutSellable(plan: string): Promise<boolean> {
  try {
    const key = asLoadoutPlan(plan)
    if (!key) return false
    if (!(await billingLive())) return false
    const flags = await loadPricingFlags()
    return flags[LOADOUT_FLAG[key]] === true
  } catch {
    return false
  }
}

/** Open the Stripe billing portal for a Space's subscription so the OWNER can MANAGE it: update the
 *  payment method, switch or cancel the plan, and adjust seats where the portal is configured to allow it.
 *  Returns the hosted portal URL, or null when the Space has no Stripe customer yet (never went through
 *  checkout) or Stripe is not configured. The portal is Stripe-hosted, so there is NO custom subscription
 *  mutation here (Stripe owns proration + the payment UI); managing an existing subscription is allowed
 *  even if `billing_live` is later toggled off, so a customer can always cancel. authz-delegated: the
 *  caller (the owner-gated action) authorizes the Space. */
export async function createSpaceBillingPortal(spaceId: string): Promise<string | null> {
  if (!stripe) return null
  const { data: space } = (await createAdminClient()
    .from('spaces')
    .select('slug, stripe_customer_id')
    .eq('id', spaceId)
    .maybeSingle()) as { data: { slug?: string | null; stripe_customer_id?: string | null } | null }
  if (!space?.stripe_customer_id) return null // no customer => nothing to manage (never transacted)
  // LIVE-3250: the live account has no dashboard-saved portal settings, so the configuration is named here.
  const configuration = await portalConfigurationId()
  const session = await stripe.billingPortal.sessions.create({
    customer: space.stripe_customer_id,
    ...(configuration ? { configuration } : {}),
    return_url: `${appUrl()}/spaces/${space.slug ?? spaceId}/settings/billing`,
  })
  return session.url
}

/** The subscription statuses that are still billing (or about to). A Space holding one must change plan on its
 *  existing subscription, never open a second one. */
const LIVE_SUBSCRIPTION_STATUSES = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused'])

/** PURE: whether a subscription status still bills. Exported for the test. */
export function subscriptionStillBills(status: string | null | undefined): boolean {
  return typeof status === 'string' && LIVE_SUBSCRIPTION_STATUSES.has(status)
}

/**
 * Whether this Space already pays through a live Stripe subscription (LIVE-3250).
 *
 * 🔴 A SECOND CHECKOUT IS A SECOND BILL. The pricing box sends a paying Space elsewhere, but the plan checkout
 * is a server action any door can call (the upgrade moment, a pricing link, a stale tab), and nothing here
 * refused. A Business owner who clicked "Upgrade to Collective" from any of them would have paid for both.
 * FAIL CLOSED: an unreadable row or subscription answers true, which refuses one retryable checkout rather
 * than risking a double charge. A Space with no subscription id (free, comped, a cash agreement) is false.
 */
export async function spaceHasLiveSubscription(spaceId: string): Promise<boolean> {
  return spaceHasLiveSubscriptionImpl(spaceId)
}

/** The Space's Stripe subscription id, or null (free, comped, a cash agreement, or unreadable). For display
 *  decisions only (the pricing box); a checkout asks spaceHasLiveSubscription, which fails closed.
 *  authz-delegated: the caller already scoped the Space to its owner. */
export async function spaceStripeSubscriptionId(spaceId: string): Promise<string | null> {
  const { data } = (await createAdminClient()
    .from('spaces')
    .select('stripe_subscription_id')
    .eq('id', spaceId)
    .maybeSingle()) as { data: { stripe_subscription_id?: string | null } | null }
  return data?.stripe_subscription_id ?? null
}

/** The interval a Space's base plan bills on, from the reconciled item mirror, or null. Display only (LIVE-3251).
 *  authz-delegated: the caller already scoped the Space to its owner. */
export async function spaceBillingInterval(spaceId: string): Promise<'month' | 'year' | null> {
  const { data } = (await createAdminClient()
    .from('space_subscription_items')
    .select('item_key, interval, status')
    .eq('space_id', spaceId)
    .neq('status', 'canceled')) as { data: { item_key?: string; interval?: string | null }[] | null }
  const base = (data ?? []).find((r) => !String(r.item_key ?? '').startsWith('addon') && r.item_key !== 'ai' && r.item_key !== 'custom_domain')
  return base?.interval === 'year' ? 'year' : base?.interval === 'month' ? 'month' : null
}

async function spaceHasLiveSubscriptionImpl(spaceId: string): Promise<boolean> {
  const { data, error } = (await createAdminClient()
    .from('spaces')
    .select('stripe_subscription_id')
    .eq('id', spaceId)
    .maybeSingle()) as { data: { stripe_subscription_id?: string | null } | null; error: { message?: string } | null }
  if (error) {
    console.error('[space-plan-checkout] subscription id unreadable, refusing a second checkout:', error.message)
    return true
  }
  const subId = data?.stripe_subscription_id
  if (!subId) return false
  if (!stripe) return true
  try {
    const sub = (await stripe.subscriptions.retrieve(subId)) as { status?: string }
    return subscriptionStillBills(sub.status)
  } catch (err) {
    console.error('[space-plan-checkout] subscription unreadable, refusing a second checkout:', err)
    return true
  }
}

// ── PHASE B: the MULTI-ITEM loadout checkout (ADR-460, docs/PRICING-LADDER-PLAN.md §4/§5) ──────────
// ONE PLAN, ONE PRICE (ADR-880), now structural. There used to be a second door here:
// `createSpacePlanCheckout(spaceId, plan, 'monthly'|'annual')`, which billed the legacy
// `<plan>_<period>` product syncPricingProductsToStripe mints from `pricing_settings.plan.*` — the
// BETA amount, with no cutover, so after 2026-09-01 the same Business plan cost $19 through one
// button and $29 through the other. ADR-880 made it a thin adapter over this function; nothing ever
// called the adapter, so it is gone. This is the ONLY Space-plan checkout, which is a stronger
// guarantee than a test that the two doors agree. The legacy `<plan>_<period>` Stripe prices stay
// synced and resolvable (a grandfathered subscription still renews on its own price id); nothing NEW
// is sold at them.
//
// A Space owner buys Pro as ONE subscription with MULTIPLE items: the Pro base plus one price item per
// active add-on, each billed at quantity 1. Monthly or yearly is chosen by the
// caller. The FOUNDING price is charged (the grandfathered rate); if the Space already holds a locked
// price id for an item (a prior founding subscribe that has not lapsed), THAT id is re-billed instead,
// so a founding subscriber keeps their rate on a change. A 14-day per-item trial applies.
//
// GATED on billingLive() (the master switch). Returns null (a clean no-op) while OFF, so nothing
// charges and no Stripe session is created. Server-only.

/** The loadout the caller selects: the base tier and the active add-ons. Monthly or yearly via
 *  `interval`. Seats are included per tier (ADR-1810); nothing here is bought per seat. */
interface SpaceLoadout {
  /** The base tier the loadout is for. 'business' = where selling starts; 'collective' = groups of
   *  groups (three member Spaces and Vera AI included); 'nonprofit_collective' = Collective, verified;
   *  'independent' = the standalone white-label base (off-network); 'nonprofit' = the flat per-mission
   *  item. The add-ons (Vera AI, custom domain) layer on Business and Non Profit. 'free' is not a checkout. */
  plan: string
  /** The active add-ons (Vera AI, custom domain). Sold on Business and Non Profit; ignored elsewhere. */
  addons?: readonly (AddonKey | string)[]
  interval: BillingInterval
  /** Network only, yearly only: the package (ten chapters, pay for eight). Ignored everywhere else. */
  networkPackage?: boolean
}

/** Resolve the Stripe price id to CHARGE for a catalog item, on the three-armed rule in
 *  `loadoutChargeArm` (lib/pricing/beta.ts, the pure decision):
 *
 *    1. LOCK     — the Space holds a grandfathered `locked_price_id` for this item: re-bill it.
 *    2. FOUNDING — no lock, and either the beta WINDOW is open or this Space carries the private
 *                  per-Space GRANT (`spaces.beta_price_grant`, ADR-1061). Charge the founding key.
 *    3. LIST     — everything else. The default since the window closed (ADR-1060).
 *
 *  BETA AUTO-REVERT (ADR-811) + THE PRIVATE GRANT (ADR-1061): both variants of every price are minted
 *  active by the catalog sync, so arms 2 and 3 are a pure key switch with no re-sync and no new Stripe
 *  object — the $49 a granted Space pays is the same price id the window charged everyone.
 *
 *  🔴 THE GRANT IS SPENT BY THE FIRST CHECKOUT. Once this Space subscribes, the reconciler records the
 *  charged price id as its lock, arm 1 wins from then on, and the grant is never consulted again. That
 *  is why the grant needs no expiry date and why revoking it later cannot raise anyone's rate.
 *
 *  `hasBetaGrant` is resolved ONCE per checkout by the caller and threaded in, rather than re-read per
 *  item: it is one fact about the Space, and reading it in here would issue a query per line item.
 *
 *  Null when the key is not synced (the item is skipped rather than charged at the wrong price). */
async function resolveLoadoutPriceId(
  spaceId: string,
  catalogKey: CatalogItemKey,
  interval: BillingInterval,
  hasBetaGrant: boolean,
  offerClosed = false,
): Promise<string | null> {
  const itemKey = itemKeyForCatalogKey(catalogKey)
  const locked = itemKey ? await readLockedPriceId(spaceId, itemKey) : null
  // Per item: Collective's Founding intro is open on its own terms (foundingOpenFor), so a new
  // Collective bills the founding key while every other item follows the beta window alone.
  const arm = loadoutChargeArm({
    lockedPriceId: locked,
    // A person whose timed Beta offer has run out is charged list (lib/offers/operator-offer.ts).
    betaActive: !offerClosed && foundingOpenFor(catalogKey, isBetaPricingActive()),
    spaceHasBetaGrant: hasBetaGrant,
  })
  // The lock is a concrete price id, not a catalog key, so it returns straight out.
  if (arm === 'lock') return locked
  return resolveStripePriceId(loadoutChargePriceKey(catalogKey, interval, arm))
}

/** The catalog item keys + their seat-ness a loadout maps to. PURE (ADR-552). Business -> business_base
 *  plus one item per active add-on (Vera AI, custom domain); Nonprofit -> the flat nonprofit item plus
 *  the same add-ons (owner ruling 2026-10-06 22:37).
 *  The Business base is the full depth; the AI add-on layers on top. NOTHING here is per-seat: Nonprofit
 *  is a FLAT plan (ADR-811), not a per-seat charge, so it bills quantity 1 like the Business base. The
 *  `nonprofit_seat` catalog key is a legacy name (the item is flat); see pricing-catalog.test.ts. */
function catalogKeysForLoadout(
  loadout: SpaceLoadout,
  opts: { nonprofitVerified?: boolean } = {},
): { key: CatalogItemKey; perSeat: boolean }[] {
  // Seats are included per tier (PLACEHOLDER_METER_LIMITS.space_team, ADR-1810). The $12 operator seat
  // add-on that used to ride every paid plan here was an old plan that crept back; it is retired and
  // never billed.
  // Collective (ADR-1709) bills its own base; Vera AI is included, so no add-on line rides on it.
  if (loadout.plan === 'collective') return [{ key: 'collective_base', perSeat: false }]
  if (loadout.plan === 'nonprofit_collective') return [{ key: 'nonprofit_collective', perSeat: false }]
  // Network (SCAN-980) bills its own base with three chapters and Vera AI included. A verified 501(c)(3)
  // bills `nonprofit_network` instead (SCAN-1008, owner ruling 2026-10-19 "Build both"): the plan is
  // still `network`, only the base differs, so the reconciler maps both to the `network` item. A chapter
  // past the included three rides `network_chapter`, bought after checkout on the billing page
  // (lib/collective/extra-space-billing.ts), never on first checkout.
  if (loadout.plan === 'network' && opts.nonprofitVerified) return [{ key: 'nonprofit_network', perSeat: false }]
  if (loadout.plan === 'network') return [{ key: 'network_base', perSeat: false }]
  // Independent is a flat standalone white-label base, OFF the network — no metered add-ons layer on it.
  if (loadout.plan === 'independent') return [{ key: 'independent_base', perSeat: false }]
  // Business and Non Profit: a flat base plus the optional add-ons, Vera AI and the custom domain
  // (LIVE-821; Non Profit buys them too by owner ruling 2026-10-06 22:37). Collective never
  // reaches here, so it is never billed for an add-on it includes.
  const base: CatalogItemKey = loadout.plan === 'nonprofit' ? 'nonprofit_seat' : 'business_base'
  const out: { key: CatalogItemKey; perSeat: boolean }[] = [{ key: base, perSeat: false }]
  // Only an add-on still on sale is charged (LIVE-3670): a request for Vera AI is dropped, never billed,
  // because Vera is included on every paid plan.
  const addons = [...new Set((loadout.addons ?? []).map((a) => asAddonKey(typeof a === 'string' ? a : null)).filter((a): a is AddonKey => a !== null && addonOnSale(a)))]
  for (const addon of addons) {
    const catalogKey = asCatalogItemKey(`addon_${addon}`)
    if (!catalogKey) continue
    out.push({ key: catalogKey, perSeat: false }) // neither add-on is per-seat
  }
  return out
}

/**
 * The price a plan CHANGE bills for a Space's base item (LIVE-3251): the same three-armed rule a first checkout
 * charges (lock, founding, list), the same per-Space grant and timed offer, so switching plans can never price
 * differently from buying the plan fresh. Business, Collective and their Non Profit twins only: a Network
 * carries chapters and is changed with the crew. Null when the plan is not sellable or its price is not synced.
 */
export async function planChangeBasePriceId(
  spaceId: string,
  plan: 'business' | 'collective' | 'nonprofit' | 'nonprofit_collective',
  interval: BillingInterval,
): Promise<string | null> {
  if (!(await spaceLoadoutSellable(plan))) return null
  const db = createAdminClient()
  const { data: space } = (await db.from('spaces').select('owner_profile_id').eq('id', spaceId).maybeSingle()) as {
    data: { owner_profile_id?: string | null } | null
  }
  if (!space?.owner_profile_id) return null
  const [hasBetaGrant, offerClosed] = await Promise.all([
    spaceHasBetaPriceGrant(spaceId),
    operatorOfferClosed(space.owner_profile_id),
  ])
  const base = catalogKeysForLoadout({ plan, interval })[0]
  if (!base) return null
  return resolveLoadoutPriceId(spaceId, base.key, interval, hasBetaGrant, offerClosed)
}

interface SpaceLoadoutCheckoutResult {
  url?: string
  /** An on-page (elements) session's secret. EXACTLY ONE of this and `url` is ever set. */
  clientSecret?: string
  /** The session id, so the control can settle from its success handler rather than waiting on the
   *  webhook. Handed back for BOTH shapes. */
  sessionId?: string
}

/** Create a single multi-item subscription Checkout for a Space owner's loadout (Business base + add-ons,
 *  or the flat nonprofit item), monthly or yearly. Charges the FOUNDING price (or the
 *  Space's grandfathered locked price when it holds one), with a 14-day per-item trial and proration.
 *  Returns a hosted URL, an on-page client secret, or null when the loadout is not sellable / not
 *  synced / the space has no owner. GATED on spacePlanSellable for the base plan.
 *  authz-delegated: caller-trusted operator/owner action authorizes the space; this binds the customer
 *  to the resolved space OWNER and stamps the space_id + plan in metadata so the webhook reconciles. */
export async function createSpaceLoadoutCheckout(
  spaceId: string,
  loadout: SpaceLoadout,
  opts: { ui?: CheckoutUi } = {},
): Promise<SpaceLoadoutCheckoutResult | null> {
  if (!stripe) return null
  // Defaults to hosted, which is what makes this rollout safe surface by surface: every caller that
  // does not ask for the on-page form keeps today's redirect exactly (docs/CHECKOUT.md §2).
  const ui: CheckoutUi = opts.ui === 'elements' ? 'elements' : 'hosted'
  const interval: BillingInterval = loadout.interval === 'year' ? 'year' : 'month'
  // The base plan must be sellable (billingLive + the mapped per-plan switch). GATED, FALSE while OFF.
  if (!(await spaceLoadoutSellable(loadout.plan))) return null
  // LIVE-3250: a Space that already pays changes plan on that subscription, never through a second one.
  if (await spaceHasLiveSubscription(spaceId)) return null
  // LIVE-3782: a practice sandbox never buys a plan.
  if (await isSandboxSpace(spaceId)) return null

  // The customer is the Space owner; reuse their Stripe customer id if the space already has one.
  const db = createAdminClient()
  const { data: space } = (await db
    .from('spaces')
    .select('id, owner_profile_id, slug, stripe_customer_id')
    .eq('id', spaceId)
    .maybeSingle()) as {
    data: {
      id?: string
      owner_profile_id?: string | null
      slug?: string | null
      stripe_customer_id?: string | null
    } | null
  }
  if (!space?.id || !space.owner_profile_id) return null

  let customer = space.stripe_customer_id ?? undefined
  let ownerEmail: string | undefined
  if (!customer) {
    // `email` is NOT a profiles column. Selecting it failed the whole PostgREST request (42703),
    // so `owner` came back null and BOTH values below stayed undefined — the owner's saved
    // stripe_customer_id was never reused (duplicate Stripe customers on every repeat checkout)
    // and the session was created with no customer_email to prefill.
    //
    // DIRECTION — FAIL CLOSED (SCAN-539). That 42703 bug is the same shape as this one: the failure
    // arrives in `error`, not as a throw, so an unchecked read is indistinguishable from "this owner has
    // no customer yet" and mints a DUPLICATE Stripe customer on every repeat checkout, permanently
    // splitting the Space's billing history across two customers. Refusing (null) costs one retryable
    // checkout; an owner who genuinely has no customer row yet still proceeds on customer_email.
    const { data: owner, error: ownerErr } = await db
      .from('profiles')
      .select('stripe_customer_id')
      .eq('id', space.owner_profile_id)
      .maybeSingle()
    if (ownerErr) {
      console.error('[space-plan-checkout] owner stripe_customer_id unreadable, refusing checkout:', ownerErr.message)
      return null
    }
    customer = (owner as { stripe_customer_id?: string | null } | null)?.stripe_customer_id ?? undefined
    // STRIPE'S OWN RECEIPT, AS A BACKSTOP (LIVE-344). A subscription takes no `receipt_email` (it is
    // a payment-intent parameter), so the CUSTOMER's address is the equivalent: it is where every
    // invoice receipt goes. This path already resolved one; ./receipt-address.ts is now the single
    // named seam every checkout creator resolves it through.
    ownerEmail = await receiptEmailFor(space.owner_profile_id)
  }

  // THE PRIVATE BETA PRICE GRANT (ADR-1061), read ONCE for the whole loadout. Its own request, not a
  // column on the select above: `spaces.beta_price_grant` ships in a proposal migration the owner
  // applies by hand, and adding an undeployed column to that select would fail the WHOLE PostgREST
  // request with 42703 and take every checkout down — the exact bug the `profiles.email` comment above
  // records. FAIL-SAFE FALSE: unreadable means charge list, never under-charge.
  const hasBetaGrant = await spaceHasBetaPriceGrant(spaceId)
  // THE TIMED BETA OFFER: once this owner's clock has run out the Beta price is gone for them.
  const offerClosed = await operatorOfferClosed(space.owner_profile_id)
  // THE NON PROFIT NETWORK RATE (SCAN-1008). Read from the verification record, never from the caller:
  // the loadout is client-chosen, and a verified status is the only thing that earns the lower base.
  // FAIL-SAFE to the full rate: an unreadable record charges network_base, never under-charges.
  const nonprofitVerified =
    loadout.plan === 'network' ? (await getSpaceVerification(spaceId).catch(() => null))?.status === 'verified' : false
  // Build one line item per catalog item, charging the locked / founding / list price per
  // `resolveLoadoutPriceId`. Every item bills quantity 1 (no catalog item is per-seat since ADR-1810).
  // An item with no synced price is skipped (never charged at the wrong price).
  const catalogItems = catalogKeysForLoadout(loadout, { nonprofitVerified })
  // THE FOUNDING YEAR (LIVE-2541, owner 2026-11-23): yearly Business or Collective, bought before the paid
  // year starts, by a Space with no locked base price, is paid TODAY for the year February 1, 2027 to
  // January 31, 2028, with no trial. Decided before any line item resolves (./founding-year.ts).
  const baseItemKey = catalogItems[0] ? itemKeyForCatalogKey(catalogItems[0].key) : null
  const baseLocked = baseItemKey ? Boolean((await readLockedPriceId(spaceId, baseItemKey))?.trim()) : false
  let foundingYear: FoundingYearPlan | null = offerClosed
    ? null
    : foundingYearApplies({ plan: loadout.plan, interval, baseLocked })
  // THE 150 FOUNDER SEATS (LIVE-2542). Once they are taken the Founding Year is gone and yearly is the
  // ordinary yearly price. An unreadable count (null) keeps selling: one checkout past a transient read
  // error costs a seat at most, and refusing would stop every Founding Year sale on a blip.
  // THE MONTHLY FOUNDING BUSINESS (LIVE-2952, owner card 2026-12-02): monthly Business while the Founding
  // offer is open holds a Founder seat, free through January 31, then the ordinary $49 a month (./founding-month.ts).
  let foundingMonth = offerClosed ? false : foundingMonthApplies({ plan: loadout.plan, interval, baseLocked })
  if (foundingYear || foundingMonth) {
    const taken = await founderSeatsTaken()
    if (taken !== null && taken >= FOUNDING_YEAR.seatCap) {
      foundingYear = null
      foundingMonth = false
    }
  }
  const lineItems: { price: string; quantity: number }[] = []
  for (const { key } of catalogItems) {
    const priceId = await resolveLoadoutPriceId(spaceId, key, interval, hasBetaGrant, offerClosed)
    if (!priceId) {
      // The base item failing to resolve is fatal (no plan to sell); a missing add-on price just drops
      // that add-on from the loadout rather than blocking the whole checkout.
      if (
        key === 'business_base' ||
        key === 'independent_base' ||
        key === 'nonprofit_seat' ||
        key === 'collective_base' ||
        key === 'nonprofit_collective' ||
        key === 'network_base' ||
        key === 'nonprofit_network'
      )
        return null
      continue
    }
    lineItems.push({ price: priceId, quantity: 1 })
  }
  if (lineItems.length === 0) return null

  // THE NETWORK OFFERS (owner 2026-10-20). Both are Stripe coupons on the Checkout session, so no second
  // price is minted and capacity still counts the ordinary `network_chapter` quantity:
  //   - PACKAGE (yearly only): ten chapters, pay for eight. The base plus seven chapters, less a coupon
  //     worth two chapters on every yearly invoice. Never stacked with Founding.
  //   - FOUNDING (yearly only, until the end instant): a year for nine months, the first invoice only.
  // `discounts` and `allow_promotion_codes` cannot both be set on a session, so a Network session that
  // carries one of these takes no promotion code.
  let networkCoupon: string | null = null
  if (loadout.plan === 'network' && interval === 'year') {
    if (loadout.networkPackage === true) {
      const chapterKey: CatalogItemKey = nonprofitVerified ? 'nonprofit_network_chapter' : 'network_chapter'
      const chapterPrice = await resolveLoadoutPriceId(spaceId, chapterKey, interval, hasBetaGrant, offerClosed)
      if (!chapterPrice) return null
      lineItems.push({ price: chapterPrice, quantity: NETWORK_PLAN.packageChapters - NETWORK_PLAN.includedChapters })
      networkCoupon = nonprofitVerified ? NETWORK_PLAN.couponNonprofitPackage : NETWORK_PLAN.couponPackage
    } else if (networkFoundingOpen() && !offerClosed) {
      networkCoupon = nonprofitVerified ? NETWORK_PLAN.couponNonprofitFounding : NETWORK_PLAN.couponFounding
    }
  }

  // THE WELCOME OFFER (owner cards 2026-12-01, LIVE-2660): after the Founding close, an owner whose 7-day
  // clock is live gets 10% off the first year of Business or Collective, as a server-applied coupon. Never
  // stacked: not on a locked price, a private beta grant, a Founding Year or a Network coupon. Read last so
  // every one of those has already had its say.
  const welcome =
    WELCOME_OFFER.plans.includes(loadout.plan) && !baseLocked && !hasBetaGrant && !foundingYear && !networkCoupon && !foundingMonth
      ? await operatorOfferLive(space.owner_profile_id)
      : null
  let welcomeCoupon: string | null = null
  if (welcome) {
    welcomeCoupon = await ensureWelcomeCoupon()
    // The discount was promised on screen: refuse rather than sell without it (logged in ensureWelcomeCoupon).
    if (!welcomeCoupon) return null
  }
  const sessionCoupon = networkCoupon ?? welcomeCoupon

  const plan = asSpacePlan(loadout.plan)
  const metadata: Record<string, string> = {
    kind: 'space_plan',
    space_id: spaceId,
    plan,
    billing_interval: interval,
    ...(foundingYear ? { [FOUNDING_YEAR_METADATA_KEY]: FOUNDING_YEAR.metadataValue } : {}),
    ...(foundingMonth ? { [FOUNDING_YEAR_METADATA_KEY]: FOUNDING_MONTH_METADATA_VALUE } : {}),
    ...(welcomeCoupon ? { welcome_offer: WELCOME_OFFER.couponId } : {}),
    ...(await checkoutGaMetadata()),
  }

  if (foundingYear) {
    // TWO HALVES (./founding-year.ts). The recurring lines above stay on the subscription, held until the
    // paid year is over (`trial_end`, February 1, 2028), and renew at their yearly price from then. The
    // year itself is a ONE-TIME line charged today: the Founding Year price for the base, and each add-on's
    // own yearly amount (an add-on held to 2028 with nothing paid would be fourteen free months).
    // THE COURSE CREDIT (owner card 2026-12-11, lib/courses/boc-credit.ts): an owner who bought The Business of
    // Community on its own pays the Year less the course price, by January 31. The order id rides on the metadata so
    // the Founder record marks it used. FAIL-CLOSED: no readable, unused, paid course order means the full price.
    const creditOrder = await bocCreditOrderFor(db, space.owner_profile_id)
    const yearCents = creditOrder ? creditedYearCents(foundingYearCents(foundingYear)) : foundingYearCents(foundingYear)
    const yearName = creditOrder
      ? `${foundingYearLineName(foundingYear)}, less your Business of Community course (${BOC_PRICE})`
      : foundingYearLineName(foundingYear)
    if (creditOrder) metadata[BOC_CREDIT_METADATA_KEY] = creditOrder
    const oneTime: { price_data: { currency: string; unit_amount: number; product_data: { name: string } }; quantity: number }[] = [
      { price_data: { currency: 'usd', unit_amount: yearCents, product_data: { name: yearName } }, quantity: 1 },
    ]
    for (const line of lineItems.slice(1)) {
      const price = (await stripe.prices.retrieve(line.price)) as { unit_amount?: number | null; currency?: string; nickname?: string | null }
      if (typeof price.unit_amount !== 'number' || price.unit_amount <= 0) return null // never sell an add-on we cannot price
      oneTime.push({
        price_data: {
          currency: price.currency ?? 'usd',
          unit_amount: price.unit_amount,
          product_data: { name: `${price.nickname || 'Add-on'}, ${FOUNDING_YEAR.yearStartsLabel} to ${FOUNDING_YEAR.yearEndsLabel}` },
        },
        quantity: line.quantity,
      })
    }
    const fySession = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [...lineItems, ...oneTime],
      // SCAN-1365: the seat count above is read once, here. Stripe's default session lives 24 hours, so a
      // dozen sessions opened at seat 149 could all complete. Thirty-five minutes (Stripe allows 30 at the least) keeps that
      // window to the time it takes to pay; an expired session is simply opened again at the live count.
      expires_at: Math.floor(Date.now() / 1000) + FOUNDING_YEAR_SESSION_SECONDS,
      ...(customer ? { customer } : { customer_email: ownerEmail }),
      client_reference_id: spaceId,
      metadata,
      // NO trial_period_days: the year is paid now. `trial_end` only holds the yearly renewal until the
      // paid year ends. No promotion codes: a code that zeroed the year would be a Founder who paid nothing.
      subscription_data: { metadata, trial_end: foundingYearRenewsAtUnix() },
      ...checkoutReturnFields(ui, {
        successUrl: `${appUrl()}/spaces/${space.slug ?? spaceId}/settings/billing?plan=upgraded&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${appUrl()}/spaces/${space.slug ?? spaceId}/settings/billing`,
      }),
    })
    const fyHanded = resolveCheckoutSession(fySession, ui, 'space_plan')
    if (fyHanded.error) return null
    return { url: fyHanded.url, clientSecret: fyHanded.clientSecret, sessionId: fySession.id }
  }
  if (foundingMonth) {
    // The ordinary Business monthly line, its first charge held until February 1, 2027: a card is taken now
    // (`payment_method_collection: 'always'`), nothing is charged before the paid year starts. Short-lived
    // like a Founding Year session (the seat count above is read once), and no promotion codes: a code that
    // zeroed the month would be a Founder who never pays.
    const fmSession = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: lineItems,
      expires_at: Math.floor(Date.now() / 1000) + FOUNDING_YEAR_SESSION_SECONDS,
      payment_method_collection: 'always',
      ...(customer ? { customer } : { customer_email: ownerEmail }),
      client_reference_id: spaceId,
      metadata,
      subscription_data: { metadata, trial_end: foundingMonthFirstChargeUnix() },
      ...checkoutReturnFields(ui, {
        successUrl: `${appUrl()}/spaces/${space.slug ?? spaceId}/settings/billing?plan=upgraded&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${appUrl()}/spaces/${space.slug ?? spaceId}/settings/billing`,
      }),
    })
    const fmHanded = resolveCheckoutSession(fmSession, ui, 'space_plan')
    if (fmHanded.error) return null
    return { url: fmHanded.url, clientSecret: fmHanded.clientSecret, sessionId: fmSession.id }
  }
  // 14-day per-item trial (operator-editable via pricing settings, default 14). Stripe starts the
  // subscription in `trialing`, which the reconciler treats as active, so the plan is granted during the
  // trial and auto-converts when it ends. Proration is Stripe's default for a multi-item subscription.
  // 🔴 NO `proration_behavior` HERE (funnel scan 2026-12-03). On a Checkout Session it only governs the
  // proration from a `billing_cycle_anchor`, and Stripe REFUSES the session when it is sent without one
  // ("can only be passed if billing_cycle_anchor ... exist"), so every non-Founding plan checkout failed.
  const trialDays = (await getPricingValues()).trial.days
  const subscriptionData: { metadata: typeof metadata; trial_period_days?: number } =
    trialDays > 0 ? { metadata, trial_period_days: trialDays } : { metadata }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: lineItems,
    ...(customer ? { customer } : { customer_email: ownerEmail }),
    client_reference_id: spaceId,
    metadata,
    subscription_data: subscriptionData,
    // Hosted takes success_url + cancel_url; an elements session REJECTS both and takes a single
    // return_url. Hand-writing either pair fails at RUNTIME, in a money path, because the stripe
    // package ships no type declarations (docs/CHECKOUT.md §3).
    ...checkoutReturnFields(ui, {
      successUrl: `${appUrl()}/spaces/${space.slug ?? spaceId}/settings/billing?plan=upgraded&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${appUrl()}/spaces/${space.slug ?? spaceId}/settings/billing`,
    }),
    ...(sessionCoupon ? { discounts: [{ coupon: sessionCoupon }] } : { allow_promotion_codes: true }),
    // A welcome-offer session never outlives the clock by more than Stripe's 30-minute minimum, so an open
    // tab cannot carry the discount past the deadline the owner was shown.
    ...(welcome ? { expires_at: welcomeSessionExpiresAt(welcome.endsAtMs, Date.now()) } : {}),
  })
  // 🔴 TRAP 1 (docs/CHECKOUT.md §3): `!session.url` is TRUE FOR EVERY ELEMENTS SESSION. Ask the
  // resolver, never the URL.
  const handed = resolveCheckoutSession(session, ui, 'space_plan')
  if (handed.error) return null
  return { url: handed.url, clientSecret: handed.clientSecret, sessionId: session.id }
}

/**
 * THE SETTLE'S RECORDER (docs/CHECKOUT.md §3). Grant the Space plan from an on-page checkout
 * session id, in the owner's own tab, rather than waiting on the webhook.
 *
 * 🔴 IT REUSES THE WEBHOOK'S OWN RECONCILER. `routeSpaceSubscription` is the function the webhook
 * calls, it dispatches on the same metadata this session stamped, and it documents itself as
 * idempotent. A second implementation here is how the two paths come to disagree about what a
 * paid plan means.
 *
 * A 14-day trial session is `complete` with `payment_status: 'no_payment_required'`. Refusing
 * that would leave an on-page trial with exactly one way to become real: the webhook.
 */
export async function recordSpacePlanFromSessionId(sessionId: string): Promise<boolean> {
  if (!stripe) return false
  if (!sessionId.startsWith('cs_')) return false

  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['subscription'] })
  if (session.metadata?.kind !== 'space_plan') return false
  if (session.status !== 'complete') return false
  if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') return false

  const sub = session.subscription
  if (!sub || typeof sub === 'string') return false

  await routeSpaceSubscription(sub)
  // A Founding Year is recorded from the paid session, not the (held) subscription (LIVE-2541).
  await recordFoundingYearFromSession(session)
  // A paid Collective includes The Business of Community too (owner card 2026-12-16).
  await recordCollectiveCourseSeatFromSession(session)
  // A monthly Founding Business holds its seat from the completed session (LIVE-2952).
  await recordFoundingMonthFromSession(session)
  return true
}

