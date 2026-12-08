// THE BILLING PORTAL CONFIGURATION (LIVE-3250). MONEY CODE. Server-only.
//
// 🔴 WHY THIS EXISTS. A Stripe billing portal session in live mode needs a saved portal configuration, and the
// live account had none (GET /v1/billing_portal/configurations returned an empty list on 2026-12-08). Without
// one Stripe refuses `billingPortal.sessions.create`, so every "Manage subscription" button (a Crew member on
// /settings/billing, a Space owner on Plan and usage) ended in an error: no card update, no invoices, and no
// way to cancel. So the configuration is now OWNED HERE, in code, rather than living as dashboard state that
// nobody can review: found by its metadata stamp, created once when it is missing, and passed explicitly on
// every portal session.
//
// WHAT THE PORTAL MAY DO: update the card and the billing email, read past invoices, and cancel at the end of
// the paid period. It does NOT change plans. A plan or interval switch prices a Founding Year, a locked rate and
// the add-ons Frequency bundles into Collective, which the portal cannot know about, so plan changes stay on
// Frequency's own pages. A Founding Year subscription is `trialing` until February 1, 2028 (it is NOT a trial;
// see ./founding-year.ts): letting the portal switch it would hand out Collective free until then.

import 'server-only'
import { stripe, appUrl } from '@/lib/billing/stripe'

/** The metadata stamp that names Frequency's own configuration. Bump the version to mint a new one when the
 *  features below change: an existing configuration is never silently edited under a live session. */
export const PORTAL_CONFIG_STAMP = { key: 'frequency_portal', value: 'manage-v1' } as const

/** The configuration's features, as Stripe spells them. PURE, exported for the test. */
export function portalConfigurationParams(origin: string) {
  return {
    business_profile: {
      headline: 'Frequency: manage your plan',
      privacy_policy_url: `${origin}/privacy`,
      terms_of_service_url: `${origin}/terms`,
    },
    features: {
      customer_update: { enabled: true, allowed_updates: ['email', 'name', 'address'] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: {
        enabled: true,
        // At the end of what they already paid for: nobody loses days they bought, and nothing is refunded
        // by a click (refunds stay with the owner).
        mode: 'at_period_end',
        proration_behavior: 'none',
        cancellation_reason: {
          enabled: true,
          options: ['too_expensive', 'missing_features', 'switched_service', 'unused', 'other'],
        },
      },
      subscription_update: { enabled: false },
    },
    metadata: { [PORTAL_CONFIG_STAMP.key]: PORTAL_CONFIG_STAMP.value },
  }
}

let cached: Promise<string | null> | null = null

async function findOrCreate(): Promise<string | null> {
  if (!stripe) return null
  const list = (await stripe.billingPortal.configurations.list({ active: true, limit: 100 })) as {
    data: { id: string; metadata?: Record<string, string> | null }[]
  }
  const mine = list.data.find((c) => c.metadata?.[PORTAL_CONFIG_STAMP.key] === PORTAL_CONFIG_STAMP.value)
  if (mine) return mine.id
  const created = (await stripe.billingPortal.configurations.create(portalConfigurationParams(appUrl()))) as { id: string }
  return created.id
}

/** The id of Frequency's portal configuration, created on first use. Null when Stripe is not configured. A
 *  failed read is not cached, so the next click tries again rather than staying broken until a redeploy. */
export async function portalConfigurationId(): Promise<string | null> {
  if (!cached) {
    cached = findOrCreate().catch((err) => {
      cached = null
      throw err
    })
  }
  return cached
}
