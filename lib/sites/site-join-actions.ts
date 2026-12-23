'use server'

import { headers } from 'next/headers'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { getMyProfileId } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import { onPageCheckoutAvailable } from '@/lib/billing/stripe-browser'
import { createSpaceMembershipCheckout } from '@/lib/billing/space-membership-checkout'
import { getSiteSpace } from '@/lib/sites/site-cache'
import { boundSiteDomain } from '@/lib/sites/site-domain'
import { siteBaseUrl } from '@/lib/sites/seo'
import { appOrigin } from '@/lib/sites/host'
import type { BillingInterval } from '@/lib/spaces/membership-pricing'

// JOIN A MEMBERSHIP ON THE SPACE WEBSITE (LIVE-3880). The site's /join/<tier> page calls this with the visitor's email,
// and the visitor pays in the on-page form, so joining one of a Space's memberships never leaves the site (owner
// 2026-12-15). A signed-in caller is joined as themselves; anyone else as a guest whose membership their account takes
// over at sign-in once the address is proven (claim_guest_memberships).
//
// WHERE THE AUTHORITY IS: not here. createSpaceMembershipCheckout re-reads the tier and the Space, refuses a
// tier that is not active or not this Space's, and holds the payments, sandbox and payout gates. The return pages
// are built HERE from the Space's own site address, never taken from the caller, so a checkout cannot be pointed at
// another site. This file is the honeypot, the rate limit and the email shape, the same three the guest ticket door has.

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** Why a join could not start, in the visitor's words. Every reason the checkout can return has a line. */
const REASON_LINE: Record<string, string> = {
  already_subscribed: 'You already have a subscription here. Check your current membership before starting another.',
  error: 'We could not start checkout. Sign in to check your membership before trying again.',
  billing_off: 'Joining online is not open yet. Please get in touch and we will set you up.',
  payments_plan: 'Joining online is not open yet. Please get in touch and we will set you up.',
  no_owner_payouts: 'Joining online is not open yet. Please get in touch and we will set you up.',
  not_payable: 'Joining online is not open yet. Please get in touch and we will set you up.',
  tier_not_found: 'That membership is no longer offered.',
  free_tier: 'That membership is free. Please get in touch and we will add you.',
  no_annual_price: 'That membership is monthly only.',
  tier_full: 'That membership is full right now. Please get in touch to hear when a place opens.',
}

export async function startSiteMembershipJoin(input: {
  spaceSlug: string
  tierId: string
  email: string
  interval?: BillingInterval
  /** Honeypot. A real person never sees this field. */
  company?: string
  /** Set by a form whose on-page checkout failed, to ask for the hosted page instead. */
  forceHosted?: boolean
}): Promise<ActionResult<{ url?: string; clientSecret?: string; sessionId?: string }>> {
  if ((input.company || '').trim() !== '') return ok({})

  const hdrs = await headers()
  const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('site_membership_join', ip, 5, '10 m'))) {
    return fail('Too many tries. Please wait a few minutes and try again.')
  }

  const space = await getSiteSpace(input.spaceSlug)
  if (!space) return fail('That membership is no longer offered.')

  const memberId = await getMyProfileId()
  const email = (input.email || '').trim().toLowerCase()
  if (!memberId && !EMAIL_RE.test(email)) return fail('Please enter a valid email address.')

  const base = siteBaseUrl(space.slug, await boundSiteDomain(space), appOrigin())
  const page = `${base}/join/${encodeURIComponent(input.tierId)}`
  const r = await createSpaceMembershipCheckout(space.id, input.tierId, memberId, input.interval === 'year' ? 'year' : 'month', {
    ui: input.forceHosted ? 'hosted' : onPageCheckoutAvailable() ? 'elements' : 'hosted',
    ...(memberId ? {} : { guestEmail: email }),
    returnTo: { successUrl: `${page}?joined=1&session_id={CHECKOUT_SESSION_ID}`, cancelUrl: page },
  })
  if (r.clientSecret) return ok({ clientSecret: r.clientSecret, sessionId: r.sessionId })
  if (r.url) return ok({ url: r.url, sessionId: r.sessionId })
  return fail(REASON_LINE[r.reason ?? ''] ?? 'Could not start checkout. Please try again.')
}
