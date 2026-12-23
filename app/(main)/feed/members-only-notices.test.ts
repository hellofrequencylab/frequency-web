import { beforeEach, describe, expect, it, vi } from 'vitest'

// A members-only post in a closed Circle must not announce itself to someone outside the Circle.
// An @mention used to write a post_mentions row and a bell notice for anyone named, and that row
// put the post on the named person's public profile. A reply used to notify the post's author even
// after the Circle removed them. Mocked client; the mention rows' read rule is proven on Postgres
// in test/local-db/circles_members_only_posts.py.

type Row = Record<string, unknown>
let tables: Record<string, Row[]> = {}
let writes: Array<{ table: string; rows: Row[] }> = []

function from(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  const found = () => (tables[table] ?? []).filter((r) => tests.every((t) => t(r)))
  const api: Record<string, unknown> = {}
  for (const m of ['select', 'is', 'order', 'limit', 'neq', 'or']) api[m] = () => api
  api.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return api }
  api.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return api }
  api.insert = (row: Row | Row[]) => { writes.push({ table, rows: Array.isArray(row) ? row : [row] }); return api }
  api.single = async () => ({ data: { id: 'new-post' }, error: null })
  api.maybeSingle = async () => (writes.at(-1)?.table === table && table === 'posts'
    ? { data: { id: 'new-reply' }, error: null }
    : { data: found()[0] ?? null, error: null })
  api.then = (resolve: (v: unknown) => void) => resolve({ data: table === 'blocked_users' ? [] : found(), error: null, count: 0 })
  return api
}

const me = vi.hoisted(() => ({ id: 'p-member' }))
const notices = vi.hoisted(() => [] as Array<{ event: string; to: string }>)
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from }) }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => me.id, getCallerProfile: async () => null }))
vi.mock('@/lib/achievements', () => ({ processGamificationEvent: async () => {}, recordStreakActivity: async () => {} }))
vi.mock('@/lib/gems', () => ({ awardGems: async () => {} }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: false }) }))
vi.mock('@/lib/blocking', () => ({ isBlockedBetween: async () => false }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/notifications/router', () => ({
  routeNotification: async (event: string, to: { profileId: string }) => { notices.push({ event, to: to.profileId }) },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

import { createPost, createReply } from './actions'

function post(scopeId: string, visibility: string, body: string) {
  const fd = new FormData()
  fd.set('body', body)
  fd.set('scopeId', scopeId)
  fd.set('visibility', visibility)
  return createPost(fd)
}
const mentioned = () => writes.filter((w) => w.table === 'post_mentions').flatMap((w) => w.rows.map((r) => r.profile_id))
const noticed = (event: string) => notices.filter((n) => n.event === event).map((n) => n.to)

beforeEach(() => {
  writes = []
  notices.length = 0
  me.id = 'p-member'
  tables = {
    profiles: [
      { id: 'p-member', handle: 'member' }, { id: 'p-fellow', handle: 'fellow' }, { id: 'p-host', handle: 'host' },
      { id: 'p-outsider', handle: 'outsider' }, { id: 'p-removed', handle: 'removed' }, { id: 'p-elsewhere', handle: 'elsewhere' },
    ],
    circles: [
      { id: 'closed', access: 'circle_members', host_id: 'p-host' },
      { id: 'other', access: 'invite', host_id: 'p-host-two' },
      { id: 'open', access: 'open', host_id: 'p-host' },
    ],
    memberships: [
      { id: 'm-1', circle_id: 'closed', profile_id: 'p-member', status: 'active' },
      { id: 'm-2', circle_id: 'closed', profile_id: 'p-fellow', status: 'active' },
      { id: 'm-3', circle_id: 'other', profile_id: 'p-elsewhere', status: 'active' },
      { id: 'm-4', circle_id: 'open', profile_id: 'p-member', status: 'active' },
    ],
    posts: [
      // Written by someone the Circle has since removed.
      { id: 'old-post', author_id: 'p-removed', scope_id: 'closed', scope_space_id: null, visibility: 'group' },
      { id: 'fellow-post', author_id: 'p-fellow', scope_id: 'closed', scope_space_id: null, visibility: 'group' },
      { id: 'open-post', author_id: 'p-outsider', scope_id: 'open', scope_space_id: null, visibility: 'group' },
    ],
  }
})

const EVERYONE = 'Hi @fellow @host @outsider @removed @elsewhere'

describe('an @mention in a members-only post of a closed Circle', () => {
  it('reaches the Circle\'s members and Host, and nobody outside it', async () => {
    await post('closed', 'group', EVERYONE)
    expect(mentioned().sort()).toEqual(['p-fellow', 'p-host'])
    expect(noticed('post.mention').sort()).toEqual(['p-fellow', 'p-host'])
  })
  it('the same in a reply', async () => {
    await createReply('fellow-post', EVERYONE)
    expect(mentioned().sort()).toEqual(['p-fellow', 'p-host'])
    expect(noticed('post.mention').sort()).toEqual(['p-fellow', 'p-host'])
  })
  it('a public post and an open Circle mention anyone, as before', async () => {
    await post('closed', 'public', EVERYONE)
    await post('open', 'group', EVERYONE)
    expect(mentioned()).toHaveLength(10)
  })
})

describe('a reply to a members-only post of a closed Circle', () => {
  it('does not notify an author the Circle removed', async () => {
    await createReply('old-post', 'Still thinking about this')
    expect(noticed('post.reply')).toEqual([])
  })
  it('notifies an author who is still a member', async () => {
    await createReply('fellow-post', 'Good point')
    expect(noticed('post.reply')).toEqual(['p-fellow'])
  })
  it('an open Circle is unchanged', async () => {
    await createReply('open-post', 'Welcome')
    expect(noticed('post.reply')).toEqual(['p-outsider'])
  })
})
