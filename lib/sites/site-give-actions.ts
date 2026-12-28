'use server'

import { headers } from 'next/headers'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { getMyProfileId } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import { onPageCheckoutAvailable } from '@/lib/billing/stripe-browser'
import { createSpaceDonationCheckout, recordSpaceDonationFromSessionId } from '@/lib/billing/space-donation-checkout'
import { getSiteSpace } from '@/lib/sites/site-cache'
import { boundSiteDomain } from '@/lib/sites/site-domain'
import { siteBaseUrl } from '@/lib/sites/seo'
import { appOrigin } from '@/lib/sites/host'
import { SITE_GIVE_SLUG } from '@/lib/sites/site-give'

// GIVE ON THE SPACE WEBSITE (LIVE-4895, Theme Kit feature map: Donations -> the Give page). The site's /give page calls
// this with an amount and the visitor's email, and the visitor pays in the on-page form, so a gift never leaves the site
// (owner 2026-12-15: every feature "stays ON the site"). A signed-in caller gives as themselves; anyone else as a guest
// whose email is the receipt address.
//
// WHERE THE AUTHORITY IS: createSpaceDonationCheckout re-reads the Space and its ACTIVE ask, holds the paying-account,
// sandbox and payout gates, and writes the pending gift. This file adds the honeypot, the rate limit and the email shape,
// and builds the return pages HERE from the Space's own site address, never from the caller, so a gift cannot be pointed
// at another site.

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export async function startSiteGiveCheckout(input: {
  spaceSlug: string
  amountCents: number
  email: string
  message?: string
  /** Honeypot. A real person never sees this field. */
  company?: string
  /** Set by a form whose on-page checkout failed, to ask for the hosted page instead. */
  forceHosted?: boolean
}): Promise<ActionResult<{ url?: string; clientSecret?: string; sessionId?: string }>> {
  if ((input.company || '').trim() !== '') return ok({})

  const hdrs = await headers()
  const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('site_give_checkout', ip, 5, '10 m'))) return fail('Too many tries. Please wait a few minutes and try again.')

  const space = await getSiteSpace(input.spaceSlug)
  if (!space) return fail('This fund is not open right now.')
  const donorProfileId = await getMyProfileId()
  const email = (input.email || '').trim().toLowerCase()
  if (!donorProfileId && !EMAIL_RE.test(email)) return fail('Please enter a valid email address.')

  const page = `${siteBaseUrl(space.slug, await boundSiteDomain(space), appOrigin())}/${SITE_GIVE_SLUG}`
  // authz-delegated: giving needs no permission; the checkout checks the fund is open and can be paid.
  const r = await createSpaceDonationCheckout({
    spaceId: space.id,
    amountCents: Math.round(Number(input.amountCents)),
    donorProfileId,
    guestEmail: donorProfileId ? null : email,
    message: (input.message ?? '').slice(0, 280) || null,
    ui: input.forceHosted ? 'hosted' : onPageCheckoutAvailable() ? 'elements' : 'hosted',
    returnTo: { successUrl: `${page}?gave=1&session_id={CHECKOUT_SESSION_ID}`, cancelUrl: page },
  })
  if (r.clientSecret) return ok({ clientSecret: r.clientSecret, sessionId: r.sessionId })
  if (r.url) return ok({ url: r.url })
  return fail(r.error ?? 'Could not start your gift. Please try again.')
}

/** Settle a gift the moment it is paid on the site. The webhook stays the guarantee.
 *  authz-ok: Stripe is the authority. recordSpaceDonationFromSessionId re-fetches the session and only settles a paid
 *  space_donation, which the webhook does unprompted seconds later. Never throws: the donor has already paid. */
export async function settleSiteGift(sessionId: string): Promise<{ settled: boolean }> {
  if (!sessionId || !sessionId.startsWith('cs_')) return { settled: false }
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await rateLimitOk('settle_donation', ip, 30, '1 m', { whenUnconfigured: 'allow' }))) return { settled: false }
  try {
    return { settled: (await recordSpaceDonationFromSessionId(sessionId)) != null }
  } catch (e) {
    console.error('[site-give] on-page settle failed; the webhook is now the only path', e)
    return { settled: false }
  }
}
