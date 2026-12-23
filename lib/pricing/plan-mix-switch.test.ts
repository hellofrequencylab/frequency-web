import { describe, it, expect, beforeEach, vi } from 'vitest'

// THE PLAN MIX SELL SWITCH. `plan_mix_enabled` defaults OFF, and a mix sells only when it AND the master
// billing switch are on. Every doubt (no row, an unreadable table) answers "not on sale".

const s = vi.hoisted(() => ({ rows: [] as { key: string; value: unknown }[], throws: false, billingEnabled: true }))

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('@/lib/billing/enabled', () => ({ billingEnabled: () => s.billingEnabled }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      if (s.throws) throw new Error('db down')
      return { select: () => ({ in: () => Promise.resolve({ data: s.rows }) }) }
    },
  }),
}))

import { PRICING_FLAG_KEYS, loadPricingFlags, planMixSellable } from './settings'

beforeEach(() => {
  s.rows = []
  s.throws = false
  s.billingEnabled = true
})

describe('plan_mix_enabled', () => {
  it('is a known switch and defaults OFF when no row exists', async () => {
    expect(PRICING_FLAG_KEYS).toContain('plan_mix_enabled')
    expect((await loadPricingFlags()).plan_mix_enabled).toBe(false)
    expect(await planMixSellable()).toBe(false)
  })

  it('is not on sale with only the master switch on', async () => {
    s.rows = [{ key: 'billing_live', value: true }]
    expect(await planMixSellable()).toBe(false)
  })

  it('is not on sale with only its own switch on', async () => {
    s.rows = [{ key: 'plan_mix_enabled', value: true }]
    expect(await planMixSellable()).toBe(false)
  })

  it('is on sale only with both on, and Stripe configured', async () => {
    s.rows = [{ key: 'billing_live', value: true }, { key: 'plan_mix_enabled', value: true }]
    expect(await planMixSellable()).toBe(true)
    s.billingEnabled = false
    expect(await planMixSellable()).toBe(false)
  })

  it('an unreadable flags table is "not on sale"', async () => {
    s.rows = [{ key: 'billing_live', value: true }, { key: 'plan_mix_enabled', value: true }]
    s.throws = true
    expect(await planMixSellable()).toBe(false)
  })
})
