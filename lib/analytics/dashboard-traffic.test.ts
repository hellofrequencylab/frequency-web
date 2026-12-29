import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getEngagementDashboard, getEngagementTraffic } from './dashboard'

const db = vi.hoisted(() => ({
  rpc: vi.fn(),
  practice: vi.fn(async () => ({})),
  from: vi.fn(() => ({
    select: () => ({ not: () => ({ gte: () => ({ limit: async () => ({ data: [], error: null }) }) }) }),
  })),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }))
vi.mock('./practice', () => ({ getPracticeMetrics: db.practice }))

const missing = { data: null, error: { code: 'PGRST202', message: 'function unavailable' } }
const empty = { data: [], error: null }
const counts = { data: [{ event_type: 'nav.page_view', events: '4', actors: '2' }], error: null }
const pages = { data: [{ value: '/feed', n: '4' }], error: null }

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('staff traffic panels', () => {
  it('preserves page rankings and distinguishes an empty ranking from missing counts', async () => {
    db.rpc.mockResolvedValueOnce(missing).mockResolvedValueOnce(pages).mockResolvedValueOnce(empty)
    expect(await getEngagementTraffic(7)).toEqual({
      byType: null,
      topPages: [{ value: '/feed', n: 4 }],
      topFeatures: [],
    })
    expect(db.rpc).toHaveBeenCalledWith('engagement_event_counts', { _days: 7 })
    expect(db.rpc).toHaveBeenCalledTimes(3)
    expect(db.practice).not.toHaveBeenCalled()
    expect(db.from).not.toHaveBeenCalled()
    expect(console.warn).toHaveBeenCalledWith('[analytics] Engagement function unavailable', 'events', 'PGRST202')
  })

  it('retains traffic if rankings are unavailable', async () => {
    db.rpc.mockResolvedValueOnce(counts).mockResolvedValueOnce(missing).mockResolvedValueOnce(missing)
    expect(await getEngagementTraffic(7)).toEqual({
      byType: [{ eventType: 'nav.page_view', events: 4, actors: 2 }],
      topPages: null,
      topFeatures: null,
    })
  })

  it('propagates a permission error even when another panel is unavailable', async () => {
    db.rpc.mockResolvedValueOnce(missing).mockResolvedValueOnce({ data: null, error: { code: '42501' } }).mockResolvedValueOnce(empty)
    await expect(getEngagementTraffic(7)).rejects.toThrow('Engagement reading unavailable')
  })

  it('still rejects incomplete data for insights and recommendations', async () => {
    db.rpc.mockResolvedValueOnce(missing).mockResolvedValueOnce(pages).mockResolvedValueOnce(empty)
    await expect(getEngagementDashboard(30)).rejects.toThrow('Engagement reading unavailable')
  })
})
