import { beforeEach, describe, expect, it, vi } from 'vitest'

// teamAccessFor: the Team seat rule for a NAMED person, and getCurrentTeamAccess built on top of it.
// MOCKED: the session, the Space read and the fresh seat read.

type Seat = { role: string; status: string }
const world = vi.hoisted(() => ({ actor: null as string | null, sessionReads: 0, seats: new Map<string, { role: string; status: string }>(), status: 'active', seatReads: [] as string[] }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => { world.sessionReads++; return world.actor } }))
vi.mock('./store', () => ({
  getSpaceById: async (id: string) => (id === 'gone' ? null : { id, ownerProfileId: 'owner', status: world.status, featureRoles: { events: 'admin' } }),
}))
vi.mock('./membership', async (original) => ({
  ...await original<typeof import('./membership')>(),
  readSpaceMembershipFresh: async (spaceId: string, profileId: string) => { world.seatReads.push(`${spaceId}/${profileId}`); return world.seats.get(`${spaceId}/${profileId}`) ?? null },
}))

import { getCurrentTeamAccess, teamAccessFor } from './team-access'

const seat = (spaceId: string, profileId: string, s: Seat) => world.seats.set(`${spaceId}/${profileId}`, s)
beforeEach(() => {
  Object.assign(world, { actor: null, sessionReads: 0, status: 'active', seatReads: [] })
  world.seats.clear()
  seat('studio', 'ana', { role: 'editor', status: 'active' })
})

describe('teamAccessFor', () => {
  it('finds the named person\'s active seat and the owner, without reading the session', async () => {
    expect(await teamAccessFor('studio', 'ana')).toMatchObject({ actor: 'ana', isOwner: false, role: 'editor' })
    expect(await teamAccessFor('studio', 'owner')).toMatchObject({ actor: 'owner', isOwner: true })
    expect(world.sessionReads).toBe(0)
  })

  it('refuses a person with no seat, a seat in another Space, and a seat that is not active', async () => {
    expect(await teamAccessFor('studio', 'ben')).toBeNull()
    expect(await teamAccessFor('west', 'ana')).toBeNull()
    for (const status of ['suspended', 'invited', 'removed']) {
      seat('studio', 'ana', { role: 'editor', status })
      expect(await teamAccessFor('studio', 'ana'), status).toBeNull()
    }
  })

  it('refuses everyone, the owner included, when the Space is suspended, archived or gone', async () => {
    for (const status of ['suspended', 'archived']) {
      world.status = status
      expect(await teamAccessFor('studio', 'ana')).toBeNull()
      expect(await teamAccessFor('studio', 'owner')).toBeNull()
    }
    world.status = 'active'
    expect(await teamAccessFor('gone', 'ana')).toBeNull()
    expect(await teamAccessFor('', 'ana')).toBeNull()
    expect(await teamAccessFor('studio', '')).toBeNull()
  })

  it('reads the seat fresh on every ask, so a removal and a return both show at once', async () => {
    expect(await teamAccessFor('studio', 'ana')).not.toBeNull()
    expect(await teamAccessFor('studio', 'ana')).not.toBeNull()
    world.seats.delete('studio/ana')
    expect(await teamAccessFor('studio', 'ana')).toBeNull()
    seat('studio', 'ana', { role: 'viewer', status: 'active' })
    expect(await teamAccessFor('studio', 'ana')).toMatchObject({ role: 'viewer' })
    expect(world.seatReads).toHaveLength(4)
  })

  it('applies the feature role the Space set', async () => {
    expect(await teamAccessFor('studio', 'ana', 'events')).toBeNull()
    seat('studio', 'ana', { role: 'admin', status: 'active' })
    expect(await teamAccessFor('studio', 'ana', 'events')).toMatchObject({ role: 'admin' })
  })
})

describe('getCurrentTeamAccess', () => {
  it('is the same rule for the signed-in person, and nothing for a signed-out one', async () => {
    expect(await getCurrentTeamAccess('studio')).toBeNull()
    expect(world.seatReads).toEqual([])
    world.actor = 'ana'
    expect(await getCurrentTeamAccess('studio')).toEqual(await teamAccessFor('studio', 'ana'))
    world.actor = 'ben'
    expect(await getCurrentTeamAccess('studio')).toBeNull()
  })
})
