import { beforeEach, describe, expect, it, vi } from 'vitest'

// Round 5. Whoever runs a closed Circle (its Host, or a steward of the Space that owns it) posts
// and replies members-only in it with no membership row. Both actions write on the service role,
// where no policy runs, so the rule is in the action. Mocked client, returning every matching row
// as the service role does. The policy twin runs as real roles on Postgres in
// test/local-db/circles_runner_posts.py.

type Row = Record<string, unknown>
let tables: Record<string, Row[]> = {}
let writes: Array<{ table: string; row: Row }> = []

function from(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  const found = () => (tables[table] ?? []).filter((r) => tests.every((t) => t(r)))
  const api: Record<string, unknown> = {}
  for (const m of ['select', 'is', 'order', 'limit', 'neq', 'or']) api[m] = () => api
  api.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return api }
  api.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return api }
  api.insert = (row: Row) => { writes.push({ table, row }); return api }
  api.upsert = (row: Row) => { writes.push({ table, row }); return api }
  api.single = async () => ({ data: { id: 'new-post' }, error: null })
  api.maybeSingle = async () => (writes.at(-1)?.table === table && table === 'posts' && tests.length === 0
    ? { data: { id: 'new-reply' }, error: null } : { data: found()[0] ?? null, error: null })
  api.then = (resolve: (v: unknown) => void) => resolve({ data: found(), error: null, count: 0 })
  return api
}

const me = vi.hoisted(() => ({ id: 'p-host' }))
const rpc = async () => ({ data: false, error: null })
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from, rpc }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc }) }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => me.id, getCallerProfile: async () => null }))
vi.mock('@/lib/achievements', () => ({ processGamificationEvent: async () => {}, recordStreakActivity: async () => {} }))
vi.mock('@/lib/gems', () => ({ awardGems: async () => {} }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: false }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

import { createPost, createReply } from './actions'

function post(scopeId: string, visibility = 'group') {
  const fd = new FormData()
  fd.set('body', 'Hello there'); fd.set('scopeId', scopeId); fd.set('visibility', visibility)
  return createPost(fd)
}
const posted = () => writes.filter((w) => w.table === 'posts')

beforeEach(() => {
  writes = []; me.id = 'p-host'
  tables = {
    profiles: ['p-host', 'p-owner', 'p-editor', 'p-viewer', 'p-former', 'p-staff', 'p-outsider', 'p-member', 'p-other-editor']
      .map((id) => ({ id, community_role: 'member', web_role: id === 'p-staff' ? 'janitor' : 'none' })),
    circles: [
      { id: 'personal', access: 'invite', host_id: 'p-host', space_id: 's-root' },
      { id: 'studio', access: 'space_members', host_id: 'p-someone', space_id: 's-studio' },
      { id: 'paused', access: 'invite', host_id: 'p-someone', space_id: 's-paused' },
    ],
    spaces: [
      { id: 's-root', type: 'root', status: 'active', owner_profile_id: 'p-owner' },
      { id: 's-studio', type: 'business', status: 'active', owner_profile_id: 'p-owner' },
      { id: 's-second', type: 'business', status: 'active', owner_profile_id: 'p-other-editor' },
      { id: 's-paused', type: 'business', status: 'suspended', owner_profile_id: 'p-owner' },
    ],
    space_members: [
      { space_id: 's-studio', profile_id: 'p-editor', role: 'editor', status: 'active' },
      { space_id: 's-studio', profile_id: 'p-viewer', role: 'viewer', status: 'active' },
      { space_id: 's-studio', profile_id: 'p-former', role: 'admin', status: 'removed' },
      { space_id: 's-second', profile_id: 'p-other-editor', role: 'editor', status: 'active' },
    ],
    memberships: [{ id: 'm-1', circle_id: 'studio', profile_id: 'p-member', status: 'active' }],
    posts: [
      { id: 'in-personal', author_id: 'p-member', scope_id: 'personal', scope_space_id: null, visibility: 'group' },
      { id: 'in-studio', author_id: 'p-member', scope_id: 'studio', scope_space_id: null, visibility: 'group' },
    ],
  }
})

describe('a members-only post from whoever runs the Circle', () => {
  it('the Host posts in the Circle they host with no membership row', async () => {
    expect(await post('personal')).not.toHaveProperty('error')
    expect(posted().map((w) => w.row)).toMatchObject([{ author_id: 'p-host', scope_id: 'personal', visibility: 'group' }])
  })
  it.each(['p-owner', 'p-editor'])('%s, a steward of the Space that owns it, posts there', async (who) => {
    me.id = who
    expect(await post('studio')).not.toHaveProperty('error')
    expect(posted()).toHaveLength(1)
  })
  it.each([
    ['a viewer seat', 'p-viewer', 'studio'],
    ['a seat that has ended', 'p-former', 'studio'],
    ['platform staff with no seat', 'p-staff', 'studio'],
    ['a signed-in member with no place', 'p-outsider', 'studio'],
    ['an editor of a second Space', 'p-other-editor', 'studio'],
    ['the Host of a different Circle', 'p-host', 'studio'],
    ['the owner of the root Space, for a Circle in no Space', 'p-owner', 'personal'],
    ['the owner of a suspended Space', 'p-owner', 'paused'],
  ])('%s is refused and nothing is written', async (_label, who, circle) => {
    me.id = who
    expect(await post(circle)).toEqual({ error: 'Join this circle to post here.' })
    expect(posted()).toHaveLength(0)
  })
  it('a member posts as before', async () => {
    me.id = 'p-member'
    await post('studio')
    expect(posted()).toHaveLength(1)
  })
})

describe('a members-only reply from whoever runs the Circle', () => {
  it('the Host replies in the Circle they host', async () => {
    expect(await createReply('in-personal', 'Glad you are here')).not.toHaveProperty('error')
    expect(posted().map((w) => w.row)).toMatchObject([{ author_id: 'p-host', parent_id: 'in-personal', visibility: 'group', scope_id: 'personal' }])
  })
  it.each(['p-owner', 'p-editor'])('%s replies in their Space\'s Circle', async (who) => {
    me.id = who
    expect(await createReply('in-studio', 'Glad you are here')).not.toHaveProperty('error')
    expect(posted()).toHaveLength(1)
  })
  it.each(['p-viewer', 'p-former', 'p-staff', 'p-outsider', 'p-other-editor', 'p-host'])('%s is refused in a Circle they do not run', async (who) => {
    me.id = who
    expect(await createReply('in-studio', 'Hello')).toEqual({ error: 'Join this circle to reply here.' })
    expect(posted()).toHaveLength(0)
  })
})
