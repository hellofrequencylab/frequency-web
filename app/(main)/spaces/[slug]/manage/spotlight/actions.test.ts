import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-2334: a Spotlight console save writes only its own preference key. The publish switch and the
// layout autosave send `spotlight` alone through set_space_preferences (patchSpacePreferences), built from
// a fresh read, so a save never writes back a stale copy of any other key such as websitePublished.
const mocks = vi.hoisted(() => ({
  snapshot: {} as Record<string, unknown>,
  fresh: {} as Record<string, unknown> | null,
  patches: [] as Record<string, unknown>[],
  patchOk: true,
  updates: [] as Record<string, unknown>[],
  canManage: true,
  // merge_space_spotlight: off (not applied yet) unless a test turns the stored node on.
  stored: null as Record<string, unknown> | null,
  merges: [] as Record<string, unknown>[],
  rpcError: null as { code?: string; message: string } | null,
  events: [] as string[],
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner', webRole: 'member' }) }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: 'space-1', slug: 'hearts', about: '', plan: null, preferences: mocks.snapshot }),
  patchSpacePreferences: async (_id: string, patch: Record<string, unknown>) => {
    mocks.patches.push(patch)
    return mocks.patchOk
  },
}))
vi.mock('@/lib/spaces/entitlements', () => ({ resolveSpaceManageAccess: async () => ({ canManage: mocks.canManage }) }))
vi.mock('@/lib/platform-flags', () => ({ renderPathEnabled: async () => false }))
vi.mock('@/lib/pricing/payments-gate', () => ({ spaceCanTakePayments: async () => false }))
vi.mock('@/lib/sites/site-cache', () => ({ refreshSite: vi.fn() }))
vi.mock('@/lib/sites/site-domain', () => ({ boundSiteDomain: async () => null }))
vi.mock('@/lib/sites/vercel-domains', () => ({ addSiteSubdomain: async () => ({ ok: true }) }))
vi.mock('@/lib/spaces/space-events', () => ({ scheduleSpaceEvent: (name: string) => mocks.events.push(name) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (fn: string, args: { p_space_id: string; p_patch: Record<string, unknown> }) => {
      if (fn !== 'merge_space_spotlight' && fn !== 'merge_active_space_spotlight' && fn !== 'merge_seated_space_spotlight') throw new Error(`unexpected rpc ${fn}`)
      if (mocks.rpcError) return { data: null, error: mocks.rpcError }
      // This database holds 20270402050000 only: the active-only function (20270402050100) and the seat-checking one
      // (20270402050200) are not installed, so every case below reaches merge_space_spotlight through the store's fallback.
      if (fn !== 'merge_space_spotlight') return { data: null, error: { code: 'PGRST202', message: 'function not found' } }
      if (!mocks.stored) return { data: null, error: { code: 'PGRST202', message: 'function not found' } }
      mocks.merges.push(args.p_patch)
      const wasPublished = mocks.stored.published === true
      for (const [k, v] of Object.entries(args.p_patch)) {
        if (v === null) delete mocks.stored[k]
        else mocks.stored[k] = v
      }
      return { data: { was_published: wasPublished }, error: null }
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mocks.fresh === null ? null : { preferences: mocks.fresh }, error: null }) }) }),
      update: (v: Record<string, unknown>) => ({
        eq: async () => {
          mocks.updates.push(v)
          return { error: null }
        },
      }),
    }),
  }),
}))

import { saveSpaceSpotlightLayout, setSpaceSpotlightLook, setSpaceSpotlightPublished } from './actions'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'

describe('Spotlight console saves (LIVE-2334)', () => {
  beforeEach(() => {
    mocks.snapshot = { websitePublished: false, spotlight: { published: false } }
    mocks.fresh = { websitePublished: true, theme: 'classic', spotlight: { published: false, look: 'story' } }
    mocks.patches = []
    mocks.patchOk = true
    mocks.updates = []
    mocks.canManage = true
    mocks.stored = null
    mocks.merges = []
    mocks.rpcError = null
    mocks.events = []
  })

  it('the publish switch patches only the spotlight key and never a whole-blob update', async () => {
    expect(await setSpaceSpotlightPublished('hearts', true)).toEqual({})
    expect(mocks.patches).toHaveLength(1)
    expect(Object.keys(mocks.patches[0])).toEqual(['spotlight'])
    expect(mocks.updates).toEqual([])
  })

  it('builds the spotlight node from the fresh read, keeping a look saved after the request began', async () => {
    await setSpaceSpotlightPublished('hearts', true)
    expect(mocks.patches[0].spotlight).toEqual({ published: true, look: 'story' })
  })

  it('falls back to the request snapshot when the fresh read finds nothing', async () => {
    mocks.fresh = null
    mocks.snapshot = { spotlight: { published: true, look: 'stack' } }
    await setSpaceSpotlightLook('hearts', null)
    expect(mocks.patches[0]).toEqual({ spotlight: { published: true } })
  })

  it('reports a failed patch to the owner', async () => {
    mocks.patchOk = false
    expect(await setSpaceSpotlightPublished('hearts', false)).toEqual({ error: 'Could not save your Spotlight. Try again.' })
  })

  it('writes nothing when the caller cannot manage the Space', async () => {
    mocks.canManage = false
    expect(await setSpaceSpotlightPublished('hearts', true)).toEqual({ error: 'You do not have permission to edit this space.' })
    expect(mocks.patches).toEqual([])
  })
})

// The Spotlight node has three writers (publish switch, layout autosave, look picker). Each sends only its own
// field to merge_space_spotlight, so an autosave from a second tab never puts an unpublished page back on the
// network. The merge itself is proven on real Postgres in test/local-db/spotlight_merge.py.
describe('Two tabs on one Space Spotlight', () => {
  const layout = { rows: [{ id: 'r0', columns: 1, cells: [['links']] }], hidden: [], content: {}, style: {} } as unknown as BuilderLayout

  beforeEach(() => {
    mocks.snapshot = { spotlight: { published: true, look: 'story' } }
    mocks.fresh = { spotlight: { published: true, look: 'story' } }
    mocks.stored = { published: true, look: 'story' }
    mocks.patches = []
    mocks.merges = []
    mocks.rpcError = null
    mocks.events = []
    mocks.canManage = true
  })

  it('an autosave that read the page as live does not undo an unpublish', async () => {
    await setSpaceSpotlightPublished('hearts', false)
    // The second tab's reads are still the live page: `snapshot` and `fresh` were never moved.
    expect(await saveSpaceSpotlightLayout('hearts', layout)).toEqual({})
    expect(mocks.stored).toMatchObject({ published: false, look: 'story' })
    expect(mocks.stored?.layout).toBeTruthy()
    expect(mocks.merges.map((m) => Object.keys(m))).toEqual([['published'], ['layout']])
    expect(mocks.patches).toEqual([])
  })

  it('publishing from two tabs converges on live and counts one publish', async () => {
    mocks.snapshot = { spotlight: { published: false } }
    mocks.stored = { published: false }
    await Promise.all([setSpaceSpotlightPublished('hearts', true), setSpaceSpotlightPublished('hearts', true)])
    expect(mocks.stored).toEqual({ published: true })
    expect(mocks.events).toEqual(['space.spotlight_published'])
  })

  it('clearing the look sends a delete for that field only', async () => {
    await setSpaceSpotlightLook('hearts', null)
    expect(mocks.merges).toEqual([{ look: null }])
    expect(mocks.stored).toEqual({ published: true })
  })

  it('reports a refused merge and does not retry it through the wider write', async () => {
    mocks.rpcError = { code: '57014', message: 'statement timeout' }
    expect(await setSpaceSpotlightPublished('hearts', false)).toEqual({ error: 'Could not save your Spotlight. Try again.' })
    expect(mocks.patches).toEqual([])
  })
})
