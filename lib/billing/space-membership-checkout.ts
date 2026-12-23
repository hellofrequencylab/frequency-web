// SPACE MEMBERSHIP CHECKOUT (Pricing P2, ADR-363). A subscription Checkout for a MEMBER joining a
// PAID space membership tier (space_membership_tiers). Money moves as a Stripe Connect destination
// charge: the platform keeps an application fee = the take-rate SET BY THE SPACE'S PLAN (8/5/3% per
// pricing_settings), the rest transfers to the SPACE OWNER's connected account. The webhook upserts
// space_memberships.stripe_subscription_id + payment_status once active.
//
// TWO CADENCES, ONE TIER (ADR-1374): the caller passes the cadence the member picked. 'month' bills
// price_cents, 'year' bills annual_price_cents on a yearly subscription, and a yearly request on a
// tier that has no yearly price is REFUSED ('no_annual_price') rather than quietly billed monthly.
// The take-rate math and the billingLive() gate are unchanged: they read the resolved amount.
//
// GATED: returns null (a no-op) unless billingLive() — so v1 display-only "join" behavior is unchanged
// and no Stripe session is created while billing is OFF (the P1 invariant holds). The space owner must
// also have a Connect account that is payout-ready (mirrors tips/tickets). Server-only.

import { stripe, appUrl } from './stripe'
import { portalConfigurationId } from './portal-config'
import { createAdminClient } from '@/lib/supabase/admin'
import { billingLive } from '@/lib/pricing/settings'
import { asSpacePlan } from '@/lib/pricing/plans'
import { spacePaymentsVerdict } from '@/lib/pricing/payments-gate'
import { isSandboxSpace } from '@/lib/spaces/sandbox-guard'
import { getConnectStatus } from './connect'
import { spaceTakeRateCents } from './fees'
import { cardFeePassesThrough, sellerFeesNow } from './card-fee'
import { applicationFeePercent, guestCoversCardFeeCents } from './processing-fee'
import { GUEST_CARD_FEE_LINE, GUEST_CARD_FEE_META, guestCardFeeApplies } from './guest-card-fee'
import { FINDERS_FEE_MARK } from './membership-finders-fee'
import { classifyOrderSource } from '@/lib/commerce/order-source'
import { effectiveOrderSource } from '@/lib/pricing/network-world'
import { receiptEmailFor } from './receipt-address'
import { checkoutReturnFields, resolveCheckoutSession, type CheckoutUi } from './checkout-ui'
import { checkoutGaMetadata } from '@/lib/analytics/ga-client-id'
import { routeSpaceSubscription } from './space-subscriptions'
import { placeOnTier } from '@/lib/spaces/membership-places'
import type { BillingInterval } from '@/lib/spaces/membership-pricing'

interface SpaceMembershipCheckoutResult {
  url?: string
  /** An on-page (elements) session's secret. EXACTLY ONE of this and `url` is ever set: an elements
   *  session has no url, and a hosted one has no secret. Branch on what came back, never on what was
   *  asked for (docs/CHECKOUT.md §3). */
  clientSecret?: string
  /** The session id, so the control can settle from its success handler rather than waiting on the
   *  webhook. Handed back for BOTH shapes. */
  sessionId?: string
  /** Why no URL (when checkout didn't start). 'billing_off' | 'not_payable' | 'no_owner_payouts' |
   *  'tier_not_found' | 'free_tier' | 'no_annual_price' | 'payments_plan' | 'error'. 'payments_plan'
   *  is the payments gate (LIVE-753): the Space's plan is below Business, so a paid tier cannot sell. */
  reason?:
    | 'billing_off'
    | 'not_payable'
    | 'no_owner_payouts'
    | 'tier_not_found'
    | 'free_tier'
    | 'no_annual_price'
    | 'payments_plan'
    | 'already_subscribed'
    /** The tier has a member limit and every place is taken. */
    | 'tier_full'
    | 'error'
}

/** Create a subscription Checkout for a member joining a paid space tier. Connect destination charge:
 *  the application fee is the SPACE plan's take-rate; the rest transfers to the space owner. Returns a
 *  URL, or a reason when it no-ops. GATED on billingLive().
 *
 *  authz-delegated: the caller-trusted join action authorizes the member; this binds the charge to the
 *  resolved tier + the space OWNER's Connect account and stamps space_id/tier_id/member_id in metadata
 *  so the webhook reconciles to the right membership row. */
export async function createSpaceMembershipCheckout(
  spaceId: string,
  tierId: string,
  memberId: string | null,
  selected: BillingInterval = 'month',
  opts: {
    ui?: CheckoutUi
    /** A GUEST JOIN on the Space website (LIVE-3880): no profile, the buyer's address instead. The subscription is
     *  stamped `guest_email` in place of `member_id`, the webhook records it in space_guest_memberships, and the
     *  buyer's account takes it over at sign-in once the address is proven (claim_guest_memberships). */
    guestEmail?: string
    /** Where Stripe returns the buyer. A Space website passes its own pages so the join never leaves the site. */
    returnTo?: { successUrl: string; cancelUrl: string }
  } = {},
): Promise<SpaceMembershipCheckoutResult> {
  const guestEmail = !memberId && opts.guestEmail ? opts.guestEmail.trim().toLowerCase() : null
  if (!memberId && !guestEmail) return { reason: 'error' }
  if (!stripe) return { reason: 'billing_off' }
  if (!(await billingLive())) return { reason: 'billing_off' }

  // Defaults to hosted, which is what makes this rollout safe surface by surface: every caller that
  // does not ask for the on-page form keeps today's redirect exactly (docs/CHECKOUT.md §2).
  const requestedUi: CheckoutUi = opts.ui === 'elements' ? 'elements' : 'hosted'

  try {
    const db = createAdminClient()

    // Resolve the space (its plan drives the take-rate) and its owner (the payout recipient).
    const { data: space } = (await db
      .from('spaces')
      .select('id, owner_profile_id, plan, slug, network_connected, preferences')
      .eq('id', spaceId)
      .maybeSingle()) as {
      data: {
        id?: string
        owner_profile_id?: string | null
        plan?: string | null
        slug?: string | null
        network_connected?: boolean | null
        preferences?: unknown
      } | null
    }
    if (!space?.id || !space.owner_profile_id) return { reason: 'tier_not_found' }

    // THE PAYMENTS GATE (space_payments, ADR-1709, LIVE-753): a paid membership sells from Business up. Asked before
    // Connect, outside the grace window, with the plan already read (lib/pricing/payments-gate.ts),
    // with the same space_memberships floor the tier write checks, so an override above Business stops a sale too.
    if (!(await spacePaymentsVerdict(space.id, { plan: space.plan ?? null, also: 'space_memberships' })).ok) return { reason: 'payments_plan' }
    // LIVE-3782: a practice sandbox never takes money; it reads as checkout being off.
    if (await isSandboxSpace(space.id)) return { reason: 'billing_off' }

    // The owner must be able to receive money (Connect ready), like tips/tickets.
    const ownerStatus = await getConnectStatus(space.owner_profile_id)
    if (!ownerStatus.accountId || !ownerStatus.ready) return { reason: 'no_owner_payouts' }

    // Resolve the tier the member is joining (its price drives the charge). annual_price_cents is
    // newer than the generated DB types (ADR-246 seam; migration 20270345005000 applies at merge),
    // so the row is narrowed here rather than read off the generated Row type.
    const { data: tier } = (await db
      .from('space_membership_tiers')
      .select('id, name, price_cents, annual_price_cents, interval, is_active, capacity')
      .eq('id', tierId)
      .eq('space_id', spaceId)
      .maybeSingle()) as {
      data: {
        id?: string
        name?: string | null
        price_cents?: number | null
        annual_price_cents?: number | null
        interval?: string | null
        is_active?: boolean | null
        capacity?: number | null
      } | null
    }
    if (!tier?.id || tier.is_active === false) return { reason: 'tier_not_found' }

    // WHICH CADENCE IS BEING BOUGHT (ADR-1374). A yearly request bills annual_price_cents on a
    // yearly Stripe interval. It FAILS CLOSED when the tier has no yearly price: billing the
    // monthly amount because the yearly one is missing would charge a member a twelfth of what the
    // card said, on a subscription they believe is annual. The monthly request is byte-for-byte the
    // old behavior, including a tier published before this column whose own `interval` is 'year'.
    const monthlyAmount = Math.round(tier.price_cents ?? 0)
    const annualAmount = Math.round(tier.annual_price_cents ?? 0)
    const wantsYear = selected === 'year'
    if (wantsYear && !(Number.isFinite(annualAmount) && annualAmount > 0)) {
      return { reason: 'no_annual_price' }
    }
    // The tier's own price. `amount`, below, is what the member is charged each period.
    const price = wantsYear ? annualAmount : monthlyAmount
    if (!Number.isFinite(price) || price <= 0) return { reason: 'free_tier' } // a $0 tier takes no charge (v1 join path)

    // Only one paid membership can be active in a Space. A free row can
    // upgrade, but an overdue subscription is still linked while it retries.
    // Do this before creating either shape of checkout, including a hosted
    // fallback. Never use an address supplied by a signed-in browser.
    const receiptEmail = guestEmail ?? (await receiptEmailFor(memberId))
    if (memberId) {
      const current = await db.from('space_memberships')
        .select('stripe_subscription_id').eq('space_id', space.id)
        .eq('member_profile_id', memberId).eq('status', 'active').limit(1)
      if (current.error || !current.data) return { reason: 'error' }
      if (current.data.some(row => row.stripe_subscription_id)) return { reason: 'already_subscribed' }
    }
    if (receiptEmail) {
      // A claimed guest row is historical. Its member record now determines
      // access. A signed-out visitor must sign in to resolve that history.
      const guestDb: import('@supabase/supabase-js').SupabaseClient = db
      let guest = guestDb.from('space_guest_memberships').select('id')
        .eq('space_id', space.id).eq('guest_email', receiptEmail.trim().toLowerCase())
        .eq('status', 'active')
      if (memberId) guest = guest.is('claimed_profile_id', null)
      const pending = await guest.limit(1)
      if (pending.error || !pending.data) return { reason: 'error' }
      if (pending.data.length) return { reason: memberId ? 'already_subscribed' : 'error' }
    }

    // THE MEMBER LIMIT. Checked here because the join card's own check is only what the browser last saw. A place this
    // member already holds on this tier does not count against them. Someone who pays is always recorded, so two people
    // with checkout open for the last place can still both join; the owner sees both.
    const place = await placeOnTier({ spaceId: space.id, tierId: tier.id, capacity: tier.capacity, memberId })
    if (place === 'full') return { reason: 'tier_full' }
    if (place === 'unknown') return { reason: 'error' }

    // Differential take-rate (ADR-811 §A): a membership the space brings itself is 0% (the hard promise);
    // one the collective sourced (referral / discovery) pays the space plan's NETWORK rate. Fail-safe:
    // ambiguity classifies as self, so we never bill a network rate on an own booking.
    const { source } = await classifyOrderSource({
      buyerProfileId: memberId ?? null,
      sellerProfileId: space.owner_profile_id,
      sellerSpaceId: space.id, // enables the relationship check (ADR-913)
    })
    // A standalone (disconnected) Space has left the graph → no network-sourced revenue (ADR-811 §3), so
    // the source collapses to self and the fee is 0 regardless of any referral signal.
    const effective = effectiveOrderSource(source, space.network_connected)
    const fee = await spaceTakeRateCents(price, asSpacePlan(space.plan), effective, space.id) // self → 0, network → tier bps
    const interval: 'month' | 'year' = wantsYear ? 'year' : tier.interval === 'year' ? 'year' : 'month'

    // GUEST COVERS THE CARD FEE (LIVE-2472): the Space's own opt-in, and only once the card fee passes
    // through to sellers. The member pays the tier price plus this line each period and the Space keeps
    // the price. Frequency's fee above was worked on the tier price alone, never on the added line.
    const guestFee = guestCardFeeApplies(space.preferences) ? guestCoversCardFeeCents(price) : 0
    const amount = price + guestFee
    // The line has to be seen before paying, and only the hosted page lists line items (./guest-card-fee.ts).
    const ui: CheckoutUi = guestFee > 0 ? 'hosted' : requestedUi

    // The cadence rides in the metadata so the webhook's membership row can record it even if the
    // subscription is read before its items are expanded (lib/billing/space-subscriptions.ts).
    const metadata = {
      kind: 'space_membership',
      space_id: spaceId,
      tier_id: tierId,
      // Exactly one of the two is set: a member's profile, or a guest's address on a website join (LIVE-3880). An empty
      // value is a key Stripe does not keep, so the webhook reads whichever one is present.
      member_id: memberId ?? '',
      guest_email: memberId ? '' : guestEmail ?? '',
      billing_interval: interval,
      // A finder's fee is charged ONCE (ADR-1978): this mark tells the invoice webhook to drop it
      // after the first payment (./membership-finders-fee.ts). Absent on an own-audience join.
      ...(fee > 0 ? { [FINDERS_FEE_MARK]: '1' } : {}),
      ...(guestFee > 0 ? { [GUEST_CARD_FEE_META]: String(guestFee) } : {}),
      ...(await checkoutGaMetadata()),
    }
    // STRIPE'S OWN RECEIPT, AS A BACKSTOP (LIVE-344). `receipt_email` is a payment-intent parameter
    // and Stripe rejects it in `mode: 'subscription'`, so on a subscription the equivalent is the
    // CUSTOMER's address: it is what every invoice receipt is sent to. This session set NEITHER a
    // customer nor a customer_email, so a member who started paying monthly here was unreachable by
    // Stripe as well as by us. See ./receipt-address.ts for the whole rule.
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: price,
            recurring: { interval },
            product_data: { name: `${tier.name ?? 'Membership'} (Space membership)` },
          },
        },
        // Second, never first: readers that take the membership price read the first item.
        ...(guestFee > 0
          ? [
              {
                quantity: 1,
                price_data: {
                  currency: 'usd',
                  unit_amount: guestFee,
                  recurring: { interval },
                  product_data: { name: GUEST_CARD_FEE_LINE },
                },
              },
            ]
          : []),
      ],
      // Connect destination charge on the subscription: fee stays with the platform, the rest
      // transfers to the space owner's connected account on every invoice.
      subscription_data: {
        // `amount > 0` is guaranteed by the free_tier guard above, so divide directly.
        // Frequency's fee as a percent, as before; once the card fee passes through (./card-fee.ts)
        // the percent also carries it, on every invoice, because every renewal is a new card charge
        // Stripe bills to the platform. A subscription cannot carry a fixed amount, so the 30 cents
        // is folded into the percent, rounded up to the next hundredth.
        application_fee_percent: cardFeePassesThrough()
          ? applicationFeePercent(amount, sellerFeesNow(amount, fee))
          : round2((fee / amount) * 100),
        transfer_data: { destination: ownerStatus.accountId },
        metadata,
      },
      ...(receiptEmail ? { customer_email: receiptEmail } : {}),
      ...(memberId ? { client_reference_id: memberId } : {}),
      metadata,
      // Hosted takes success_url + cancel_url; an elements session REJECTS both and takes a single
      // return_url. Hand-writing either pair fails at RUNTIME, in a money path, because the stripe
      // package ships no type declarations (docs/CHECKOUT.md §3).
      ...checkoutReturnFields(
        ui,
        opts.returnTo ?? {
          successUrl: `${appUrl()}/spaces/${space.slug ?? spaceId}?membership=joined&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${appUrl()}/spaces/${space.slug ?? spaceId}`,
        },
      ),
    }, memberId ? {
      // Two signed-in tabs racing before settlement share a short retry
      // window. A hosted fallback needs its own parameters. Never replay
      // a guest's session secret on the strength of an unverified address.
      idempotencyKey: `membership:${space.id}:${memberId}:${ui}:${Math.floor(Date.now() / 120000)}`,
    } : undefined)

    // 🔴 TRAP 1 (docs/CHECKOUT.md §3), and it was live in this file: `!session.url` is TRUE FOR
    // EVERY ELEMENTS SESSION, so the guard that used to sit here would have failed every on-page
    // join while type-checking perfectly. Ask the resolver, never the URL. The resolver also owns
    // the degrade: an elements request Stripe will not honour comes back as the hosted URL rather
    // than an error, so the buyer always has a way to pay.
    const handed = resolveCheckoutSession(session, ui, 'space_membership')
    if (handed.error) return { reason: 'error' }
    return { url: handed.url, clientSecret: handed.clientSecret, sessionId: session.id }
  } catch {
    return { reason: 'error' }
  }
}

/**
 * THE SETTLE'S RECORDER (docs/CHECKOUT.md §3). Grant entitlement for an on-page membership join from
 * its checkout session id, in the buyer's own tab, rather than waiting on the webhook.
 *
 * WHY THIS EXISTS AT ALL. `confirm({ redirect: 'if_required' })` is what keeps the buyer on the page,
 * and it means the common card path NEVER navigates. So the session's `return_url` -- written as the
 * webhook's backstop -- is visited only on a redirect (3DS, a bank app). Without this, an on-page
 * join has exactly ONE way to become real, behind a confirmation panel that already promised it.
 *
 * WHY IT NEEDS NO SESSION GATE. It re-fetches the session FROM STRIPE and refuses anything that is
 * not `metadata.kind === 'space_membership'` and not actually paid. The most a caller can do with
 * someone else's id is grant a membership that genuinely happened, which is exactly what the webhook
 * does unprompted seconds later. Stripe is the authority, not the caller.
 *
 * 🔴 IT REUSES THE WEBHOOK'S OWN RECONCILER, deliberately. `routeSpaceSubscription` is the function
 * the webhook calls, it dispatches on the same metadata this session stamped, and it documents
 * itself as idempotent. A second implementation here is how the two paths come to disagree about
 * what a paid membership means.
 */
export async function recordMembershipFromSessionId(sessionId: string): Promise<boolean> {
  if (!stripe) return false
  if (!sessionId.startsWith('cs_')) return false

  // Expanding the subscription costs one call and saves a second round trip; the reconciler wants
  // the subscription OBJECT, because that is where subscription_data.metadata lives.
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['subscription'] })

  if (session.metadata?.kind !== 'space_membership') return false
  // A subscription session reads `complete` once its first invoice is paid; `payment_status` is
  // checked too rather than instead, because an unpaid session can reach `complete` on a trial and
  // this path must never grant on one.
  if (session.status !== 'complete') return false
  if (session.payment_status !== 'paid') return false

  const sub = session.subscription
  if (!sub || typeof sub === 'string') return false

  await routeSpaceSubscription(sub)
  return true
}

/**
 * THE MEMBER'S OWN CARD PAGE (LIVE-4801). Opens Stripe's hosted card update for ONE Space membership and returns
 * its URL, or null when this person has no card-paid membership under that id.
 *
 * WHICH ACCOUNT. Dues are destination charges: the customer and the subscription live on the PLATFORM account and
 * only the money moves to the owner's connected account. So the page opens on the platform, with no Stripe-Account
 * header. Each membership checkout makes its own customer, so the page shows this membership's card and no other.
 *
 * 🔴 THE HAND-OVER. Checkout pins the first card to the SUBSCRIPTION, Stripe's card page saves the new one on the
 * CUSTOMER, and the subscription's pin wins. Without moving the pin first a member would save a good card and
 * Stripe would go on charging the dead one. The same card moves up to the customer before the pin is cleared, so a
 * member who backs out of the page is still charged exactly as before.
 *
 * It works while billing is switched off, like the other portals. authz-delegated: the action passes the session's
 * own profile id, and the row is read by that id.
 */
export async function createMembershipCardUpdate(membershipId: string, profileId: string): Promise<string | null> {
  if (!stripe) return null
  const { data: row, error } = await createAdminClient()
    .from('space_memberships')
    .select('space_id, stripe_subscription_id')
    .eq('id', membershipId)
    .eq('member_profile_id', profileId)
    .eq('status', 'active')
    .maybeSingle()
  if (error) throw new Error(`membership unreadable: ${error.message}`)
  if (!row?.stripe_subscription_id) return null

  const sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id)
  if (sub.metadata?.kind !== 'space_membership' || sub.metadata?.space_id !== row.space_id) return null
  if (sub.status === 'canceled' || sub.status === 'incomplete_expired') return null
  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id
  if (!customer) return null

  const pinned = typeof sub.default_payment_method === 'string' ? sub.default_payment_method : sub.default_payment_method?.id
  if (pinned) {
    await stripe.customers.update(customer, { invoice_settings: { default_payment_method: pinned } })
    await stripe.subscriptions.update(sub.id, { default_payment_method: '' })
  }

  const configuration = await portalConfigurationId()
  const session = await stripe.billingPortal.sessions.create({
    customer,
    ...(configuration ? { configuration } : {}),
    return_url: `${appUrl()}/settings#memberships`,
    flow_data: {
      type: 'payment_method_update',
      after_completion: { type: 'redirect', redirect: { return_url: `${appUrl()}/settings#memberships` } },
    },
  })
  return session.url
}

/** Round to 2 dp (Stripe's application_fee_percent precision). Pure. */
function round2(n: number): number {
  return Math.round(n * 100) / 100
}
