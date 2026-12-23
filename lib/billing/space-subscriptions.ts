// SPACE SUBSCRIPTION RECONCILIATION (Pricing P2 ADR-363; Phase B multi-item ADR-460). The webhook
// entry points that route a Stripe subscription event by its `metadata.kind` to the right Space write:
//
//   kind:'space_plan'        → read ALL of the subscription's items, map each item_key to the base plan
//                              + active add-on set, and setSpaceAddons (set-to-target the billing
//                              namespace, ADR-460); persist each item row (locked_price_id, interval,
//                              quantity) into space_subscription_items + spaces.stripe_subscription_id /
//                              stripe_customer_id. A canceled sub targets the empty set (revert to free).
//                              A legacy single-price sub falls back to setSpacePlan(metadata.plan). There
//                              is no spaces.payment_status column: the space's plan is the payment
//                              state-of-record. A plan MIX on the subscription (metadata.plan_mix) is
//                              then recorded in the purchased-allowance ledger, versioned by the event
//                              id (./space-plan-allocations.ts).
//   kind:'space_membership'  → upsert space_memberships.stripe_subscription_id + payment_status + status.
//
// The member Crew path stays in app/api/webhooks/stripe/route.ts UNTOUCHED. All writes are
// idempotent (the webhook claims the event id first; these set fixed values keyed by id) and FAIL-SAFE
// (a missing space/tier no-ops). Server-only.
//
// The PURE routing decisions (which kind, which payment_status, which plan) live in the helpers below
// so they're unit-testable without Stripe; the IO wrappers apply them.

import { captureMembershipConflict } from './membership-billing-review'
import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { setSpaceAddons, setSpacePlan } from '@/lib/pricing/space-plan'
import { asSpacePlan, type SpacePlan } from '@/lib/pricing/plans'
import {
  reconciledItemsFromSubscription,
  planForItemKeys,
  addonsForItemKeys,
  persistSpaceSubscriptionItems,
  seatQuantityFromItems,
} from './space-subscription-items'
import { reconcileSpacePlanAllocation } from './space-plan-allocations'
import { grantBetaFounding } from './beta-founding'
import { foundingPaymentSignal } from './founding-payment'
import { isFoundingMonthMetadata } from './founding-month'
import { lapseFoundingStatus } from '@/lib/founding/status'
import { setSpaceSeatQuantity } from '@/lib/spaces/seats'
import { syncTierCircleAccess } from '@/lib/spaces/tier-circle'
import { sendGuestSpaceMembershipReceipts, sendSpaceMembershipReceipts, sendSpacePlanReceipt } from './subscription-receipt'

/** The metadata kinds the space subscription webhook handles. */
type SubscriptionKind = 'space_plan' | 'space_membership'

/** The reconciled payment_status (space_memberships.payment_status / a space plan's status) for a
 *  Stripe subscription status. PURE. active/trialing → 'active'; past_due → 'past_due';
 *  unpaid/canceled/incomplete_expired → 'canceled'; anything else (incomplete) → 'pending'.
 *
 *  `past_due` means Stripe is still retrying the card, so a member or a Space keeps everything. `unpaid` means
 *  the last retry failed and Stripe has stopped, but left the subscription open. Read as past_due it kept the
 *  benefits forever, so it has ended here (ADR-2038). A later payment turns the subscription active again, and
 *  what it paid for comes back. */
export function paymentStatusForSubscription(
  status: Stripe.Subscription.Status | string | null | undefined,
): 'pending' | 'active' | 'past_due' | 'canceled' {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'active'
    case 'past_due':
      return 'past_due'
    case 'unpaid':
    case 'canceled':
    case 'incomplete_expired':
      return 'canceled'
    default:
      return 'pending'
  }
}

/** Read the kind from a subscription's (or session's) metadata, narrowed to a known kind or null. PURE. */
export function subscriptionKind(metadata: Stripe.Metadata | null | undefined): SubscriptionKind | null {
  const k = metadata?.kind
  return k === 'space_plan' || k === 'space_membership' ? k : null
}

/** The plan to set for a `space_plan` subscription given its Stripe status. PURE. An active/trialing
 *  sub sets the metadata plan; a canceled or unpaid sub reverts the space to 'free'. */
export function planForSubscription(
  metadataPlan: string | null | undefined,
  status: Stripe.Subscription.Status | string | null | undefined,
): SpacePlan {
  const payment = paymentStatusForSubscription(status)
  if (payment === 'active' || payment === 'past_due') return asSpacePlan(metadataPlan)
  return 'free' // canceled / pending → no paid plan
}

/** The reconciled per-item status for a space_subscription_items row, from the Stripe subscription
 *  status. PURE. active/trialing keep their own labels (a trial is recorded as 'trialing' so the
 *  surface can show the trial); past_due -> past_due; unpaid/canceled/expired -> canceled; else
 *  pending. */
function itemStatusForSubscription(
  status: Stripe.Subscription.Status | string | null | undefined,
): 'active' | 'trialing' | 'past_due' | 'canceled' | 'pending' {
  if (status === 'trialing') return 'trialing'
  const payment = paymentStatusForSubscription(status)
  return payment
}

/** Reconcile a `space_plan` subscription event the MULTI-ITEM way (Phase B, ADR-460). Read ALL of the
 *  subscription's items, map each item_key -> the base plan + active add-on set, and SET-TO-TARGET the
 *  Space's billing-managed entitlement namespace via the gated setSpaceAddons. Persist each item row
 *  (incl. the grandfathered locked_price_id, interval, quantity) into space_subscription_items, and
 *  persist the subscription/customer ids on the Space.
 *
 *  Backward-compatible: a LEGACY single-price space_plan sub (no recognized catalog items) falls back
 *  to the metadata.plan path (planForSubscription + setSpacePlan), so a grandfathered Phase A
 *  subscription still reconciles. No-ops on a missing space_id. Idempotent (writes fixed values keyed
 *  by id + set-to-target). authz-delegated: a Stripe-signed webhook event drives this; the write is
 *  bound to the space_id stamped in the subscription metadata at the gated checkout. */
export async function reconcileSpacePlanSubscription(sub: Stripe.Subscription): Promise<void> {
  const spaceId = sub.metadata?.space_id
  if (!spaceId) return
  const status = sub.status
  const isCanceled = paymentStatusForSubscription(status) === 'canceled'
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id ?? null

  // THE PLAN THIS SPACE WAS ON BEFORE THIS EVENT (LIVE-344). Read FIRST, because the writes below
  // overwrite it, and it is the only honest idempotency signal this path has: a subscription emits a
  // `.created` and an `.updated` inside the same second and then one event per renewal, per card
  // change and per status flip, all of which reconcile to the same paid plan. `free -> paid` happens
  // once, and a redelivery reads `paid -> paid` and sends nothing.
  // FAIL-SAFE TO NULL: an unreadable plan sends NO receipt and says so. A missed receipt is the
  // defect this row is fixing, but a receipt on every renewal event is worse and is not recallable.
  const priorPlan = await priorSpacePlan(spaceId)

  // Read the live item set. A canceled (or unpaid) subscription targets the empty set (every item removed -> the
  // space reverts to free + the billing namespace clears); otherwise map the present items to the plan.
  const items = isCanceled ? [] : reconciledItemsFromSubscription(sub)

  // The plan this reconcile settles on, for the founding hook at the bottom. Deliberately left
  // UNINITIALIZED: both branches below assign it, so a placeholder would be dead (CodeQL) and would
  // quietly become the value if a future branch forgot to. Definite assignment is the guard.
  let settledPlan: SpacePlan

  if (items.length > 0) {
    // Multi-item Phase B path: the live items ARE the plan. Set-to-target the billing namespace from
    // the base plan + active add-on set the items imply.
    const itemKeys = items.map((i) => i.itemKey)
    const plan = planForItemKeys(itemKeys)
    settledPlan = plan
    const addons = addonsForItemKeys(itemKeys)
    await setSpaceAddons(spaceId, { plan, addons })
    // A monthly Founding Business holds NO locked price (owner card 2026-12-03, "Stop the monthly lock"): only a paid
    // Founding Year locks a rate, so a later renewal or add-on change on a monthly Founder bills the live price.
    const monthlyFounder = isFoundingMonthMetadata((sub.metadata ?? {}) as Record<string, string>)
    await persistSpaceSubscriptionItems(
      spaceId,
      monthlyFounder ? items.map((i) => ({ ...i, lockedPriceId: null })) : items,
      itemStatusForSubscription(status),
    )
    // Persist the LICENSED operator-seat count onto spaces.seat_quantity from the real per-seat
    // `operator_seat` item's quantity (ADR-799). Only that item counts — the flat plan items must not be
    // read as seats (the reverted ADR-465 bug). The seat wall (seats.ts) reads this column.
    await setSpaceSeatQuantity(spaceId, seatQuantityFromItems(items))
  } else {
    // Fallback: a canceled sub, or a legacy single-price sub with no recognized catalog items. Use the
    // metadata.plan (canceled -> free) via the base-plan writer, and cancel any persisted item rows.
    const plan = planForSubscription(sub.metadata?.plan, status)
    settledPlan = plan
    await setSpacePlan(spaceId, plan)
    await persistSpaceSubscriptionItems(spaceId, [], 'canceled')
    // No live plan (canceled / legacy) -> no purchased operator seats; clear to the base owner seat.
    await setSpaceSeatQuantity(spaceId, 0)
  }

  // Persist the subscription identifiers (audit/reference); a canceled sub clears the id. An `unpaid` one still
  // exists at Stripe, so its id stays: it stops a second checkout, and a late payment brings the plan back (LIVE-4673). The columns
  // aren't in the generated types yet (ADR-246) — reach untyped, scope the write to the space id.
  // The PREVIOUS id is read first: it is the evidence that decides whether a cancel may lapse a
  // founder (see below), and this update is about to overwrite it.
  const db = createAdminClient()
  const spaceWriter = db as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        eq: (c: string, val: string) => {
          maybeSingle: () => Promise<{
            data: { stripe_subscription_id?: string | null } | null
            error: { message?: string } | null
          }>
        }
      }
      update: (v: Record<string, unknown>) => { eq: (c: string, val: string) => Promise<{ error: unknown }> }
    }
  }

  // DIRECTION — NEITHER; RETRY (SCAN-539). A PostgREST error arrives in `error`, not as a throw, so an
  // unchecked read left `priorSubscriptionId` null and the lapse guard below silently answered "this
  // Space is not on this subscription" — a canceled subscription never lapsed founding, and the Space
  // kept a lifetime locked rate it had stopped paying for. Both guesses are wrong in a way nobody sees:
  // guessing "lapse" strips a hand-recorded cash founder's permanent badge on an unrelated event, and
  // guessing "keep" is the bug this row names, and it is PERMANENT because a canceled subscription
  // emits no further events to re-decide on. So we do not guess: we throw. This function only runs
  // from the Stripe webhook, which releases its idempotency claim and returns 500 on a throw, so Stripe
  // redelivers and the whole reconcile (idempotent by construction) re-runs against a readable row.
  // Thrown BEFORE the update below, so the prior id the retry needs is still intact.
  const { data: priorSpace, error: priorSpaceErr } = await spaceWriter
    .from('spaces')
    .select('stripe_subscription_id')
    .eq('id', spaceId)
    .maybeSingle()
  if (priorSpaceErr) {
    console.error('[space-subscriptions] prior subscription id unreadable for', spaceId, priorSpaceErr)
    throw new Error(`space ${spaceId}: prior stripe_subscription_id unreadable, retry the event`)
  }
  const priorSubscriptionId = priorSpace?.stripe_subscription_id ?? null

  await spaceWriter
    .from('spaces')
    .update({
      stripe_subscription_id: isCanceled && status !== 'unpaid' ? null : sub.id,
      ...(customerId ? { stripe_customer_id: customerId } : {}),
    })
    .eq('id', spaceId)

  // BETA FOUNDER PUSH (ADR-875, tightened by ADR-880). A Space becomes a Founding Business only when
  // ALL THREE hold: money MOVED, it bought the YEAR, and it happened before memberships start. Granted
  // HERE (the reconciliation point, the same truth the plan itself is written from) rather than on the
  // checkout success page a browser may never load.
  //
  // WHAT CHANGED: the old test was `settledPlan !== 'free'`, i.e. "a subscription exists". A 14-day
  // trial, a past_due card, an `incomplete` sub, and a 100%-off promo code all passed it and minted a
  // permanent, publicly visible founder with a lifetime locked rate. foundingPaymentSignal is the money
  // test (pure, unit-tested); the cutoff still reads `sub.created`, fixed at purchase, so every renewal
  // event re-decides identically and the grant stays idempotent. Never throws.
  //
  // The LOCKED RATE comes from the item whose price is the settled BASE plan (never items.data[0]: a
  // loadout carries the AI add-on and seat lines too, in no guaranteed order) and is normalized to a
  // MONTHLY figure, which is what the column documents even for a yearly purchase.
  const payment = foundingPaymentSignal(sub)
  if (settledPlan !== 'free' && payment.earnsFounding) {
    await grantBetaFounding({
      kind: 'business',
      spaceId,
      atMs: sub.created * 1000,
      lockedRateCents: payment.monthlyRateCents,
    })
  }

  // THE OTHER HALF OF THE LIFECYCLE (ADR-880). "The rate holds as long as the subscription is
  // maintained" only means something if stopping ends it. A subscription reconciling to canceled (or
  // Stripe-terminal `unpaid`) lapses the Space's founding PAID TERMS. The Founding Business badge stays
  // (LIVE-2740): only a full refund or a lost chargeback removes it (lib/billing/founding-revoke.ts).
  //
  // GUARDED on the Space actually being ON this subscription: a founding row recorded by hand for a
  // cash-paying Space has NO Stripe subscription behind it, and must never be lapsed by an unrelated
  // subscription event. `priorSubscriptionId === sub.id` is that evidence.
  const lapses = status === 'canceled' || status === 'incomplete_expired' || status === 'unpaid'
  if (lapses && priorSubscriptionId === sub.id) {
    await lapseFoundingStatus({ spaceId })
  }

  // TELL THE OPERATOR THEY ARE PAYING NOW (LIVE-344). Only on the free -> paid transition read at the
  // top of this function, so a renewal, a card recovery and a redelivered event all send nothing.
  // Best-effort: this runs from the Stripe webhook and a failed message must never 500 a settled
  // subscription into a redelivery loop. ./subscription-receipt.ts logs every miss.
  if (priorPlan === 'free' && settledPlan !== 'free') {
    await sendSpacePlanReceipt({ spaceId, plan: settledPlan, sub }).catch(() => {})
  }

  // Tell the owner their plan ended for non-payment, on the paid -> free step only: Stripe reports `unpaid`
  // again with every later invoice, and those send nothing (LIVE-4673).
  if (status === 'unpaid' && priorPlan && priorPlan !== 'free') {
    const { notifyPlanPaymentFailed } = await import('./plan-payment-failed')
    await notifyPlanPaymentFailed(sub, createAdminClient())
  }
}

/** The plan a Space is on right now, or null when it cannot be read. Its own request rather than a
 *  column on a wider select, for the reason space-plan-checkout.ts records: a column that is not
 *  deployed yet fails the WHOLE PostgREST request, and this must never take a reconcile down. */
async function priorSpacePlan(spaceId: string): Promise<SpacePlan | null> {
  try {
    const { data, error } = await createAdminClient()
      .from('spaces')
      .select('plan')
      .eq('id', spaceId)
      .maybeSingle()
    if (error) {
      console.error('[space-subscriptions] prior plan unreadable; no plan receipt will be sent', {
        spaceId,
        error: error.message,
      })
      return null
    }
    return asSpacePlan((data as { plan?: string | null } | null)?.plan)
  } catch (err) {
    console.error('[space-subscriptions] prior plan read threw; no plan receipt will be sent', { spaceId, err })
    return null
  }
}

/** A guest membership's subscription event (LIVE-3880): upsert its space_guest_memberships row by subscription id and
 *  return the profile that claimed it, or null while it is still unclaimed (nothing more to do). Throws on a failed
 *  write so the webhook releases its claim and Stripe retries, like the member path.
 *  authz-delegated: a Stripe-signed event drives this; the row is bound to the space, tier and address stamped in the
 *  subscription metadata at the gated guest checkout. */
async function reconcileGuestMembership(sub: Stripe.Subscription, spaceId: string, tierId: string | null, guestEmail: string): Promise<string | null> {
  const payment = paymentStatusForSubscription(sub.status)
  const status: 'active' | 'cancelled' = payment === 'canceled' ? 'cancelled' : 'active'
  const subInterval = sub.items?.data?.[0]?.price?.recurring?.interval
  const billingInterval: 'month' | 'year' = subInterval === 'year' || (!subInterval && sub.metadata?.billing_interval === 'year') ? 'year' : 'month'
  const db = createAdminClient() as unknown as {
    from: (t: string) => {
      select: (c: string) => { eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: { id: string; claimed_profile_id: string | null } | null; error: WriteError }> } }
      update: (v: Record<string, unknown>) => {
        eq: (c: string, v: string) => {
          is: (c: string, v: null) => { select: (c: string) => Promise<{ data: { id: string }[] | null; error: WriteError }> }
        }
      }
      insert: (rows: Record<string, unknown>[]) => Promise<{ error: WriteError }>
    }
  }
  const { data: row, error: readError } = await db.from('space_guest_memberships').select('id, claimed_profile_id').eq('stripe_subscription_id', sub.id).maybeSingle()
  if (readError) throw new Error(`space_guest_membership read failed: ${writeErrorMessage(readError)}`)
  if (row) {
    // Once claimed, the membership row is the record and the member path below keeps it current.
    if (row.claimed_profile_id) return row.claimed_profile_id
    // A sign-in can transfer this subscription between the read and
    // the update. Never acknowledge a cancellation on the old guest row
    // if the membership is now authoritative. Retry against its new owner.
    const { data: changed, error } = await db
      .from('space_guest_memberships')
      .update({ status, payment_status: payment, billing_interval: billingInterval, ...(tierId && payment === 'active' ? { tier_id: tierId } : {}), updated_at: new Date().toISOString() })
      .eq('id', row.id)
      .is('claimed_profile_id', null)
      .select('id')
    if (error) throw new Error(`space_guest_membership update failed: ${writeErrorMessage(error)}`)
    if (!changed?.length) throw new Error('space_guest_membership changed during claim; retry')
    return null
  }
  // First sight of this subscription: record it only once the first payment is confirmed, like the member insert.
  if (payment !== 'active' || !tierId) return null
  const { error } = await db.from('space_guest_memberships').insert([
    { space_id: spaceId, tier_id: tierId, guest_email: guestEmail, stripe_subscription_id: sub.id, status: 'active', payment_status: payment, billing_interval: billingInterval },
  ])
  // The .created and .updated events race on the unique subscription id; the loser's 23505 means it is recorded.
  if (error && error.code !== '23505') throw new Error(`space_guest_membership insert failed: ${writeErrorMessage(error)}`)
  // WELCOME THE GUEST AND TELL THE SPACE (LIVE-3888), on the same rule as the member receipt below: exactly one of the
  // two racing inserts returns no error, and that one sends. The 23505 loser and every later update send nothing.
  // Best-effort: the module never throws, and the catch keeps a settled payment from ever becoming a webhook retry.
  if (!error) {
    await sendGuestSpaceMembershipReceipts({ spaceId, guestEmail, tierId, sub }).catch(() => {})
  }
  return null
}

/** Reconcile a `space_membership` subscription event: upsert the membership's subscription id +
 *  payment_status onto the member's row in this space. No-ops on missing ids. Idempotent.
 *  authz-delegated: a Stripe-signed webhook event drives this; the write is bound to the
 *  (space_id, member_id) stamped in the subscription metadata at the gated checkout. */
export async function reconcileSpaceMembershipSubscription(sub: Stripe.Subscription): Promise<void> {
  const spaceId = sub.metadata?.space_id
  const tierId = sub.metadata?.tier_id
  const guestEmail = sub.metadata?.guest_email?.trim().toLowerCase() || null
  // A GUEST JOIN from a Space website (LIVE-3880) carries the buyer's address instead of a profile. Until the buyer
  // proves that address at sign-in its record is the space_guest_memberships row; once claimed, the subscription's
  // later events (a renewal, a failed card, a cancel) land on the membership it became, through the same path below.
  let memberId = sub.metadata?.member_id
  if (!memberId && guestEmail && spaceId) {
    const claimedBy = await reconcileGuestMembership(sub, spaceId, tierId ?? null, guestEmail)
    if (!claimedBy) return
    memberId = claimedBy
  }
  if (!spaceId || !memberId) return
  const payment = paymentStatusForSubscription(sub.status)
  // status column is CHECK-constrained to active/cancelled; payment_status carries the finer Stripe state.
  const status: 'active' | 'cancelled' = payment === 'canceled' ? 'cancelled' : 'active'
  // WHAT THIS MEMBERSHIP IS PAYING (ADR-1374). The subscription's own recurring interval is the
  // settled truth for a paid membership, so it wins; the checkout's metadata is the fallback for an
  // event whose items are not expanded, and 'month' is the last resort, which is also the column
  // default. Anything Stripe reports that is not a year (week, day) records as month: the column
  // says which of the two cadences the product sells, not every interval Stripe can express.
  const subInterval = sub.items?.data?.[0]?.price?.recurring?.interval
  const billingInterval: 'month' | 'year' =
    subInterval === 'year' || (!subInterval && sub.metadata?.billing_interval === 'year')
      ? 'year'
      : 'month'

  type PendingUpdate = {
    eq: (c: string, v: string) => PendingUpdate
    is: (c: string, v: null) => PendingUpdate
    select: (c: string) => Promise<{ data: { id: string }[] | null; error: WriteError }>
  }
  const db = createAdminClient() as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => {
            eq: (c: string, v: string) => {
              limit: (n: number) => Promise<{ data: { id: string; tier_id?: string | null; stripe_subscription_id: string | null }[] | null; error: WriteError }>
            }
          }
        }
      }
      update: (v: Record<string, unknown>) => PendingUpdate
      insert: (rows: Record<string, unknown>[]) => Promise<{ error: WriteError }>
    }
  }

  // Find the member's CURRENT active membership in this Space (the partial one-active index means there is
  // at most one). Scope to status='active' + limit(1) so a cancelled-history row can never make this throw.
  // tier_id rides along so a metadata tier that DIFFERS from the row is recognized as a TIER SWITCH below.
  const currentMembership = () => db
    .from('space_memberships')
    .select('id, tier_id, stripe_subscription_id')
    .eq('space_id', spaceId)
    .eq('member_profile_id', memberId)
    .eq('status', 'active')
    .limit(1)
  const { data: activeRows, error: readError } = await currentMembership()
  if (readError || !activeRows) throw new Error(`space_membership read failed: ${writeErrorMessage(readError)}`)
  const activeId = activeRows?.[0]?.id ?? null
  const previousTierId = activeRows?.[0]?.tier_id ?? null

  if (activeId) {
    // Old subscriptions can still deliver a cancellation after a new join.
    // Never bind unpaid events to a free membership or transfer a paid one.
    const linked = activeRows[0].stripe_subscription_id
    if (linked && linked !== sub.id) {
      if (payment === 'active') await captureMembershipConflict(spaceId, memberId, linked, sub.id)
      return
    }
    if (!linked && payment !== 'active') return
    // Update the existing active membership: payment-state change, reactivation, or a cancel (status flips
    // to 'cancelled', releasing the one-active guard so a later re-subscribe can re-create it).
    const update = db
      .from('space_memberships')
      .update({
        stripe_subscription_id: sub.id,
        payment_status: payment,
        status,
        billing_interval: billingInterval,
        ...(tierId && payment === 'active' ? { tier_id: tierId } : {}),
      })
      .eq('id', activeId)
      .eq('status', 'active')
    const guarded = linked
      ? update.eq('stripe_subscription_id', linked)
      : update.is('stripe_subscription_id', null)
    const { data: changed, error } = await guarded.select('id')
    // A failed write must NOT ack the webhook 200 — throw so the route releases its event claim and Stripe
    // retries (the member-tier path's contract). A silent swallow would lose a paid member's state forever.
    if (error) throw new Error(`space_membership update failed: ${writeErrorMessage(error)}`)
    if (!changed?.length) throw new Error('space_membership changed during reconciliation; retry')
    // TIER→CIRCLE ACCESS (ADR-859), after the membership write stands. Contractually non-throwing
    // (fail-soft inside), so a circle hiccup can never make the webhook retry a settled payment.
    // A cancelled transition revokes; anything still 'active' (incl. past_due, while Stripe retries — deliberately kept a
    // member) grants, with the overwritten tier_id treated as a switch (revoke old + grant new).
    const effectiveTierId = payment === 'past_due' || payment === 'pending' ? previousTierId : tierId ?? previousTierId
    if (effectiveTierId) {
      await syncTierCircleAccess({
        spaceId,
        profileId: memberId,
        tierId: effectiveTierId,
        previousTierId:
          previousTierId && previousTierId !== effectiveTierId ? previousTierId : undefined,
        action: status === 'cancelled' ? 'revoke' : 'grant',
      })
      // A cancel must also clear a grant left under the PREVIOUS tier when the final event switched
      // tiers at the same time (rare, but a revoke keyed only to the new tier would strand it).
      if (status === 'cancelled' && previousTierId && previousTierId !== effectiveTierId) {
        await syncTierCircleAccess({
          spaceId,
          profileId: memberId,
          tierId: previousTierId,
          action: 'revoke',
        })
      }
    }
    return
  }

  // No active membership yet: this is the FIRST-PAYMENT case. createSpaceMembershipCheckout does NOT
  // pre-create a row (unlike the free joinTier path), so before this the UPDATE matched zero rows and a
  // paying member got nothing recorded. INSERT the membership now, keyed by the Stripe-signed metadata.
  // Only on a CONFIRMED-active payment: an `incomplete`/`past_due`/`canceled` first state must NOT grant an
  // active membership before payment settles (every consumer gates on status='active' and ignores
  // payment_status). A subscription that later becomes active fires an `.updated` event that re-runs this
  // and inserts then, so skipping loses nothing. Also skip if the tier is unknown.
  if (payment !== 'active' || !tierId) return

  // PAID AFTER IT HAD ENDED (LIVE-4672): this subscription went unpaid, its membership ended, and the bill has
  // now been paid. The same membership opens again, with its own start date and no second welcome. If someone
  // else changed the row first, or another open row is in the way, the insert below settles it as it always has.
  // A subscription goes unpaid at a renewal, never on the day it was bought, so a new join skips the read.
  const { data: endedRows, error: endedError } = sub.created * 1000 < Date.now() - 86_400_000
    ? await db
        .from('space_memberships')
        .select('id, tier_id, stripe_subscription_id')
        .eq('stripe_subscription_id', sub.id)
        .eq('member_profile_id', memberId)
        .eq('status', 'cancelled')
        .limit(1)
    : { data: [], error: null }
  if (endedError) throw new Error(`space_membership read failed: ${writeErrorMessage(endedError)}`)
  if (endedRows?.[0]) {
    const { data: reopened, error: reopenError } = await db
      .from('space_memberships')
      .update({ status: 'active', payment_status: payment, tier_id: tierId, billing_interval: billingInterval })
      .eq('id', endedRows[0].id)
      .eq('status', 'cancelled')
      .select('id')
    if (reopenError && reopenError.code !== '23505') {
      throw new Error(`space_membership reopen failed: ${writeErrorMessage(reopenError)}`)
    }
    if (reopened?.length) {
      await syncTierCircleAccess({ spaceId, profileId: memberId, tierId, action: 'grant' })
      return
    }
  }
  const { error } = await db.from('space_memberships').insert([
    {
      space_id: spaceId,
      member_profile_id: memberId,
      tier_id: tierId,
      status: 'active',
      payment_status: payment,
      stripe_subscription_id: sub.id,
      billing_interval: billingInterval,
    },
  ])
  // Swallow ONLY the benign unique-violation (23505): the `.created` and `.updated` events are different
  // event ids, so both run this; the partial one-active index serializes the two inserts and the loser's
  // 23505 simply means the membership already exists (success). Surface any OTHER error by throwing, so the
  // webhook retries instead of silently dropping a paid membership.
  if (error && error.code !== '23505') {
    throw new Error(`space_membership insert failed: ${writeErrorMessage(error)}`)
  }
  // Only the actual insert may grant access. A concurrent winner may
  // have a different tier. Its own handler reconciles its own benefits.
  if (error) {
    const winner = await currentMembership()
    if (winner.error || !winner.data) throw Error('Could not verify membership after concurrent insert')
    const linked = winner.data[0]?.stripe_subscription_id
    if (linked && linked !== sub.id) await captureMembershipConflict(spaceId, memberId, linked, sub.id)
    if (winner.data.length) return
    // Nobody won: the open row in the way is their own WAITLIST spot. They have paid, so it becomes the membership.
    // Without this the payment would be taken and nothing recorded.
    const { data: joined, error: joinError } = await db
      .from('space_memberships')
      .update({
        status: 'active',
        tier_id: tierId,
        payment_status: payment,
        stripe_subscription_id: sub.id,
        billing_interval: billingInterval,
        started_at: new Date().toISOString(),
      })
      .eq('space_id', spaceId)
      .eq('member_profile_id', memberId)
      .eq('status', 'waitlist')
      .select('id')
    if (joinError?.code === '23505') return
    if (joinError) throw new Error(`space_membership waitlist join failed: ${writeErrorMessage(joinError)}`)
    // The other event of this checkout got there between the two reads. The retry finds its row and settles.
    if (!joined?.length) throw new Error('space_membership changed during reconciliation; retry')
  }
  await syncTierCircleAccess({ spaceId, profileId: memberId, tierId, action: 'grant' })

  // TELL THE MEMBER AND THE SPACE (LIVE-344). THIS BRANCH ONLY: it is the first payment, the one
  // moment a recurring charge actually starts. The UPDATE branch above is a tier switch, a card
  // recovery or a cancellation, none of which is a new paying member. The 23505 arm is the OTHER
  // event of the same checkout losing the insert race, so it sends nothing either: exactly one of the
  // two inserts returns no error, and that is the one that receipts.
  await sendSpaceMembershipReceipts({ spaceId, memberProfileId: memberId, tierId, sub }).catch(() => {})
}

/** The shape of a supabase-js write error (subset). */
type WriteError = { code?: string; message?: string } | null
function writeErrorMessage(error: WriteError): string {
  return error?.message ?? String(error)
}

/** The SUBSCRIPTION LIFECYCLE RANK of a Stripe event type — the same-second ordering tiebreaker
 *  (LIVE-159, ADR-1214). PURE.
 *
 *  `event.created` is unix SECONDS, and a checkout emits `customer.subscription.created` and
 *  `.updated` for one subscription INSIDE THE SAME SECOND as a matter of course, so `created`
 *  alone cannot separate them. Nothing else in the payload can either: a Stripe event carries no
 *  sequence number, and event ids (`evt_...`) are random after the prefix — ordering by id would
 *  be ordering by a random string, which is why this does not use one.
 *
 *  What IS deterministic is the lifecycle the TYPE names: for one subscription a `.created` can
 *  never follow its `.updated`, and an `.updated` can never follow its `.deleted`. So the rank is
 *  the type's position in that lifecycle, and 0 means "no lifecycle evidence" — an unranked type
 *  never loses a same-second tie (it is admitted rather than dropped). */
const SPACE_PLAN_EVENT_RANKS: Readonly<Record<string, number>> = {
  'customer.subscription.created': 1,
  'customer.subscription.updated': 2,
  'customer.subscription.deleted': 3,
}

/** The lifecycle rank for a Stripe event type; 0 for anything unranked. PURE. */
export function spacePlanEventRank(type: string | null | undefined): number {
  return (type && SPACE_PLAN_EVENT_RANKS[type]) || 0
}

/** The identifying bits of the Stripe event driving a space_plan reconcile. `id` and `type` are
 *  optional so a caller that has only a timestamp still gets the (weaker) created-only guard. */
type SpacePlanEventRef = {
  /** `event.created`, unix seconds — the primary ordering key. */
  created: number
  /** `event.type` — the same-second tiebreaker, via spacePlanEventRank. */
  type?: string | null
  /** `event.id` — the IDENTITY of the watermark this event writes. Never an ordering key. */
  id?: string | null
}

/** EVENT-ORDERING GUARD (meta-scan 2026-07-25, mirrors the member path's
 *  apply_membership_event_atomic): claim the event against the space's watermark
 *  (spaces.last_plan_event_at / _rank / _id) in ONE conditional UPDATE. Returns `stale` for an
 *  event the watermark says is older (an out-of-order delivery), which the caller must skip —
 *  otherwise the set-to-target reconcile would revert plan/add-ons/seats to stale values.
 *  FAIL-OPEN on any RPC error (e.g. the migration not applied yet): proceeding is exactly the
 *  unguarded behavior that predates the guard.
 *
 *  2026-09-05 correction (scan2 L6-02): the claim also carries the watermark it replaced
 *  (`previous`), read just before the RPC, so the router can roll the stamp back
 *  (releaseSpacePlanEvent) when the reconcile fails and Stripe's retry then claims cleanly.
 *
 *  2026-09-07 (LIVE-159, ADR-1214): the claim now sends the event's LIFECYCLE RANK and id too.
 *  `created` is a SECOND, so a `.created`/`.updated` pair from one checkout shares it and the
 *  strictly-newer test dropped whichever arrived second — usually the `.updated` carrying the
 *  settled state, leaving a paid Space on its pre-payment snapshot forever. The rank orders the
 *  same second without loosening anything: `.created` then `.updated` both apply, `.updated`
 *  then `.created` still skips the `.created`. Two events of the SAME type in one second remain
 *  genuinely unorderable and are admitted in arrival order (see the migration header). */
type SpacePlanWatermark = { at: string | null; rank: number | null; eventId: string | null }

type SpacePlanClaim =
  | { kind: 'claimed'; eventIso: string; eventId: string | null; previous: SpacePlanWatermark }
  | { kind: 'stale' }
  | { kind: 'unguarded' } // RPC unavailable / errored: fail-open, nothing was stamped, nothing to roll back

type WatermarkUpdate = PromiseLike<{ error: unknown }> & { eq: (col: string, v: string) => WatermarkUpdate }

type SpacesWatermarkClient = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>
  from: (table: 'spaces') => {
    select: (cols: string) => {
      eq: (
        col: string,
        v: string,
      ) => {
        maybeSingle: () => Promise<{
          data: {
            last_plan_event_at: string | null
            last_plan_event_rank?: number | null
            last_plan_event_id?: string | null
          } | null
        }>
      }
    }
    update: (v: Record<string, unknown>) => WatermarkUpdate
  }
}

async function claimSpacePlanEvent(spaceId: string, event: SpacePlanEventRef): Promise<SpacePlanClaim> {
  const eventIso = new Date(event.created * 1000).toISOString()
  const eventRank = spacePlanEventRank(event.type)
  const eventId = event.id ?? null
  try {
    const db = createAdminClient() as unknown as SpacesWatermarkClient
    // The watermark this claim will replace. Read BEFORE the RPC (the RPC returns only a boolean), so a
    // failed reconcile can restore it. A read hiccup leaves it unknown (all null): the rollback then clears
    // the watermark rather than leaving it advanced — a cleared mark re-admits a late OLDER event once
    // (rare, and only after a reconcile already failed), an advanced mark drops Stripe's retry forever.
    let previous: SpacePlanWatermark = { at: null, rank: null, eventId: null }
    try {
      const { data } = await db
        .from('spaces')
        .select('last_plan_event_at, last_plan_event_rank, last_plan_event_id')
        .eq('id', spaceId)
        .maybeSingle()
      previous = {
        at: data?.last_plan_event_at ? new Date(data.last_plan_event_at).toISOString() : null,
        rank: data?.last_plan_event_rank ?? null,
        eventId: data?.last_plan_event_id ?? null,
      }
    } catch (err) {
      console.warn('[space-subscriptions] last_plan_event_at read failed before claim (rollback would clear it):', err)
    }
    const { data, error } = await db.rpc('claim_space_plan_event', {
      _space_id: spaceId,
      _event_created: eventIso,
      _event_rank: eventRank,
      _event_id: eventId,
    })
    if (error) return { kind: 'unguarded' } // fail-open: guard unavailable -> today's behavior
    return data === true ? { kind: 'claimed', eventIso, eventId, previous } : { kind: 'stale' }
  } catch {
    return { kind: 'unguarded' }
  }
}

/** Roll a claimed watermark back after the reconcile it guarded threw (scan2 L6-02, 2026-09-05), so
 *  Stripe's retry of the SAME event claims again instead of reading as stale.
 *  CONDITIONAL on the mark still being OURS: `last_plan_event_at = eventIso` AND — since LIVE-159 let
 *  a same-SECOND sibling legitimately claim on top of us — `last_plan_event_id = eventId`. If anything
 *  else claimed in between, its mark stands and this is a no-op: that event's reconcile owns the state
 *  now, and the retry of this one is then genuinely stale. Best-effort; a failure here is logged loudly
 *  because it recreates the dropped-retry defect for this one event. */
async function releaseSpacePlanEvent(
  spaceId: string,
  eventIso: string,
  eventId: string | null,
  previous: SpacePlanWatermark,
): Promise<void> {
  try {
    const db = createAdminClient() as unknown as SpacesWatermarkClient
    let pending = db
      .from('spaces')
      .update({
        last_plan_event_at: previous.at,
        last_plan_event_rank: previous.rank,
        last_plan_event_id: previous.eventId,
      })
      .eq('id', spaceId)
      .eq('last_plan_event_at', eventIso)
    // Only when we know our own id. Without one (a caller that passed no event id) the timestamp alone
    // is the same test this had before LIVE-159.
    if (eventId) pending = pending.eq('last_plan_event_id', eventId)
    const { error } = await pending
    if (error) throw error
  } catch (err) {
    console.error(
      `[space-subscriptions] could not roll back last_plan_event_at for space ${spaceId} (event ${eventIso}); Stripe's retry of this event will be skipped as stale:`,
      err,
    )
  }
}

/** Route a subscription event to the right reconciler by its kind. Returns true if handled (so the
 *  caller knows the member Crew path should be skipped). No-ops for an unknown kind.
 *  `event` (the Stripe event's `created` + `type` + `id`) drives the space_plan ordering guard: a
 *  stale event is claimed-and-skipped but still reported handled (it IS a space event; the member
 *  path must not run). space_membership events are per-member and deliberately not gated on the
 *  per-space watermark. */
export async function routeSpaceSubscription(sub: Stripe.Subscription, event?: SpacePlanEventRef): Promise<boolean> {
  const kind = subscriptionKind(sub.metadata)
  if (kind === 'space_plan') {
    const spaceId = sub.metadata?.space_id
    const claim: SpacePlanClaim =
      spaceId && event && typeof event.created === 'number'
        ? await claimSpacePlanEvent(spaceId, event)
        : { kind: 'unguarded' }
    if (claim.kind === 'stale') {
      return true // stale event: skip the reconcile, keep the newer applied state
    }
    try {
      await reconcileSpacePlanSubscription(sub)
      // THE PURCHASED-ALLOWANCE LEDGER (Path B pricing answers 1, 4 and 7), after the plan stands and
      // inside the same guards: a stale event never reaches it, and a throw rolls the watermark back
      // below so Stripe's retry re-runs both writes. It records what a plan mix on this subscription
      // grants, supersedes it on a change, and closes it when the subscription ends. A subscription
      // with no mix selection has nothing to grant and can never fail here (./space-plan-allocations.ts).
      await reconcileSpacePlanAllocation(sub, paymentStatusForSubscription(sub.status), event)
    } catch (err) {
      // scan2 L6-02 (2026-09-05): the claim advanced the watermark BEFORE the reconcile; without this
      // rollback the 500 → Stripe retry (same `created`) would be claimed-as-stale and acked, dropping
      // the plan change for good. Restore the mark, then rethrow so the webhook still 500s and retries.
      if (claim.kind === 'claimed' && spaceId) {
        await releaseSpacePlanEvent(spaceId, claim.eventIso, claim.eventId, claim.previous)
      }
      throw err
    }
    // After the state stands, so a late failure that lost to a recovery (stale, above) writes to nobody.
    if (sub.status === 'past_due') {
      const { notifyPlanPaymentFailed } = await import('./plan-payment-failed')
      await notifyPlanPaymentFailed(sub, createAdminClient())
    }
    return true
  }
  if (kind === 'space_membership') {
    // Stripe can deliver a stale active event after cancellation or a stale
    // failed renewal after recovery. Resolve the same subscription only.
    // A failed lookup must reach webhook retry without writing any benefits.
    let latest = sub
    if (event && event.type !== 'customer.subscription.deleted') {
      const { stripe } = await import('./stripe')
      if (!stripe) throw new Error('Billing unavailable during membership reconciliation')
      latest = await stripe.subscriptions.retrieve(sub.id)
      if (
        latest.id !== sub.id ||
        subscriptionKind(latest.metadata) !== kind ||
        latest.metadata.space_id !== sub.metadata.space_id ||
        latest.metadata.member_id !== sub.metadata.member_id ||
        latest.metadata.guest_email?.trim().toLowerCase() !== sub.metadata.guest_email?.trim().toLowerCase()
      ) throw new Error('Subscription identity changed during membership reconciliation')
    }
    await reconcileSpaceMembershipSubscription(latest)
    return true
  }
  return false
}
