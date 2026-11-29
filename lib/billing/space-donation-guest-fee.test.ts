import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-2472 (ADR-1978 item 6): a Space that opted in has its donor cover card processing. MONEY CODE,
// so what Stripe is asked for and what the row stores are pinned for both states of the opt-in.

const { create, inserted, space } = vi.hoisted(() => ({
  create: vi.fn(),
  inserted: vi.fn(),
  space: { preferences: {} as unknown },
}))

vi.mock('./stripe', () => ({
  stripe: { checkout: { sessions: { create, expire: vi.fn() } } },
  appUrl: () => 'https://example.test',
}))
vi.mock('./connect', () => ({
  payoutsLive: vi.fn(async () => true),
  getConnectStatus: vi.fn(async () => ({ accountId: 'acct_1', ready: true })),
}))
vi.mock('@/lib/pricing/paying-accounts', () => ({ spaceMayTakeDonations: vi.fn(async () => true) }))
vi.mock('@/lib/commerce/order-source', () => ({ classifyOrderSource: vi.fn(async () => ({ source: 'self' })) }))
vi.mock('./receipt-address', () => ({ receiptEmailFor: vi.fn(async () => null) }))
vi.mock('./donation-receipt', () => ({ sendDonationReceipts: vi.fn(async () => {}) }))
vi.mock('./sale-refund-notify', () => ({ notifyDonationRefund: vi.fn(async () => {}) }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ checkoutGaMetadata: vi.fn(async () => ({})) }))
vi.mock('@/lib/finance/record', () => ({ recordFinancialTransaction: vi.fn(async () => {}), ENTITY_ID: { labs: 'labs' } }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'spaces') {
        const row = { id: 's1', slug: 'fund', owner_profile_id: 'owner', plan: 'business', network_connected: true, name: 'Fund', brand_name: null }
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...row, preferences: space.preferences } }) }) }) }
      }
      if (table === 'space_donation_asks') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'ask1', fund_label: 'Roof fund', is_active: true } }) }) }) }
      }
      if (table === 'space_donations') {
        return {
          insert: async (row: unknown) => {
            inserted(row)
            return { error: null }
          },
        }
      }
      throw new Error(`unexpected table ${table}`)
    },
  }),
}))

const { createSpaceDonationCheckout } = await import('./space-donation-checkout')

const before = process.env.CARD_FEE_PASS_THROUGH_FROM
beforeEach(() => {
  vi.clearAllMocks()
  create.mockResolvedValue({ id: 'cs_1', url: 'https://stripe.test/pay', client_secret: 'secret' })
  process.env.CARD_FEE_PASS_THROUGH_FROM = '2026-01-01T00:00:00Z'
})
afterEach(() => {
  if (before === undefined) delete process.env.CARD_FEE_PASS_THROUGH_FROM
  else process.env.CARD_FEE_PASS_THROUGH_FROM = before
})

const give = (ui?: 'elements') => createSpaceDonationCheckout({ spaceId: 's1', amountCents: 2000, donorProfileId: 'donor', ui })

describe('a gift to a Space whose guests cover card processing', () => {
  it('adds a Card processing line, opens hosted, and leaves the fund the whole gift', async () => {
    space.preferences = { guestCoversCardFee: true }
    const out = await give('elements')
    const args = create.mock.calls[0][0]
    expect(args.line_items.map((l: { price_data: { unit_amount: number; product_data: { name: string } } }) => [l.price_data.product_data.name, l.price_data.unit_amount])).toEqual([
      ['Roof fund (Fund)', 2000],
      ['Card processing', 91],
    ])
    // Card processing on $20.91 is 91 cents, and Frequency takes nothing on a gift: the fund gets $20.00.
    expect(args.payment_intent_data.application_fee_amount).toBe(91)
    expect(args.metadata.guest_card_fee_cents).toBe('91')
    // Hosted, though the on-page form was asked for: the line has to be seen before paying.
    expect(args.success_url).toBeTruthy()
    expect(args.ui_mode).toBeUndefined()
    expect(out.url).toBe('https://stripe.test/pay')
    // The row stores what the donor paid, so the settle and every later reader agree with Stripe.
    expect(inserted).toHaveBeenCalledWith(expect.objectContaining({ amount_cents: 2091, platform_fee_cents: 0 }))
  })

  it('adds nothing when the Space has not turned it on', async () => {
    space.preferences = {}
    await give('elements')
    const args = create.mock.calls[0][0]
    expect(args.line_items).toHaveLength(1)
    expect(args.line_items[0].price_data.unit_amount).toBe(2000)
    expect(args.payment_intent_data.application_fee_amount).toBe(88)
    expect(args.ui_mode).toBe('elements')
    expect(inserted).toHaveBeenCalledWith(expect.objectContaining({ amount_cents: 2000 }))
  })

  it('adds nothing before the card fee passes through, even when turned on', async () => {
    space.preferences = { guestCoversCardFee: true }
    delete process.env.CARD_FEE_PASS_THROUGH_FROM
    await give()
    const args = create.mock.calls[0][0]
    expect(args.line_items).toHaveLength(1)
    expect(args.payment_intent_data.application_fee_amount).toBe(0)
  })
})
