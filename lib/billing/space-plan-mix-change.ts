// CHANGING A PLAN MIX THAT IS ALREADY PAID FOR. MONEY CODE. Server-only.
//
// The first mix is sold by ./space-plan-mix-checkout.ts. This changes it later, ON THE SAME
// SUBSCRIPTION, behind the same switches: nothing here runs unless `plan_mix_enabled` is on
// (planMixSellable) and the plan the new mix lands on is itself on sale. The price is recomputed from
// the selection by that module's planMixOffer; no figure from a browser is used.
//
// WHEN A CHANGE STARTS.
//   MORE    no allowance goes down, the bill does not go down, and it is not yearly to monthly. Starts
//           now. The prorated difference is charged now, and a declined card changes nothing
//           (`error_if_incomplete`), so an allowance is never granted on an unpaid invoice.
//   LESS    anything goes down, even if something else goes up. The WHOLE change waits for the end of the
//           period already paid for. Nothing is refunded or credited, because nothing paid for is lost.
//
// HOW "LESS" WAITS. A Stripe subscription schedule holds two phases: what is paid for now, to its end,
// then the new mix. Stripe puts the second phase's metadata on the subscription as that phase starts, and
// the ordinary `customer.subscription.updated` webhook then sets the plan and the purchased-allowance
// ledger from it. So `plan_mix` never names a mix that is not in force, and there is no job of ours to miss.
//
// NOTHING IS GRANTED HERE. The webhook (./space-subscriptions.ts) stays the one writer of the ledger, with
// Stripe's own event time, which is what orders its versions.
//
// REPEATS. Every write states the target, never a delta, so a double click or a retry after a lost answer
// settles on the same mix: the second read finds it in place, or an equal price prorates to nothing.

import 'server-only'
import type Stripe from 'stripe'
import { stripe } from './stripe'
import { planMixSellable } from '@/lib/pricing/settings'
import {
  decodePlanSelection,
  encodePlanSelection,
  planSelectionFromMetadata,
  PLAN_MIX_METADATA_KEY,
} from '@/lib/pricing/allocation-plan'
import { quote, type Plan } from '@/lib/apps/plan-preview'
import { FOUNDING_YEAR_METADATA_KEY } from './founding-year'
import { planMixOffer, type PlanMixOffer } from './space-plan-mix-checkout'
import { spaceLoadoutSellable, spaceStripeSubscriptionId } from './space-plan-checkout'
import { UNPAID_PLAN_REFUSAL } from './unpaid-plan'

/** Marks a schedule as ours, and holds the mix it will start, so another tool's schedule is never edited. */
const SCHEDULE_PURPOSE = 'plan_mix_change'
const NEXT_MIX_KEY = 'next_plan_mix'

export interface PlanMixState {
  /** The mix in force. */
  current: Plan
  monthlyCents: number
  interval: 'month' | 'year'
  /** A smaller mix already waiting for the end of the paid period, or null. */
  pending: { plan: Plan; startsAt: string } | null
}

export interface PlanMixChangeQuote {
  /** `keep` drops a waiting change and stays on the current mix. */
  when: 'now' | 'period_end' | 'keep'
  /** Charged now, in cents. Always 0 unless `when` is `now`. */
  dueNowCents: number
  /** The new mix's bill, in cents per interval. */
  recurringCents: number
  interval: 'month' | 'year'
  /** When the new mix starts (ISO), for `period_end`. */
  startsAt: string | null
}

type PlanMixChangeResult = { ok: true; quote: PlanMixChangeQuote } | { ok: false; error: string }

/** PURE: may this change start now, or does it wait for the end of the paid period? */
export function planMixChangeTiming(current: Plan, next: Plan): 'now' | 'period_end' {
  if (current.annual && !next.annual) return 'period_end'
  if (quote(next).monthly < quote(current).monthly) return 'period_end'
  // Compared as capacity, not as ledger rows: an unlimited allowance writes no row, so going from 35
  // Journeys to unlimited would read as losing 35.
  const [before, after] = [quote(current).capacity, quote(next).capacity]
  const losesLimit = Object.keys(before).some((key) => (after[key] ?? -1) < before[key]!)
  const losesAddOn = current.selected.some((key) => !next.selected.includes(key))
  return losesLimit || losesAddOn ? 'period_end' : 'now'
}

const NOT_ON_SALE = 'Plan mixes are not on sale yet.'
const idOf = (ref: string | { id: string } | null | undefined): string | null => (typeof ref === 'string' ? ref : ref?.id ?? null)
const iso = (seconds: number): string => new Date(seconds * 1000).toISOString()

interface LiveMix {
  sub: Stripe.Subscription
  line: Stripe.SubscriptionItem
  plan: Plan
  code: string
  schedule: Stripe.SubscriptionSchedule | null
  /** A smaller mix that has not started yet. */
  pending: { code: string; plan: Plan; startsAt: string } | null
}

/** The mix this Space pays for now, read from Stripe and proven to be this Space's. */
async function liveMix(spaceId: string): Promise<LiveMix | { error: string }> {
  const subId = await spaceStripeSubscriptionId(spaceId)
  if (!subId) return { error: 'This Space has no plan mix to change.' }
  const sub = (await stripe!.subscriptions.retrieve(subId, { expand: ['schedule'] })) as Stripe.Subscription
  const plan = planSelectionFromMetadata(sub.metadata)
  const code = plan && encodePlanSelection(plan)
  if (sub.metadata?.kind !== 'space_plan' || sub.metadata.space_id !== spaceId || !plan || !code) {
    return { error: 'This Space has no plan mix to change.' }
  }
  if (sub.metadata[FOUNDING_YEAR_METADATA_KEY]) {
    return { error: 'Your Founder plan is set for the founding year. Book a walkthrough and we will change it with you.' }
  }
  if (sub.status === 'unpaid') return { error: UNPAID_PLAN_REFUSAL }
  if (sub.status === 'past_due') {
    return { error: 'Your last payment did not go through. Update your card in Manage subscription, then change your mix.' }
  }
  if (sub.status !== 'active') return { error: 'This subscription has ended. Choose a plan to start a new one.' }
  if (sub.cancel_at_period_end || sub.cancel_at) {
    return { error: 'This plan is set to cancel. Turn that off in Manage subscription first.' }
  }
  // One line is the whole mix. Anything else was set up by hand, and guessing which line to price is not safe.
  const [line, ...others] = sub.items.data
  if (!line || others.length) return { error: 'This plan can’t be changed here. Book a walkthrough and we will sort it.' }
  const scheduleId = idOf(sub.schedule)
  const schedule = scheduleId ? ((await stripe!.subscriptionSchedules.retrieve(scheduleId)) as Stripe.SubscriptionSchedule) : null
  // An untagged one-phase schedule is ours, left by a run that stopped between its two calls.
  if (schedule && schedule.metadata?.purpose !== SCHEDULE_PURPOSE && schedule.phases.length > 1) {
    return { error: 'This plan can’t be changed here. Book a walkthrough and we will sort it.' }
  }
  return { sub, line, plan, code, schedule, pending: pendingOf(schedule) }
}

/** The mix a schedule has yet to start. Null once it has started: Stripe keeps a finished schedule
 *  attached for one more period, and that one no longer holds anything back. */
function pendingOf(schedule: Stripe.SubscriptionSchedule | null): LiveMix['pending'] {
  const code = schedule?.metadata?.[NEXT_MIX_KEY]
  const next = schedule?.phases[1]
  const plan = decodePlanSelection(code)
  return code && plan && next && next.start_date * 1000 > Date.now() ? { code, plan, startsAt: iso(next.start_date) } : null
}

/** What this Space pays for now and what is waiting, or null when there is no mix to change (including
 *  while the switch is off). authz-delegated: the caller already scoped the Space to its owner. */
export async function readSpacePlanMix(spaceId: string): Promise<PlanMixState | null> {
  if (!stripe || !(await planMixSellable())) return null
  const live = await liveMix(spaceId)
  if ('error' in live) return null
  return {
    current: live.plan,
    monthlyCents: quote(live.plan).monthly * 100,
    interval: live.plan.annual ? 'year' : 'month',
    pending: live.pending && { plan: live.pending.plan, startsAt: live.pending.startsAt },
  }
}

type Change = LiveMix & { offer: PlanMixOffer; when: PlanMixChangeQuote['when']; quoteBase: PlanMixChangeQuote }

async function planTheMixChange(spaceId: string, selection: unknown): Promise<Change | { error: string }> {
  // THE SWITCH, FIRST. While it is off this reads nothing and changes nothing.
  if (!stripe || !(await planMixSellable())) return { error: NOT_ON_SALE }
  const offer = planMixOffer(selection)
  if (!offer) return { error: 'That mix can’t be sold as a Space plan. Open the plan builder and choose a Space mix.' }
  if (!(await spaceLoadoutSellable(offer.plan))) return { error: 'That plan isn’t available yet.' }
  const live = await liveMix(spaceId)
  if ('error' in live) return live

  const { pending } = live
  const quoteBase: PlanMixChangeQuote = {
    when: 'now', dueNowCents: 0, recurringCents: offer.unitAmountCents, interval: offer.interval, startsAt: null,
  }
  if (offer.planCode === live.code) {
    if (!pending) return { error: 'You are already on this mix.' }
    return { ...live, offer, when: 'keep', quoteBase: { ...quoteBase, when: 'keep' } }
  }
  const when = planMixChangeTiming(live.plan, selection as Plan)
  if (when === 'period_end') {
    if (pending?.code === offer.planCode) return { error: 'That mix is already set to start at the end of the period you paid for.' }
    // A schedule restates the subscription, and one made by hand would lose a discount the crew applied.
    if (live.sub.discounts?.length) return { error: 'Your plan has a discount on it. Book a walkthrough and we will change it with you.' }
    const end = live.line.current_period_end
    return { ...live, offer, when, quoteBase: { ...quoteBase, when, startsAt: iso(end) } }
  }
  // Adding to a mix that is about to shrink is two answers at once. Ask for the first one.
  if (pending) {
    return { error: 'A smaller mix is waiting to start. Choose your current mix to keep it, then add to it.' }
  }
  return { ...live, offer, when, quoteBase }
}

/** The new line. Stripe wants an existing product here, so the mix keeps the one its checkout made. */
const priceDataFor = (c: Change) => ({
  currency: c.line.price.currency,
  product: idOf(c.line.price.product as string | { id: string })!,
  unit_amount: c.offer.unitAmountCents,
  recurring: { interval: c.offer.interval },
})

const metadataFor = (c: Change): Record<string, string> => ({
  ...c.sub.metadata,
  plan: c.offer.plan,
  billing_interval: c.offer.interval,
  [PLAN_MIX_METADATA_KEY]: c.offer.planCode,
})

/** What the change costs and when it starts. Changes nothing. Owner-gated by the caller. */
export async function quoteSpacePlanMixChange(spaceId: string, selection: unknown): Promise<PlanMixChangeResult> {
  const c = await planTheMixChange(spaceId, selection)
  if ('error' in c) return { ok: false, error: c.error }
  if (c.when !== 'now') return { ok: true, quote: c.quoteBase }
  const preview = await stripe!.invoices.createPreview({
    customer: idOf(c.sub.customer as string | { id: string })!,
    subscription: c.sub.id,
    subscription_details: { items: [{ id: c.line.id, price_data: priceDataFor(c) }], proration_behavior: 'always_invoice' },
  })
  return { ok: true, quote: { ...c.quoteBase, dueNowCents: Math.max(0, preview.amount_due ?? 0) } }
}

/** Make the change. Owner-gated by the caller. A throw means Stripe could not be reached. */
export async function applySpacePlanMixChange(spaceId: string, selection: unknown): Promise<PlanMixChangeResult> {
  const c = await planTheMixChange(spaceId, selection)
  if ('error' in c) return { ok: false, error: c.error }

  if (c.when === 'keep') {
    await stripe!.subscriptionSchedules.release(c.schedule!.id)
    return { ok: true, quote: c.quoteBase }
  }

  // A schedule with nothing left to start would still overwrite what is set next. Let it go first.
  if (c.schedule && !c.pending) await stripe!.subscriptionSchedules.release(c.schedule.id)

  if (c.when === 'now') {
    try {
      await stripe!.subscriptions.update(c.sub.id, {
        items: [{ id: c.line.id, price_data: priceDataFor(c) }],
        proration_behavior: 'always_invoice',
        payment_behavior: 'error_if_incomplete',
        metadata: metadataFor(c),
      })
    } catch (err) {
      console.error('[space-plan-mix-change] Stripe refused the change', { spaceId, err })
      const declined = (err as { code?: string })?.code === 'card_declined'
      return {
        ok: false,
        error: declined
          ? 'Your card was declined, so your mix has not changed. Update it in Manage subscription and try again.'
          : 'We could not confirm that change. Reload this page to see your current mix before you try again.',
      }
    }
    return { ok: true, quote: c.quoteBase }
  }

  const schedule =
    (c.pending && c.schedule) ||
    ((await stripe!.subscriptionSchedules.create({ from_subscription: c.sub.id })) as Stripe.SubscriptionSchedule)
  const paidFor = schedule.phases[0]!
  await stripe!.subscriptionSchedules.update(schedule.id, {
    end_behavior: 'release',
    metadata: { purpose: SCHEDULE_PURPOSE, space_id: spaceId, [NEXT_MIX_KEY]: c.offer.planCode },
    proration_behavior: 'none',
    phases: [
      {
        items: [{ price: c.line.price.id, quantity: 1 }],
        start_date: paidFor.start_date,
        end_date: c.line.current_period_end,
        metadata: c.sub.metadata,
        proration_behavior: 'none',
      },
      {
        items: [{ price_data: priceDataFor(c), quantity: 1 }],
        duration: { interval: c.offer.interval, interval_count: 1 },
        metadata: metadataFor(c),
        proration_behavior: 'none',
      },
    ],
  })
  return { ok: true, quote: c.quoteBase }
}
