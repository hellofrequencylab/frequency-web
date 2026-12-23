// Send the trial-ending notice for a Space plan subscription (LIVE-1132). Called from the Stripe webhook on
// customer.subscription.trial_will_end. Best-effort and idempotent: the outbox dedupes on the subscription id,
// so a Stripe redelivery sends one email. The webhook passes in its own service-role client, so this file
// adds no new RLS bypass of its own. A subscription that is not a Space plan is ignored (members and
// bundles have their own paths).
import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { enqueueEmail } from '@/lib/email'
import { buildTrialEndingEmail } from '@/lib/billing/trial-ending-email'
import { asSpacePlan, SPACE_PLAN_LABEL } from '@/lib/pricing/plans'
import { isFoundingYearMetadata } from './founding-year'

function trialEndLabel(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

/** The first charge as "$49 a month", summed over the subscription's items. Null when any item has no
 *  readable price, so the email never states a guessed amount (LIVE-1132 follow-up, EMAIL-095). Null too
 *  when a discount is attached (a welcome or Network coupon): list prices would overstate the charge
 *  (EMAIL-102), and the email reads fine without the amount. */
export function trialAmountLabel(sub: Pick<Stripe.Subscription, 'items'> & { discounts?: unknown[] | null; discount?: unknown }): string | null {
  if ((Array.isArray(sub.discounts) && sub.discounts.length > 0) || sub.discount) return null
  const items = sub.items?.data ?? []
  if (items.length === 0) return null
  let cents = 0
  let interval: string | null = null
  for (const it of items) {
    const amount = it.price?.unit_amount
    if (typeof amount !== 'number') return null
    cents += amount * (it.quantity ?? 1)
    interval = interval ?? it.price?.recurring?.interval ?? null
  }
  const dollars = cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`
  return interval ? `${dollars} a ${interval}` : dollars
}

/** Who to write to about a Space's plan, and where they manage it. Null when the owner cannot be reached. */
export async function spacePlanOwner(
  spaceId: string,
  admin: SupabaseClient,
): Promise<{ to: string; spaceName: string; greetingName: string | null; billingUrl: string } | null> {
  const { data: spaceData } = await admin
    .from('spaces')
    .select('id, name, slug, owner_profile_id')
    .eq('id', spaceId)
    .maybeSingle()
  const space = spaceData as { name: string | null; slug: string | null; owner_profile_id: string | null } | null
  if (!space?.owner_profile_id) return null
  const { data: profileData } = await admin
    .from('profiles')
    .select('display_name, auth_user_id')
    .eq('id', space.owner_profile_id)
    .maybeSingle()
  const profile = profileData as { display_name: string | null; auth_user_id: string | null } | null
  if (!profile?.auth_user_id) return null
  const { data: { user } } = await admin.auth.admin.getUserById(profile.auth_user_id)
  if (!user?.email) return null
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
  return {
    to: user.email,
    spaceName: space.name ?? 'your space',
    greetingName: profile.display_name,
    billingUrl: space.slug ? `${appUrl}/spaces/${space.slug}/settings/billing` : appUrl,
  }
}

export async function notifyTrialEnding(sub: Stripe.Subscription, admin: SupabaseClient): Promise<boolean> {
  const spaceId = sub.metadata?.space_id
  if (!spaceId || !sub.trial_end) return false
  // A Founding Year is paid up front; its `trial_end` is the renewal date, not a trial (LIVE-2541).
  if (isFoundingYearMetadata(sub.metadata)) return false
  try {
    const owner = await spacePlanOwner(spaceId, admin)
    if (!owner) return false
    await enqueueEmail(
      buildTrialEndingEmail({
        ...owner,
        planLabel: SPACE_PLAN_LABEL[asSpacePlan(sub.metadata?.plan)],
        trialEndLabel: trialEndLabel(sub.trial_end),
        amountLabel: trialAmountLabel(sub),
      }),
      { dedupeKey: `trial_will_end:${sub.id}` },
    )
    return true
  } catch (e) {
    console.error('[trial-ending]', spaceId, e)
    return false
  }
}
