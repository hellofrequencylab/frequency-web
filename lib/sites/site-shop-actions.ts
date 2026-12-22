'use server'

import { headers } from 'next/headers'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { getMyProfileId } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import { onPageCheckoutAvailable } from '@/lib/billing/stripe-browser'
import { createCommerceCheckout, deliveriesForSession, recordCommerceOrderFromSessionId } from '@/lib/commerce/checkout'
import type { OrderDelivery } from '@/lib/commerce/digital-delivery'
import { getProduct } from '@/lib/commerce/products'
import { formatPriceCents } from '@/lib/commerce/types'
import { getSiteSpace } from '@/lib/sites/site-cache'
import { boundSiteDomain } from '@/lib/sites/site-domain'
import { siteBaseUrl } from '@/lib/sites/seo'
import { appOrigin } from '@/lib/sites/host'
import { SITE_PRODUCT_ID_RE, siteProductPath } from '@/lib/sites/site-shop'

// BUY A PRODUCT ON THE SPACE WEBSITE (LIVE-3882). The site's /shop/<product> page calls this with the visitor's email
// and the visitor pays in the on-page form, so buying a package or a gift card never leaves the site (owner 2026-12-15).
// A signed-in caller buys as themselves; anyone else as a guest, whose order their account takes over at sign-in once
// the address is proven (claim_guest_orders, lib/commerce/claim-guest-orders-on-sign-in.ts).
//
// WHERE THE AUTHORITY IS: createCommerceCheckout re-reads the product and its option, refuses anything not on sale,
// holds the payments and payout gates and writes the order. This file adds the honeypot, the rate limit, the email
// shape and ONE check of its own: the product is this Space's, so a site can only ever sell its own Space's products.
// The return pages are built HERE from the Space's own site address, never taken from the caller, so a checkout
// cannot be pointed at another site.

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const GONE = 'That is no longer for sale here.'

export async function startSiteProductCheckout(input: {
  spaceSlug: string
  productId: string
  variantId?: string | null
  email: string
  /** Honeypot. A real person never sees this field. */
  company?: string
  /** Set by a form whose on-page checkout failed, to ask for the hosted page instead. */
  forceHosted?: boolean
  /** A gift card code this Space issued (SCAN-1465). Optional; blank means none. */
  giftCode?: string
}): Promise<ActionResult<{ url?: string; clientSecret?: string; sessionId?: string; collectShipping?: boolean; chargeLabel?: string; giftLabel?: string }>> {
  // Silent for the honeypot, claiming nothing (the guest ticket door's rule).
  if ((input.company || '').trim() !== '') return ok({})

  const hdrs = await headers()
  const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('site_product_checkout', ip, 5, '10 m'))) {
    return fail('Too many tries. Please wait a few minutes and try again.')
  }

  if (!SITE_PRODUCT_ID_RE.test(input.productId || '')) return fail(GONE)
  const space = await getSiteSpace(input.spaceSlug)
  if (!space) return fail(GONE)
  // authz-ok: a public purchase door. The product must be an active product of THIS Space; the checkout re-checks
  // its status, its option and the seller's payout readiness before any money moves.
  const product = await getProduct(input.productId)
  if (!product || product.ownerKind !== 'space' || product.ownerSpaceId !== space.id || product.status !== 'active') return fail(GONE)

  const buyerProfileId = await getMyProfileId()
  const email = (input.email || '').trim().toLowerCase()
  if (!buyerProfileId && !EMAIL_RE.test(email)) return fail('Please enter a valid email address.')

  const base = siteBaseUrl(space.slug, await boundSiteDomain(space), appOrigin())
  const page = `${base}${siteProductPath(product.id)}`
  const r = await createCommerceCheckout({
    ...(buyerProfileId ? { buyerProfileId } : { guestEmail: email }),
    items: [{ productId: product.id, variantId: input.variantId ?? null, qty: 1 }],
    ui: input.forceHosted ? 'hosted' : onPageCheckoutAvailable() ? 'elements' : 'hosted',
    returnTo: { successUrl: `${page}?bought=1&session_id={CHECKOUT_SESSION_ID}`, cancelUrl: page },
    ...(input.giftCode?.trim() ? { giftCode: input.giftCode.trim().slice(0, 40) } : {}),
  })
  if (r.error) return fail(r.error === 'Sign in to buy this.' ? 'This one cannot be bought online yet. Please get in touch and we will set you up.' : r.error)
  // With a gift card, the card form shows what is left to pay and what the gift card covered.
  const giftLabels = r.giftCents && r.chargeCents != null
    ? { chargeLabel: formatPriceCents(r.chargeCents, product.currency), giftLabel: formatPriceCents(r.giftCents, product.currency) }
    : {}
  if (r.clientSecret) return ok({ clientSecret: r.clientSecret, sessionId: r.sessionId, collectShipping: r.collectShipping, ...giftLabels })
  if (r.url) return ok({ url: r.url })
  return fail('Could not start checkout. Please try again.')
}

/** Settle a product order the moment it is paid on the site, and hand back what it delivers (a gift card code, a
 *  link). The same fast path the app's own buy control runs; the webhook stays the guarantee.
 *  authz-ok: Stripe is the authority. recordCommerceOrderFromSessionId re-fetches the session from Stripe and only
 *  settles one that is a paid commerce order, which the webhook does unprompted seconds later. The limiter stops
 *  the answer being used to guess session ids. Never throws: the buyer has already paid. */
export async function settleSiteProductOrder(sessionId: string): Promise<{ settled: boolean; deliveries?: OrderDelivery[] }> {
  if (!sessionId || !sessionId.startsWith('cs_')) return { settled: false }
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await rateLimitOk('settle_commerce_order', ip, 30, '1 m', { whenUnconfigured: 'allow' }))) return { settled: false }
  try {
    const settled = await recordCommerceOrderFromSessionId(sessionId)
    const deliveries = await deliveriesForSession(sessionId).catch((err: unknown) => {
      console.error('[site-shop] could not read the order hand-over for the confirmation', err)
      return [] as OrderDelivery[]
    })
    return deliveries.length ? { settled, deliveries } : { settled }
  } catch (e) {
    console.error('[site-shop] on-page settle failed; the webhook is now the only path', e)
    return { settled: false }
  }
}
