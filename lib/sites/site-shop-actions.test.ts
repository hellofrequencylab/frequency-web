import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-3882: the website's buy door. It sells only THIS Space's active products, as the signed-in member or as a guest
// with an email, and sends Stripe back to the site's own product page (built here, never taken from the caller).

const mocks = vi.hoisted(() => ({
  rateLimitOk: vi.fn(async () => true),
  getMyProfileId: vi.fn(async (): Promise<string | null> => null),
  getSiteSpace: vi.fn(),
  boundSiteDomain: vi.fn(async (): Promise<string | null> => null),
  getProduct: vi.fn(),
  createCommerceCheckout: vi.fn(),
  recordCommerceOrderFromSessionId: vi.fn(async () => true),
  deliveriesForSession: vi.fn(async () => [] as unknown[]),
}))

vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.9' }) }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: mocks.rateLimitOk }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: mocks.getMyProfileId }))
vi.mock('@/lib/billing/stripe-browser', () => ({ onPageCheckoutAvailable: () => true }))
vi.mock('@/lib/sites/site-cache', () => ({ getSiteSpace: mocks.getSiteSpace }))
vi.mock('@/lib/sites/site-domain', () => ({ boundSiteDomain: mocks.boundSiteDomain }))
vi.mock('@/lib/commerce/products', () => ({ getProduct: mocks.getProduct }))
vi.mock('@/lib/commerce/checkout', () => ({
  createCommerceCheckout: mocks.createCommerceCheckout,
  recordCommerceOrderFromSessionId: mocks.recordCommerceOrderFromSessionId,
  deliveriesForSession: mocks.deliveriesForSession,
}))

import { settleSiteProductOrder, startSiteProductCheckout } from './site-shop-actions'

const PRODUCT = '541c3871-27b3-4bea-b712-be2ba7ae4374'
const space = { id: 's1', slug: 'shearkarma', domain: null }
const product = (over: Record<string, unknown> = {}) => ({ id: PRODUCT, ownerKind: 'space', ownerSpaceId: 's1', status: 'active', productKind: 'digital', ...over })
const ask = (over: Record<string, unknown> = {}) => startSiteProductCheckout({ spaceSlug: 'shearkarma', productId: PRODUCT, email: 'Guest@Example.com ', ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rateLimitOk.mockResolvedValue(true)
  mocks.getMyProfileId.mockResolvedValue(null)
  mocks.getSiteSpace.mockResolvedValue(space)
  mocks.boundSiteDomain.mockResolvedValue(null)
  mocks.getProduct.mockResolvedValue(product())
  mocks.createCommerceCheckout.mockResolvedValue({ clientSecret: 'cs_secret', sessionId: 'cs_1' })
})

describe('startSiteProductCheckout', () => {
  it('starts a guest checkout that returns to the product page on the site itself', async () => {
    const r = await ask({ variantId: 'v1' })
    expect(r).toEqual({ data: { clientSecret: 'cs_secret', sessionId: 'cs_1', collectShipping: undefined } })
    expect(mocks.createCommerceCheckout).toHaveBeenCalledWith({
      guestEmail: 'guest@example.com',
      items: [{ productId: PRODUCT, variantId: 'v1', qty: 1 }],
      ui: 'elements',
      returnTo: {
        successUrl: `https://shearkarma.frequencylocal.com/shop/${PRODUCT}?bought=1&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `https://shearkarma.frequencylocal.com/shop/${PRODUCT}`,
      },
    })
  })

  it('returns to the Space\'s own domain when it has one, and asks for the hosted page after a failed form', async () => {
    mocks.boundSiteDomain.mockResolvedValue('shearkarma.com')
    mocks.createCommerceCheckout.mockResolvedValue({ url: 'https://checkout.stripe.com/x' })
    expect(await ask({ forceHosted: true })).toEqual({ data: { url: 'https://checkout.stripe.com/x' } })
    const sent = mocks.createCommerceCheckout.mock.calls[0][0]
    expect(sent.ui).toBe('hosted')
    expect(sent.returnTo.cancelUrl).toBe(`https://shearkarma.com/shop/${PRODUCT}`)
  })

  it('buys as the member when someone is signed in, whatever was typed', async () => {
    mocks.getMyProfileId.mockResolvedValue('profile-1')
    await ask({ email: '' })
    const sent = mocks.createCommerceCheckout.mock.calls[0][0]
    expect(sent.buyerProfileId).toBe('profile-1')
    expect(sent.guestEmail).toBeUndefined()
  })

  it('refuses a product that is not this Space\'s, not active, or not a product id', async () => {
    for (const p of [null, product({ ownerSpaceId: 'other' }), product({ ownerKind: 'profile' }), product({ status: 'draft' })]) {
      mocks.getProduct.mockResolvedValue(p)
      expect(await ask()).toEqual({ error: 'That is no longer for sale here.' })
    }
    expect(await ask({ productId: 'not-a-product' })).toEqual({ error: 'That is no longer for sale here.' })
    mocks.getSiteSpace.mockResolvedValue(null)
    expect(await ask()).toEqual({ error: 'That is no longer for sale here.' })
    expect(mocks.createCommerceCheckout).not.toHaveBeenCalled()
  })

  it('holds the honeypot, the rate limit and the email shape before any checkout', async () => {
    expect(await ask({ company: 'Acme' })).toEqual({ data: {} })
    expect(await ask({ email: 'nope' })).toEqual({ error: 'Please enter a valid email address.' })
    mocks.rateLimitOk.mockResolvedValue(false)
    expect(await ask()).toEqual({ error: 'Too many tries. Please wait a few minutes and try again.' })
    expect(mocks.createCommerceCheckout).not.toHaveBeenCalled()
  })

  it('never tells a site visitor to sign in on Frequency, and passes the checkout\'s own words otherwise', async () => {
    mocks.createCommerceCheckout.mockResolvedValue({ error: 'Sign in to buy this.' })
    expect(await ask()).toEqual({ error: 'This one cannot be bought online yet. Please get in touch and we will set you up.' })
    mocks.createCommerceCheckout.mockResolvedValue({ error: 'Pick an option first.' })
    expect(await ask()).toEqual({ error: 'Pick an option first.' })
  })
})

describe('settleSiteProductOrder', () => {
  it('settles a paid session and hands back what the order delivers', async () => {
    mocks.deliveriesForSession.mockResolvedValue([{ title: 'Gift card', mode: 'gift_card', codes: [{ code: 'GIFT-AAAA-BBBB-CCCC', cents: 5000, currency: 'usd' }] }])
    const r = await settleSiteProductOrder('cs_1')
    expect(r.settled).toBe(true)
    expect(r.deliveries).toHaveLength(1)
  })

  it('refuses anything that is not a session id and never throws after a payment', async () => {
    expect(await settleSiteProductOrder('nope')).toEqual({ settled: false })
    mocks.recordCommerceOrderFromSessionId.mockRejectedValue(new Error('stripe down'))
    expect(await settleSiteProductOrder('cs_2')).toEqual({ settled: false })
  })
})
