import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-3250: the live Stripe account had no saved billing portal configuration, so every portal session failed.
// The configuration is owned in code: reused by its stamp, created once when missing, and it never lets the
// portal switch plans (a Founding Year is `trialing` until 2028 and would switch for free).
vi.mock('server-only', () => ({}))
const m = vi.hoisted(() => ({
  existing: [] as { id: string; metadata: Record<string, string> }[],
  created: [] as Record<string, unknown>[],
}))
vi.mock('@/lib/billing/stripe', () => ({
  appUrl: () => 'https://app.test',
  stripe: {
    billingPortal: {
      configurations: {
        list: vi.fn(async () => ({ data: m.existing })),
        create: vi.fn(async (params: Record<string, unknown>) => {
          m.created.push(params)
          return { id: 'bpc_new' }
        }),
      },
    },
  },
}))

beforeEach(() => {
  vi.resetModules()
  m.existing = []
  m.created = []
})

describe('portalConfigurationId', () => {
  it('creates the configuration once when the account has none', async () => {
    const { portalConfigurationId } = await import('./portal-config')
    expect(await portalConfigurationId()).toBe('bpc_new')
    expect(await portalConfigurationId()).toBe('bpc_new')
    expect(m.created).toHaveLength(1)
  })

  it('reuses the stamped configuration and ignores anyone else’s', async () => {
    m.existing = [
      { id: 'bpc_other', metadata: {} },
      { id: 'bpc_mine', metadata: { frequency_portal: 'manage-v1' } },
    ]
    const { portalConfigurationId } = await import('./portal-config')
    expect(await portalConfigurationId()).toBe('bpc_mine')
    expect(m.created).toHaveLength(0)
  })
})

describe('portalConfigurationParams', () => {
  it('cancels at period end and never switches plans', async () => {
    const { portalConfigurationParams } = await import('./portal-config')
    const p = portalConfigurationParams('https://app.test')
    expect(p.features.subscription_update.enabled).toBe(false)
    expect(p.features.subscription_cancel).toMatchObject({ enabled: true, mode: 'at_period_end', proration_behavior: 'none' })
    expect(p.features.payment_method_update.enabled).toBe(true)
    expect(p.business_profile.privacy_policy_url).toBe('https://app.test/privacy')
  })
})
