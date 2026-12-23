// LIVE-4613: the post page shows what the Feed would show this member, and the same "none" otherwise.
// Mocked client: `direct` stands for the posts policy's answer, `feed` for feed_for_viewer's.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({
  direct: null as Row | null, directError: null as Row | null, feed: [] as Row[], feedError: null as Row | null,
  tables: {} as Record<string, Row[]>, filters: [] as unknown[], blocked: false, scope: undefined as unknown,
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/blocking', () => ({ isBlockedBetween: async () => fx.blocked }))
vi.mock('./post-origin', () => ({ buildScopeContextResolver: async () => () => fx.scope }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  rpc: async () => ({ data: fx.feedError ? null : fx.feed, error: fx.feedError }),
  from(table: string) {
    const tests: Array<(r: Row) => boolean> = []
    const rows = () => (fx.tables[table] ?? []).filter((r) => tests.every((t) => t(r)))
    const q: Record<string, unknown> = {}
    q.select = () => q
    q.is = (k: string, v: unknown) => { fx.filters.push([table, k, v]); return q }
    q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
    q.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q }
    q.maybeSingle = async () => table === 'posts' ? { data: fx.direct, error: fx.directError } : { data: rows()[0] ?? null, error: null }
    q.then = (resolve: (v: unknown) => void) => resolve({ data: rows(), error: null })
    return q
  },
}) }))

import { loadPostForViewer } from './load-post'

const post = (over: Row = {}): Row => ({
  id: 'p1', body: 'hello', post_type: 'feed', visibility: 'public', scope_id: null, scope_space_id: null, scope_circle_id: null,
  parent_id: null, author: { id: 'author' }, reactions: [], ...over,
})
const kind = async (who = 'me') => (await loadPostForViewer('p1', who)).kind

beforeEach(() => {
  Object.assign(fx, { direct: null, directError: null, feed: [], feedError: null, tables: {}, filters: [], blocked: false, scope: undefined })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('a post the member may read', () => {
  it('is returned, and a hidden post is never asked for', async () => {
    fx.direct = post()
    expect(await loadPostForViewer('p1', 'me')).toMatchObject({ kind: 'post', post: { id: 'p1' }, wallSpaceId: null })
    expect(fx.filters).toContainEqual(['posts', 'hidden_at', null])
  })
  it('sends a reply to the thread it belongs to', async () => {
    fx.direct = post({ parent_id: 'root' })
    expect(await loadPostForViewer('p1', 'me')).toEqual({ kind: 'reply', parentId: 'root' })
  })
  it('includes one only the open feed switch shows', async () => {
    fx.feed = [post({ visibility: 'region' })]
    expect(await kind()).toBe('post')
  })
  it('names the Space of a wall post the wall lets them read', async () => {
    fx.direct = post({ visibility: 'cluster', scope_id: 's1', scope_space_id: 's1' })
    fx.scope = { type: 'space', name: 'Studio', href: '/spaces/studio' }
    expect(await loadPostForViewer('p1', 'me')).toMatchObject({ kind: 'post', wallSpaceId: 's1' })
  })
})

describe('everything else is the same none', () => {
  it('a missing, removed or unreadable post', async () => { expect(await kind()).toBe('none') })
  it('a post by somebody blocked in either direction, but never the member’s own', async () => {
    fx.direct = post()
    fx.blocked = true
    expect(await kind()).toBe('none')
    expect(await kind('author')).toBe('post')
  })
  it('a members-only post of a closed Circle, even when the Feed’s reader hands it over', async () => {
    fx.feed = [post({ visibility: 'group', scope_id: 'c1' })]
    fx.tables = { circles: [{ id: 'c1', access: 'circle_members', host_id: 'host' }], memberships: [{ circle_id: 'c1', profile_id: 'member', status: 'active' }] }
    expect(await kind()).toBe('none')
    expect(await kind('member')).toBe('post')
  })
  it('a public post in a Circle the member may not know about', async () => {
    fx.direct = post({ scope_id: 'c1', scope_circle_id: 'c1' })
    expect(await kind()).toBe('none')
    fx.tables = { circles: [{ id: 'c1' }] }
    expect(await kind()).toBe('post')
  })
  it('a Space wall post the wall refused, though the open feed switch returned it', async () => {
    fx.feed = [post({ visibility: 'cluster', scope_id: 's1' })]
    fx.scope = { type: 'space', name: 'Studio', href: '/spaces/studio' }
    expect(await kind()).toBe('none')
  })
})

it('says a failed read failed, not that the post is gone', async () => {
  fx.directError = { message: 'down' }
  expect(await kind()).toBe('error')
  fx.directError = null
  fx.feedError = { message: 'down' }
  expect(await kind()).toBe('error')
})
