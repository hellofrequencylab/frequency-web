import { describe, it, expect, beforeEach, vi } from 'vitest'

// ADR-880 — ONE PLAN, ONE PRICE.
//
// THE DEFECT. There were TWO live checkouts for the same Space plan. The legacy createSpacePlanCheckout
// billed the `<plan>_<period>` product syncPricingProductsToStripe mints from `pricing_settings.plan.*`
// (Business monthly = 1900, the BETA amount, with no cutover), while the loadout checkout bills the
// catalog item and switches to the LIST price key on 2026-09-01. After the cutover the same Business
// plan cost $19 through one button and $29 through the other. ADR-880 made the legacy path a thin
// adapter over the loadout checkout; SCAN-501 then found the adapter had no caller anywhere in the
// repo and deleted it, so ONE PLAN, ONE PRICE is now structural: there is exactly one door. What these
// tests still hold is the half that a single door cannot guarantee on its own — that the surviving
// checkout charges the CATALOG key on both sides of the 2026-09-01 cutover, never the legacy
// `<plan>_<period>` product, and stamps the metadata the webhook reconciles on.

const { created, beta, flags, grant, lock, db, verification } = vi.hoisted(() => ({
  /** SCAN-1008: the Space's 501(c)(3) verification status, which picks the Network base item. */
  verification: { status: null as string | null },
  /** SCAN-539: the Space row's own customer id (null forces the OWNER profile read), and whether that
   *  owner read fails. A PostgREST failure arrives in `error`, not as a throw. */
  db: {
    spaceCustomerId: 'cus_1' as string | null,
    ownerCustomerId: 'cus_owner' as string | null,
    ownerReadError: null as { message: string } | null,
  },
  created: [] as {
    line_items: { price: string; quantity: number }[]
    metadata: Record<string, string>
    ui_mode?: string
    success_url?: string
    cancel_url?: string
    return_url?: string
    subscription_data?: { metadata: Record<string, string> }
  }[],
  beta: { active: true },
  /** ADR-1061: does THIS Space carry the private per-Space beta price grant? */
  grant: { granted: false },
  /** The Space's grandfathered locked price id for the item, or null. */
  lock: { priceId: null as string | null },
  flags: {
    plan_business_enabled: true,
    plan_collective_enabled: true,
    plan_nonprofit_enabled: true,
    plan_independent_enabled: true,
  } as Record<string, boolean>,
}))

vi.mock('./stripe', () => ({
  keyLivemode: () => false,
  stripeAccountId: () => Promise.resolve('acct_test'),
  appUrl: () => 'https://frequencylocal.com',
  stripe: {
    prices: { retrieve: (id: string) => Promise.resolve({ id, unit_amount: 20000, currency: 'usd', nickname: 'Vera AI' }) },
    checkout: {
      sessions: {
        create: (args: {
          line_items: { price: string; quantity: number }[]
          metadata: Record<string, string>
          ui_mode?: string
          success_url?: string
          cancel_url?: string
          return_url?: string
          subscription_data?: { metadata: Record<string, string> }
        }) => {
          created.push(args)
          if (args.ui_mode === 'elements') {
            return Promise.resolve({ id: 'cs_el', url: null, client_secret: 'cs_el_secret' })
          }
          return Promise.resolve({ id: 'cs_h', url: 'https://checkout.stripe.com/session' })
        },
      },
    },
  },
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    let table = ''
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      from: (t: string) => {
        table = t
        return b
      },
      select: () => b,
      eq: () => b,
      maybeSingle: () =>
        Promise.resolve(
          table === 'profiles'
            ? { data: db.ownerReadError ? null : { stripe_customer_id: db.ownerCustomerId }, error: db.ownerReadError }
            : {
                data: {
                  id: 'space-1',
                  owner_profile_id: 'p-1',
                  slug: 'aset',
                  stripe_customer_id: db.spaceCustomerId,
                },
                error: null,
              },
        ),
    }
    return b
  },
}))

vi.mock('@/lib/pricing/settings', () => ({
  billingLive: () => Promise.resolve(true),
  loadPricingFlags: () => Promise.resolve(flags),
  getPricingValues: () => Promise.resolve({ trial: { days: 14 } }),
}))

// The synced price map: every key resolves to a price id NAMED after the key, so the assertion below
// reads as "which catalog key did the checkout charge".
vi.mock('./pricing-prices', () => ({ resolveStripePriceId: (key: string) => Promise.resolve(`price_${key}`) }))

// The grandfathered lock, controllable per test (null in every pre-ADR-1061 case).
vi.mock('./space-subscription-items', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./space-subscription-items')>()),
  readLockedPriceId: () => Promise.resolve(lock.priceId),
}))

// THE PRIVATE BETA PRICE GRANT (ADR-1061). Mocked at the IO seam, so these tests exercise the REAL
// wiring in resolveLoadoutPriceId rather than the pure decision (which lib/pricing/beta-grant.test.ts
// covers on its own). Default FALSE, which is what every Space carries.
vi.mock('./space-beta-grant', () => ({ spaceHasBetaPriceGrant: () => Promise.resolve(grant.granted) }))

vi.mock('@/lib/pricing/beta', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pricing/beta')>()),
  isBetaPricingActive: () => beta.active,
}))

vi.mock('@/lib/profiles/account-email', () => ({ profileAccountEmail: () => Promise.resolve('owner@example.com') }))

vi.mock('@/lib/spaces/nonprofit-verification', () => ({
  getSpaceVerification: () => Promise.resolve(verification.status ? { status: verification.status } : null),
}))

// LIVE-2542: the Founder seats taken, controllable per test (0 by default).
const seats = vi.hoisted(() => ({ taken: 0 as number | null }))
vi.mock('./founder-seats', () => ({ founderSeatsTaken: () => Promise.resolve(seats.taken) }))

import { createSpaceLoadoutCheckout, subscriptionStillBills } from './space-plan-checkout'

// The RECURRING catalog lines only: a Founding Year session adds a one-time `price_data` line (LIVE-2541).
const prices = () => created.at(-1)!.line_items.filter((l) => l.price).map((l) => l.price)

beforeEach(() => {
  created.length = 0
  beta.active = true
  grant.granted = false
  lock.priceId = null
  verification.status = null
  db.spaceCustomerId = 'cus_1'
  db.ownerCustomerId = 'cus_owner'
  db.ownerReadError = null
  vi.spyOn(console, 'error').mockImplementation(() => {}).mockClear()
})

describe('the Space plan checkout charges the CATALOG key, never the legacy plan product', () => {
  it('Business monthly, during beta: the catalog founding price, not the legacy business_monthly product', async () => {
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month' })
    expect(prices()).toEqual(['price_business_base_month'])
    expect(prices().join()).not.toContain('business_monthly')
  })

  it('the year interval bills the yearly catalog key on both sides of the cutover', async () => {
    await createSpaceLoadoutCheckout('space-1', { plan: 'nonprofit', interval: 'year' })
    expect(prices()).toEqual(['price_nonprofit_seat_year'])
    beta.active = false
    await createSpaceLoadoutCheckout('space-1', { plan: 'nonprofit', interval: 'year' })
    expect(prices()).toEqual(['price_nonprofit_seat_year_list'])
  })

  it('stamps the metadata the webhook reconciles on', async () => {
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month' })
    expect(created.at(-1)!.metadata).toMatchObject({ kind: 'space_plan', space_id: 'space-1', plan: 'business' })
  })

  it('a plan whose switch is OFF does not sell, and creates no session', async () => {
    flags.plan_business_enabled = false
    expect(await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month' })).toBeNull()
    expect(created).toEqual([])
    flags.plan_business_enabled = true
  })
})

// ADR-1061 — THE PRIVATE BETA PRICE GRANT, at the wiring, not at the decision.
//
// lib/pricing/beta-grant.test.ts proves the pure three-armed rule and proves no public surface moves.
// These tests prove the OTHER half: that the checkout actually asks, and that the answer reaches the
// Stripe line item. The price map mock names each price id after its catalog key, so the assertion
// reads as "which key did the checkout charge".
describe('a granted Space checks out at the founding rate while everyone else pays list', () => {
  beforeEach(() => {
    beta.active = false // the window is SHUT, which is the only world the grant exists for
  })

  it('WITHOUT the grant: Business resolves the LIST key; a Collective loadout bills the FOUNDING collective_base key (ADR-1760)', async () => {
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month' })
    expect(prices()).toEqual(['price_business_base_month_list'])
    // Collective keeps its Founding intro open after the cutover (FOUNDING_OPEN_ITEMS): $99 under $149.
    await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'year' })
    expect(prices()).toEqual(['price_collective_base_year'])
    await createSpaceLoadoutCheckout('space-1', { plan: 'nonprofit_collective', interval: 'month' })
    expect(prices()).toEqual(['price_nonprofit_collective_month_list'])
  })

  it('WITH the grant: the same calls resolve the FOUNDING key instead', async () => {
    grant.granted = true
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month' })
    expect(prices()).toEqual(['price_business_base_month'])
    await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'year' })
    expect(prices()).toEqual(['price_collective_base_year'])
  })

  it('the grant reaches EVERY item in the loadout, not only the base', async () => {
    grant.granted = true
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month', addons: ['custom_domain'] })
    expect(prices()).toEqual(['price_business_base_month', 'price_addon_custom_domain_month'])
    // Collective includes the domain, so no add-on line rides on its base (ADR-1709).
    await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'month', addons: ['custom_domain'] })
    expect(prices()).toEqual(['price_collective_base_month'])
  })

  it('sells the custom domain add-on to Business and Non Profit, never Vera AI, never to Collective (LIVE-821, LIVE-3670)', async () => {
    grant.granted = true
    // Vera AI left sale (owner ruling 2026-12-12): a request for it is dropped, never charged.
    const addons = ['ai', 'custom_domain']
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month', addons })
    expect(prices()).toEqual(['price_business_base_month', 'price_addon_custom_domain_month'])
    await createSpaceLoadoutCheckout('space-1', { plan: 'nonprofit', interval: 'month', addons })
    expect(prices()).toEqual(['price_nonprofit_seat_month', 'price_addon_custom_domain_month'])
    await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'month', addons })
    expect(prices()).toEqual(['price_collective_base_month'])
    await createSpaceLoadoutCheckout('space-1', { plan: 'nonprofit_collective', interval: 'month', addons })
    expect(prices()).toEqual(['price_nonprofit_collective_month'])
  })

  it('the grant reaches the YEARLY key too, not only the monthly one', async () => {
    grant.granted = true
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'year' })
    expect(prices()).toEqual(['price_business_base_year'])
  })

  it('A LOCK STILL WINS. A Space holding a locked price re-bills it, grant or no grant', async () => {
    lock.priceId = 'price_locked_from_a_real_subscription'
    for (const granted of [true, false]) {
      grant.granted = granted
      await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'month' })
      expect(prices(), `granted=${granted}`).toEqual(['price_locked_from_a_real_subscription'])
    }
  })

  it('with the window OPEN the grant changes nothing on flat pricing, because founding == list', async () => {
    beta.active = true
    await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'month' })
    const ungranted = prices()
    grant.granted = true
    await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'month' })
    expect(ungranted).toEqual(['price_collective_base_month'])
    expect(prices()).toEqual(ungranted)
  })
})

// SCAN-539 — the OWNER's stripe_customer_id read, reached whenever the Space itself has no customer
// id yet. Unchecked, a PostgREST failure read exactly like "this owner has no customer either", the
// session was created with no `customer`, and Stripe minted a DUPLICATE customer on every repeat
// checkout, permanently splitting the Space's billing history in two. DIRECTION: FAIL CLOSED — refuse.
// One retryable checkout is cheaper than a split identity nothing after the fact can untangle. The
// file already carries the sibling failure of this exact read (the `profiles.email` 42703 comment).
describe('createSpaceLoadoutCheckout — an unreadable owner stripe_customer_id (SCAN-539)', () => {
  const loadout = { plan: 'business' as const, interval: 'month' as const }

  it('refuses rather than minting a duplicate Stripe customer', async () => {
    db.spaceCustomerId = null
    db.ownerReadError = { message: '57014 statement timeout' }
    expect(await createSpaceLoadoutCheckout('space-1', loadout)).toBeNull()
    expect(created).toHaveLength(0)
  })

  it('still sells on a clean owner read, reusing the owner customer', async () => {
    db.spaceCustomerId = null
    expect((await createSpaceLoadoutCheckout('space-1', loadout))?.url).toBe(
      'https://checkout.stripe.com/session',
    )
    expect(created).toHaveLength(1)
  })
})

describe('createSpaceLoadoutCheckout — on-page checkout (LIVE-359)', () => {
  const loadout = { plan: 'business' as const, interval: 'month' as const }

  it('defaults to hosted redirect fields', async () => {
    await createSpaceLoadoutCheckout('space-1', loadout)
    expect(created.at(-1)!.success_url).toContain('session_id={CHECKOUT_SESSION_ID}')
    expect(created.at(-1)!.cancel_url).toBeTruthy()
    expect(created.at(-1)!.ui_mode).toBeUndefined()
  })

  it('issues an elements session without success_url, and still stamps subscription metadata', async () => {
    const handed = await createSpaceLoadoutCheckout('space-1', loadout, { ui: 'elements' })
    expect(handed?.clientSecret).toBe('cs_el_secret')
    expect(handed?.url).toBeUndefined()
    expect(created.at(-1)!.ui_mode).toBe('elements')
    expect(created.at(-1)!.return_url).toContain('session_id={CHECKOUT_SESSION_ID}')
    expect(created.at(-1)!.success_url).toBeUndefined()
    expect(created.at(-1)!.subscription_data?.metadata).toMatchObject({
      kind: 'space_plan',
      space_id: 'space-1',
      plan: 'business',
    })
  })
})

// SCAN-1008 (owner ruling 2026-10-19, "Build both"): a verified 501(c)(3) pays the non profit Network
// rate. The status is read from the verification record inside the checkout, so a client-chosen loadout
// cannot claim it, and an unverified or pending Space keeps the full rate.
describe('the Network checkout bills nonprofit_network only for a verified 501(c)(3)', () => {
  it('bills network_base without a verified record, including a pending one', async () => {
    await createSpaceLoadoutCheckout('space-1', { plan: 'network', interval: 'month' })
    expect(prices()).toEqual(['price_network_base_month'])
    verification.status = 'pending'
    await createSpaceLoadoutCheckout('space-1', { plan: 'network', interval: 'year' })
    expect(prices()).toEqual(['price_network_base_year'])
  })

  it('bills nonprofit_network once verified, on both intervals, and stamps plan network', async () => {
    verification.status = 'verified'
    await createSpaceLoadoutCheckout('space-1', { plan: 'network', interval: 'month' })
    expect(prices()).toEqual(['price_nonprofit_network_month'])
    expect(created.at(-1)!.metadata).toMatchObject({ plan: 'network' })
    await createSpaceLoadoutCheckout('space-1', { plan: 'network', interval: 'year' })
    expect(prices()).toEqual(['price_nonprofit_network_year'])
  })

  it('a verified record never changes what Collective or Business bill', async () => {
    verification.status = 'verified'
    await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'month' })
    expect(prices()).toEqual(['price_collective_base_month'])
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month' })
    expect(prices()).toEqual(['price_business_base_month'])
  })
})

// LIVE-2541 — THE FOUNDING YEAR (owner 2026-11-23): Business $441 and Collective $990, paid now, for the
// year February 1, 2027 to January 31, 2028, with no 14-day trial.
describe('the Founding Year checkout', () => {
  const NOW = new Date('2026-12-01T18:00:00Z')
  beforeEach(() => {
    beta.active = false
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  const last = () => created.at(-1)! as unknown as {
    line_items: { price?: string; quantity: number; price_data?: { unit_amount: number; product_data: { name: string } } }[]
    metadata: Record<string, string>
    subscription_data: { metadata: Record<string, string>; trial_period_days?: number; trial_end?: number }
    allow_promotion_codes?: boolean
    payment_method_collection?: string
  }

  it('charges Business $441 today, holds the $490 yearly price to February 1, 2028, and adds no trial', async () => {
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'year' })
    const s = last()
    const oneTime = s.line_items.filter((l) => l.price_data)
    expect(oneTime.map((l) => l.price_data!.unit_amount)).toEqual([44100])
    expect(oneTime[0]!.price_data!.product_data.name).toContain('February 1, 2027 to January 31, 2028')
    expect(prices()).toEqual(['price_business_base_year_list'])
    expect(s.subscription_data.trial_period_days).toBeUndefined()
    expect(s.subscription_data.trial_end).toBe(Date.parse('2028-02-01T08:00:00.000Z') / 1000)
    expect(s.metadata.founding_year).toBe('prepay')
    expect(s.subscription_data.metadata.founding_year).toBe('prepay')
    expect(s.allow_promotion_codes).toBeUndefined()
    vi.useRealTimers()
  })

  it('closes a Founding Year session after 35 minutes, so seat 150 cannot be sold twice from stale sessions (SCAN-1365)', async () => {
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'year' })
    expect((last() as unknown as { expires_at?: number }).expires_at).toBe(NOW.getTime() / 1000 + 35 * 60)
    vi.useRealTimers()
  })

  it('charges Collective $990 today and keeps its Founding yearly price for the renewal', async () => {
    await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'year' })
    const s = last()
    expect(s.line_items.filter((l) => l.price_data).map((l) => l.price_data!.unit_amount)).toEqual([99000])
    expect(prices()).toEqual(['price_collective_base_year'])
    vi.useRealTimers()
  })

  it('pays an add-on for the same year instead of holding it free', async () => {
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'year', addons: ['custom_domain'] }) // the mocked Stripe price reads 20000 for any add-on
    expect(last().line_items.filter((l) => l.price_data).map((l) => l.price_data!.unit_amount)).toEqual([44100, 20000])
    vi.useRealTimers()
  })

  it('stops selling once the 150 Founder seats are taken, and keeps selling on an unreadable count (LIVE-2542)', async () => {
    seats.taken = 150
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'year' })
    expect(last().metadata.founding_year).toBeUndefined()
    expect(prices()).toEqual(['price_business_base_year_list'])
    seats.taken = 149
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'year' })
    expect(last().metadata.founding_year).toBe('prepay')
    seats.taken = null
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'year' })
    expect(last().metadata.founding_year).toBe('prepay')
    seats.taken = 0
    vi.useRealTimers()
  })

  it('is not sold monthly, to a Space with a locked price, or once the paid year has started', async () => {
    // Monthly Business is the monthly Founding Business instead (owner card 2026-12-02, LIVE-2952): the
    // ordinary monthly line, its first charge held to February 1, 2027, a card taken now, no one-time line.
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month' })
    expect(last().metadata.founding_year).toBe('monthly')
    expect(last().subscription_data.trial_period_days).toBeUndefined()
    expect(last().subscription_data.trial_end).toBe(Math.floor(Date.parse('2027-02-01T08:00:00.000Z') / 1000))
    expect(last().payment_method_collection).toBe('always')
    expect(last().allow_promotion_codes).toBeUndefined()
    expect(last().line_items.some((l) => l.price_data)).toBe(false)
    // Collective monthly is not part of it.
    await createSpaceLoadoutCheckout('space-1', { plan: 'collective', interval: 'month' })
    expect(last().metadata.founding_year).toBeUndefined()
    expect(last().subscription_data.trial_period_days).toBe(14)
    // Stripe refuses a Checkout Session whose subscription_data names proration_behavior without a
    // billing_cycle_anchor (funnel scan 2026-12-03): the plain path must never send it.
    expect((last().subscription_data as Record<string, unknown>).proration_behavior).toBeUndefined()
    lock.priceId = 'price_locked'
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'year' })
    expect(last().metadata.founding_year).toBeUndefined()
    lock.priceId = null
    vi.setSystemTime(new Date('2027-02-01T08:00:00.000Z'))
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'year' })
    expect(last().metadata.founding_year).toBeUndefined()
    expect(last().line_items.some((l) => l.price_data)).toBe(false)
    // ...and once the paid year has started, monthly Business is the ordinary monthly plan again.
    await createSpaceLoadoutCheckout('space-1', { plan: 'business', interval: 'month' })
    expect(last().metadata.founding_year).toBeUndefined()
    expect(last().subscription_data.trial_period_days).toBe(14)
    vi.useRealTimers()
  })
})

// LIVE-3250: a Space whose subscription still bills changes plan on it; a second checkout would be a second bill.
describe('subscriptionStillBills', () => {
  it('treats every status that can still charge as live', () => {
    for (const s of ['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']) expect(subscriptionStillBills(s)).toBe(true)
  })
  it('lets a canceled or expired subscription buy again', () => {
    for (const s of ['canceled', 'incomplete_expired', null, undefined]) expect(subscriptionStillBills(s)).toBe(false)
  })
})
