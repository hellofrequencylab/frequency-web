import { describe, it, expect, vi, beforeEach } from 'vitest'

// LIVE-3783. "Make my sandbox" refuses anyone off the team, needs a handle, never takes over a Space that is not
// the caller's own sandbox, and hands back the existing one on a second tap without making another.

const state = vi.hoisted(() => ({
  viewer: null as null | { id: string; handle: string | null; display_name: string | null; web_role: string | null },
  teamTag: true,
  spaceRow: null as null | Record<string, unknown>,
  inserts: [] as Record<string, unknown>[],
  seeded: [] as string[],
  cleared: [] as string[],
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCachedViewerProfile: async () => state.viewer }))
vi.mock('@/lib/spaces/profile-config', () => ({ DEFAULT_SPACE_SKIN: 'default' }))
vi.mock('@/lib/spaces/membership', () => ({ addSpaceMember: vi.fn(async () => ({})) }))
vi.mock('@/lib/spaces/provision-core', () => ({
  spaceBirthConfig: async () => ({ entitlements: {}, featureRoles: {}, modeVariant: null, preferences: {} }),
  finishSpaceBirth: vi.fn(async () => {}),
}))
vi.mock('@/lib/pricing/space-bundle', () => ({ setSpaceBetaTools: vi.fn(async () => {}) }))
vi.mock('./sandbox-seed', () => ({
  readSandboxSeed: (p: unknown) => ((p as { sandboxSeed?: unknown } | null)?.sandboxSeed ? { contactIds: [] } : null),
  seedSandbox: async (space: { id: string }) => {
    state.seeded.push(space.id)
    return {}
  },
  clearSandboxSeed: async (id: string) => {
    state.cleared.push(id)
  },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'member_tags') {
        const chain = { select: () => chain, eq: () => chain, is: () => chain, limit: async () => ({ data: state.teamTag ? [{ profile_id: 'x' }] : [] }) }
        return chain
      }
      return {
        select: (cols: string) => ({
          eq: (col: string) => ({
            maybeSingle: async () =>
              col === 'type' ? { data: { entity_id: 'root-entity' }, error: null } : { data: cols.includes('owner_profile_id') ? state.spaceRow : null, error: null },
          }),
        }),
        insert: (row: Record<string, unknown>) => ({
          select: () => ({
            maybeSingle: async () => {
              state.inserts.push(row)
              return { data: { id: 'new-space' }, error: null }
            },
          }),
        }),
      }
    },
  }),
}))

import { makeMySandbox, resetMySandbox } from './sandbox-maker'

beforeEach(() => {
  state.viewer = { id: 'p1', handle: 'Riley.T', display_name: 'Riley Tester', web_role: 'member' }
  state.teamTag = true
  state.spaceRow = null
  state.inserts = []
  state.seeded = []
  state.cleared = []
})

describe('makeMySandbox', () => {
  it('refuses someone who is not on the team', async () => {
    state.teamTag = false
    expect(await makeMySandbox()).toEqual({ ok: false, error: 'Sandboxes are for people on the Frequency team.' })
    expect(state.inserts).toEqual([])
  })

  it('asks for a handle first', async () => {
    state.viewer = { id: 'p1', handle: null, display_name: 'Riley', web_role: 'member' }
    const res = await makeMySandbox()
    expect(res.ok).toBe(false)
    expect(state.inserts).toEqual([])
  })

  it('makes one private, off-network sandbox owned by the caller and seeds it', async () => {
    expect(await makeMySandbox()).toEqual({ ok: true, slug: 'sandbox-riley-t' })
    expect(state.inserts).toHaveLength(1)
    expect(state.inserts[0]).toMatchObject({
      slug: 'sandbox-riley-t',
      name: "Riley's Sandbox",
      is_sandbox: true,
      visibility: 'private',
      network_connected: false,
      owner_profile_id: 'p1',
    })
    expect(state.seeded).toEqual(['new-space'])
  })

  it('hands back the existing sandbox on a second tap without making another', async () => {
    state.spaceRow = { id: 'old', owner_profile_id: 'p1', is_sandbox: true, preferences: { sandboxSeed: {} } }
    expect(await makeMySandbox()).toEqual({ ok: true, slug: 'sandbox-riley-t' })
    expect(state.inserts).toEqual([])
    expect(state.seeded).toEqual([])
  })

  it('never takes over a Space with that name that is not the caller\'s sandbox', async () => {
    state.spaceRow = { id: 'other', owner_profile_id: 'someone-else', is_sandbox: true, preferences: {} }
    expect((await makeMySandbox()).ok).toBe(false)
    state.spaceRow = { id: 'real', owner_profile_id: 'p1', is_sandbox: false, preferences: {} }
    expect((await resetMySandbox()).ok).toBe(false)
    expect(state.inserts).toEqual([])
    expect(state.cleared).toEqual([])
  })
})

describe('resetMySandbox', () => {
  it('removes the seeded rows and seeds them fresh', async () => {
    state.spaceRow = { id: 'old', owner_profile_id: 'p1', is_sandbox: true, preferences: { sandboxSeed: {} } }
    expect(await resetMySandbox()).toEqual({ ok: true, slug: 'sandbox-riley-t' })
    expect(state.cleared).toEqual(['old'])
    expect(state.seeded).toEqual(['old'])
  })
})
