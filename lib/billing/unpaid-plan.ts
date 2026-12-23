// A Space whose plan ended because the payment never went through (LIVE-4673). Stripe has stopped trying but the
// subscription is still open, so the owner cannot start a second one beside it: they pay the open invoice, or
// cancel it and choose again. Server-only.
import 'server-only'
import { stripe } from './stripe'
import { spaceStripeSubscriptionId } from './space-plan-checkout'

export const UNPAID_PLAN_REFUSAL =
  'Your last plan ended because the payment did not go through. Open Manage subscription and pay the open invoice to bring it back, or cancel it there before you choose another plan.'

/** Is this Space's subscription the one Stripe gave up collecting? For wording only, so an unreadable answer is
 *  no. authz-delegated: the caller already scoped the Space to its owner. */
export async function spacePlanEndedUnpaid(spaceId: string): Promise<boolean> {
  try {
    const subId = await spaceStripeSubscriptionId(spaceId)
    if (!subId || !stripe) return false
    const sub = (await stripe.subscriptions.retrieve(subId)) as { status?: string }
    return sub.status === 'unpaid'
  } catch (err) {
    console.error('[unpaid-plan] subscription unreadable', { spaceId, err })
    return false
  }
}
