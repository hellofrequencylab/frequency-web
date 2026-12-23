import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-3251: a paying Space switches plan or interval on its own subscription. Upgrades are charged before they
// are granted; downgrades credit the next bill; Founders are refused (their `trialing` is not a trial).
vi.mock('server-only', () => ({}))
const m = vi.hoisted(() => ({
  sub: null as Record<string, unknown> | null,
  nextPrice: { id: 'price_col_m', unit_amount: 9900, recurring: { interval: 'month' } },
  targetPriceId: 'price_col_m' as string | null,
  updates: [] as { id: string; params: Record<string, unknown> }[],
  previews: [] as Record<string, unknown>[],
  routed: 0,
}))
vi.mock('./stripe', () => ({
  stripe: {
    subscriptions: {
      retrieve: vi.fn(async () => m.sub),
      update: vi.fn(async (id: string, params: Record<string, unknown>) => {
        m.updates.push({ id, params })
        return m.sub
      }),
    },
    prices: { retrieve: vi.fn(async () => m.nextPrice) },
    invoices: {
      createPreview: vi.fn(async (p: Record<string, unknown>) => {
        m.previews.push(p)
        return { amount_due: 4250 }
      }),
    },
  },
}))
vi.mock('./space-plan-checkout', () => ({
  planChangeBasePriceId: vi.fn(async () => m.targetPriceId),
  spaceStripeSubscriptionId: vi.fn(async () => 'sub_1'),
  subscriptionStillBills: (s: string) => ['active', 'trialing', 'past_due'].includes(s),
}))
vi.mock('./space-subscriptions', () => ({ routeSpaceSubscription: vi.fn(async () => { m.routed++ }) }))

import { applySpacePlanChange, changeDirection, quoteSpacePlanChange } from './space-plan-change'

const line = (id: string, key: string, amount: number, interval: 'month' | 'year') => ({
  id,
  quantity: 1,
  price: { id: `price_${key}_${interval}`, unit_amount: amount, recurring: { interval }, metadata: { frequency_pricing_key: `${key}_${interval}` } },
})

beforeEach(() => {
  m.sub = {
    id: 'sub_1',
    status: 'active',
    customer: 'cus_1',
    metadata: { kind: 'space_plan', space_id: 's1', plan: 'business' },
    cancel_at_period_end: false,
    items: { data: [line('si_base', 'business_base', 4900, 'month'), line('si_ai', 'addon_ai', 2000, 'month')] },
  }
  m.nextPrice = { id: 'price_col_m', unit_amount: 9900, recurring: { interval: 'month' } }
  m.targetPriceId = 'price_col_m'
  m.updates = []
  m.previews = []
  m.routed = 0
})

describe('changeDirection', () => {
  it('reads more per year, or monthly to yearly at the same cost, as an upgrade', () => {
    expect(changeDirection({ unitCents: 4900, interval: 'month' }, { unitCents: 9900, interval: 'month' })).toBe('upgrade')
    expect(changeDirection({ unitCents: 4900, interval: 'month' }, { unitCents: 49000, interval: 'year' })).toBe('downgrade')
    expect(changeDirection({ unitCents: 4900, interval: 'month' }, { unitCents: 58800, interval: 'year' })).toBe('upgrade')
    expect(changeDirection({ unitCents: 9900, interval: 'month' }, { unitCents: 4900, interval: 'month' })).toBe('downgrade')
  })
})

describe('Business to Collective', () => {
  it('quotes the prorated difference without changing anything', async () => {
    const r = await quoteSpacePlanChange('s1', 'collective', 'month')
    expect(r).toEqual({ ok: true, quote: { dueNowCents: 4250, recurringCents: 9900, interval: 'month', direction: 'upgrade' } })
    expect(m.updates).toHaveLength(0)
    expect(m.previews[0]).toMatchObject({ subscription: 'sub_1', subscription_details: { proration_behavior: 'always_invoice' } })
  })

  it('charges before granting, drops the add-on Collective includes, and reconciles at once', async () => {
    const r = await applySpacePlanChange('s1', 'collective', 'month')
    expect(r.ok).toBe(true)
    expect(m.updates[0]!.params).toMatchObject({
      proration_behavior: 'always_invoice',
      payment_behavior: 'error_if_incomplete',
      items: [{ id: 'si_base', price: 'price_col_m' }, { id: 'si_ai', deleted: true }],
      metadata: { plan: 'collective', billing_interval: 'month', kind: 'space_plan', space_id: 's1' },
    })
    expect(m.routed).toBe(1)
  })
})

describe('a downgrade', () => {
  it('credits the next bill instead of charging', async () => {
    m.sub!.items = { data: [line('si_base', 'collective_base', 9900, 'month')] }
    m.nextPrice = { id: 'price_bus_m', unit_amount: 4900, recurring: { interval: 'month' } }
    m.targetPriceId = 'price_bus_m'
    const q = await quoteSpacePlanChange('s1', 'business', 'month')
    expect(q).toMatchObject({ ok: true, quote: { dueNowCents: 0, direction: 'downgrade' } })
    await applySpacePlanChange('s1', 'business', 'month')
    expect(m.updates[0]!.params).toMatchObject({ proration_behavior: 'create_prorations' })
    expect(m.updates[0]!.params).not.toHaveProperty('payment_behavior')
  })
})

describe('refusals', () => {
  it('refuses a Founder (their trialing is the paid year, not a trial)', async () => {
    m.sub!.metadata = { kind: 'space_plan', founding_year: 'prepay' }
    const r = await applySpacePlanChange('s1', 'collective', 'month')
    expect(r.ok).toBe(false)
    expect(m.updates).toHaveLength(0)
  })

  it('refuses the plan the Space is already on', async () => {
    m.targetPriceId = 'price_business_base_month'
    expect((await quoteSpacePlanChange('s1', 'business', 'month')).ok).toBe(false)
  })

  it('refuses an unpaid subscription and says how to bring the plan back', async () => {
    m.sub!.status = 'unpaid'
    for (const r of [await quoteSpacePlanChange('s1', 'collective', 'month'), await applySpacePlanChange('s1', 'collective', 'month')]) {
      expect(r).toMatchObject({ ok: false, error: expect.stringContaining('pay the open invoice') })
    }
    expect(m.updates).toHaveLength(0)
    expect(m.previews).toHaveLength(0)
  })

  it('refuses a canceled subscription', async () => {
    m.sub!.status = 'canceled'
    expect((await applySpacePlanChange('s1', 'collective', 'month')).ok).toBe(false)
    expect(m.updates).toHaveLength(0)
  })
})
