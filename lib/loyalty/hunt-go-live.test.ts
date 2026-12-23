// Taking a hunt live is the one write the live-loyalty-campaign meter (space_loyalty_campaigns)
// guards, and the one place a downgraded Space could have started a campaign its plan no longer
// includes (Path B decisions 2026-12-21, answers 3 and 7). A hunt that is already live is never
// touched, ending one is never refused, and nothing here bites before the limits are live.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  hunt: {} as Record<string, unknown>,
  updates: [] as Record<string, unknown>[],
  eligible: null as 'plan' | null,
  live: true,
  meter: vi.fn(),
}))
vi.mock('@/lib/spaces/store', () => ({ getSpaceBySlug: async () => null }))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => h.live }))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkLoyaltyCampaignMeter: (...a: unknown[]) => h.meter(...a) }))
vi.mock('./store', () => ({
  loyaltyOwnerGate: async (spaceId: string) => ({ space: { id: spaceId, plan: 'business' }, callerId: 'owner' }),
  loyaltyEligibility: async () => h.eligible,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const q: Record<string, unknown> = {}
      let patch: Record<string, unknown> | null = null
      for (const m of ['select', 'eq', 'in', 'order']) q[m] = () => q
      q.update = (p: Record<string, unknown>) => ((patch = p), q)
      q.maybeSingle = async () => ({ data: table === 'loyalty_hunts' ? h.hunt : null, error: null })
      q.then = (res: (v: unknown) => unknown) => {
        if (patch) {
          h.updates.push(patch)
          return Promise.resolve(res({ error: null }))
        }
        const stops = ['s1', 's2', 's3'].map((space_id, position) => ({ hunt_id: 'hunt-1', space_id, status: 'accepted', position }))
        return Promise.resolve(res({ data: table === 'loyalty_hunt_stops' ? stops : [], error: null }))
      }
      return q
    },
  }),
}))

import { writeHuntStatus } from './hunt-store'

const FULL = 'Your plan includes 1 live hunt at a time, and all of them are in use. End one, or see plans for more.'

beforeEach(() => {
  h.hunt = {
    id: 'hunt-1', slug: 'spring', host_space_id: 's1', title: 'Spring trail', description: null,
    starts_on: '2020-01-01', ends_on: '2999-01-01', reward_title: 'A tote', reward_value_cents: 0, reward_note: null, status: 'draft',
  }
  h.updates = []
  h.eligible = null
  h.live = true
  h.meter.mockReset().mockResolvedValue({ ok: true })
})

describe('taking a draft hunt live', () => {
  it('under the cap it goes live, after asking the meter for this Space', async () => {
    expect(await writeHuntStatus('s1', 'hunt-1', 'live')).toEqual({ ok: true })
    expect(h.meter).toHaveBeenCalledWith('s1')
    expect(h.updates.map((u) => u.status)).toEqual(['live'])
  })

  it('at the cap it is refused with the meter sentence and nothing is written', async () => {
    h.meter.mockResolvedValue({ ok: false, error: FULL })
    expect(await writeHuntStatus('s1', 'hunt-1', 'live')).toEqual({ error: FULL })
    expect(h.updates).toEqual([])
  })

  it('a Space that moved off Business cannot start a new campaign from an old draft', async () => {
    h.eligible = 'plan'
    const res = await writeHuntStatus('s1', 'hunt-1', 'live')
    expect(res).toEqual({ error: 'Regulars is a Business feature. Upgrade the Space to take this hunt live.' })
    expect(h.updates).toEqual([])
  })

  it('before the limits are live the plan floor is not asked here, so nothing new is refused', async () => {
    h.live = false
    h.eligible = 'plan'
    expect(await writeHuntStatus('s1', 'hunt-1', 'live')).toEqual({ ok: true })
  })

  it('pressing go live again on a live hunt is refused as already live and never asks the meter twice', async () => {
    h.hunt.status = 'live'
    expect(await writeHuntStatus('s1', 'hunt-1', 'live')).toEqual({ error: 'This hunt is already past its draft.' })
    expect(h.meter).not.toHaveBeenCalled()
    expect(h.updates).toEqual([])
  })
})

describe('a hunt that is already live', () => {
  it('can always be ended: a full meter and a lost plan refuse nothing', async () => {
    h.hunt.status = 'live'
    h.eligible = 'plan'
    h.meter.mockResolvedValue({ ok: false, error: FULL })
    expect(await writeHuntStatus('s1', 'hunt-1', 'ended')).toEqual({ ok: true })
    expect(h.meter).not.toHaveBeenCalled()
    expect(h.updates.map((u) => u.status)).toEqual(['ended'])
  })
})
