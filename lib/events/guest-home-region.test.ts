import { describe, it, expect, vi } from 'vitest'
import { launchRegionFromSeats, setHomeRegionFromClaimedSeats, type HomeRegionClient } from '@/lib/events/guest-home-region'

const LAUNCH = 'r-launch'

function client(over: { profileRegion?: string | null; seats?: string[]; eventRegions?: (string | null)[]; fail?: boolean }) {
  const update = vi.fn(() => ({ eq: () => ({ is: async () => ({}) }) }))
  const from = (table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => {
          if (over.fail) throw new Error('read failed')
          if (table === 'profiles') return { data: { nexus_region_id: over.profileRegion ?? null } }
          return { data: { id: LAUNCH } }
        },
        limit: async () => ({ data: (over.seats ?? []).map((event_id) => ({ event_id })) }),
      }),
      in: async () => ({ data: (over.eventRegions ?? []).map((scope_region_id) => ({ scope_region_id })) }),
    }),
    update,
  })
  return { session: { from } as unknown as HomeRegionClient, update }
}

describe('guest home region (LIVE-3236)', () => {
  it('picks the launch region only when a seat is in it', () => {
    expect(launchRegionFromSeats([{ scope_region_id: LAUNCH }], LAUNCH)).toBe(LAUNCH)
    expect(launchRegionFromSeats([{ scope_region_id: 'r-other' }, { scope_region_id: null }], LAUNCH)).toBeNull()
    expect(launchRegionFromSeats([{ scope_region_id: LAUNCH }], null)).toBeNull()
  })

  it('writes the launch region for a claimed seat there', async () => {
    const { session, update } = client({ seats: ['e1'], eventRegions: [LAUNCH] })
    await setHomeRegionFromClaimedSeats(session, 'p1')
    expect(update).toHaveBeenCalledWith({ nexus_region_id: LAUNCH })
  })

  it('never replaces a region, and writes nothing for a seat elsewhere or no seat', async () => {
    for (const over of [
      { profileRegion: 'r-set', seats: ['e1'], eventRegions: [LAUNCH] },
      { seats: ['e1'], eventRegions: ['r-other'] },
      { seats: [] },
    ]) {
      const { session, update } = client(over)
      await setHomeRegionFromClaimedSeats(session, 'p1')
      expect(update).not.toHaveBeenCalled()
    }
  })

  it('never throws on the login path', async () => {
    const { session } = client({ fail: true })
    await expect(setHomeRegionFromClaimedSeats(session, 'p1')).resolves.toBeUndefined()
  })
})
