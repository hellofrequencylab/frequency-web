// THE SUBSCRIPTION RECEIPTS (LIVE-344). Somebody starts paying every month and is told nothing.
//
// Three recurring loops settled in silence:
//   • a MEMBER joining a paid Space membership tier (reconcileSpaceMembershipSubscription). The
//     membership row appeared, the Circle access was granted, and neither the member nor the Space
//     was told a recurring charge had started.
//   • an OPERATOR putting their Space on a paid plan (reconcileSpacePlanSubscription). The plan
//     flipped, the entitlements landed, and the person paying for it saw a changed settings page and
//     nothing else.
//   • a MEMBER's own Crew subscription and the Household bundle, whose invoices are booked by
//     recordMembershipDuesFromInvoice. That one fires on the FIRST payment and on every renewal,
//     which is exactly the cadence a subscription receipt wants.
//
// ── IDEMPOTENCY, WHICH IS DIFFERENT ON EACH OF THE THREE ─────────────────────────────────────────
// A subscription emits many events for one purchase (`.created` and `.updated` inside the same
// second, then one per renewal, per card change, per status flip), so "the caller already deduped
// it" has to mean something specific on each path, and each caller states which:
//   • the membership receipt runs only on the INSERT that created the membership (a duplicate insert
//     returns 23505 and sends nothing); the guest membership welcome (LIVE-3888) runs on the same
//     rule, on the INSERT into space_guest_memberships;
//   • the plan receipt runs only on the free -> paid TRANSITION, read from the Space's stored plan
//     BEFORE the reconcile writes the new one, so a redelivery reads paid -> paid and sends nothing;
//   • the invoice receipt runs only when the ledger append reported `recorded: true`, which is the
//     exactly-once signal recordFinancialTransaction already computes from its idempotency key.
// Nothing in this file dedupes for itself, and nothing in this file should learn to.

import 'server-only'

import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { appUrl } from './stripe'
import { asFoundingYearPlan, FOUNDING_YEAR, foundingYearCents, isFoundingYearMetadata } from './founding-year'
import { FOUNDING_MONTH, isFoundingMonthMetadata } from './founding-month'
import { SPACE_PLAN_LABEL, type SpacePlan } from '@/lib/pricing/plans'
import { CONTACT_EMAIL } from '@/lib/site'
import {
  displayNameFor,
  notifyEarner,
  receiptAmount,
  receiptDate,
  sendMoneyReceipt,
  spaceReceiptTarget,
} from './receipt-email'

const LOG_MEMBERSHIP = '[space-membership receipt]'
const LOG_PLAN = '[space-plan receipt]'
const LOG_INVOICE = '[membership receipt]'

/** The `notifications.type` a Space owner's new-paying-member notice carries. */
export const SPACE_MEMBER_PAID_NOTIFICATION_TYPE = 'space_membership_paid'

/** "$12 a month", or null when the subscription carries no readable recurring price. Sums every item
 *  so a multi-item Space plan prints what the operator actually pays, not its first line. */
export function subscriptionPriceLabel(sub: Stripe.Subscription): string | null {
  try {
    const items = sub.items?.data ?? []
    if (!items.length) return null
    let total = 0
    let interval: string | null = null
    let currency: string | null = null
    for (const item of items) {
      const unit = item.price?.unit_amount
      if (typeof unit !== 'number') continue
      total += unit * (item.quantity ?? 1)
      interval = interval ?? item.price?.recurring?.interval ?? null
      currency = currency ?? item.price?.currency ?? null
    }
    const amount = receiptAmount(total, currency)
    if (!amount) return null
    if (interval === 'year') return `${amount} a year`
    if (interval === 'month') return `${amount} a month`
    return amount
  } catch {
    return null
  }
}

/** The tier a member joined, by name. Best-effort: a missing name costs a label, never the receipt. */
async function tierName(tierId: string | null | undefined): Promise<string> {
  if (!tierId) return 'Membership'
  try {
    const { data, error } = await createAdminClient()
      .from('space_membership_tiers')
      .select('name')
      .eq('id', tierId)
      .maybeSingle()
    if (error) {
      console.warn(`${LOG_MEMBERSHIP} tier name unreadable`, { tierId, error: error.message })
      return 'Membership'
    }
    return ((data as { name?: string | null } | null)?.name ?? '').trim() || 'Membership'
  } catch {
    return 'Membership'
  }
}

// ── 1. A member joins a paid Space membership tier ─────────────────────────────────────────────

/**
 * Tell the new member their membership started, and tell the Space it gained a paying member.
 *
 * Called ONLY from the first-payment INSERT in reconcileSpaceMembershipSubscription. A tier switch,
 * a card recovery and a cancellation all take the UPDATE path and send nothing from here: none of
 * them is a new member, and a receipt that fires on a status flip is a receipt nobody trusts.
 *
 * BEST-EFFORT ON EVERY PATH; every failure is logged. Resolves void on every path.
 */
export async function sendSpaceMembershipReceipts(opts: {
  spaceId: string
  memberProfileId: string
  tierId: string | null
  sub: Stripe.Subscription
}): Promise<void> {
  try {
    const space = await spaceReceiptTarget(opts.spaceId)
    if (!space) {
      console.error(`${LOG_MEMBERSHIP} space not found; nobody was told about a new paying member`, {
        spaceId: opts.spaceId,
        memberProfileId: opts.memberProfileId,
      })
      return
    }
    const tier = await tierName(opts.tierId)
    const price = subscriptionPriceLabel(opts.sub)
    const when = receiptDate()
    const spaceUrl = `${appUrl()}/spaces/${space.slug}`
    const memberName = (await displayNameFor(opts.memberProfileId)) ?? 'Someone'

    // ── The member's receipt ─────────────────────────────────────────────────────────────────
    await sendMoneyReceipt({
      profileId: opts.memberProfileId,
      subject: `Your ${tier} membership at ${space.name}`,
      content: {
        greetingName: await displayNameFor(opts.memberProfileId),
        lead: `Your ${tier} membership at ${space.name} is active.`,
        lines: [
          { label: 'Space', value: space.name },
          { label: 'Membership', value: tier },
          { label: 'Price', value: price ?? '' },
          { label: 'Started', value: when },
        ],
        closing: [
          'It renews on its own until you cancel it, and you can cancel any time from Plan and billing in your settings.',
          'Keep this email as your record of what you joined and what it costs.',
        ],
        actionLabel: `Go to ${space.name}`,
        actionUrl: spaceUrl,
      },
      logTag: LOG_MEMBERSHIP,
      context: { spaceId: opts.spaceId, memberProfileId: opts.memberProfileId, side: 'member' },
    })

    // ── The Space's notice ───────────────────────────────────────────────────────────────────
    if (!space.ownerProfileId) {
      console.error(`${LOG_MEMBERSHIP} space has no owner; the new-member notice was NOT sent`, {
        spaceId: opts.spaceId,
      })
      return
    }
    await notifyEarner({
      recipientProfileId: space.ownerProfileId,
      actorProfileId: opts.memberProfileId,
      type: SPACE_MEMBER_PAID_NOTIFICATION_TYPE,
      referenceType: 'space',
      // notifications.reference_id is a uuid column: the slug fails the insert (LIVE-4849).
      referenceId: opts.spaceId,
      bellBody: `joined ${tier} at ${space.name}`,
      bellBodyNoActor: `Someone joined ${tier} at ${space.name}`,
      subject: `${memberName} joined ${tier}`,
      content: {
        greetingName: await displayNameFor(space.ownerProfileId),
        lead: `${memberName} joined ${tier} at ${space.name} and is paying for it.`,
        lines: [
          { label: 'Member', value: memberName },
          { label: 'Membership', value: tier },
          { label: 'Price', value: price ?? '' },
          { label: 'Started', value: when },
        ],
        closing: [
          'It renews on its own. The money goes to your payout account on your usual payout schedule.',
          'Anything the tier unlocks is already open to them.',
        ],
        actionLabel: `Go to ${space.name}`,
        actionUrl: spaceUrl,
      },
      logTag: LOG_MEMBERSHIP,
      context: { spaceId: opts.spaceId, memberProfileId: opts.memberProfileId, side: 'space' },
    })
  } catch (err) {
    console.error(`${LOG_MEMBERSHIP} membership receipts failed`, {
      spaceId: opts.spaceId,
      memberProfileId: opts.memberProfileId,
      err,
    })
  }
}

// ── 1b. A guest joins a paid tier on a Space website, with an email and no account ───────────────

const LOG_GUEST = '[guest space-membership receipt]'

/** The tier a guest joined: its name and what it includes. Best-effort, like tierName above: an
 *  unreadable tier costs the label and the list, never the message. */
async function tierNameAndBenefits(tierId: string | null | undefined): Promise<{ name: string; benefits: string[] }> {
  const fallback = { name: 'Membership', benefits: [] as string[] }
  if (!tierId) return fallback
  try {
    const { data, error } = await createAdminClient()
      .from('space_membership_tiers')
      .select('name, benefits')
      .eq('id', tierId)
      .maybeSingle()
    if (error) {
      console.warn(`${LOG_GUEST} tier unreadable`, { tierId, error: error.message })
      return fallback
    }
    const row = data as { name?: string | null; benefits?: unknown } | null
    const raw: unknown = row?.benefits
    const benefits = Array.isArray(raw)
      ? raw.filter((b): b is string => typeof b === 'string').map((b) => b.trim()).filter(Boolean)
      : []
    return { name: (row?.name ?? '').trim() || 'Membership', benefits }
  } catch {
    return fallback
  }
}

/** The one account offer a guest member gets: the sign-in door, carrying their address and landing
 *  on the Space. The same shape the guest ticket receipt builds (lib/events/guest-ticket-email.ts). */
export function guestMembershipClaimUrl(spaceSlug: string, guestEmail: string): string {
  return `${appUrl()}/sign-in?next=${encodeURIComponent(`/spaces/${spaceSlug}`)}&email=${encodeURIComponent(guestEmail)}`
}

/**
 * Welcome a guest who joined a membership on a Space website (LIVE-3888), and tell the Space.
 *
 * THE GUEST'S ONLY RECORD. They paid with a card and an address: there is no account, no settings
 * page and no bell, so this message is all they hold. It says what they joined, what it costs, what
 * it includes, and the ONE step that makes it manageable: make an account with this same address.
 *
 * 🔴 THE CLAIM LINK IS THE SIGN-IN DOOR, NEVER A TOKEN. Stripe collected this address; it did not
 * prove it. Signing in sends a link TO the address, and that tap is the proof. Only then does
 * `claim_guest_memberships()` attach the membership, reading the address out of auth.users. Do not
 * turn this into a one-click account: it would hand a paid membership to whoever typed an address.
 *
 * NO PROFILE, SO NO SEND GATE: the address goes straight to the outbox, which still checks
 * suppression at drain time. The same rule the guest ticket receipt runs on.
 *
 * Called ONLY from the first-payment INSERT in reconcileGuestMembership. An update (a renewal, a
 * failed card, a cancel) and the 23505 loser of the `.created`/`.updated` race send nothing.
 *
 * BEST-EFFORT ON EVERY PATH; every failure is logged. Resolves void on every path.
 */
export async function sendGuestSpaceMembershipReceipts(opts: {
  spaceId: string
  /** The address Stripe collected, already normalised by the caller. */
  guestEmail: string
  tierId: string | null
  sub: Stripe.Subscription
}): Promise<void> {
  try {
    const space = await spaceReceiptTarget(opts.spaceId)
    if (!space) {
      console.error(`${LOG_GUEST} space not found; nobody was told about a new paying guest member`, {
        spaceId: opts.spaceId,
        subscriptionId: opts.sub.id,
      })
      return
    }
    const tier = await tierNameAndBenefits(opts.tierId)
    const price = subscriptionPriceLabel(opts.sub)
    const when = receiptDate()

    // ── The guest's welcome ──────────────────────────────────────────────────────────────────
    await sendMoneyReceipt({
      to: opts.guestEmail,
      subject: `Your ${tier.name} membership at ${space.name}`,
      content: {
        greetingName: null,
        lead: `Your ${tier.name} membership at ${space.name} is active.`,
        lines: [
          { label: 'Space', value: space.name },
          { label: 'Membership', value: tier.name },
          { label: 'Price', value: price ?? '' },
          { label: 'Started', value: when },
          ...tier.benefits.map((b, i) => ({ label: i === 0 ? 'Included' : 'Also included', value: b })),
        ],
        closing: [
          'One step left: make an account with this same email address. That is where you see your membership and manage it, including cancelling.',
          'It renews on its own until you cancel it.',
          'Keep this email as your record of what you joined and what it costs.',
        ],
        actionLabel: 'Make your account',
        actionUrl: guestMembershipClaimUrl(space.slug, opts.guestEmail),
      },
      logTag: LOG_GUEST,
      context: { spaceId: opts.spaceId, subscriptionId: opts.sub.id, side: 'guest' },
    })

    // ── The Space's notice ───────────────────────────────────────────────────────────────────
    // The same bell and email a member join sends, with no actor: a guest has no profile to name,
    // so the Space is told the address that joined.
    if (!space.ownerProfileId) {
      console.error(`${LOG_GUEST} space has no owner; the new-member notice was NOT sent`, { spaceId: opts.spaceId })
      return
    }
    await notifyEarner({
      recipientProfileId: space.ownerProfileId,
      actorProfileId: null,
      type: SPACE_MEMBER_PAID_NOTIFICATION_TYPE,
      referenceType: 'space',
      // notifications.reference_id is a uuid column: the slug fails the insert (LIVE-4849).
      referenceId: opts.spaceId,
      bellBody: `Someone joined ${tier.name} at ${space.name}`,
      subject: `${opts.guestEmail} joined ${tier.name}`,
      content: {
        greetingName: await displayNameFor(space.ownerProfileId),
        lead: `${opts.guestEmail} joined ${tier.name} at ${space.name} from your website and is paying for it.`,
        lines: [
          { label: 'Member', value: opts.guestEmail },
          { label: 'Membership', value: tier.name },
          { label: 'Price', value: price ?? '' },
          { label: 'Started', value: when },
        ],
        closing: [
          'It renews on its own. The money goes to your payout account on your usual payout schedule.',
          'They joined with an email and no account yet. Once they make one with that address, they show up as a member and anything the tier unlocks opens to them.',
        ],
        actionLabel: `Go to ${space.name}`,
        actionUrl: `${appUrl()}/spaces/${space.slug}`,
      },
      logTag: LOG_GUEST,
      context: { spaceId: opts.spaceId, subscriptionId: opts.sub.id, side: 'space' },
    })
  } catch (err) {
    console.error(`${LOG_GUEST} guest membership receipts failed`, { spaceId: opts.spaceId, subscriptionId: opts.sub.id, err })
  }
}

// ── 2. An operator puts a Space on a paid plan ─────────────────────────────────────────────────

/**
 * Tell the operator their Space is on a paid plan and what it costs.
 *
 * Called ONLY on the free -> paid transition (see the header). The Space IS the payer here, so there
 * is no second party: nobody else needs to hear that an operator bought their own plan.
 *
 * A TRIAL still gets this message, and says so. Stripe starts a trialing subscription the moment the
 * checkout completes and the plan is granted through the trial, so the operator has a live plan and
 * a card on file; telling them when the billing actually starts is the honest version.
 *
 * BEST-EFFORT ON EVERY PATH; every failure is logged. Resolves void on every path.
 */
export async function sendSpacePlanReceipt(opts: {
  spaceId: string
  plan: SpacePlan
  sub: Stripe.Subscription
}): Promise<void> {
  try {
    const space = await spaceReceiptTarget(opts.spaceId)
    if (!space) {
      console.error(`${LOG_PLAN} space not found; the plan receipt was NOT emailed`, { spaceId: opts.spaceId })
      return
    }
    if (!space.ownerProfileId) {
      console.error(`${LOG_PLAN} space has no owner; the plan receipt was NOT emailed`, { spaceId: opts.spaceId })
      return
    }
    const planLabel = SPACE_PLAN_LABEL[opts.plan] ?? opts.plan
    // A Founding Year (LIVE-2541) is paid up front and only HELD as `trialing` until February 1, 2028,
    // so it must never read as a trial with nothing charged.
    const fyPlan = isFoundingYearMetadata(opts.sub.metadata) ? asFoundingYearPlan(opts.plan) : null
    const price = fyPlan
      ? `$${foundingYearCents(fyPlan) / 100} Founding Year, ${FOUNDING_YEAR.yearStartsLabel} to ${FOUNDING_YEAR.yearEndsLabel}`
      : subscriptionPriceLabel(opts.sub)
    const trialing = !fyPlan && opts.sub.status === 'trialing'
    // The monthly Founding Business (LIVE-2952) holds its first charge to February 1, 2027. The receipt is the
    // acknowledgment a free period that turns paid owes (funnel scan 2026-12-03): the first charge date, the
    // amount, that it renews until cancelled, and how to cancel.
    const foundingMonth = trialing && isFoundingMonthMetadata(opts.sub.metadata)
    // When an ordinary trial's first charge lands, read off the subscription (null when Stripe gave none).
    const trialEnds = trialing && typeof opts.sub.trial_end === 'number' ? receiptDate(new Date(opts.sub.trial_end * 1000)) : null
    const monthly = `$${FOUNDING_MONTH.monthlyRateCents / 100} a month`
    await sendMoneyReceipt({
      profileId: space.ownerProfileId,
      subject: `${space.name} is on the ${planLabel} plan`,
      content: {
        greetingName: await displayNameFor(space.ownerProfileId),
        lead: foundingMonth
          ? `${space.name} is a Founding Business. Nothing is charged until ${FOUNDING_MONTH.firstChargeLabel}.`
          : trialing
            ? `${space.name} is on the ${planLabel} plan. Your trial is running, so nothing has been charged yet.`
            : `${space.name} is on the ${planLabel} plan.`,
        lines: [
          { label: 'Space', value: space.name },
          { label: 'Plan', value: planLabel },
          { label: 'Price', value: foundingMonth ? `${monthly} from ${FOUNDING_MONTH.firstChargeLabel}, locked` : (price ?? '') },
          { label: 'Started', value: receiptDate() },
          ...(foundingMonth
            ? [{ label: 'First charge', value: FOUNDING_MONTH.firstChargeLabel }]
            : trialEnds
              ? [{ label: 'First charge', value: trialEnds }]
              : []),
        ],
        closing: [
          fyPlan
            ? `Your Founding Year is paid through ${FOUNDING_YEAR.yearEndsLabel}. It then renews at $${FOUNDING_YEAR.renewalCents[fyPlan] / 100} a year until you cancel it.`
            : foundingMonth
              ? `On ${FOUNDING_MONTH.firstChargeLabel} your card is charged ${monthly}, and it renews every month at that price until you cancel. Cancel before then and nothing is charged, and your Founder seat goes back.`
              : trialing
                ? `Billing starts when the trial ends${trialEnds ? `, on ${trialEnds}` : ''}. It then renews on its own until you cancel it. Cancel before then and nothing is charged.`
                : 'It renews on its own until you cancel it.',
          'Everything about the plan, including cancelling, is in Plan and billing for this Space.',
          // The one next step (EMAIL-095): a person, not a tour. The sender is a no-reply address, so it names
          // the inbox a person reads.
          `Want a hand getting set up? Write to ${CONTACT_EMAIL} and we will find 15 minutes for a call.`,
        ],
        actionLabel: 'Open Plan and billing',
        actionUrl: `${appUrl()}/spaces/${space.slug}/settings/billing`,
      },
      logTag: LOG_PLAN,
      context: { spaceId: opts.spaceId, plan: opts.plan },
    })
  } catch (err) {
    console.error(`${LOG_PLAN} plan receipt failed`, { spaceId: opts.spaceId, err })
  }
}

// ── 3. A member's own subscription invoice (Crew, and the Household bundle) ────────────────────

/**
 * Email the member the record of a paid membership invoice: the first payment and every renewal.
 *
 * Called ONLY when the ledger append reported `recorded: true`, so a redelivered `invoice.paid`
 * books nothing and sends nothing.
 *
 * NAMING (docs/NAMING.md, ADR-1084): a Crew membership is priced "contribute what you want", so the
 * Crew wording says contribution. A bundle is a straightforward purchase of seats and says payment.
 *
 * BEST-EFFORT ON EVERY PATH; every failure is logged. Resolves void on every path.
 */
export async function sendMembershipInvoiceReceipt(opts: {
  profileId: string | null
  amountCents: number
  currency: string | null
  /** The subscription metadata's `tier`, when it carries one. */
  tier?: string | null
  /** The subscription metadata's `kind`, when it carries one (the Household bundle sets it). */
  kind?: string | null
  invoiceId?: string | null
}): Promise<void> {
  try {
    if (!opts.profileId) {
      console.error(`${LOG_INVOICE} paid invoice resolved to no member; the receipt was NOT emailed`, {
        invoiceId: opts.invoiceId ?? null,
      })
      return
    }
    const amount = receiptAmount(opts.amountCents, opts.currency)
    const isCrew = (opts.tier ?? '').toLowerCase() === 'crew' && !opts.kind
    const what = isCrew ? 'Crew contribution' : 'membership payment'
    await sendMoneyReceipt({
      profileId: opts.profileId,
      subject: isCrew ? 'Your Crew contribution' : 'Your Frequency membership payment',
      content: {
        greetingName: await displayNameFor(opts.profileId),
        lead: amount ? `Your ${amount} ${what} went through.` : `Your ${what} went through.`,
        lines: [
          { label: 'Amount', value: amount ?? '' },
          { label: 'Date', value: receiptDate() },
          { label: 'For', value: isCrew ? 'Crew membership' : 'Frequency membership' },
        ],
        closing: [
          isCrew
            ? 'Every Crew amount carries the same access. You can change what you contribute, or stop, any time.'
            : 'It renews on its own until you cancel it.',
          'Plan and billing holds every payment you have made and the button to change it.',
        ],
        actionLabel: 'Go to Plan and billing',
        actionUrl: `${appUrl()}/settings/billing`,
      },
      logTag: LOG_INVOICE,
      context: { profileId: opts.profileId, invoiceId: opts.invoiceId ?? null },
    })
  } catch (err) {
    console.error(`${LOG_INVOICE} invoice receipt failed`, { invoiceId: opts.invoiceId ?? null, err })
  }
}
