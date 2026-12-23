import { describe, it, expect, vi, beforeEach } from 'vitest'

// The owner's own meta writers in settings/profile (scan2 L6-09). Every one used to spread the whole
// meta read back over the row through the session client. Now each writes ONLY its own key(s)
// through merge_profile_meta / remove_profile_meta_keys on the SAME session client (the RPC checks
// auth.uid() owns the row, so the self-scoping holds), and the top-level columns it also touches
// (avatar_url, the identity columns) go in a separate, checked update.

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  getProfileCapabilities: vi.fn(),
  me: {} as Record<string, unknown>,
  updates: [] as unknown[],
  adminTaken: null as { id: string } | null,
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: mocks.rpc,
    auth: { getUser: async () => ({ data: { user: { id: 'auth-1' } } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mocks.me, error: null }) }) }),
      update: (p: unknown) => {
        mocks.updates.push(p)
        return { eq: async () => ({ error: null }) }
      },
    }),
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ neq: () => ({ maybeSingle: async () => ({ data: mocks.adminTaken, error: null }) }) }) }),
    }),
  }),
}))
vi.mock('@/lib/storage/profile-images', () => ({ uploadProfileImage: vi.fn() }))
vi.mock('@/lib/core/load-capabilities', () => ({ getProfileCapabilities: mocks.getProfileCapabilities }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

import {
  setSpotlightPublished,
  setMySpotlightEnabled,
  setProfileHeaderFocus,
  setProfileAvatarFocus,
  updateProfile,
} from './actions'

type RpcCall = [string, { p_profile_id: string; p_patch?: Record<string, unknown>; p_keys?: string[] }]
const rpcCalls = () => mocks.rpc.mock.calls as unknown as RpcCall[]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updates.length = 0
  mocks.adminTaken = null
  mocks.rpc.mockResolvedValue({ data: {}, error: null })
  mocks.getProfileCapabilities.mockResolvedValue(new Set(['spotlight.enable']))
  mocks.me = {
    id: 'p1',
    handle: 'sam',
    avatar_url: 'https://cdn.test/a.png',
    meta: { practiceStreak: { current: 4 }, spotlight: { enabled: true, published: false }, headerFocal: '10% 10%' },
  }
})

describe('Spotlight switches', () => {
  it('setSpotlightPublished sends only `published` inside the spotlight key through the session client (LIVE-171)', async () => {
    await setSpotlightPublished(true)
    expect(mocks.updates).toEqual([])
    expect(rpcCalls()).toEqual([['merge_profile_meta_path', { p_profile_id: 'p1', p_path: ['spotlight'], p_patch: { published: true } }]])
  })

  it('setMySpotlightEnabled(false) also unpublishes, in one path merge inside the spotlight key', async () => {
    await setMySpotlightEnabled(false)
    expect(rpcCalls()).toEqual([['merge_profile_meta_path', { p_profile_id: 'p1', p_path: ['spotlight'], p_patch: { enabled: false, published: false } }]])
  })

  it('setMySpotlightEnabled(true) sends only `enabled`, never a published flag it could have read', async () => {
    await setMySpotlightEnabled(true)
    expect(rpcCalls()[0][1]).toEqual({ p_profile_id: 'p1', p_path: ['spotlight'], p_patch: { enabled: true } })
  })

  it('throws and does not revalidate when the merge did not land', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await expect(setSpotlightPublished(true)).rejects.toThrow('boom')
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})

describe('header focus', () => {
  it('merges only headerFocal for a non-default focus', async () => {
    await setProfileHeaderFocus('30% 40%')
    expect(mocks.updates).toEqual([])
    expect(rpcCalls()).toEqual([['merge_profile_meta', { p_profile_id: 'p1', p_patch: { headerFocal: '30% 40%' } }]])
  })

  it('REMOVES headerFocal for the centered default (the stored meta stays sparse)', async () => {
    await setProfileHeaderFocus('50% 50%')
    expect(rpcCalls()).toEqual([['remove_profile_meta_keys', { p_profile_id: 'p1', p_keys: ['headerFocal'] }]])
  })
})

describe('avatar focus', () => {
  it('merges only avatarFocal, then mirrors the #fp fragment into avatar_url in a second checked update', async () => {
    await setProfileAvatarFocus('30% 40%')
    expect(rpcCalls()).toEqual([['merge_profile_meta', { p_profile_id: 'p1', p_patch: { avatarFocal: '30% 40%' } }]])
    expect(mocks.updates).toHaveLength(1)
    const u = mocks.updates[0] as { avatar_url: string; meta?: unknown }
    expect(u.avatar_url).toContain('https://cdn.test/a.png#fp=')
    expect('meta' in u).toBe(false)
  })

  it('leaves avatar_url alone when the meta write did not land', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await expect(setProfileAvatarFocus('30% 40%')).rejects.toThrow('boom')
    expect(mocks.updates).toEqual([])
  })
})

describe('updateProfile', () => {
  const base = { displayName: 'Sam', handle: 'sam', bio: '', avatarUrl: '' }

  it('writes the columns without meta, then merges the set keys and removes the defaulted ones', async () => {
    await updateProfile({ ...base, headerFocal: '30% 40%', headerOverlayStyle: 'none' })
    expect(mocks.updates).toHaveLength(1)
    expect('meta' in (mocks.updates[0] as object)).toBe(false)
    expect(rpcCalls()).toEqual([
      ['merge_profile_meta', { p_profile_id: 'p1', p_patch: { headerFocal: '30% 40%' } }],
      ['remove_profile_meta_keys', { p_profile_id: 'p1', p_keys: ['headerOverlayStyle', 'headerOverlayColor'] }],
    ])
  })

  it('touches no meta key it was not asked about', async () => {
    await updateProfile({ ...base, headerOverlayStyle: 'shadow', headerOverlayColor: '#112233' })
    expect(rpcCalls()).toEqual([
      ['merge_profile_meta', { p_profile_id: 'p1', p_patch: { headerOverlayStyle: 'shadow', headerOverlayColor: '#112233' } }],
    ])
  })

  it('makes no meta call at all when no meta field was sent', async () => {
    await updateProfile(base)
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.updates).toHaveLength(1)
  })

  it('keeps a website that can be a link and never stores one that cannot (LIVE-4836)', async () => {
    await updateProfile({ ...base, website: 'yoursite.com' })
    await updateProfile({ ...base, website: 'javascript:alert(1)' })
    expect(mocks.updates.map((u) => (u as { website: unknown }).website)).toEqual(['yoursite.com', null])
  })

  it('a handle older than the rules can be kept, but not chosen (LIVE-4838)', async () => {
    mocks.me = { ...mocks.me, handle: 'sam-old' }
    await updateProfile({ ...base, handle: 'sam-old' })
    expect(mocks.updates).toHaveLength(1)
    await expect(updateProfile({ ...base, handle: 'sam-new' })).rejects.toThrow('Handle must be')
    expect(mocks.updates).toHaveLength(1)
  })

  it('does not revalidate when the meta merge did not land', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await expect(updateProfile({ ...base, headerFocal: '30% 40%' })).rejects.toThrow('boom')
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})

// The public Spotlight is cached for an hour and draws the member's name, photo and bio.
describe('the cached public Spotlight follows the profile', () => {
  const save = (handle: string) => updateProfile({ displayName: 'Sam Sample', handle, bio: 'New words', avatarUrl: '' })

  it('publishing twice, then unpublishing, sends the same field and expires the same address each time', async () => {
    await setSpotlightPublished(true)
    await setSpotlightPublished(true)
    await setSpotlightPublished(false)
    expect(rpcCalls().map((c) => c[1].p_patch)).toEqual([{ published: true }, { published: true }, { published: false }])
    expect(mocks.revalidatePath.mock.calls.filter(([p]) => p === '/spotlight/sam')).toHaveLength(3)
  })

  it('a page can always be taken down, even after the Spotlight was switched off', async () => {
    mocks.me = { ...mocks.me, meta: { spotlight: { enabled: false, published: true } } }
    await setSpotlightPublished(false)
    expect(rpcCalls()[0][1].p_patch).toEqual({ published: false })
    await expect(setSpotlightPublished(true)).rejects.toThrow('not turned on')
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
  })

  it('a profile save expires the Spotlight that draws it', async () => {
    await save('sam')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/spotlight/sam')
  })

  it('a handle change expires the page left at the old address too', async () => {
    await save('sam_new')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/spotlight/sam_new')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/spotlight/sam')
  })

  it('a new photo crop expires it', async () => {
    await setProfileAvatarFocus('20% 30%')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/spotlight/sam')
  })
})
