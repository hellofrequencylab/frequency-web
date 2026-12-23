import { beforeEach, describe, expect, it, vi } from 'vitest'

// WHO MAY WRITE A SPACE SPOTLIGHT, asked of the real gate (resolveSpaceManageAccess). Only the membership rows,
// the platform staff answer and the store are fakes: an editor of another Space, a revoked editor and a
// signed-out caller are refused by every write, on the server, with nothing stored.
const fx = vi.hoisted(() => ({
  caller: null as { id: string; webRole: string } | null,
  members: new Map<string, { role: string; status: string }>(),
  writes: [] as { space: string; patch: unknown }[],
  // What reached the database, and what merge_seated_space_spotlight (migration 20270402050200) answers.
  calls: [] as { fn: string; actor: unknown; space: string }[],
  seated: { data: { was_published: false } as unknown, error: null as { code?: string; message: string } | null },
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => fx.caller, isPlatformStaff: async () => false }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/spaces/membership', async (orig) => ({
  ...(await orig<typeof import('@/lib/spaces/membership')>()),
  getSpaceMembership: async (spaceId: string, profileId: string) => fx.members.get(`${spaceId}:${profileId}`) ?? null,
}))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async (slug: string) => ({ id: `space-${slug}`, slug, about: '', plan: null, ownerProfileId: `owner-${slug}`, preferences: {} }),
  patchSpacePreferences: async (space: string, patch: unknown) => {
    fx.writes.push({ space, patch })
    return true
  },
}))
vi.mock('@/lib/spaces/space-events', () => ({ scheduleSpaceEvent: vi.fn() }))
vi.mock('@/lib/platform-flags', () => ({ renderPathEnabled: async () => false }))
vi.mock('@/lib/pricing/payments-gate', () => ({ spaceCanTakePayments: async () => false }))
vi.mock('@/lib/sites/site-cache', () => ({ refreshSite: vi.fn() }))
vi.mock('@/lib/sites/site-domain', () => ({ boundSiteDomain: async () => null }))
vi.mock('@/lib/sites/vercel-domains', () => ({ addSiteSubdomain: async () => ({ ok: true }) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (fn: string, args: { p_actor?: string; p_space_id: string; p_patch: unknown }) => {
      fx.calls.push({ fn, actor: args.p_actor, space: args.p_space_id })
      const answer = fn === 'merge_seated_space_spotlight' ? fx.seated : { data: { was_published: false }, error: null }
      if (!answer.error && answer.data && !('refused' in (answer.data as object))) fx.writes.push({ space: args.p_space_id, patch: args.p_patch })
      return answer
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { preferences: {} }, error: null }) }) }) }),
  }),
}))

import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import { connectSpotlightDomain, saveSpaceSpotlightLayout, setSpaceSpotlightLook, setSpaceSpotlightPublished } from './actions'

const layout = { rows: [{ id: 'r0', columns: 1, cells: [['links']] }], hidden: [], content: {}, style: {} } as unknown as BuilderLayout
const DENIED = { error: 'You do not have permission to edit this space.' }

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
  fx.caller = { id: 'editor', webRole: 'member' }
  fx.members = new Map([['space-sample-studio:editor', { role: 'editor', status: 'active' }]])
  fx.writes = []
  fx.calls = []
  fx.seated = { data: { was_published: false }, error: null }
})

describe('Space Spotlight writes, by role', () => {
  it('an active editor writes to their own Space only', async () => {
    expect(await setSpaceSpotlightPublished('sample-studio', true)).toEqual({})
    expect(fx.writes.map((w) => w.space)).toEqual(['space-sample-studio'])
  })

  it('an editor of another Space is refused by every write', async () => {
    expect(await everyWrite('other-studio')).toEqual([DENIED, DENIED, DENIED, DENIED, DENIED])
    expect(fx.writes).toEqual([])
  })

  it('an editor whose seat was revoked between two saves is refused from the next one on', async () => {
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual({})
    const saved = fx.writes.length
    for (const seat of [{ role: 'editor', status: 'suspended' }, { role: 'viewer', status: 'active' }, null]) {
      if (seat) fx.members.set('space-sample-studio:editor', seat)
      else fx.members.clear()
      expect(await everyWrite('sample-studio')).toEqual([DENIED, DENIED, DENIED, DENIED, DENIED])
    }
    expect(fx.writes).toHaveLength(saved)
  })

  // THE SEAT AT THE WRITE. The gate above reads the seat, then the save travels to the database. The actor travels
  // with it, and merge_seated_space_spotlight reads their seat again under the Space row lock (proven with real
  // sessions in test/local-db/spotlight_seat_at_save.py). Here: the action sends the right actor and obeys the answer.
  it('every save names the signed-in actor the server resolved, never the Space owner or a browser value', async () => {
    expect(await setSpaceSpotlightPublished('sample-studio', true)).toEqual({})
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual({})
    expect(await setSpaceSpotlightLook('sample-studio', null)).toEqual({})
    expect(fx.calls).toEqual([1, 2, 3].map(() => ({ fn: 'merge_seated_space_spotlight', actor: 'editor', space: 'space-sample-studio' })))
    fx.calls = []
    fx.caller = { id: 'owner-sample-studio', webRole: 'member' }
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual({})
    expect(fx.calls).toEqual([{ fn: 'merge_seated_space_spotlight', actor: 'owner-sample-studio', space: 'space-sample-studio' }])
  })

  it('a seat revoked after the gate and before the write is refused by the database, twice, and is not sent on another way', async () => {
    fx.seated = { data: { refused: 'seat' }, error: null }
    for (let i = 0; i < 2; i++) {
      expect(await setSpaceSpotlightPublished('sample-studio', true)).toEqual(DENIED)
      expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual(DENIED)
      expect(await setSpaceSpotlightLook('sample-studio', null)).toEqual(DENIED)
    }
    expect(fx.writes).toEqual([])
    expect(fx.calls.map((c) => c.fn)).toEqual(Array(6).fill('merge_seated_space_spotlight'))
    // The second Space is another answer: the same person, still seated there, saves.
    fx.members.set('space-second-studio:editor', { role: 'editor', status: 'active' })
    fx.seated = { data: { was_published: false }, error: null }
    expect(await setSpaceSpotlightPublished('second-studio', true)).toEqual({})
    expect(fx.writes.map((w) => w.space)).toEqual(['space-second-studio'])
  })

  it('only while the seat-checking function is not installed does the save go to the older one', async () => {
    fx.seated = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual({})
    expect(fx.calls.map((c) => c.fn)).toEqual(['merge_seated_space_spotlight', 'merge_active_space_spotlight'])
    fx.calls = []
    fx.seated = { data: null, error: { code: '42501', message: 'permission denied' } }
    expect(await saveSpaceSpotlightLayout('sample-studio', layout)).toEqual({ error: 'Could not save your Spotlight. Try again.' })
    expect(fx.calls.map((c) => c.fn)).toEqual(['merge_seated_space_spotlight'])
  })

  it('a signed-out caller is refused', async () => {
    fx.caller = null
    expect(await everyWrite('sample-studio')).toEqual([DENIED, DENIED, DENIED, DENIED, DENIED])
    expect(fx.writes).toEqual([])
  })
})
