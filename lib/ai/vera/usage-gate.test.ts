import { beforeEach, describe, expect, it, vi } from 'vitest'
import { veraDailyCapReached } from './usage-gate'

const f = vi.hoisted(() => ({ live: false, used: vi.fn(), cap: 10 }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from: () => ({ select: async () => ({ data: [], error: null }) }),
}) }))
vi.mock('../accounting-rpc', () => ({ accountingRpc: f.used }))
vi.mock('@/lib/pricing/settings', () => ({
  featureGatesLive: async () => f.live,
  getPricingValues: async () => ({ vera_free_daily_cap: { messages: f.cap } }),
}))

describe('personal Vera allowance with code defaults', () => {
  beforeEach(() => {
    f.live = true
    f.cap = 10
    f.used.mockReset().mockResolvedValue({ data: 10, error: null })
  })
  it('allows the last included turn and stops the next one until the counter resets', async () => {
    f.used.mockResolvedValueOnce({ data: 9, error: null })
    expect(await veraDailyCapReached('member', 'free')).toBe(false)
    expect(await veraDailyCapReached('member', 'free')).toBe(true)
    expect(f.used).toHaveBeenCalledWith(expect.anything(), 'ai_member_turns_today', { p_profile: 'member' })
    f.used.mockResolvedValueOnce({ data: 0, error: null })
    expect(await veraDailyCapReached('member', 'free')).toBe(false)
  })
  it('uses the current operator cap', async () => {
    f.cap = 11
    expect(await veraDailyCapReached('member', 'free')).toBe(false)
  })
  it('does not read a personal counter for guests, Crew or during grace', async () => {
    expect(await veraDailyCapReached(null, null)).toBe(false)
    expect(await veraDailyCapReached('member', 'crew')).toBe(false)
    f.live = false
    expect(await veraDailyCapReached('member', 'free')).toBe(false)
    expect(f.used).not.toHaveBeenCalled()
  })
})
