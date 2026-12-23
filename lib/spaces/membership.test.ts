import { describe, it, expect, vi, beforeEach } from 'vitest'

// Phase 0 (ENTITY-SPACES-BUILD §0, Epics 0.1/0.2) — the SPACE MEMBERSHIP + ENTITLEMENTS
// foundation. Three guarantees, locked here:
//   1. The space-role LADDER (viewer < editor < moderator < admin) ranks + gates correctly,
//      fail-closed for unknown roles.
//   2. ENTITLEMENTS are DEFAULT-DENY: a missing key / malformed blob grants nothing.
//   3. CROSS-SPACE ISOLATION: a member of space A is NOT a member of space B — every membership
//      read is filtered by space_id, so A's row never resolves for B.

// ── A chainable admin-client mock (same shape as lib/page-settings/store.test.ts) ────────
// rows[space_id][profile_id] = the space_members row for that (space, person).
const SPACE_A = 'aaaaaaaa-0000-4000-a000-00000000000a'
const SPACE_B = 'bbbbbbbb-0000-4000-a000-00000000000b'
const ALICE = 'alice-0000-4000-a000-00000000alic'
const BOB = 'bob00000-0000-4000-a000-0000000000bo'

type MemberRow = {
  id: string
  space_id: string
  profile_id: string
  role: string
  status: string
  invited_by: string | null
  created_at: string
}
const store: { rows: Record<string, Record<string, MemberRow>> } = { rows: {} }
const eqCalls: Array<[string, unknown]> = []

function builder() {
  const filters: Partial<MemberRow> = {}
  let pendingUpdate: Record<string, unknown> | null = null
  const api = {
    select() {
      return api
    },
    eq(col: string, val: unknown) {
      eqCalls.push([col, val])
      filters[col as keyof MemberRow] = val as string
      return api
    },
    order() {
      return api
    },
    update(patch: Record<string, unknown>) {
      pendingUpdate = patch
      return api
    },
    async maybeSingle() {
      const tenant = store.rows[filters.space_id ?? ''] ?? {}
      const target = tenant[filters.profile_id ?? '']
      if (!target || !Object.entries(filters).every(([key, value]) => target[key as keyof MemberRow] === value))
        return { data: null, error: null }
      if (pendingUpdate) Object.assign(target, pendingUpdate)
      return { data: target, error: null }
    },
    // listSpaceMembers awaits the builder after .order(); an update is awaited after .eq() — both
    // resolve via the thenable. A pending update patches the targeted row in place first.
    then(resolve: (r: { data: MemberRow[] | null; error: null }) => unknown) {
      if (pendingUpdate) {
        const patch = pendingUpdate
        pendingUpdate = null
        const tenant = store.rows[filters.space_id ?? ''] ?? {}
        const target = tenant[filters.profile_id ?? '']
        if (target) Object.assign(target, patch)
        return Promise.resolve(resolve({ data: null, error: null }))
      }
      const tenant = store.rows[filters.space_id ?? ''] ?? {}
      return Promise.resolve(resolve({ data: Object.values(tenant), error: null }))
    },
  }
  return api
}

vi.mock('./team-room', () => ({ ensureSpaceTeamRoom: async () => {} }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => builder() }),
}))

import {
  SPACE_ROLES,
  spaceRoleRank,
  atLeastSpaceRole,
  isSpaceRole,
  getSpaceMembership,
  addSpaceMember,
  listSpaceMembers,
  setSpaceMemberStatus,
  updateSpaceMemberRole,
} from './membership'

beforeEach(() => {
  store.rows = {}
  eqCalls.length = 0
})

describe('the space-role ladder (pure)', () => {
  it('ranks ascending: viewer < editor < moderator < admin', () => {
    expect(SPACE_ROLES).toEqual(['viewer', 'editor', 'moderator', 'admin'])
    expect(spaceRoleRank('viewer')).toBeLessThan(spaceRoleRank('editor'))
    expect(spaceRoleRank('editor')).toBeLessThan(spaceRoleRank('moderator'))
    expect(spaceRoleRank('moderator')).toBeLessThan(spaceRoleRank('admin'))
  })

  it('atLeastSpaceRole gates on the ladder', () => {
    expect(atLeastSpaceRole('admin', 'editor')).toBe(true)
    expect(atLeastSpaceRole('editor', 'editor')).toBe(true)
    expect(atLeastSpaceRole('viewer', 'editor')).toBe(false)
    expect(atLeastSpaceRole('moderator', 'admin')).toBe(false)
  })

  it('FAIL-CLOSED: a null/unknown role never satisfies any minimum', () => {
    expect(spaceRoleRank(null)).toBe(-1)
    expect(spaceRoleRank('overlord')).toBe(-1)
    expect(atLeastSpaceRole(null, 'viewer')).toBe(false)
    expect(atLeastSpaceRole('overlord', 'viewer')).toBe(false)
    expect(atLeastSpaceRole(undefined, 'admin')).toBe(false)
  })

  it('isSpaceRole', () => {
    expect(isSpaceRole('admin')).toBe(true)
    expect(isSpaceRole('overlord')).toBe(false)
    expect(isSpaceRole(42)).toBe(false)
  })
})

describe('getSpaceMembership (server seam)', () => {
  it('reads a membership row, filtered by space_id + profile_id', async () => {
    store.rows[SPACE_A] = {
      [ALICE]: { id: 'm1', space_id: SPACE_A, profile_id: ALICE, role: 'admin', status: 'active', invited_by: null, created_at: '2026-01-01T00:00:00Z' },
    }
    const m = await getSpaceMembership(SPACE_A, ALICE)
    expect(m?.role).toBe('admin')
    expect(m?.status).toBe('active')
    expect(eqCalls).toContainEqual(['space_id', SPACE_A])
    expect(eqCalls).toContainEqual(['profile_id', ALICE])
  })

  it('FAIL-CLOSED: an unknown role drops the row (future enum value confers no authority)', async () => {
    store.rows[SPACE_A] = {
      [ALICE]: { id: 'm1', space_id: SPACE_A, profile_id: ALICE, role: 'overlord', status: 'active', invited_by: null, created_at: '2026-01-01T00:00:00Z' },
    }
    expect(await getSpaceMembership(SPACE_A, ALICE)).toBeNull()
  })

  it('listSpaceMembers returns only the requested space and drops unknown roles', async () => {
    store.rows[SPACE_A] = {
      [ALICE]: { id: 'm1', space_id: SPACE_A, profile_id: ALICE, role: 'admin', status: 'active', invited_by: null, created_at: '2026-01-02T00:00:00Z' },
      [BOB]: { id: 'm2', space_id: SPACE_A, profile_id: BOB, role: 'gremlin', status: 'active', invited_by: ALICE, created_at: '2026-01-01T00:00:00Z' },
    }
    const list = await listSpaceMembers(SPACE_A)
    expect(list.map((m) => m.profileId)).toEqual([ALICE]) // BOB's bogus role is dropped
  })
})

describe('setSpaceMemberStatus (server seam)', () => {
  it('flips a member status to suspended, scoped to (space_id, profile_id)', async () => {
    store.rows[SPACE_A] = {
      [ALICE]: { id: 'm1', space_id: SPACE_A, profile_id: ALICE, role: 'editor', status: 'active', invited_by: null, created_at: '2026-01-01T00:00:00Z' },
    }
    const okWrite = await setSpaceMemberStatus(SPACE_A, ALICE, 'suspended')
    expect(okWrite).toBe(true)
    expect((await getSpaceMembership(SPACE_A, ALICE))?.status).toBe('suspended')
    expect(eqCalls).toContainEqual(['space_id', SPACE_A])
    expect(eqCalls).toContainEqual(['profile_id', ALICE])
  })

  it('cannot activate or edit a replaced seat after the manager checked its role', async () => {
    const row = { id: 'm1', space_id: SPACE_A, profile_id: ALICE, role: 'viewer', status: 'suspended', invited_by: null, created_at: '2026-01-01T00:00:00Z' }
    store.rows[SPACE_A] = { [ALICE]: row }
    const prior = await getSpaceMembership(SPACE_A, ALICE)
    if (!prior) throw new Error('Missing test membership')
    row.role = 'admin'
    expect(await setSpaceMemberStatus(SPACE_A, ALICE, 'active', prior)).toBe(false)
    expect(row.status).toBe('suspended')
    row.role = 'viewer'
    row.id = 'replacement'
    expect(await updateSpaceMemberRole(SPACE_A, ALICE, 'admin', prior)).toBe(false)
    expect(row.role).toBe('viewer')
  })

  it('FAIL-CLOSED: an unknown status is rejected before any write', async () => {
    store.rows[SPACE_A] = {
      [ALICE]: { id: 'm1', space_id: SPACE_A, profile_id: ALICE, role: 'editor', status: 'active', invited_by: null, created_at: '2026-01-01T00:00:00Z' },
    }
    expect(await setSpaceMemberStatus(SPACE_A, ALICE, 'zombie' as never)).toBe(false)
    expect((await getSpaceMembership(SPACE_A, ALICE))?.status).toBe('active') // unchanged
  })
})

describe('CROSS-SPACE ISOLATION: a member of space A is not a member of space B', () => {
  it('Alice (admin of A) has NO membership in B', async () => {
    store.rows[SPACE_A] = {
      [ALICE]: { id: 'm1', space_id: SPACE_A, profile_id: ALICE, role: 'admin', status: 'active', invited_by: null, created_at: '2026-01-01T00:00:00Z' },
    }
    // She is a member of A …
    expect((await getSpaceMembership(SPACE_A, ALICE))?.role).toBe('admin')
    // … but querying space B for the same person resolves nothing (no leak across the boundary).
    expect(await getSpaceMembership(SPACE_B, ALICE)).toBeNull()
    // And B's member list never includes A's rows.
    expect(await listSpaceMembers(SPACE_B)).toEqual([])
  })
})

describe('invite write observes the same membership revision', () => {
  it('rejects a suspended, replaced or removed seat and preserves a concurrent demotion', async () => {
    const row = { id: 'seat', space_id: SPACE_A, profile_id: ALICE, role: 'editor', status: 'active', invited_by: null, created_at: '2026-01-01T00:00:00Z' }
    store.rows[SPACE_A] = { [ALICE]: row }
    const expected = await getSpaceMembership(SPACE_A, ALICE)
    expect(expected).toBeTruthy()
    const promote = () => addSpaceMember({ spaceId: SPACE_A, profileId: ALICE, expected, role: 'admin' })
    row.status = 'suspended'
    expect(await promote()).toBeNull()
    expect(row.status).toBe('suspended')
    row.status = 'active'
    row.role = 'viewer'
    expect(await promote()).toBeNull()
    expect(row.role).toBe('viewer')
    row.role = 'editor'
    row.id = 'replacement'
    expect(await promote()).toBeNull()
    delete store.rows[SPACE_A][ALICE]
    expect(await promote()).toBeNull()
    expect(store.rows[SPACE_A]).toEqual({})
    row.id = 'seat'
    store.rows[SPACE_A][ALICE] = row
    expect(await promote()).toMatchObject({ profileId: ALICE, role: 'admin' })
  })
})
