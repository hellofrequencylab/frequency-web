import { beforeEach, describe, expect, it, vi } from 'vitest'

// A SUSPENDED OR ARCHIVED SPACE TAKES NO SPOTLIGHT WRITE. The real Space lookup (lib/spaces/store.ts) and the real
// gate run here over a fake `spaces` table: the owner and an active editor of a Space that is not active are
// refused by every write and nothing reaches the database. The second half is the database's own answer
// (merge_space_spotlight returns null once migration 20270402050100 is applied, proven on real PostgreSQL in
// test/local-db/spotlight_merge.py): a save that passed the gate just before the suspension is reported as
// failed and is never retried through the older, wider write.
const fx = vi.hoisted(() => ({
  caller: null as { id: string; webRole: string } | null,
  status: new Map<string, string>(),
  members: new Map<string, { role: string; status: string }>(),
  rpc: [] as { space: string; patch: unknown }[],
  // merge_seated_space_spotlight (20270402050200), asked first. Not installed unless a test says otherwise, so the
  // cases written for the active-only function still reach it.
  seatedAnswer: { data: null as unknown, error: { code: 'PGRST202', message: 'Could not find the function' } as { code?: string; message: string } | null },
  rpcAnswer: { data: { was_published: false } as unknown, error: null as { code?: string; message: string } | null },
  olderAnswer: { data: { was_published: true } as unknown, error: null as { code?: string; message: string } | null },
  updates: 0,
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => fx.caller, isPlatformStaff: async () => false }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/library/asset-urls', () => ({ loadLibraryAssetUrls: async () => new Map() }))
vi.mock('@/lib/spaces/membership', async (orig) => ({
  ...(await orig<typeof import('@/lib/spaces/membership')>()),
  getSpaceMembership: async (spaceId: string, profileId: string) => fx.members.get(`${spaceId}:${profileId}`) ?? null,
}))
vi.mock('@/lib/spaces/space-events', () => ({ scheduleSpaceEvent: vi.fn() }))
vi.mock('@/lib/platform-flags', () => ({ renderPathEnabled: async () => false }))
vi.mock('@/lib/pricing/payments-gate', () => ({ spaceCanTakePayments: async () => false }))
vi.mock('@/lib/spaces/sandbox-guard', () => ({ isSandboxSpace: async () => false, sandboxRefusal: async () => null }))
vi.mock('@/lib/sites/site-cache', () => ({ refreshSite: vi.fn() }))
vi.mock('@/lib/sites/site-domain', () => ({ boundSiteDomain: async () => 'sample-studio.example.test' }))
vi.mock('@/lib/sites/vercel-domains', () => ({ addSiteSubdomain: async () => ({ ok: true }) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (fn: string, args: { p_space_id: string }) => {
      fx.rpc.push({ space: args.p_space_id, patch: fn })
      if (fn === 'merge_seated_space_spotlight') return fx.seatedAnswer
      if (fn === 'merge_active_space_spotlight') return fx.rpcAnswer
      return fn === 'merge_space_spotlight' ? fx.olderAnswer : { data: null, error: null }
    },
    from: () => ({
      select: () => ({
        eq: (_col: string, slug: string) => ({
          maybeSingle: async () => {
            const status = fx.status.get(slug)
            const row = { id: `space-${slug}`, slug, name: 'Sample Studio', type: 'business', status, owner_profile_id: 'owner', visibility: 'network', preferences: { spotlight: { published: true } } }
            return { data: status ? row : null, error: null }
          },
        }),
        in: async () => ({ data: [], error: null }),
      }),
      update: () => ({ eq: async () => ((fx.updates += 1), { error: null }) }),
    }),
  }),
}))

import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import { connectSpotlightDomain, saveSpaceSpotlightLayout, setSpaceSpotlightLook, setSpaceSpotlightPublished } from './actions'

const layout = { rows: [{ id: 'r0', columns: 1, cells: [['links']] }], hidden: [], content: {}, style: {} } as unknown as BuilderLayout
const GONE = { error: 'Space not found.' }
const SEATED = 'merge_seated_space_spotlight'

async function everyWrite(slug: string) {
  return [
    await setSpaceSpotlightPublished(slug, true),
    await setSpaceSpotlightPublished(slug, false),
    await saveSpaceSpotlightLayout(slug, layout),
    await setSpaceSpotlightLook(slug, null),
    await connectSpotlightDomain(slug),
  ]
}

beforeEach(() => {
  fx.caller = { id: 'owner', webRole: 'member' }
  fx.status = new Map([['sample-studio', 'active'], ['second-studio', 'active']])
  fx.members = new Map([['space-sample-studio:editor', { role: 'editor', status: 'active' }]])
  fx.rpc = []
  fx.seatedAnswer = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
  fx.rpcAnswer = { data: { was_published: false }, error: null }
  fx.olderAnswer = { data: { was_published: true }, error: null }
  fx.updates = 0
})

describe('Space Spotlight writes, by the status of the Space', () => {
  it('the owner and an editor of an active Space write', async () => {
    for (const id of ['owner', 'editor']) {
      fx.caller = { id, webRole: 'member' }
      expect(await everyWrite('sample-studio')).toEqual([{}, {}, {}, {}, {}])
    }
    expect(new Set(fx.rpc.map((w) => w.space))).toEqual(new Set(['space-sample-studio']))
  })

  it.each(['suspended', 'archived'])('the owner and an editor of a %s Space are refused by every write, twice', async (status) => {
    fx.status.set('sample-studio', status)
    for (const id of ['owner', 'editor', 'owner', 'editor']) {
      fx.caller = { id, webRole: 'member' }
      expect(await everyWrite('sample-studio')).toEqual([GONE, GONE, GONE, GONE, GONE])
    }
    expect(fx.rpc).toEqual([])
    expect(fx.updates).toBe(0)
  })

  it('a Space suspended between two saves is refused from the next one on, and the second Space still saves', async () => {
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual({})
    const before = fx.rpc.length
    fx.status.set('sample-studio', 'suspended')
    expect(await everyWrite('sample-studio')).toEqual([GONE, GONE, GONE, GONE, GONE])
    expect(fx.rpc).toHaveLength(before)
    expect(await setSpaceSpotlightPublished('second-studio', true)).toEqual({})
    expect(fx.rpc.at(-1)?.space).toBe('space-second-studio')
  })

  it('a save the database refuses for a Space suspended after the gate is reported, and is not sent again another way', async () => {
    fx.rpcAnswer = { data: null, error: null }
    const failed = { error: 'Could not save your Spotlight. Try again.' }
    expect(await setSpaceSpotlightPublished('sample-studio', true)).toEqual(failed)
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual(failed)
    expect(fx.rpc.map((w) => w.patch)).toEqual([SEATED, 'merge_active_space_spotlight', SEATED, 'merge_active_space_spotlight'])
    expect(fx.updates).toBe(0)
  })

  it('with the seat-checking function installed, its refusal of a suspended Space is final: neither older function is asked', async () => {
    fx.seatedAnswer = { data: null, error: null }
    const failed = { error: 'Could not save your Spotlight. Try again.' }
    expect(await setSpaceSpotlightPublished('sample-studio', true)).toEqual(failed)
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual(failed)
    expect(fx.rpc.map((w) => w.patch)).toEqual([SEATED, SEATED])
    expect(fx.updates).toBe(0)
  })

  it('every save goes through the active-only function, and the older one is used only while that is not installed', async () => {
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual({})
    expect(fx.rpc.map((w) => w.patch)).toEqual([SEATED, 'merge_active_space_spotlight'])
    fx.rpc = []
    fx.rpcAnswer = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual({})
    expect(fx.rpc.map((w) => w.patch)).toEqual([SEATED, 'merge_active_space_spotlight', 'merge_space_spotlight'])
    fx.rpc = []
    fx.rpcAnswer = { data: null, error: { code: '42501', message: 'permission denied' } }
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual({ error: 'Could not save your Spotlight. Try again.' })
    expect(fx.rpc.map((w) => w.patch)).toEqual([SEATED, 'merge_active_space_spotlight'])
  })
})
