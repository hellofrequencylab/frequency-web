import { beforeEach, describe, expect, it, vi } from 'vitest'

// Which Space a member may adopt a Frequency Starter into. academySpace is the server's answer
// behind adoptProgram (app/(main)/academy/actions.ts): the slug comes from the browser, so it is
// honoured only for a Space the caller manages right now and whose Program tool they hold.
//
// MOCKED: the signed-in member and the database (in-memory spaces and space_members tables). The
// role rules are the real ones in lib/spaces/managed.ts, entitlements.ts, membership.ts and
// function-access.ts, so removing a seat row is what revokes someone. The paid `program`
// entitlement is Path A's and is faked where the app reads it, on the Space row.

type Row = Record<string, unknown>
const io = vi.hoisted(() => ({ me: null as string | null, seats: [] as Row[], spaces: [] as Row[] }))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const rows = table === 'space_members' ? io.seats : table === 'spaces' ? io.spaces : []
      const filters: Array<(r: Row) => boolean> = []
      const q = {
        select: () => q,
        order: () => q,
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q },
        async maybeSingle() { return { data: rows.find((r) => filters.every((f) => f(r))) ?? null, error: null } },
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({ data: rows.filter((r) => filters.every((f) => f(r))), error: null }).then(resolve),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => false }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => io.me, isPlatformStaff: async () => false }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => {
    const row = io.spaces.find((r) => r.id === id)
    return row ? { ...row, ownerProfileId: row.owner_profile_id } : null
  },
  getVisibleSpaceBySlug: async (slug: string) => {
    const row = io.spaces.find((r) => r.slug === slug && r.status === 'active')
    return row ? { id: row.id, slug: row.slug, name: row.name, ownerProfileId: row.owner_profile_id, entitlements: row.entitlements ?? {} } : null
  },
}))
vi.mock('@/lib/circles/templates-data', () => ({ getActiveTemplates: async () => [], templatesEnabled: async () => true }))

import { academySpace } from './academy'

const NORTH = 'space-north'
const SOUTH = 'space-south'
const seat = (profileId: string, spaceId: string, role: string, status = 'active') =>
  io.seats.push({ id: `${profileId}:${spaceId}`, space_id: spaceId, profile_id: profileId, role, status, invited_by: null, created_at: '2026-01-01' })
const pick = (who: string, slug: string) => { io.me = who; return academySpace(who, slug) }

beforeEach(() => {
  io.me = null
  io.seats = []
  io.spaces = [
    { id: NORTH, slug: 'north', name: 'Sample Studio North', type: 'business', status: 'active', brand_name: null, owner_profile_id: 'north-owner' },
    { id: SOUTH, slug: 'south', name: 'Sample Studio South', type: 'business', status: 'active', brand_name: null, owner_profile_id: 'south-owner' },
  ]
  seat('north-admin', NORTH, 'admin')
  seat('north-editor', NORTH, 'editor')
  seat('north-viewer', NORTH, 'viewer')
  seat('south-admin', SOUTH, 'admin')
})

describe('the Space a Starter may be adopted into', () => {
  it('is the caller’s own Space for its owner and its admin', async () => {
    expect(await pick('north-owner', 'north')).toMatchObject({ id: NORTH, slug: 'north' })
    expect(await pick('north-admin', 'north')).toMatchObject({ id: NORTH, slug: 'north' })
  })

  it('is never another Space, whatever slug the browser sends', async () => {
    expect(await pick('south-admin', 'north')).toBeNull()
    expect(await pick('south-owner', 'north')).toBeNull()
    expect(await pick('south-admin', 'south')).toMatchObject({ id: SOUTH })
  })

  it('is refused to an editor and a viewer, because Program is an admin tool', async () => {
    expect(await pick('north-editor', 'north')).toBeNull()
    expect(await pick('north-viewer', 'north')).toBeNull()
  })

  it('is refused once the admin seat is removed, suspended or lowered', async () => {
    io.seats = io.seats.filter((r) => r.profile_id !== 'north-admin')
    expect(await pick('north-admin', 'north')).toBeNull()
    seat('north-admin', NORTH, 'admin', 'suspended')
    expect(await pick('north-admin', 'north')).toBeNull()
    io.seats.find((r) => r.profile_id === 'north-admin')!.status = 'active'
    io.seats.find((r) => r.profile_id === 'north-admin')!.role = 'editor'
    expect(await pick('north-admin', 'north')).toBeNull()
  })

  it('is refused when Program is switched off for the Space, or the Space is not active', async () => {
    io.spaces[0].entitlements = { program: false }
    expect(await pick('north-admin', 'north')).toBeNull()
    io.spaces[0].entitlements = {}
    io.spaces[0].status = 'suspended'
    expect(await pick('north-owner', 'north')).toBeNull()
  })

  it('is refused to a signed-out caller and for an unknown Space', async () => {
    io.me = null
    expect(await academySpace('north-admin', 'north')).toBeNull()
    expect(await pick('north-admin', 'nowhere')).toBeNull()
  })
})
