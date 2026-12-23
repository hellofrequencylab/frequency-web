// Round 4, second job: the station (hand over or void a reward, the held-claim queue, the venue report)
// and the moderation door read the venue Space and the actor's seat at the moment of the action.
// Mocked: the service-role reads and the two Space reads. Real: the fact loaders, venue-standing and decide().
import { beforeEach, describe, expect, it, vi } from 'vitest'

type R = Record<string, unknown>
const world = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  spaces: {} as Record<string, { id: string; name: string; status: string; ownerProfileId: string }>,
  seats: {} as Record<string, { role: string; status: string } | undefined>,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const filters: [string, unknown][] = []
      const rows = () => (world.tables[table] ?? []).filter((r: R) => filters.every(([c, v]) => (v && typeof v === 'object' && 'anyOf' in v ? (v as { anyOf: unknown[] }).anyOf.includes(r[c]) : r[c] === v)))
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => (filters.push([c, v]), q),
        limit: () => q,
        in: (c: string, vs: unknown[]) => (filters.push([c, { anyOf: vs }]), q),
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(res),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => world.spaces[id] ?? null }))
vi.mock('@/lib/spaces/membership', async () => ({
  ...(await vi.importActual<typeof import('@/lib/spaces/membership-core')>('@/lib/spaces/membership-core')),
  readSpaceMembershipFresh: async (spaceId: string, profileId: string) => {
    const seat = world.seats[`${spaceId}:${profileId}`]
    return seat ? { spaceId, profileId, ...seat } : null
  },
  getSpaceMembership: async () => { throw new Error('the cached membership read was used') },
}))

import { mayModerate } from './moderation-actions'
import { loadModerationFacts } from './moderation-store'
import { mayRedeem } from './redemption'
import { loadStationFacts } from './redemption-store'
import { issueChallenge } from './staff-proof'
import { verifyAtDoor } from './staff-review'
import { loadStaffFacts } from './staff-store'

const NOW = Math.floor(Date.parse('2026-11-16T12:00:00Z') / 1000)
const redeem = async (who: string) => {
  const facts = await loadStationFacts(who, 'h1')
  return { venues: facts?.staffVenueSpaceIds ?? [], venue: facts?.venueSpaceId ?? null, allowed: !!facts && mayRedeem(facts, 'h1', NOW) }
}
const moderate = async (who: string, action: 'pause' | 'resume' | 'close' = 'pause') => {
  const facts = await loadModerationFacts(who, 'h1')
  return !!facts && mayModerate(facts, action, 'h1', NOW)
}

beforeEach(() => {
  world.spaces = {
    studio: { id: 'studio', name: 'Sample Studio', status: 'active', ownerProfileId: 'studio-owner' },
    shop: { id: 'shop', name: 'Sample Print Shop', status: 'active', ownerProfileId: 'shop-owner' },
    cafe: { id: 'cafe', name: 'Sample Cafe', status: 'active', ownerProfileId: 'cafe-owner' },
  }
  world.seats = {
    'studio:studio-admin': { role: 'admin', status: 'active' },
    'shop:shop-editor': { role: 'editor', status: 'active' },
    'cafe:cafe-editor': { role: 'editor', status: 'active' },
  }
  world.tables = {
    hunts: [{ id: 'h1', visibility: 'public', owner_profile_id: 'organiser', owner_space_id: 'studio' }],
    hunt_roles: [],
    hunt_partners: [
      { hunt_id: 'h1', space_id: 'shop', status: 'accepted', effective_at: '2026-01-01T00:00:00Z', revoked_at: null, permitted_roles: ['operator'] },
    ],
  }
})

describe('the reward station', () => {
  it('lets current staff of an active partner venue hand over a reward', async () => {
    expect(await redeem('shop-editor')).toEqual({ venues: ['shop'], venue: 'shop', allowed: true })
    expect(await redeem('shop-owner')).toMatchObject({ venue: 'shop', allowed: true })
  })

  it.each(['suspended', 'archived'])('refuses every member of a partner venue whose Space is %s', async (status) => {
    world.spaces.shop.status = status
    expect(await redeem('shop-editor')).toEqual({ venues: [], venue: null, allowed: false })
    expect(await redeem('shop-owner')).toEqual({ venues: [], venue: null, allowed: false })
  })

  it('a Space suspended between two hand-overs refuses the second, and returns when it is active again', async () => {
    expect((await redeem('shop-editor')).allowed).toBe(true)
    world.spaces.shop.status = 'suspended'
    expect((await redeem('shop-editor')).allowed).toBe(false)
    world.spaces.shop.status = 'active'
    expect((await redeem('shop-editor')).allowed).toBe(true)
  })

  it.each([
    ['suspended', { role: 'editor', status: 'suspended' }],
    ['lowered to viewer', { role: 'viewer', status: 'active' }],
    ['removed', undefined],
  ])('refuses a staff member whose seat was %s', async (_label, seat) => {
    world.seats['shop:shop-editor'] = seat
    expect(await redeem('shop-editor')).toEqual({ venues: [], venue: null, allowed: false })
  })

  it('refuses staff of a second Space that is not a partner on this Hunt', async () => {
    expect(await redeem('cafe-editor')).toEqual({ venues: [], venue: null, allowed: false })
    expect(await redeem('cafe-owner')).toEqual({ venues: [], venue: null, allowed: false })
  })

  it('with two partner venues, suspending one Space leaves the other venue working and never lends its standing', async () => {
    world.tables.hunt_partners.push({ hunt_id: 'h1', space_id: 'cafe', status: 'accepted', effective_at: '2026-01-01T00:00:00Z', revoked_at: null, permitted_roles: ['operator'] })
    world.spaces.shop.status = 'suspended'
    expect(await redeem('cafe-editor')).toEqual({ venues: ['cafe'], venue: 'cafe', allowed: true })
    expect((await redeem('shop-editor')).allowed).toBe(false)
  })

  it('refuses the home Space\'s own staff while that Space is suspended', async () => {
    expect((await redeem('studio-admin')).venues).toEqual(['studio'])
    world.spaces.studio.status = 'suspended'
    expect((await redeem('studio-admin')).venues).toEqual([])
  })
})

describe('pause, resume and close', () => {
  it('lets the owner and an admin of the active owner Space act', async () => {
    expect(await moderate('studio-owner')).toBe(true)
    expect(await moderate('studio-admin', 'close')).toBe(true)
  })

  it.each(['suspended', 'archived'])('refuses the owner Space\'s owner and admin while the Space is %s', async (status) => {
    world.spaces.studio.status = status
    for (const action of ['pause', 'resume', 'close'] as const) {
      expect(await moderate('studio-owner', action)).toBe(false)
      expect(await moderate('studio-admin', action)).toBe(false)
    }
  })

  it('refuses an admin whose seat was suspended or removed, and the admin of a second Space', async () => {
    world.seats['studio:studio-admin'] = { role: 'admin', status: 'suspended' }
    expect(await moderate('studio-admin')).toBe(false)
    world.seats['studio:studio-admin'] = undefined
    expect(await moderate('studio-admin')).toBe(false)
    world.seats['shop:shop-admin'] = { role: 'admin', status: 'active' }
    expect(await moderate('shop-admin')).toBe(false)
    expect(await moderate('shop-owner')).toBe(false)
  })
})

// Path A's Hunts decision: "Suspended or archived venues lose authority even for the owner. Venue staff
// actions and player scans are different paths." The station and the moderation door are above; this is
// the third staff door, crediting a stop by hand, taken to its command.
describe('crediting a stop by hand at the door', () => {
  const scope = { huntId: 'h1', placementId: 'pl-1', venueSpaceId: 'shop', runId: 'run-1' }
  const rpc = vi.fn()
  const credit = async (who: string) => {
    const facts = await loadStaffFacts(who, scope)
    if (!facts) return 'not_found'
    const token = issueChallenge({ secret: 'door-secret', scope, now: NOW })
    const out = await verifyAtDoor({ secret: 'door-secret', rpc, loadFacts: async () => facts }, { staffId: who, token, scope, missionKey: facts.missionKey, nowEpoch: NOW + 1 })
    return out.ok ? 'credited' : out.reason
  }

  beforeEach(() => {
    rpc.mockReset()
    rpc.mockImplementation(async (fn: string) => ({ data: fn === 'hunt_claim_apply' ? { result: 'credited', claim_id: 'c-1' } : true, error: null }))
    Object.assign(world.tables.hunts[0], { status: 'live', current_version_id: 'v1' })
    world.tables.hunt_placements = [{ id: 'pl-1', hunt_id: 'h1', revoked_at: null }]
    world.tables.hunt_mission_placements = [{ hunt_id: 'h1', version_id: 'v1', placement_id: 'pl-1', venue_space_id: 'shop', mission_key: 'stop-1' }]
    world.tables.hunt_runs = [{ id: 'run-1', hunt_id: 'h1', version_id: 'v1', state: 'active', subject_profile_id: 'local-member' }]
  })

  it('the owner and an editor of the active venue have standing at its door', async () => {
    expect((await loadStaffFacts('shop-owner', scope))?.staffVenueSpaceIds).toEqual(['shop'])
    expect((await loadStaffFacts('shop-editor', scope))?.staffVenueSpaceIds).toEqual(['shop'])
    expect(await credit('shop-owner')).toBe('credited')
    expect(rpc).toHaveBeenCalledWith('hunt_claim_apply', expect.objectContaining({ p_actor: 'local-member', p_assurance: 'staff' }))
  })

  it.each(['suspended', 'archived'])('the owner of a %s venue has no standing at its door, and no command is called', async (status) => {
    world.spaces.shop.status = status
    for (const who of ['shop-owner', 'shop-editor']) {
      expect((await loadStaffFacts(who, scope))?.staffVenueSpaceIds).toEqual([])
      expect(await credit(who)).toBe('forbidden')
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('the owner of a suspended venue keeps no standing from owning it: not at a second venue, and not on the Hunt', async () => {
    world.spaces.shop.status = 'suspended'
    world.tables.hunt_partners.push({ hunt_id: 'h1', space_id: 'cafe', status: 'accepted', effective_at: '2026-01-01T00:00:00Z', revoked_at: null, permitted_roles: ['operator'] })
    world.tables.hunt_mission_placements[0].venue_space_id = 'cafe'
    expect((await loadStaffFacts('shop-owner', { ...scope, venueSpaceId: 'cafe' }))?.staffVenueSpaceIds).toEqual([])
    expect(await moderate('shop-owner')).toBe(false)
    expect((await redeem('shop-owner')).allowed).toBe(false)
  })

  it('standing returns with the Space: suspended between two credits refuses the second, active again allows the third', async () => {
    expect((await loadStaffFacts('shop-owner', scope))?.staffVenueSpaceIds).toEqual(['shop'])
    world.spaces.shop.status = 'suspended'
    expect(await credit('shop-owner')).toBe('forbidden')
    world.spaces.shop.status = 'active'
    expect((await loadStaffFacts('shop-owner', scope))?.staffVenueSpaceIds).toEqual(['shop'])
  })
})
