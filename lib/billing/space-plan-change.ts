// SWITCHING A PAYING SPACE'S PLAN, ON FREQUENCY (LIVE-3251). MONEY CODE. Server-only.
//
// A Space that already pays changes plan or interval ON ITS EXISTING SUBSCRIPTION, never by a second checkout
// (LIVE-3250 refuses that). The Stripe portal cannot do it for us: it knows nothing of the Founding Year, a
// locked rate, or that Collective bundles the add-ons Business buys separately. So the switch is priced here,
// by the same resolver the first checkout uses (planChangeBasePriceId), shown to the owner as a quote, and
// applied only when they confirm.
//
//   UPGRADE   (more per year, or monthly to yearly): charged now for the difference, prorated
//             (`always_invoice`), and refused if the card declines (`error_if_incomplete`), so a plan is never
//             granted on an unpaid invoice.
//   DOWNGRADE (less per year, or yearly to monthly): takes effect now; the unused time becomes credit on the
//             next bill (`create_prorations`). Nothing is refunded by a click.
//
// 🔴 FOUNDERS ARE REFUSED. A Founding Year (and a monthly Founding Business) is `trialing` until its paid
// period starts (./founding-year.ts): prorating against that trial would hand out Collective for free until
// 2028. Founders change plan with the crew.

import 'server-only'
import type Stripe from 'stripe'
import { stripe } from './stripe'
import { FOUNDING_YEAR_METADATA_KEY } from './founding-year'
import { UNPAID_PLAN_REFUSAL } from './unpaid-plan'
import { planChangeBasePriceId, spaceStripeSubscriptionId, subscriptionStillBills } from './space-plan-checkout'
import { reconciledItemsFromSubscription } from './space-subscription-items'
import { routeSpaceSubscription } from './space-subscriptions'
import type { BillingInterval } from './pricing-keys'

export type ChangeablePlan = 'business' | 'collective' | 'nonprofit' | 'nonprofit_collective'
export const CHANGEABLE_PLANS: readonly ChangeablePlan[] = ['business', 'collective', 'nonprofit', 'nonprofit_collective']

/** The item keys that are a Space's BASE plan (one per subscription). Everything else is an add-on. */
const BASE_ITEM_KEYS = new Set(['business', 'base', 'collective', 'nonprofit_collective', 'nonprofit_seat', 'organization', 'independent', 'network'])

/** Collective (and its Non Profit twin) include Vera AI and the custom domain, so a switch onto it drops them. */
const BUNDLES_ADDONS = new Set<ChangeablePlan>(['collective', 'nonprofit_collective'])

export interface PlanChangeQuote {
  /** Charged now for an upgrade (cents, after proration). 0 for a downgrade or during a 14-day trial. */
  dueNowCents: number
  /** The new plan's recurring price, in cents per interval. */
  recurringCents: number
  interval: BillingInterval
  direction: 'upgrade' | 'downgrade'
}

type PlanChangeResult = { ok: true; quote: PlanChangeQuote } | { ok: false; error: string }

/** PURE: a yearly figure for comparing a monthly and a yearly price. */
function perYear(unitCents: number, interval: BillingInterval): number {
  return interval === 'year' ? unitCents : unitCents * 12
}

/** PURE: an upgrade costs more per year, or moves monthly to yearly at the same yearly cost or more. Exported
 *  for the test. */
export function changeDirection(
  current: { unitCents: number; interval: BillingInterval },
  next: { unitCents: number; interval: BillingInterval },
): 'upgrade' | 'downgrade' {
  const a = perYear(current.unitCents, current.interval)
  const b = perYear(next.unitCents, next.interval)
  if (b > a) return 'upgrade'
  if (b === a && current.interval === 'month' && next.interval === 'year') return 'upgrade'
  return 'downgrade'
}

interface Plan {
  sub: Stripe.Subscription
  items: Stripe.SubscriptionUpdateParams.Item[]
  proration: 'always_invoice' | 'create_prorations'
  quoteBase: Omit<PlanChangeQuote, 'dueNowCents'>
  plan: ChangeablePlan
}

async function planTheChange(spaceId: string, plan: ChangeablePlan, interval: BillingInterval): Promise<Plan | { error: string }> {
  if (!stripe) return { error: 'Billing isn’t available right now.' }
  if (!CHANGEABLE_PLANS.includes(plan)) return { error: 'That plan is changed with the crew. Book a walkthrough and we will sort it.' }
  const subId = await spaceStripeSubscriptionId(spaceId)
  if (!subId) return { error: 'This Space has no subscription to change.' }
  const sub = (await stripe.subscriptions.retrieve(subId, { expand: ['items.data.price'] })) as Stripe.Subscription
  if (sub.status === 'unpaid') return { error: UNPAID_PLAN_REFUSAL }
  if (!subscriptionStillBills(sub.status)) return { error: 'This subscription has ended. Choose a plan to start a new one.' }
  if (sub.metadata?.[FOUNDING_YEAR_METADATA_KEY]) {
    return { error: 'Your Founder plan is set for the founding year. Book a walkthrough and we will change it with you.' }
  }
  if (sub.cancel_at_period_end) return { error: 'This plan is set to cancel. Turn that off in Manage subscription first.' }

  const reconciled = reconciledItemsFromSubscription(sub)
  const base = reconciled.find((i) => BASE_ITEM_KEYS.has(i.itemKey))
  const baseLine = sub.items.data.find((l) => l.id === base?.stripeSubscriptionItemId)
  if (!base || !baseLine) return { error: 'This plan can’t be changed here. Book a walkthrough and we will sort it.' }
  if (base.itemKey === 'network' || base.itemKey === 'independent') {
    return { error: 'That plan is changed with the crew. Book a walkthrough and we will sort it.' }
  }

  const priceId = await planChangeBasePriceId(spaceId, plan, interval)
  if (!priceId) return { error: 'That plan isn’t available yet.' }
  if (priceId === baseLine.price.id) return { error: 'You are already on this plan.' }
  const next = (await stripe.prices.retrieve(priceId)) as Stripe.Price
  const nextUnit = typeof next.unit_amount === 'number' ? next.unit_amount : null
  const currentUnit = typeof baseLine.price.unit_amount === 'number' ? baseLine.price.unit_amount : null
  if (nextUnit === null || currentUnit === null) return { error: 'That plan can’t be priced right now. Try again in a minute.' }

  const currentInterval: BillingInterval = baseLine.price.recurring?.interval === 'year' ? 'year' : 'month'
  const direction = changeDirection({ unitCents: currentUnit, interval: currentInterval }, { unitCents: nextUnit, interval })

  const items: Stripe.SubscriptionUpdateParams.Item[] = [{ id: baseLine.id, price: priceId }]
  for (const line of reconciled) {
    if (line === base || !line.stripeSubscriptionItemId) continue
    // Collective bundles the add-ons; on any other plan an add-on follows the new interval or it would bill on
    // a different cycle from the plan (Stripe refuses mixed intervals on one subscription).
    if (BUNDLES_ADDONS.has(plan) || line.interval !== interval) items.push({ id: line.stripeSubscriptionItemId, deleted: true })
  }

  return {
    sub,
    items,
    proration: direction === 'upgrade' ? 'always_invoice' : 'create_prorations',
    quoteBase: { recurringCents: nextUnit, interval, direction },
    plan,
  }
}

/** What switching would cost now, without changing anything. Owner-gated by the caller. */
export async function quoteSpacePlanChange(spaceId: string, plan: ChangeablePlan, interval: BillingInterval): Promise<PlanChangeResult> {
  const p = await planTheChange(spaceId, plan, interval)
  if ('error' in p) return { ok: false, error: p.error }
  if (p.proration === 'create_prorations') return { ok: true, quote: { ...p.quoteBase, dueNowCents: 0 } }
  const customer = typeof p.sub.customer === 'string' ? p.sub.customer : p.sub.customer.id
  const preview = (await stripe!.invoices.createPreview({
    customer,
    subscription: p.sub.id,
    subscription_details: { items: p.items, proration_behavior: p.proration },
  })) as { amount_due?: number }
  return { ok: true, quote: { ...p.quoteBase, dueNowCents: Math.max(0, preview.amount_due ?? 0) } }
}

/** Switch the plan now, on the existing subscription, then reconcile the Space at once rather than waiting on
 *  the webhook (which runs the same reconciler and is idempotent). Owner-gated by the caller. */
export async function applySpacePlanChange(spaceId: string, plan: ChangeablePlan, interval: BillingInterval): Promise<PlanChangeResult> {
  const p = await planTheChange(spaceId, plan, interval)
  if ('error' in p) return { ok: false, error: p.error }
  let updated: Stripe.Subscription
  try {
    updated = (await stripe!.subscriptions.update(p.sub.id, {
      items: p.items,
      proration_behavior: p.proration,
      // An upgrade is paid before it is granted: a declined card leaves the old plan in place.
      ...(p.proration === 'always_invoice' ? { payment_behavior: 'error_if_incomplete' as const } : {}),
      metadata: { ...(p.sub.metadata ?? {}), plan: p.plan, billing_interval: interval },
    })) as Stripe.Subscription
  } catch (err) {
    console.error('[space-plan-change] Stripe refused the switch', { spaceId, plan, interval, err })
    const msg = (err as { code?: string })?.code === 'card_declined' ? 'Your card was declined. Update it in Manage subscription and try again.' : 'Stripe couldn’t switch the plan. Nothing changed. Try again in a minute.'
    return { ok: false, error: msg }
  }
  await routeSpaceSubscription(updated)
  return { ok: true, quote: { ...p.quoteBase, dueNowCents: 0 } }
}
