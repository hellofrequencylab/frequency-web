import { beforeEach, expect, it, vi } from 'vitest'

// One page of the feed for the Circle page and /api/v1/feed. While the open feed switch is on,
// feed_for_viewer returns every post, so a listed private Circle's members-only post arrived here for
// any signed-in member. The page now applies the Circle's own rule to what the reader returns.
// Mocked client: `rpc` stands for the database reader as it behaves today, before the proposed
// migration 20270402040100 (which closes it at the source, proven on Postgres).

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ rows: [] as Row[], tables: {} as Record<string, Row[]>, rpcs: [] as string[] }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  rpc: async (name: string) => { fx.rpcs.push(name); return { data: fx.rows, error: null } },
  from(table: string) {
    const tests: Array<(r: Row) => boolean> = []
    const q: Record<string, unknown> = {}
    q.select = () => q
    q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
    q.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q }
    q.then = (resolve: (v: unknown) => void) => resolve({ data: (fx.tables[table] ?? []).filter((r) => tests.every((t) => t(r))), error: null })
    return q
  },
}) }))
vi.mock('@/lib/feed/viewer-resonance', () => ({ getViewerResonanceMap: async () => new Map() }))
vi.mock('@/lib/feed/post-interest', () => ({ getPostInterest: async () => new Map() }))

import { loadFeedPage } from './feed-page'

const row = (id: string, visibility: string, scope_id: string): Row => ({
  id, visibility, scope_id, body: id, post_type: 'feed', is_pinned: false, created_at: '2026-12-01T00:00:00Z',
  media_urls: [], reaction_count: 0, comment_count: 0, engagement_score: 0, author: { id: 'p-member' }, reactions: [],
})

beforeEach(() => {
  fx.rpcs = []
  fx.rows = [row('inside', 'group', 'c-private'), row('open', 'group', 'c-open'), row('public', 'public', 'c-private'), row('second', 'group', 'c-space-two')]
  fx.tables = {
    circles: [
      { id: 'c-private', access: 'circle_members', host_id: 'p-host' },
      { id: 'c-open', access: 'open', host_id: 'p-host' },
      { id: 'c-space-two', access: 'tier', host_id: 'p-host-two' },
    ],
    memberships: [
      { profile_id: 'p-member', circle_id: 'c-private', status: 'active' },
      { profile_id: 'p-elsewhere', circle_id: 'c-space-two', status: 'active' },
    ],
  }
})

async function ids(profileId: string, scopeId?: string) {
  const loaded = await loadFeedPage({ profileId, sort: 'recent', scopeId })
  return loaded.kind === 'ok' ? loaded.items.map((p) => p.id).sort() : loaded.kind
}

it('a member of the private Circle gets its members-only post', async () => {
  expect(await ids('p-member')).toEqual(['inside', 'open', 'public'])
})
it.each([
  ['another signed-in member', 'p-outsider', ['open', 'public']],
  ['a removed member', 'p-removed', ['open', 'public']],
  ['a member of a Circle in a second Space', 'p-elsewhere', ['open', 'public', 'second']],
])('%s does not, in the main feed or on the Circle page', async (_label, who, want) => {
  expect(await ids(who)).toEqual(want)
  expect(await ids(who, 'c-private')).toEqual(want)
  expect(fx.rpcs).toEqual(['feed_for_viewer', 'scoped_feed_for_viewer'])
})
