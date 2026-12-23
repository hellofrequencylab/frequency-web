// Who may act for a venue Space on a Hunt, read at the moment of the action: the Space must be active
// and the person must hold a direct, active seat in THAT Space (or own it). Mocked: the two reads.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Seat = { role: string; status: string }
const world = vi.hoisted(() => ({
  spaces: {} as Record<string, { id: string; status?: string; ownerProfileId: string | null } | null>,
  seats: {} as Record<string, Seat | null>,
  reads: [] as string[],
  down: false,
}))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => { world.reads.push(`space:${id}`); return world.spaces[id] ?? null },
}))
vi.mock('@/lib/spaces/membership', async () => ({
  ...(await vi.importActual<typeof import('@/lib/spaces/membership-core')>('@/lib/spaces/membership-core')),
  readSpaceMembershipFresh: async (spaceId: string, profileId: string) => {
    world.reads.push(`seat:${spaceId}:${profileId}`)
    if (world.down) throw new Error('down')
    const seat = world.seats[`${spaceId}:${profileId}`]
    return seat ? { id: 'm', spaceId, profileId, invitedBy: null, createdAt: '', ...seat } : null
  },
  // The request-cached read must never decide a venue action.
  getSpaceMembership: async () => { throw new Error('the cached membership read was used') },
}))
vi.mock('@/lib/auth', () => ({ isPlatformStaff: async () => true }))

import { venueStandingNow } from './venue-standing'

beforeEach(() => {
  world.reads.length = 0
  world.down = false
  world.spaces = {
    shop: { id: 'shop', status: 'active', ownerProfileId: 'shop-owner' },
    cafe: { id: 'cafe', status: 'active', ownerProfileId: 'cafe-owner' },
  }
  world.seats = {
    'shop:shop-admin': { role: 'admin', status: 'active' },
    'shop:shop-editor': { role: 'editor', status: 'active' },
    'shop:shop-viewer': { role: 'viewer', status: 'active' },
    'cafe:cafe-editor': { role: 'editor', status: 'active' },
  }
})

describe('venueStandingNow', () => {
  it('gives the owner, an admin and an editor of an active Space their standing, and a viewer none to act on', async () => {
    expect(await venueStandingNow('shop', 'shop-owner')).toMatchObject({ isOwner: true, isAdmin: true, canEditProfile: true })
    expect(await venueStandingNow('shop', 'shop-admin')).toMatchObject({ isOwner: false, isAdmin: true, canEditProfile: true })
    expect(await venueStandingNow('shop', 'shop-editor')).toMatchObject({ isOwner: false, isAdmin: false, canEditProfile: true })
    expect(await venueStandingNow('shop', 'shop-viewer')).toMatchObject({ isAdmin: false, canEditProfile: false })
  })

  it.each(['suspended', 'archived', 'paused', undefined])('refuses everyone, the owner included, when the Space is %s', async (status) => {
    world.spaces.shop = { id: 'shop', status, ownerProfileId: 'shop-owner' }
    for (const who of ['shop-owner', 'shop-admin', 'shop-editor']) expect(await venueStandingNow('shop', who)).toBeNull()
  })

  it('refuses a Space that is gone, and a read that answers another Space', async () => {
    world.spaces.shop = null
    expect(await venueStandingNow('shop', 'shop-owner')).toBeNull()
    world.spaces.shop = { id: 'cafe', status: 'active', ownerProfileId: 'shop-owner' }
    expect(await venueStandingNow('shop', 'shop-owner')).toBeNull()
  })

  it.each(['suspended', 'invited', 'removed'])('refuses a seat that is %s', async (status) => {
    world.seats['shop:shop-admin'] = { role: 'admin', status }
    expect(await venueStandingNow('shop', 'shop-admin')).toBeNull()
  })

  it('reads the seat again on every call: a role removed or lowered between two actions is gone on the second', async () => {
    expect(await venueStandingNow('shop', 'shop-admin')).toMatchObject({ isAdmin: true })
    world.seats['shop:shop-admin'] = { role: 'editor', status: 'active' }
    expect(await venueStandingNow('shop', 'shop-admin')).toMatchObject({ isAdmin: false, canEditProfile: true })
    world.seats['shop:shop-admin'] = null
    expect(await venueStandingNow('shop', 'shop-admin')).toBeNull()
    expect(world.reads.filter((r) => r === 'seat:shop:shop-admin')).toHaveLength(3)
    expect(world.reads.filter((r) => r === 'space:shop')).toHaveLength(3)
  })

  it('reads the Space again on every call: a Space suspended between two actions refuses the second', async () => {
    expect(await venueStandingNow('shop', 'shop-editor')).not.toBeNull()
    world.spaces.shop = { id: 'shop', status: 'suspended', ownerProfileId: 'shop-owner' }
    expect(await venueStandingNow('shop', 'shop-editor')).toBeNull()
  })

  it('a seat in one Space is nothing in a second Space', async () => {
    expect(await venueStandingNow('cafe', 'shop-owner')).toBeNull()
    expect(await venueStandingNow('cafe', 'shop-admin')).toBeNull()
    expect(await venueStandingNow('shop', 'cafe-editor')).toBeNull()
    expect(await venueStandingNow('cafe', 'cafe-editor')).toMatchObject({ canEditProfile: true })
  })

  it('platform staff with no seat have no venue standing, and neither has a stranger or nobody', async () => {
    expect(await venueStandingNow('shop', 'platform-staff')).toBeNull()
    expect(await venueStandingNow('shop', '')).toBeNull()
    expect(await venueStandingNow('', 'shop-owner')).toBeNull()
  })

  it('refuses when the seat cannot be read', async () => {
    world.down = true
    expect(await venueStandingNow('shop', 'shop-admin')).toBeNull()
  })
})
