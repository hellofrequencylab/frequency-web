import { beforeEach, expect, it, vi } from 'vitest'

// The Circle page after a removal from a Space Circle. A Space seat (space_members) or a paid
// membership (space_paid_members) opens such a Circle without a membership row, so deleting the row
// alone changed nothing for them. loadCircleShell must now answer as private.can_enter_circle does.
// Mocked client; the database rule is proven on Postgres in test/local-db/circles_removal.py.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ circle: {} as Row, tables: {} as Record<string, Row[]> }))
vi.mock('react', () => ({ cache: (fn: unknown) => fn }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'p-viewer', isPlatformStaff: async () => false }))
vi.mock('@/lib/collective/shared-membership', () => ({ holdsSharedMembership: async () => null }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  const filters: Array<[string, unknown]> = []
  const rows = () => (fx.tables[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v))
  const q: Record<string, unknown> = {}
  q.select = () => q
  q.neq = () => q
  q.eq = (k: string, v: unknown) => { filters.push([k, v]); return q }
  q.order = async () => ({ data: [{ id: 'm-1', profile: { id: 'p-other', display_name: 'Sample Member' } }], error: null })
  q.maybeSingle = async () => table === 'circles' ? { data: fx.circle, error: null } : { data: rows()[0] ?? null, error: null }
  return q
} }) }))

import { loadCircleShell } from './store'

beforeEach(() => {
  fx.circle = { id: 'c-1', slug: 'studio-circle', access: 'space_members', unlisted: false, space_id: 's-1', host_id: 'p-host' }
  fx.tables = {
    spaces: [{ id: 's-1', owner_profile_id: 'p-owner', visibility: 'network', status: 'active', entitlements: {} }],
    space_members: [{ space_id: 's-1', profile_id: 'p-viewer', status: 'active', role: 'viewer' }],
    space_memberships: [{ id: 'sm-1', space_id: 's-1', member_profile_id: 'p-viewer', status: 'active' }],
    circle_removals: [],
    memberships: [],
  }
})

it.each(['space_members', 'space_paid_members'])('a %s Circle opens for the Space roster', async (access) => {
  fx.circle.access = access
  const shell = await loadCircleShell('studio-circle')
  expect(shell?.canEnter).toBe(true)
  expect(shell?.members).toHaveLength(1)
})

it.each(['space_members', 'space_paid_members'])('after a removal, a %s Circle shows its public face only', async (access) => {
  fx.circle.access = access
  fx.tables.circle_removals = [{ circle_id: 'c-1', profile_id: 'p-viewer' }]
  const shell = await loadCircleShell('studio-circle')
  expect(shell?.canEnter).toBe(false)
  expect(shell?.members).toEqual([])
})

it('an editor on the Space team still enters: running the Space outranks a removal', async () => {
  fx.tables.space_members[0].role = 'editor'
  fx.tables.circle_removals = [{ circle_id: 'c-1', profile_id: 'p-viewer' }]
  expect((await loadCircleShell('studio-circle'))?.canEnter).toBe(true)
})
