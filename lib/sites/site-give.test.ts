import { beforeEach, describe, expect, it, vi } from 'vitest'

const ask = vi.fn()
const canGive = vi.fn()
vi.mock('@/lib/spaces/donations', () => ({ getDonationAsk: (id: string) => ask(id) }))
vi.mock('@/lib/billing/space-donation-checkout', () => ({ spaceCanTakeDonations: (id: string) => canGive(id) }))

import { SITE_GIVE_SLUG, readSiteGive } from './site-give'

const fund = { id: 'a1', fundLabel: 'Roof fund', description: null, suggestedAmountsCents: [1000, 2500], isActive: true }

describe('readSiteGive (LIVE-4895)', () => {
  beforeEach(() => {
    ask.mockReset()
    canGive.mockReset()
  })

  it('serves /give for an open fund that can take a gift', async () => {
    ask.mockResolvedValue(fund)
    canGive.mockResolvedValue(true)
    expect(SITE_GIVE_SLUG).toBe('give')
    expect(await readSiteGive('s1')).toEqual({ ask: fund })
  })

  it('has no Give page without a fund, with a hidden fund, or when the fund cannot be paid', async () => {
    canGive.mockResolvedValue(true)
    ask.mockResolvedValue(null)
    expect(await readSiteGive('s1')).toBeNull()
    ask.mockResolvedValue({ ...fund, isActive: false })
    expect(await readSiteGive('s1')).toBeNull()
    ask.mockResolvedValue(fund)
    canGive.mockResolvedValue(false)
    expect(await readSiteGive('s1')).toBeNull()
  })
})
