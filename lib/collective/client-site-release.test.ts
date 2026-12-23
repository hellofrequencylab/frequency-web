import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4808. Deleting a client website takes it off the Network's bill first, whoever deletes it.
const state = vi.hoisted(() => ({
  network: null as Record<string, unknown> | null,
  networkError: null as { message: string } | null,
  linked: true,
  gates: [] as unknown[],
  update: vi.fn(),
}))
const line = (key: string, id: string, quantity: number) => ({ id, quantity, price: { id: `price_${key}`, recurring: { interval: 'month' }, metadata: { frequency_pricing_key: `${key}_month` } } })
vi.mock('./extra-space-billing', () => ({ ownedSubscription: async (_id: string, gate: unknown) => {
  state.gates.push(gate)
  return { ownerId: 'o', plan: 'network', sub: { id: 'sub_1', items: { data: [line('network_base', 'si_base', 1), line('network_site', 'si_1', 1)] } } }
} }))
vi.mock('@/lib/billing/stripe', () => ({ stripe: { subscriptions: { update: state.update } } }))
vi.mock('@/lib/billing/space-subscriptions', () => ({ reconcileSpacePlanSubscription: async () => undefined }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({
  select: () => {
    const q = {
      eq: () => q,
      maybeSingle: async () => ({ data: state.network, error: state.networkError }),
      then: (done: (v: unknown) => void) => done({ data: state.linked ? [{ entitlements: {} }] : [], error: null }),
    }
    return q
  },
  update: (v: { reseller_network_id: string | null }) => ({ eq: async () => { state.linked = v.reseller_network_id !== null; return { error: null } } }),
}) }) }))
import { releaseClientSiteForDelete } from './client-site-billing'

beforeEach(() => {
  state.network = { plan: 'network', stripe_subscription_id: 'sub_1' }
  state.networkError = null
  state.linked = true
  state.gates = []
  state.update.mockReset().mockResolvedValue({ id: 'sub_1' })
})

describe('releaseClientSiteForDelete', () => {
  it('drops the site from the bill without needing the Network owner to be the one deleting', async () => {
    expect(await releaseClientSiteForDelete('n', 's')).toEqual({ data: undefined })
    expect(state.update.mock.calls[0][1]).toMatchObject({ items: [{ id: 'si_1', deleted: true }] })
    expect(state.gates).toEqual([{ ownerGated: false }])
  })
  it('puts the site back and refuses when Stripe refuses', async () => {
    state.update.mockRejectedValue(new Error('down'))
    expect(await releaseClientSiteForDelete('n', 's')).toHaveProperty('error')
    expect(state.linked).toBe(true)
  })
  it('refuses when the Network cannot be read', async () => {
    state.networkError = { message: 'down' }
    expect(await releaseClientSiteForDelete('n', 's')).toHaveProperty('error')
    expect(state.update).not.toHaveBeenCalled()
  })
  it('has nothing to change for a Network with no subscription', async () => {
    state.network = { plan: 'network', stripe_subscription_id: null }
    expect(await releaseClientSiteForDelete('n', 's')).toEqual({ data: undefined })
    expect(state.update).not.toHaveBeenCalled()
  })
})
