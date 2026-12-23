import { beforeEach, describe, expect, it, vi } from 'vitest'

// Posting and reacting inside a closed Circle after losing the place in it. Both actions reach the
// database on the service role or with a policy that did not ask, so the check is in the action.
// Mocked client. The same rules run on real Postgres in test/local-db/circles_removal.py.

type Row = Record<string, unknown>
let tables: Record<string, Row[]> = {}
let writes: Array<{ table: string; row: Row }> = []

function from(table: string) {
  const filters: Array<[string, unknown]> = []
  const found = () => (tables[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v))
  const api: Record<string, unknown> = {}
  for (const m of ['select', 'is', 'in', 'order', 'limit', 'neq']) api[m] = () => api
  api.eq = (k: string, v: unknown) => { filters.push([k, v]); return api }
  api.insert = (row: Row) => { writes.push({ table, row }); return api }
  api.upsert = (row: Row) => { writes.push({ table, row }); return api }
  api.single = async () => ({ data: { id: 'new-post' }, error: null })
  api.maybeSingle = async () => ({ data: found()[0] ?? null, error: null })
  api.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null, count: 0 })
  return api
}

const me = vi.hoisted(() => ({ id: 'p-removed' }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from }) }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => me.id, getCallerProfile: async () => null }))
vi.mock('@/lib/achievements', () => ({ processGamificationEvent: async () => {}, recordStreakActivity: async () => {} }))
vi.mock('@/lib/gems', () => ({ awardGems: async () => {} }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: false }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

import { createPost, toggleReaction } from './actions'

function post(scopeId: string, visibility: string) {
  const fd = new FormData()
  fd.set('body', 'Hello there')
  fd.set('scopeId', scopeId)
  fd.set('visibility', visibility)
  return createPost(fd)
}
const posted = () => writes.filter((w) => w.table === 'posts')
const reacted = () => writes.filter((w) => w.table === 'post_reactions')

beforeEach(() => {
  writes = []
  me.id = 'p-removed'
  tables = {
    circles: [
      { id: 'closed', access: 'circle_members', host_id: 'p-host' },
      { id: 'open', access: 'open', host_id: 'p-host' },
    ],
    memberships: [{ id: 'm-1', circle_id: 'closed', profile_id: 'p-member', status: 'active' }],
    posts: [
      { id: 'in-closed', author_id: 'p-member', scope_id: 'closed', scope_space_id: null, visibility: 'group' },
      { id: 'in-open', author_id: 'p-member', scope_id: 'open', scope_space_id: null, visibility: 'group' },
    ],
  }
})

describe('createPost into a closed Circle', () => {
  it.each(['group', 'public'])('a removed member cannot post with visibility %s', async (visibility) => {
    expect(await post('closed', visibility)).toEqual({ error: 'Join this circle to post here.' })
    expect(posted()).toHaveLength(0)
  })
  it.each(['p-member', 'p-host'])('%s can still post publicly', async (who) => {
    me.id = who
    await post('closed', 'public')
    expect(posted()).toHaveLength(1)
  })
  it('open Circles and your own wall are unchanged', async () => {
    await post('open', 'public')
    await post('p-removed', 'public')
    expect(posted()).toHaveLength(2)
  })
})

describe('toggleReaction on a members-only post', () => {
  it('a removed member cannot react in a closed Circle', async () => {
    expect(await toggleReaction('in-closed', '❤️', true)).toHaveProperty('error')
    expect(reacted()).toHaveLength(0)
  })
  it('a member can, and an open Circle takes anyone as before', async () => {
    await toggleReaction('in-open', '❤️', true)
    me.id = 'p-member'
    await toggleReaction('in-closed', '❤️', true)
    expect(reacted()).toHaveLength(2)
  })
})
