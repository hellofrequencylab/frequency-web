// THE Stripe webhook (consolidated — ADR-506). Verifies the signature with the Stripe SDK,
// claims the event id for idempotency, then routes EVERY Stripe event this platform cares
// about through one endpoint. One URL, up to TWO signing secrets (LIVE-215, 2026-09-14): a
// Stripe destination scoped "Events from: Your account" and one scoped "Events from: Connected
// accounts" each carry their own `whsec_`, and a signature that matches either is accepted.
//  - account.updated (Connect) — mirror a connected host's capability flags onto the
//    owning profile as they progress through onboarding. This event fires on the CONNECTED
//    account, so only the Connect-scoped destination delivers it; the platform-scoped one
//    never will, which is why the second secret exists.
//  - checkout.session.completed — a single checkout can be a member Crew subscription, a
//    Space plan/membership, a tip, a ticket, a PWYW Supporter contribution, or a store
//    order. The member/space branch runs first; the payout-channel recorders run after
//    (each no-ops on a session that isn't its kind, so running all of them for every
//    checkout is safe).
//  - customer.subscription.created / updated / deleted — reconcile the member's
//    membership_tier (Space subscriptions route to their own reconcilers first).
//  - invoice.paid — record membership dues on the Foundation ledger.
//  - charge.refunded — flip a refunded ticket / commerce order and free capacity.
//    (2026-09-05, L2-07: also a refunded TIP and a refunded SUPPORTER CONTRIBUTION — both had
//    no refund path at all, so a dashboard refund left the row `succeeded` and the ledger
//    revenue standing.)
//  - checkout.session.async_payment_succeeded (2026-09-05, L2-06) — a DELAYED-notification
//    payment (ACH debit, Cash App Pay, bank redirects) arrives at `completed` with
//    payment_status 'unpaid' (every recorder no-ops) and is only PAID when this event fires.
//    It routes through the same recorders as `completed`, each idempotent on the session id.
//  - transfer.created / transfer.reversed (LIVE-622, ADR-1614) — the transfers that pay each
//    seller of a split order. `created` adopts a transfer the ledger made but never recorded;
//    `reversed` records the reversed cents on the ledger row, so a reversal made from the Stripe
//    dashboard is not invisible. Both fire on the PLATFORM account, so the platform-scoped
//    destination must subscribe to them.
//  - charge.dispute.closed (LIVE-623, ADR-1615) — a LOST dispute on a commerce charge is recorded
//    as a refund of the disputed amount, and a split order's sellers give back their pro rata part
//    of it by transfer reversal, the way a refund does. A single seller gives back their share from the
//    charge's own transfer (LIVE-4671, ADR-2038). Platform account; subscribe to it there.
//    (A charge.refunded of a split order also reverses its sellers' transfers, inside the commerce
//    refund recorder.)
//  - charge.dispute.created (LIVE-2552) — a bank opened a chargeback on any sale (ticket, donation,
//    order). Staff get a bell that opens the payment in the staff finder; the seller gets a bell
//    and an email. A ticket or gift is held until the bank decides (lib/billing/sale-disputes.ts).
//    Platform account; subscribe to it there, and to charge.dispute.updated, which is how an inquiry
//    that becomes a chargeback is heard before it closes.
//  - LIVE-3159: the LIVE-2667 partner split is OFF (owner 2026-12-08). Nothing new is tagged; a refund or
//    dispute on a payment tagged while it ran still moves its payout back (lib/billing/partner-split.ts).
// Unhandled events are acked 200 so Stripe stops retrying.
//
// Configure the Stripe destinations to point at this ONE URL
// (https://frequencylocal.com/api/webhooks/stripe): STRIPE_WEBHOOK_SECRET is the "whsec_…" of
// the platform-scoped destination and STRIPE_CONNECT_WEBHOOK_SECRET (optional) is the
// "whsec_…" of the Connect-scoped one. The route reads the RAW body (req.text()) because
// signature verification runs over the exact bytes Stripe signed, then tries each configured
// secret in order (lib/billing/stripe.ts STRIPE_WEBHOOK_SECRETS).
//
// Pricing P2 (ADR-363): subscription/checkout events carrying metadata.kind = 'space_plan' /
// 'space_membership' route to the Space reconcilers (lib/billing/space-subscriptions.ts) FIRST;
// the member Crew path only runs for non-Space subscriptions.
//
// ADR-370: metadata.kind = 'household_bundle' routes to the bundle seating branch
// (lib/billing/bundle-seats.ts) on the same principle — that payer bought SEATS, not a personal
// membership, so the member tier path must not claim the event.

import { boundRpc } from '@/lib/supabase/bound-rpc'
import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { stripe, STRIPE_WEBHOOK_SECRETS, tierForPrice } from '@/lib/billing/stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { boundRpc } from '@/lib/supabase/bound-rpc'
import { routeSpaceSubscription } from '@/lib/billing/space-subscriptions'
import { notifyTrialEnding } from '@/lib/billing/trial-ending-notify'
import { reconcileBundleSubscription } from '@/lib/billing/bundle-seats'
import { grantBetaFounding } from '@/lib/billing/beta-founding'
import { foundingPaymentSignal } from '@/lib/billing/founding-payment'
import { recordCollectiveCourseSeatFromInvoice, recordCollectiveCourseSeatFromSession, recordFoundingYearFromSession } from '@/lib/billing/founding-year-record'
import { activateFoundingMonthFromInvoice, recordFoundingMonthFromSession, releaseFoundingMonthOnCancel } from '@/lib/billing/founding-month-record'
import { dealWonOnPayment } from '@/lib/crm/deal-won'
import { lapseFoundingStatus } from '@/lib/founding/status'
import { revokeFoundingOnRefund, revokeFoundingOnChargeback } from '@/lib/billing/founding-revoke'
import { persistAccount } from '@/lib/billing/connect'
import { recordTipFromSession, abandonTipFromSession, recordTipRefundFromCharge } from '@/lib/billing/tips'
import {
  recordTicketFromSession,
  abandonTicketFromSession,
  recordTicketRefundFromCharge,
} from '@/lib/billing/tickets'
import { huntsAfterOrderDispute, huntsAfterOrderRefund, huntsAfterOrderSession } from '@/lib/hunts/order-hooks'
import { notifyChargeDisputeOpened } from '@/lib/billing/dispute-notify'
import { notifyChargeDisputeClosed } from '@/lib/billing/dispute-closed-notify'
import { recordSaleDispute } from '@/lib/billing/sale-disputes'
import { huntsAfterChargeRefund, huntsAfterDisputeClosed, huntsAfterTicketSession } from '@/lib/hunts/commerce-webhook'
import { huntsAfterDonationRefund, huntsAfterDonationSession } from '@/lib/hunts/donation-sync'
import { huntsAfterInvoicePaid } from '@/lib/hunts/sponsor-settlement'
import { recordMembershipDuesFromInvoice } from '@/lib/billing/checkout'
import { recordCrewGiftFromSession } from '@/lib/billing/crew-gift-checkout'
import { endMembershipFindersFee } from '@/lib/billing/membership-finders-fee'
import {
  recordSpaceDonationFromSession,
  abandonSpaceDonationFromSession,
  recordSpaceDonationRefundFromCharge,
} from '@/lib/billing/space-donation-checkout'
import {
  recordCommerceOrderFromSession,
  recordCommerceRefundFromCharge,
  recordCommerceDisputeClosed,
  abandonCommerceOrderFromSession,
} from '@/lib/commerce/checkout'
import { recordTransferCreated, recordTransferReversed } from '@/lib/commerce/transfers'
import { partnerSplitAfterChargeChange } from '@/lib/billing/partner-split'
import { recordDomainPurchaseFromSession, abandonDomainPurchaseFromSession } from '@/lib/sites/domain-purchase'
import { recordThemeExclusiveFromSession, abandonThemeExclusiveFromSession } from '@/lib/theme/exclusive-sale'
import { track } from '@/lib/analytics/track'
import { purchaseConversionFromSession, trialStartFromSession } from '@/lib/analytics/purchase'
import { syncCrewSpaceEntitlements } from '@/lib/pricing/crew-space-sync'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** The event the raw body carries, verified against the first configured signing secret whose
 *  HMAC matches, or null when none does. Each Stripe destination signs with its own `whsec_`, so
 *  a platform-scoped and a Connect-scoped destination pointed at this one URL need one try each
 *  (LIVE-215). A miss on every secret is the same 400 a single wrong secret always was. */
function verifiedEvent(client: Stripe, body: string, sig: string, secrets: readonly string[]): Stripe.Event | null {
  for (const secret of secrets) {
    try {
      return client.webhooks.constructEvent(body, sig, secret)
    } catch {
      // Signed by a different destination (or not by Stripe at all): try the next secret.
    }
  }
  return null
}

export async function POST(req: Request) {
  // Billing not configured (no key, or no webhook secret at all): 503 so Stripe retries
  // once it's wired, rather than a silent success that drops the event.
  if (!stripe || STRIPE_WEBHOOK_SECRETS.length === 0) {
    return NextResponse.json({ error: 'billing not configured' }, { status: 503 })
  }
  const sig = req.headers.get('stripe-signature')
  if (!sig) return NextResponse.json({ error: 'missing signature' }, { status: 400 })

  const body = await req.text()
  const event = verifiedEvent(stripe, body, sig, STRIPE_WEBHOOK_SECRETS)
  if (!event) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 400 })
  }

  const admin = createAdminClient()

  // Idempotency (P8): claim the event id before handling. A unique-violation means this
  // event was already processed (a Stripe retry or in-tolerance replay) — ack without
  // re-running. Any other claim error is transient → fall through and process anyway
  // (re-processing is safe; every handler below is idempotent).
  //
  // 🔴 CORRECTION 2026-09-05 (L2-10): the paragraph above is retired. "Fall through and process
  // anyway" processed the event WITHOUT a claim, so the Stripe retry of that same event (a
  // retry is exactly what a transient DB error produces, because the handler's own writes
  // tend to fail on the same outage) was processed a second time — and while every recorder is
  // idempotent on its own row, a second membership-tier write, a second Connect sync and a
  // second best-effort ledger append are not free. The dedupe degraded silently: nothing
  // logged, nothing counted. Now any claim error that is NOT the duplicate signal is logged at
  // error level and returns 500 so Stripe redelivers once the claim can be written. Nothing to
  // release: no row was inserted.
  const claim = await admin
    .from('stripe_webhook_events')
    .insert({ event_id: event.id, type: event.type })
  if (claim.error) {
    if (claim.error.code === '23505') {
      return NextResponse.json({ received: true, duplicate: true })
    }
    console.error(
      `[stripe-webhook] idempotency claim failed (type=${event.type}, id=${event.id}, code=${claim.error.code ?? 'n/a'}):`,
      claim.error,
    )
    return NextResponse.json({ received: false, error: 'claim failed' }, { status: 500 })
  }

  // membership_tier is the SOLE paid source of truth (ADR-207/225). A paid transition
  // writes ONLY the tier — it never touches community_role. apply_membership_event_atomic
  // (migration 20261003000000) IGNORES an event OLDER than the last one applied to this
  // profile, so out-of-order Stripe delivery can't re-grant a canceled tier. It is not yet
  // in the generated Database types, so it is called through a localized method cast (repo
  // convention for not-yet-typed RPCs — see lib/gems.ts award_gems_atomic; ADR-246).
  const applyMembershipEvent = boundRpc<(
    name: 'apply_membership_event_atomic',
    args: {
      _profile: string
      _event_at: string
      _tier: string
      _payment_status: string | null
      _is_supporter: boolean | null
      _customer_id: string | null
    },
  ) => Promise<{ data: { applied?: boolean; reason?: string } | null; error: { message: string } | null }>>(admin)

  // Supporter was retired as a TIER (ADR-458, rung removed from EntitlementTier 2026-08-24) and
  // maps to crew + the is_supporter PWYW badge. `tier` is a STRING here on purpose: it comes from
  // Stripe metadata, which the union cannot constrain, so the boundary keeps the fold the profile
  // column no longer needs.
  // A failed write must NOT ack 200 (a paying member would be stranded on the wrong tier with
  // the event claimed as processed), so throw and let the outer catch release the claim + 500.
  const setTier = async (
    profileId: string,
    tier: string,
    customerId: string | null | undefined,
    paymentStatus: 'active' | 'past_due' | 'canceled',
    eventAt: number,
  ) => {
    const isSupporter = tier === 'supporter'
    const { error } = await applyMembershipEvent('apply_membership_event_atomic', {
      _profile: profileId,
      _event_at: new Date(eventAt * 1000).toISOString(),
      _tier: isSupporter ? 'crew' : tier,
      _payment_status: paymentStatus,
      _is_supporter: isSupporter ? true : null,
      _customer_id: customerId ?? null,
    })
    // A stale event returns { applied:false } WITHOUT an error (correct state preserved) and
    // is acked normally; only a real DB error throws.
    if (error) throw new Error(`setTier(${profileId}) failed: ${error.message}`)
    // Crew Space tools follow the owner's billed Crew (LIVE-2901): granted on active / past_due,
    // cleared on cancel. It re-reads the profile, so a stale event changes nothing. A no-op while
    // CREW_SPACE_TOOLS is off, and it never throws, so the tier write above always acks.
    await syncCrewSpaceEntitlements(profileId)
  }

  // The payout-channel recorders, in the order they have always run. ONE list, consumed by both
  // `checkout.session.completed` and `checkout.session.async_payment_succeeded` (L2-06), so a
  // recorder added to one cannot be forgotten by the other.
  const recordPaidCheckout = async (s: Stripe.Checkout.Session) => {
    await recordTipFromSession(s)
    await recordTicketFromSession(s)
    // FH-037S: best effort and dark until HUNTS_COMMERCE_ENABLED; it never throws into settlement.
    await huntsAfterTicketSession(s.id)
    await recordCommerceOrderFromSession(s)
    await huntsAfterOrderSession(s.id)
    // LIVE-235: a gift to a Space fund settles here like every other one-off channel. It no-ops on a
    // session that is not a donation, so adding it to THIS list (the one both `completed` and
    // `async_payment_succeeded` consume) is what stops a delayed-payment donation from being the
    // recorder someone forgets.
    await recordSpaceDonationFromSession(s)
    // FH-046S: mirror a Trail gift. Dark until HUNTS_COMMERCE_ENABLED; it never throws into settlement.
    await huntsAfterDonationSession(s)
    // LIVE-781: a Space buying a domain. Only after the payment is confirmed does it buy at Vercel, and
    // it claims its `pending` row once, so a redelivery or the on-page settle cannot buy twice.
    await recordDomainPurchaseFromSession(s)
    // LIVE-4202: an "Own This Theme!" buyout turns its hold into the sale once, and the theme leaves the library.
    await recordThemeExclusiveFromSession(s)
    // LIVE-3814: a one-time Crew gift is booked once on the Foundation ledger. It grants no tier.
    await recordCrewGiftFromSession(s)
    // LIVE-2541: a paid Founding Year marks the Space's Founder row. It no-ops on any other session.
    await recordFoundingYearFromSession(s)
    // Owner card 2026-12-16: a paid Collective checkout includes The Business of Community too.
    await recordCollectiveCourseSeatFromSession(s)
    // LIVE-2952: a monthly Founding Business holds a Founder seat from its completed checkout.
    await recordFoundingMonthFromSession(s)
    // SCAN-1387: a paid Frequency sale (Crew, a Space plan, a Founding Year) wins the payer's open
    // deal on the Frequency pipeline. It no-ops on a Space's own sales, on an unpaid session and on a
    // redelivery, and it never throws into settlement.
    await dealWonOnPayment(s)
    // LIVE-348: the conversion. Recorded here, not on the buy click, because checkout
    // settles on Stripe (or an Elements form that never navigates). Idempotent per
    // session id so completed + async_payment_succeeded cannot double-count.
    const conversion = purchaseConversionFromSession(s)
    if (conversion) {
      await track(conversion.event, conversion.props, conversion.actorProfileId, {
        idempotencyKey: conversion.idempotencyKey,
      })
      if (conversion.shopEvent) {
        await track(conversion.shopEvent, conversion.props, conversion.actorProfileId, {
          idempotencyKey: `${conversion.shopEvent}:${s.id}`,
        })
      }
    }
    // SCAN-1366: a Space plan trial completes with nothing paid, so it is counted as its own event.
    const trial = trialStartFromSession(s)
    if (trial) await track(trial.event, trial.props, trial.actorProfileId, { idempotencyKey: trial.idempotencyKey }).catch(() => false)
  }

  // A transient handler failure must NOT leave the claim row behind (the next Stripe retry
  // would short-circuit on the duplicate check and the event would never process). On failure
  // we RELEASE the claim and return a non-2xx so Stripe redelivers; every write is idempotent.
  try {
    switch (event.type) {
      case 'account.updated':
        await persistAccount(event.data.object as Stripe.Account)
        break

      case 'checkout.session.completed': {
        const s = event.data.object as Stripe.Checkout.Session
        // Member / Space membership entitlement (formerly /api/stripe/webhook).
        //
        // 🔴 THE `kind === 'founders'` BRANCH IS GONE (owner directive, 2026-07-30). It granted a
        // lifetime founding membership from a ONE-TIME Founders Round payment and wrote
        // profiles.locked_price_id, a grandfathered member price. Nothing in the product opened such a
        // session (there is no route that creates one) and nothing reads locked_price_id any more, since
        // Crew is pay-what-you-want and the member sets their own amount. A branch that mints a lifetime
        // entitlement is not something to leave standing "just in case" behind a metadata string an
        // operator could set by hand in the Stripe dashboard. A stray legacy session now falls through
        // to the guard below and is ignored.
        // 🔴 ALLOWLIST, NOT A DENYLIST. This guard used to name the kinds that must NOT grant a
        // membership — space plan/membership, bundle, founders — and grant to everything else. That
        // is backwards, and it shipped a hole: a ONE-TIME Shop/Market checkout carries
        // kind:'commerce_order' and client_reference_id:<buyer>, matched none of the three
        // exclusions, and fell through to setTier(buyer,'crew','active'). Buying an $8 item granted
        // the paid tier permanently, with no subscription that could ever cancel it — and since
        // membership_tier picks the payout take-rate rung, one purchase moved a seller's rung. The
        // same was true of the $4.99 Supporter contribution (mode:'payment', its own kind).
        //
        // The correct condition is the one lib/billing/checkout.ts:122 already applied on the
        // read side, whose comment claimed to "mirror the webhook's routing" — it did not, because
        // the webhook never had it. There is exactly ONE creator of a member entitlement:
        // createCheckoutSession (lib/billing/checkout.ts:81), mode:'subscription' with NO `kind` in
        // its metadata (profile_id/tier/billing_period/pwyw_amount_cents only). Every other one of
        // the eight session creators is either mode:'payment' or carries a `kind`. So state the
        // requirement positively and a new checkout kind is excluded by DEFAULT instead of needing
        // to be remembered here.
        if (s.mode === 'subscription' && !s.metadata?.kind) {
          // A Space plan/membership checkout's entitlement write is done by the
          // subscription.created/updated event, and a HOUSEHOLD / CIRCLE BUNDLE buys SEATS, not a
          // personal membership — both carry a `kind`, so both are excluded by the condition above.
          // Falling through on a bundle would flip the payer's own membership_tier and stamp
          // last_stripe_event_at off a bundle payment, seat nobody, and leave the real seating
          // (lib/billing/bundle-seats.ts) looking stale.
          const profileId = s.metadata?.profile_id ?? s.client_reference_id ?? null
          const tier = s.metadata?.tier === 'supporter' ? 'supporter' : 'crew'
          const customerId = typeof s.customer === 'string' ? s.customer : s.customer?.id
          // A completed checkout is a successful payment → the membership is active.
          if (profileId) await setTier(profileId, tier, customerId, 'active', event.created)
        }
        // Payout-channel recorders (formerly /api/webhooks/stripe). Each no-ops on a
        // session that isn't its kind, so they are safe to run for every checkout.
        // (2026-09-05, L2-06: each ALSO no-ops on payment_status !== 'paid', so a delayed-method
        // session that completes 'unpaid' records nothing here and records ONCE when
        // async_payment_succeeded below delivers the same session as 'paid'.)
        await recordPaidCheckout(s)
        break
      }

      case 'checkout.session.async_payment_succeeded': {
        // L2-06 (2026-09-05). The failure half of a delayed-notification payment was handled
        // (async_payment_failed → abandon the order); the SUCCESS half was not, so a buyer paying
        // by ACH debit / Cash App Pay / a bank redirect was charged and their order / ticket /
        // tip / contribution stayed `pending` forever. Stripe delivers the SAME Checkout Session
        // here, now with payment_status 'paid', so the same recorders run; each flips only its
        // own `pending` row keyed on the session id, so `completed` (unpaid) + this event record
        // exactly once and a redelivery is a no-op. The member-tier branch is deliberately NOT
        // repeated: a subscription-mode session's entitlement is reconciled by the
        // customer.subscription.* events as the invoice settles.
        const s = event.data.object as Stripe.Checkout.Session
        await recordPaidCheckout(s)
        break
      }

      case 'checkout.session.expired':
      case 'checkout.session.async_payment_failed': {
        // A service booking HOLDs its slot (a 'pending' booking) before payment; an abandoned/failed
        // checkout must release it or the slot is blocked forever (Phase 4, ADR-596). No-ops for a
        // non-commerce session.
        const s = event.data.object as Stripe.Checkout.Session
        await abandonCommerceOrderFromSession(s)
        // A donation holds no slot, but a `pending` row that can never settle would sit in the fund
        // view forever and read as money that is coming. Release it (idempotent, pending only).
        await abandonSpaceDonationFromSession(s)
        await huntsAfterDonationSession(s)
        // LIVE-364: tickets and tips wrote a `pending` row per ATTEMPT and had NO arm here, so every
        // abandoned checkout left one behind forever. Production held 11 such tickets against 9
        // expired sessions and zero completed payments. Each no-ops on a session that is not its
        // kind, so both belong on this list rather than behind a branch -- the same reason the
        // settle side keeps ONE recorder list that both `completed` and `async_payment_succeeded`
        // consume.
        await abandonTicketFromSession(s)
        await abandonTipFromSession(s)
        await abandonDomainPurchaseFromSession(s)
        await abandonThemeExclusiveFromSession(s)
        break
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription
        // Pricing P2 (ADR-363): route Space subscriptions to their reconcilers first; if it
        // was a Space sub, the member tier path is skipped. The whole event drives the space_plan
        // ordering guard (a stale out-of-order event is skipped, mirroring the member path): its
        // `created` orders across seconds, and its `type` breaks a same-second tie by lifecycle
        // rank, which a `.created`/`.updated` pair from one checkout always needs (LIVE-159).
        if (await routeSpaceSubscription(sub, event)) break
        // Household / Circle bundle (ADR-370): ONE subscription that seats several members. Routed
        // ahead of the member path for the same reason as a Space sub — the payer is buying seats,
        // not a personal membership. Seating is one atomic RPC and throws on failure, so a partial
        // seat is impossible and Stripe redelivers.
        if ((await reconcileBundleSubscription(sub, event.created)).handled) {
          // The bundle owner pays for Crew (LIVE-2901): their Spaces follow it. No-op with the switch off.
          await syncCrewSpaceEntitlements(sub.metadata?.owner_id)
          break
        }
        const profileId = sub.metadata?.profile_id
        if (profileId) {
          // Resolve the paid tier from the VALIDATED subscription metadata first (stamped at
          // checkout, so it tracks the synced catalog price), then fall back to the env
          // price-id map (pre-P2 compat). Guard the items index (an event could arrive empty).
          const metaTier = sub.metadata?.tier
          const paidTier =
            metaTier === 'crew' || metaTier === 'supporter'
              ? metaTier
              : tierForPrice(sub.items?.data?.[0]?.price?.id)
          const status = sub.status
          if (status === 'active' || status === 'trialing') {
            await setTier(profileId, paidTier, null, 'active', event.created)
            // BETA FOUNDER PUSH (ADR-875, tightened by ADR-880). A member earns founding status when
            // ALL THREE hold: money MOVED, they bought the YEAR, and it happened before memberships
            // start. Granted here at the reconciliation point rather than on the success page (a
            // redirect a browser may never follow).
            //
            // WHAT CHANGED: this used to grant for `active || trialing` on the strength of the tier
            // write alone, so a trial, a $0 promo-code subscription, or a card that never cleared
            // minted a permanent Founder badge AND set profiles.is_founding_member, which
            // resolveMemberPriceId then honors as a lifetime founder price. foundingPaymentSignal is
            // the money + interval test (pure); `sub.created` still fixes the cutoff at purchase, so a
            // renewal re-decides identically. The locked rate is the BASE item's rate normalized to a
            // month, never items.data[0]'s raw unit_amount. Never throws.
            const payment = foundingPaymentSignal(sub)
            if (payment.earnsFounding) {
              await grantBetaFounding({
                kind: 'member',
                profileId,
                atMs: sub.created * 1000,
                lockedRateCents: payment.monthlyRateCents,
              })
            }
          } else if (status === 'past_due') {
            // Dunning grace (ADR-370): a failed renewal must NOT instantly downgrade a paying
            // member. Keep the paid tier and mark past_due so the recovery banner shows while
            // Stripe retries; only a terminal state below reverts the tier.
            await setTier(profileId, paidTier, null, 'past_due', event.created)
          } else if (status === 'unpaid' || status === 'canceled' || status === 'incomplete_expired') {
            // Terminal: Stripe gave up (unpaid) or the subscription ended → revert to free.
            await setTier(profileId, 'free', null, 'canceled', event.created)
            // ...and the founding PAID TERMS the subscription was maintaining end with it (ADR-880).
            // The Founder badge stays (LIVE-2740: recognition is permanent through cancel and rejoin).
            // Fail-quiet by contract, and narrow: only an ACTIVE founding row lapses.
            await lapseFoundingStatus({ profileId })
          }
          // incomplete / paused: no confirmed entitlement change — leave the current state as-is.
        }
        break
      }

      case 'customer.subscription.trial_will_end': {
        // Three days before a Space's trial turns into a charge: tell the owner (LIVE-1132). Never fails the
        // webhook; a missed notice must not make Stripe retry the whole event.
        await notifyTrialEnding(event.data.object as Stripe.Subscription, admin)
        break
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription
        // LIVE-2952: a monthly Founding Business that ends before its first $49 gives the seat back (owner
        // card 2026-12-02). A no-op for every other subscription, and it never throws.
        await releaseFoundingMonthOnCancel(sub)
        // Pricing P2: a deleted Space subscription reverts the plan to free / cancels the membership.
        // The event keeps the deletion in the same ordering stream as the updates — and its lifecycle
        // rank (deleted > updated > created) means a same-second sibling can never revert it.
        if (await routeSpaceSubscription(sub, event)) break
        // A deleted bundle subscription EMPTIES the bundle: every seat is restored to what it held
        // before the bundle seated it (never below), and the household link is cleared. `terminal`
        // because THIS EVENT is the cancellation; it must not depend on reading a status back.
        if ((await reconcileBundleSubscription(sub, event.created, { terminal: true })).handled) {
          // The bundle ended: the owner's Spaces drop the Crew tools unless they pay on their own (LIVE-2901).
          await syncCrewSpaceEntitlements(sub.metadata?.owner_id)
          break
        }
        const profileId = sub.metadata?.profile_id
        if (profileId) {
          await setTier(profileId, 'free', null, 'canceled', event.created)
          await lapseFoundingStatus({ profileId }) // ADR-880: the rate holds while the plan is kept; the badge stays (LIVE-2740)
        }
        break
      }

      case 'invoice.paid': {
        // A membership subscription invoice was paid (first payment or a renewal).
        // Record it as Foundation dues on the partitioned ledger (idempotent per invoice).
        await recordMembershipDuesFromInvoice(event.data.object as Stripe.Invoice)
        // FH-047S: a sponsor's paid invoice that names a Trail settlement. Dark until
        // HUNTS_COMMERCE_ENABLED, a no-op for every other invoice, and it never throws.
        await huntsAfterInvoicePaid(event.data.object as Stripe.Invoice)
        // LIVE-2952: the first paid month of a monthly Founding Business makes the Founder real (badge, fee
        // perk, the seat kept for good). A no-op for every other invoice, and it never throws.
        await activateFoundingMonthFromInvoice(event.data.object as Stripe.Invoice)
        // LIVE-4142: a Collective trial's first paid invoice (or any paid Collective invoice while the course bonus is
        // open) seats the Space owner in The Business of Community. Idempotent, and it never throws.
        await recordCollectiveCourseSeatFromInvoice(event.data.object as Stripe.Invoice)
        // ADR-1978: a Space membership's finder's fee is charged on its first payment only. Last, and
        // it may throw, so a failed update is redelivered rather than left to charge every renewal.
        await endMembershipFindersFee(event.data.object as Stripe.Invoice)
        break
      }

      case 'charge.refunded': {
        // A ticket / commerce charge was refunded (host action). Flip the record to
        // `refunded` and free the tier's capacity; no-ops if it isn't ours or was already
        // recorded (idempotent).
        // 2026-09-05 (L2-07): a TIP and a SUPPORTER CONTRIBUTION refunded from the Stripe
        // dashboard now reconcile too. Each recorder matches on the charge's payment_intent
        // against its own `succeeded` row, so a charge that isn't its kind is a harmless no-op
        // and running them all for every refund is safe (the same principle as `completed`).
        const charge = event.data.object as Stripe.Charge
        await recordTicketRefundFromCharge(charge)
        await huntsAfterChargeRefund(charge)
        await recordCommerceRefundFromCharge(charge)
        await huntsAfterOrderRefund(charge)
        await recordTipRefundFromCharge(charge)
        await recordSpaceDonationRefundFromCharge(charge)
        await huntsAfterDonationRefund(charge)
        // LIVE-3159: a refunded payment tagged while the split ran takes its payout back. Never throws.
        await partnerSplitAfterChargeChange(charge.payment_intent)
        // LIVE-2740: a FULL refund of the purchase that earned Founder status takes the badge and the
        // paid terms away (sticky). A partial refund, a renewal or any other sale changes nothing. Never throws.
        await revokeFoundingOnRefund(charge)
        break
      }

      case 'charge.dispute.created':
        // Hold the ticket or gift first: this may throw, and a redelivery must not tell anyone twice.
        await recordSaleDispute(event.data.object as Stripe.Dispute)
        // A bank opened a chargeback (LIVE-2552). Staff and the seller are told now, while there is
        // still time to answer; an order's money outcome is recorded when the dispute closes (below).
        await notifyChargeDisputeOpened(event.data.object as Stripe.Dispute)
        // LIVE-3159: the bank took the money now, so a tagged payment's payout comes back now.
        await partnerSplitAfterChargeChange((event.data.object as Stripe.Dispute).payment_intent)
        break

      case 'charge.dispute.updated':
        await recordSaleDispute(event.data.object as Stripe.Dispute)
        break

      case 'charge.dispute.closed':
        // A chargeback decided (LIVE-623). Only a LOST one on a commerce order changes anything: the
        // order is recorded refunded for the disputed amount, and a split order's transfers are
        // reversed pro rata, so the sellers carry their share of it and not the platform alone. A
        // single seller's transfer is reversed the same way (LIVE-4671).
        await recordCommerceDisputeClosed(event.data.object as Stripe.Dispute)
        // A ticket or gift: won, it is released; lost, it is recorded refunded and the seller's share comes back (LIVE-4674).
        await recordSaleDispute(event.data.object as Stripe.Dispute)
        await huntsAfterDisputeClosed(event.data.object as Stripe.Dispute)
        await huntsAfterOrderDispute(event.data.object as Stripe.Dispute)
        // LIVE-3159: a WON dispute reinstates the money, and a tagged payment's payout goes back out.
        await partnerSplitAfterChargeChange((event.data.object as Stripe.Dispute).payment_intent)
        // LIVE-2740: a LOST chargeback on the purchase that earned Founder status revokes it. Never throws.
        await revokeFoundingOnChargeback(event.data.object as Stripe.Dispute)
        // Last, once everything that may throw has stood: tell each seller how it ended (LIVE-4675). Never throws.
        await notifyChargeDisputeClosed(event.data.object as Stripe.Dispute, admin)
        break

      case 'transfer.created':
        // A split order's seller transfer (LIVE-622). The ledger writes its own row when the create
        // call returns; this is the backstop for the write that was lost after Stripe said yes. A
        // transfer that is not one of ours, or a row already created, changes nothing.
        await recordTransferCreated(event.data.object as Stripe.Transfer)
        break

      case 'transfer.reversed':
        // A reversal of a seller transfer, from a refund (LIVE-623) or by hand in the dashboard. The
        // row takes Stripe's cumulative amount_reversed, so a redelivery converges instead of adding.
        await recordTransferReversed(event.data.object as Stripe.Transfer)
        break

      default:
        // Other events are added in later phases. Acknowledge unknown events with 200 so
        // Stripe stops retrying.
        break
    }
  } catch (err) {
    // Release the claim so the Stripe retry re-processes (instead of short-circuiting as a
    // duplicate), then signal failure so Stripe redelivers. The DELETE is bounded to this
    // event id; if the claim was never written (a transient claim error fell through above)
    // the delete is simply a no-op.
    // (2026-09-05, L2-10: a claim error no longer falls through — it returns 500 before this
    // try — so on this path the claim row always exists and the delete always has work to do.)
    console.error(`[stripe-webhook] handler failed (type=${event.type}, id=${event.id}):`, err)
    await admin.from('stripe_webhook_events').delete().eq('event_id', event.id)
    return NextResponse.json({ received: false, error: 'processing failed' }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}
