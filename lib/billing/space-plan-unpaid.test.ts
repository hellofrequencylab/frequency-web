// A Space plan whose renewal fails (LIVE-4673): it stays while Stripe retries, ends when Stripe gives up, cannot be
// bought twice while the old subscription is open, and comes back with its add-ons when the bill is paid.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  space: {} as Record<string, unknown>,
  sub: {} as Record<string, unknown>,
  addons: [] as string[],
  items: { keys: [] as string[], status: '' },
  allocations: [] as string[],
  mail: [] as string[],
  mark: 0,
}))
vi.mock('server-only', () => ({}))
vi.mock('./stripe', () => ({ appUrl: () => 'https://example.test', stripe: { subscriptions: { retrieve: async () => h.sub } } }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.space, error: null }) }) }),
      update: (v: Row) => ({ eq: async () => { Object.assign(h.space, v); return { error: null } } }),
    }),
    rpc: async () => ({ data: [{ claimed: true, previous: null }], error: null }),
  }),
}))
vi.mock('@/lib/pricing/space-plan', () => ({
  setSpaceAddons: async (_id: string, t: { plan: string; addons: string[] }) => { h.space.plan = t.plan; h.addons = [...t.addons] },
  setSpacePlan: async (_id: string, plan: string) => { h.space.plan = plan; h.addons = [] },
}))
vi.mock('./space-subscription-items', async (orig) => ({
  ...(await orig<typeof import('./space-subscription-items')>()),
  persistSpaceSubscriptionItems: async (_id: string, items: { itemKey: string }[], status: string) => { h.items = { keys: items.map((i) => i.itemKey), status } },
}))
vi.mock('@/lib/spaces/seats', () => ({ setSpaceSeatQuantity: async () => {} }))
vi.mock('./beta-founding', () => ({ grantBetaFounding: async () => {} }))
vi.mock('@/lib/founding/status', () => ({ lapseFoundingStatus: async () => {} }))
vi.mock('./subscription-receipt', () => ({ sendSpacePlanReceipt: async () => { h.mail.push('receipt') } }))
vi.mock('./space-plan-allocations', () => ({ reconcileSpacePlanAllocation: async (_s: unknown, payment: string) => { h.allocations.push(payment) } }))
vi.mock('./plan-payment-failed', () => ({ notifyPlanPaymentFailed: async (s: { status: string }) => { h.mail.push(s.status) } }))

import { routeSpaceSubscription } from './space-subscriptions'
import { spaceHasLiveSubscription } from './space-plan-checkout'
import { spacePlanEndedUnpaid } from './unpaid-plan'

const item = (key: string) => ({ id: `si_${key}`, quantity: 1, price: { id: `price_${key}`, unit_amount: 1900, recurring: { interval: 'month' }, metadata: { frequency_pricing_key: `${key}_month` } } })
const deliver = async (status: string) => {
  h.sub = { id: 'sub_1', status, created: 1, customer: 'cus_1', items: { data: [item('business_base'), item('addon_ai')] }, metadata: { kind: 'space_plan', space_id: 's1', plan: 'business' } }
  await routeSpaceSubscription(h.sub as unknown as Stripe.Subscription)
}

beforeEach(async () => {
  Object.assign(h, { space: { id: 's1', plan: 'free', stripe_subscription_id: null }, addons: [], items: { keys: [], status: '' }, allocations: [], mail: [] })
  await deliver('active')
  h.mail = []
})

describe('a Space plan that stops being paid', () => {
  it('keeps the plan and add-ons while Stripe retries', async () => {
    const before = { plan: h.space.plan, addons: h.addons, keys: h.items.keys }
    expect(before.plan).toBe('business')
    expect(before.addons.length).toBeGreaterThan(0)
    await deliver('past_due')
    expect({ plan: h.space.plan, addons: h.addons, keys: h.items.keys }).toEqual(before)
    expect(h.allocations.at(-1)).toBe('past_due')
    expect(await spacePlanEndedUnpaid('s1')).toBe(false)
  })

  it('ends on the last failed try, keeps the subscription, and refuses a second one beside it', async () => {
    await deliver('past_due')
    await deliver('unpaid')
    expect(h.space).toMatchObject({ plan: 'free', stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1' })
    expect(h.addons).toEqual([])
    expect(h.items).toEqual({ keys: [], status: 'canceled' })
    expect(h.allocations.at(-1)).toBe('canceled')
    expect(await spaceHasLiveSubscription('s1')).toBe(true)
    expect(await spacePlanEndedUnpaid('s1')).toBe(true)
  })

  it('tells the owner once, however often Stripe reports it', async () => {
    await deliver('past_due')
    await deliver('unpaid')
    await deliver('unpaid')
    expect(h.mail).toEqual(['past_due', 'unpaid'])
  })

  it('comes back with its add-ons when the bill is paid late', async () => {
    const addons = h.addons
    await deliver('unpaid')
    await deliver('active')
    expect(h.space).toMatchObject({ plan: 'business', stripe_subscription_id: 'sub_1' })
    expect(h.addons).toEqual(addons)
    expect(h.items.status).toBe('active')
    expect(h.allocations.at(-1)).toBe('active')
  })

  it('lets the owner buy again once the unpaid subscription is cancelled', async () => {
    await deliver('unpaid')
    await deliver('canceled')
    expect(h.space).toMatchObject({ plan: 'free', stripe_subscription_id: null })
    expect(await spaceHasLiveSubscription('s1')).toBe(false)
  })
})
