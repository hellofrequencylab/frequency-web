import { beforeEach, describe, expect, it, vi } from 'vitest'

// The one question Programs asks Path A: "may this person run a Program for this Space, right now?"
//
// This file pins the CONTRACT of `mayRunProgram(space, profileId): Promise<boolean>`, not its body.
// Path A's version on branch local/operations-joint keeps the signature and answers from
// `getCurrentTeamAccess(space.id, 'program')`. Every case below is written so it holds for BOTH
// bodies: the caller is always the signed-in member (Path A re-reads who is asking), and the Space
// is always in the database by its id (Path A re-reads it and ignores the object passed in).
// Checked on 21 Dec by putting Path A's program-access.ts and lib/spaces/team-access.ts in this
// worktree for one run (not committed): these cases and the five other Programs authz and screen
// test files passed unchanged, 88 tests.
//
// WHERE THE TWO BODIES DIFFER, and why no case here depends on it:
//   - asked about someone OTHER than the signed-in member, this branch answers from that person's
//     seat and Path A answers false. No call site does that: all six pass the caller's own id.
//   - for a Space that is not active, this branch answers from the object it was handed and Path A
//     answers false. Every call site gets its Space from getVisibleSpaceBySlug or getSpaceById.
// Both differences make Path A's body stricter, never looser.
//
// MOCKED: the signed-in member, the database (in-memory spaces and space_members), and the
// pricing switch (feature gates off, as in the other Programs authz tests). The role rules are
// the real ones in lib/spaces/entitlements.ts, membership.ts, functions.ts and function-access.ts.

type Row = Record<string, unknown>
const io = vi.hoisted(() => ({ me: null as string | null, seats: [] as Row[], spaces: [] as Row[], failSeats: false }))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const rows = table === 'space_members' ? io.seats : table === 'spaces' ? io.spaces : []
      const failing = table === 'space_members' && io.failSeats
      const filters: Array<(r: Row) => boolean> = []
      const q = {
        select: () => q,
        order: () => q,
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q },
        async maybeSingle() { return failing ? { data: null, error: { message: 'read failed' } } : { data: rows.find((r) => filters.every((f) => f(r))) ?? null, error: null } },
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve(failing ? { data: null, error: { message: 'read failed' } } : { data: rows.filter((r) => filters.every((f) => f(r))), error: null }).then(resolve),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => false }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => io.me, isPlatformStaff: async () => false }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
const spaceOf = (row: Row) => ({ id: row.id as string, slug: row.slug as string, name: row.name as string, status: row.status as string, ownerProfileId: row.owner_profile_id as string, entitlements: (row.entitlements ?? {}) as Record<string, unknown> })
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => {
    const row = io.spaces.find((r) => r.id === id)
    return row ? spaceOf(row) : null
  },
}))

import { mayRunProgram } from './program-access'

const NORTH = 'space-north'
const SOUTH = 'space-south'
const seat = (profileId: string, spaceId: string, role: string, status = 'active') =>
  io.seats.push({ id: `${profileId}:${spaceId}`, space_id: spaceId, profile_id: profileId, role, status, invited_by: null, created_at: '2026-01-01' })
const space = (id: string) => spaceOf(io.spaces.find((r) => r.id === id)!)
/** The signed-in member asks for themselves, the way all six call sites do. */
const asks = (who: string, spaceId: string) => { io.me = who; return mayRunProgram(space(spaceId), who) }

beforeEach(() => {
  io.me = null
  io.failSeats = false
  io.seats = []
  io.spaces = [
    { id: NORTH, slug: 'north', name: 'Sample Studio North', status: 'active', owner_profile_id: 'north-owner' },
    { id: SOUTH, slug: 'south', name: 'Sample Studio South', status: 'active', owner_profile_id: 'south-owner' },
  ]
  seat('north-admin', NORTH, 'admin')
  seat('north-editor', NORTH, 'editor')
  seat('north-viewer', NORTH, 'viewer')
  seat('south-admin', SOUTH, 'admin')
})

describe('mayRunProgram: the contract both bodies keep', () => {
  it('the owner (no seat row) and an admin may; an editor, a viewer and a stranger may not', async () => {
    expect(await asks('north-owner', NORTH)).toBe(true)
    expect(await asks('north-admin', NORTH)).toBe(true)
    expect(await asks('north-editor', NORTH)).toBe(false)
    expect(await asks('north-viewer', NORTH)).toBe(false)
    expect(await asks('local-member', NORTH)).toBe(false)
  })

  it('a second Space: its admin is refused here, and this Space\'s admin is refused there', async () => {
    expect(await asks('south-admin', NORTH)).toBe(false)
    expect(await asks('north-admin', SOUTH)).toBe(false)
    expect(await asks('south-admin', SOUTH)).toBe(true)
  })

  it('reads the seat on every call: removed, suspended or lowered is refused on the very next one', async () => {
    expect(await asks('north-admin', NORTH)).toBe(true)
    io.seats.find((r) => r.profile_id === 'north-admin')!.status = 'suspended'
    expect(await asks('north-admin', NORTH)).toBe(false)
    io.seats.find((r) => r.profile_id === 'north-admin')!.status = 'active'
    expect(await asks('north-admin', NORTH)).toBe(true)
    io.seats.find((r) => r.profile_id === 'north-admin')!.role = 'editor'
    expect(await asks('north-admin', NORTH)).toBe(false)
    io.seats = io.seats.filter((r) => r.profile_id !== 'north-admin')
    expect(await asks('north-admin', NORTH)).toBe(false)
  })

  it('false, never a throw, for a signed-out caller, no Space, or a seat that cannot be read', async () => {
    expect(await mayRunProgram(space(NORTH), null)).toBe(false)
    expect(await mayRunProgram(space(NORTH), undefined)).toBe(false)
    io.me = 'north-admin'
    expect(await mayRunProgram(null, 'north-admin')).toBe(false)
    expect(await mayRunProgram(undefined, 'north-admin')).toBe(false)
    io.failSeats = true
    expect(await asks('north-admin', NORTH)).toBe(false)
  })
})
