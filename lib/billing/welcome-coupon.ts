import 'server-only'

// THE WELCOME OFFER COUPON (owner cards 2026-12-01, LIVE-2660). One Stripe coupon, 10% off for 12 months,
// limited to the Business and Collective products. Repeating for 12 months covers twelve monthly invoices,
// or the first yearly invoice, even after the 14-day trial; the renewal is list.
//
// It is applied by the server on the Checkout Session only while the owner's welcome clock is live
// (lib/offers/operator-offer-server.ts operatorOfferLive). There is no promotion code, so it cannot be
// typed in or shared. It is created on first use with a fixed id, so its definition lives here in review
// rather than in someone's dashboard clicks; a later call finds it and reuses it.

import { stripe } from './stripe'
import { loadStripePriceMap } from './pricing-prices'
import { WELCOME_OFFER } from '@/lib/offers/operator-offer'
import { log } from '@/lib/log'

/** The pricing keys whose Stripe products the coupon may discount (both variants, both intervals). */
const WELCOME_PRICE_KEYS = [
  'business_base_month',
  'business_base_month_list',
  'business_base_year',
  'business_base_year_list',
  'collective_base_month',
  'collective_base_month_list',
  'collective_base_year',
  'collective_base_year_list',
] as const

/** The welcome coupon's id, created when missing. Null when Stripe is not configured or the coupon
 *  cannot be read or made: the caller then refuses the checkout rather than sell without the promised
 *  discount. Logged, so a refusal is never silent. */
export async function ensureWelcomeCoupon(): Promise<string | null> {
  if (!stripe) return null
  const id = WELCOME_OFFER.couponId
  try {
    const existing = (await stripe.coupons.retrieve(id)) as { id?: string; valid?: boolean }
    if (existing?.id === id && existing.valid !== false) return id
    log.error('billing.welcome_coupon.invalid', { id })
    return null
  } catch (err) {
    const code = (err as { code?: string; statusCode?: number })?.code
    const status = (err as { statusCode?: number })?.statusCode
    if (code !== 'resource_missing' && status !== 404) {
      log.error('billing.welcome_coupon.read_failed', { id, error: String(err) })
      return null
    }
  }
  try {
    const map = await loadStripePriceMap()
    const products = [...new Set(WELCOME_PRICE_KEYS.map((k) => map[k]?.stripe_product_id).filter((p): p is string => Boolean(p)))]
    if (products.length === 0) {
      log.error('billing.welcome_coupon.no_products', { id })
      return null
    }
    await stripe.coupons.create({
      id,
      name: 'Welcome offer, 10% off your first year',
      percent_off: WELCOME_OFFER.percentOff,
      duration: 'repeating',
      duration_in_months: WELCOME_OFFER.months,
      applies_to: { products },
      metadata: { frequency: 'space_welcome_offer', ruling: 'owner cards 2026-12-01' },
    })
    return id
  } catch (err) {
    // Two checkouts racing to create it: the loser finds the winner's coupon here.
    try {
      const raced = (await stripe.coupons.retrieve(id)) as { id?: string }
      if (raced?.id === id) return id
    } catch {
      // fall through to the logged refusal
    }
    log.error('billing.welcome_coupon.create_failed', { id, error: String(err) })
    return null
  }
}
