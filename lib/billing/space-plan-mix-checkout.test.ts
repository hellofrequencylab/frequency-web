import { describe, it, expect, beforeEach, vi } from 'vitest'

// THE PLAN MIX CHECKOUT, THE ONE DOOR A MIX IS SOLD THROUGH. What is locked here:
//   1. OFF BY DEFAULT: with the switch off (its default) no Stripe session is ever created;
//   2. the price and the metadata are RECOMPUTED from the selection, never read from the caller;
//   3. the metadata the webhook reconciles from fits Stripe's limits and round-trips to the same rows;
//   4. a standalone selection, a Space that already pays, a sandbox and an ownerless Space are refused.

const s = vi.hoisted(() => ({
  create: vi.fn(),
  mixSellable: vi.fn(),
  loadoutSellable: vi.fn(),
  liveSubscription: vi.fn(),
  sandbox: vi.fn(),
  space: null as Record<string, unknown> | null,
  ownerError: null as { message: string } | null,
}))

vi.mock('./stripe', () => ({ stripe: { checkout: { sessions: { create: s.create } } }, appUrl: () => 'https://app.test' }))
vi.mock('@/lib/pricing/settings', () => ({ planMixSellable: s.mixSellable }))
vi.mock('./space-plan-checkout', () => ({ spaceLoadoutSellable: s.loadoutSellable, spaceHasLiveSubscription: s.liveSubscription }))
vi.mock('@/lib/spaces/sandbox-guard', () => ({ isSandboxSpace: s.sandbox }))
vi.mock('./receipt-address', () => ({ receiptEmailFor: () => Promise.resolve('owner@example.com') }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ checkoutGaMetadata: () => Promise.resolve({}) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve(
              table === 'spaces'
                ? { data: s.space, error: null }
                : { data: s.ownerError ? null : { stripe_customer_id: null }, error: s.ownerError },
            ),
        }),
      }),
    }),
  }),
}))

import { createSpacePlanMixCheckout, planMixOffer } from './space-plan-mix-checkout'
import { allocationGrantsForPlan, planSelectionFromMetadata } from '@/lib/pricing/allocation-plan'
import { presets, startPlan, type Plan } from '@/lib/apps/plan-preview'

const mix = (over: Partial<Plan> = {}): Plan => ({ ...startPlan(), ...over })

beforeEach(() => {
  s.create.mockReset().mockResolvedValue({ id: 'cs_test_1', url: 'https://checkout.test/cs_test_1' })
  s.mixSellable.mockReset().mockResolvedValue(true)
  s.loadoutSellable.mockReset().mockResolvedValue(true)
  s.liveSubscription.mockReset().mockResolvedValue(false)
  s.sandbox.mockReset().mockResolvedValue(false)
  s.space = { id: 'space-1', owner_profile_id: 'owner-1', slug: 'sample-studio', stripe_customer_id: null }
  s.ownerError = null
})

describe('🔴 nothing is sold until the owner turns the switch on', () => {
  it('with the switch off, no session is created and nothing else is even read', async () => {
    s.mixSellable.mockResolvedValue(false)
    expect(await createSpacePlanMixCheckout('space-1', mix())).toBeNull()
    expect(s.create).not.toHaveBeenCalled()
    expect(s.loadoutSellable).not.toHaveBeenCalled()
    expect(s.liveSubscription).not.toHaveBeenCalled()
  })

  it('the switch alone is not enough: the plan the mix lands on must be on sale too', async () => {
    s.loadoutSellable.mockResolvedValue(false)
    expect(await createSpacePlanMixCheckout('space-1', mix())).toBeNull()
    expect(s.loadoutSellable).toHaveBeenCalledWith('business')
    expect(s.create).not.toHaveBeenCalled()
  })
})

describe('the session it opens when the mix is on sale', () => {
  it('charges the recomputed monthly price and stamps the compact selection on the subscription', async () => {
    const out = await createSpacePlanMixCheckout('space-1', mix({ selected: ['maps'] }))
    expect(out).toMatchObject({ url: 'https://checkout.test/cs_test_1', sessionId: 'cs_test_1' })
    const args = s.create.mock.calls[0]![0]
    expect(args.mode).toBe('subscription')
    expect(args.line_items).toEqual([
      { price_data: { currency: 'usd', unit_amount: 10_500, recurring: { interval: 'month' }, product_data: { name: 'Frequency Business plan, your mix' } }, quantity: 1 },
    ])
    const metadata = { kind: 'space_plan', space_id: 'space-1', plan: 'business', billing_interval: 'month', plan_mix: 'v4|s|99|m|100.100.100.100.100.100|maps|qr' }
    expect(args.metadata).toEqual(metadata)
    expect(args.subscription_data).toEqual({ metadata })
    expect(args.client_reference_id).toBe('space-1')
    expect(args.customer_email).toBe('owner@example.com')
  })

  it('a yearly mix bills ten months once a year, and the Collective price point lands on Collective', async () => {
    await createSpacePlanMixCheckout('space-1', mix({ price: 149, annual: true, parts: [...presets.Agency] }))
    expect(s.loadoutSellable).toHaveBeenCalledWith('collective')
    const args = s.create.mock.calls[0]![0]
    expect(args.line_items[0].price_data).toMatchObject({ unit_amount: 149_000, recurring: { interval: 'year' } })
    expect(args.metadata).toMatchObject({ plan: 'collective', billing_interval: 'year' })
  })

  it('NEVER TRUSTS A CLIENT TOTAL: extra figures on the selection change neither the price nor the rows', async () => {
    const padded = { ...mix(), monthly: 1, invoice: 1, bill: 1, capacity: { codes: 100_000 }, limits: { codes: 100_000 } }
    await createSpacePlanMixCheckout('space-1', padded)
    const args = s.create.mock.calls[0]![0]
    expect(args.line_items[0].price_data.unit_amount).toBe(9_900)
    expect(allocationGrantsForPlan(planSelectionFromMetadata(args.metadata))).toEqual(allocationGrantsForPlan(mix()))
  })

  it('the metadata fits Stripe (50 keys, 40-character keys, 500-character values) and round-trips to the same rows', async () => {
    const plan = mix({ price: 149, annual: true, selected: ['maps', 'chart'], standalone: ['qr', 'events', 'book'], parts: [101, 100, 100, 100, 100, 99] })
    await createSpacePlanMixCheckout('5f0c2f2e-0d1b-4c58-9a44-1d6f0e7a3b21', plan)
    const metadata = s.create.mock.calls[0]![0].metadata as Record<string, string>
    expect(Object.keys(metadata)).toEqual(['kind', 'space_id', 'plan', 'billing_interval', 'plan_mix'])
    for (const [key, value] of Object.entries(metadata)) {
      expect(key.length).toBeLessThanOrEqual(40)
      expect(value.length).toBeLessThanOrEqual(500)
    }
    expect(allocationGrantsForPlan(planSelectionFromMetadata(metadata))).toEqual(allocationGrantsForPlan(plan))
  })
})

describe('what it refuses', () => {
  it.each([
    ['not a selection at all', { price: 99 }],
    ['a price outside the planner range', mix({ price: 10 })],
    ['parts that do not sum to 600', mix({ parts: [200, 200, 200, 1, 0, 0] })],
    ['a price between Business and Collective', mix({ price: 120 })],
    ['a standalone selection, which must never set a plan label', mix({ mode: 'solo', standalone: ['qr'] })],
  ])('%s', async (_name, selection) => {
    expect(planMixOffer(selection)).toBeNull()
    expect(await createSpacePlanMixCheckout('space-1', selection)).toBeNull()
    expect(s.create).not.toHaveBeenCalled()
  })

  it('a Space that already pays for a plan (a second checkout is a second bill)', async () => {
    s.liveSubscription.mockResolvedValue(true)
    expect(await createSpacePlanMixCheckout('space-1', mix())).toBeNull()
    expect(s.create).not.toHaveBeenCalled()
  })

  it('a practice sandbox', async () => {
    s.sandbox.mockResolvedValue(true)
    expect(await createSpacePlanMixCheckout('space-1', mix())).toBeNull()
    expect(s.create).not.toHaveBeenCalled()
  })

  it('a Space with no owner, or one that cannot be read', async () => {
    s.space = { id: 'space-1', owner_profile_id: null }
    expect(await createSpacePlanMixCheckout('space-1', mix())).toBeNull()
    s.space = null
    expect(await createSpacePlanMixCheckout('space-1', mix())).toBeNull()
    expect(s.create).not.toHaveBeenCalled()
  })

  it('an owner row that cannot be read, rather than minting a second Stripe customer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    s.ownerError = { message: 'unreadable' }
    expect(await createSpacePlanMixCheckout('space-1', mix())).toBeNull()
    expect(s.create).not.toHaveBeenCalled()
  })
})
