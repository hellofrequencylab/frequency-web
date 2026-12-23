import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'

// A member's profile page reads their posts on the service role, where no policy runs. It used to
// print every post they wrote, so a members-only post from a private Circle was readable on the
// author's profile by any visitor, signed in or not, and again on the profile of anyone it mentioned.
// Mocked client, standing in for the service role as it behaves: it returns every row.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ tables: {} as Record<string, Row[]> }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'order', 'limit']) q[m] = () => q
  q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
  q.neq = (k: string, v: unknown) => { tests.push((r) => r[k] !== v); return q }
  q.is = (k: string, v: unknown) => { tests.push((r) => (r[k] ?? null) === v); return q }
  q.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q }
  q.then = (resolve: (v: unknown) => void) => {
    const rows = (fx.tables[table] ?? []).filter((r) => tests.every((t) => t(r)))
    return resolve({ data: rows, count: rows.length, error: null })
  }
  return q
} }) }))
vi.mock('@/lib/feed/post-origin', () => ({ buildScopeContextResolver: async () => () => null }))
vi.mock('./post-card', () => ({ PostCard: ({ post }: { post: { body: string } }) => <p>{post.body}</p> }))
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))

const { ProfilePosts } = await import('./profile-posts')
const { ProfileFeed } = await import('./profile-feed')

const post = (id: string, author_id: string, visibility: string, scope_id: string, body: string): Row => ({
  id, author_id, visibility, scope_id, body, parent_id: null, hidden_at: null, post_type: 'feed', created_at: '2026-12-01T00:00:00Z',
  comment_count: 0, author: { id: author_id, display_name: 'Sample Member' }, reactions: [],
})

beforeEach(() => {
  fx.tables = {
    circles: [
      { id: 'c-private', access: 'circle_members', host_id: 'p-host' },
      { id: 'c-open', access: 'open', host_id: 'p-host' },
    ],
    memberships: [
      { profile_id: 'p-author', circle_id: 'c-private', status: 'active' },
      { profile_id: 'p-fellow', circle_id: 'c-private', status: 'active' },
      { profile_id: 'p-elsewhere', circle_id: 'c-other', status: 'active' },
    ],
    posts: [
      post('1', 'p-author', 'group', 'c-private', 'Members only words'),
      post('2', 'p-author', 'public', 'p-author', 'Public words'),
      post('3', 'p-author', 'group', 'c-open', 'Open circle words'),
      post('4', 'p-fellow', 'group', 'c-private', 'Private mention of the outsider'),
    ],
    post_mentions: [{ post_id: '4', profile_id: 'p-outsider' }],
  }
})

async function posts(viewer: string | null) {
  return renderToStaticMarkup((await ProfilePosts({ profileId: 'p-author', firstName: 'Sample', isOwner: viewer === 'p-author', myProfileId: viewer })) as ReactElement)
}
async function activity(profileId: string, viewer: string | null) {
  return renderToStaticMarkup((await ProfileFeed({ profileId, profileHandle: 'sample', myProfileId: viewer })) as ReactElement)
}

describe.each([
  ['Posts tab', (viewer: string | null) => posts(viewer)],
  ['Activity tab', (viewer: string | null) => activity('p-author', viewer)],
])('a member\'s profile, %s', (_tab, render) => {
  it.each([
    ['another signed-in member', 'p-outsider'],
    ['a removed member', 'p-removed'],
    ['a member of another Circle', 'p-elsewhere'],
    ['a signed-out visitor', null],
  ])('%s does not read the private Circle\'s members-only post', async (_label, viewer) => {
    const html = await render(viewer)
    expect(html).not.toContain('Members only words')
    expect(html).toContain('Public words')
    expect(html).toContain('Open circle words')
  })
  it.each(['p-author', 'p-fellow', 'p-host'])('%s, inside the Circle, still reads it there', async (viewer) => {
    expect(await render(viewer)).toContain('Members only words')
  })
})

describe('a post that mentions someone, on the mentioned person\'s profile', () => {
  it('a members-only post is not shown to a visitor, or to the mentioned outsider', async () => {
    expect(await activity('p-outsider', null)).not.toContain('Private mention of the outsider')
    expect(await activity('p-outsider', 'p-outsider')).not.toContain('Private mention of the outsider')
  })
  it('a member of that Circle still sees it', async () => {
    expect(await activity('p-outsider', 'p-fellow')).toContain('Private mention of the outsider')
  })
})

// Round 5. The number beside "Posts" on the profile page (app/(main)/people/[handle]/page.tsx) is
// profilePostCount, read on the same service-role client. It has to be the count of what the Posts
// tab lists for the same viewer, or the number itself tells an outsider how many members-only
// posts the author wrote. Both are run here over one set of rows, for every kind of viewer.
describe('the post count on a profile', async () => {
  const { createAdminClient } = await import('@/lib/supabase/admin')
  const { profilePostCount } = await import('@/lib/circles/post-audience')
  const BODIES = ['Members only words', 'Public words', 'Open circle words', 'A second members only post']
  beforeEach(() => {
    fx.tables.posts.push(
      post('5', 'p-author', 'group', 'c-private', 'A second members only post'),
      { ...post('6', 'p-author', 'group', 'c-private', 'A reply inside the Circle'), parent_id: '1' },
      { ...post('7', 'p-author', 'public', 'p-author', 'Words a moderator hid'), hidden_at: '2026-12-02T00:00:00Z' },
    )
  })
  const listed = async (viewer: string | null) => { const html = await posts(viewer); return BODIES.filter((b) => html.includes(b)).length }
  const counted = (viewer: string | null) => profilePostCount(createAdminClient(), 'p-author', viewer)

  it.each([
    ['another signed-in member', 'p-outsider', 2],
    ['a removed member', 'p-removed', 2],
    ['a member of another Circle', 'p-elsewhere', 2],
    ['a signed-out visitor', null, 2],
    ['the author', 'p-author', 4],
    ['a fellow member', 'p-fellow', 4],
    ['the Host', 'p-host', 4],
  ])('%s is shown the number of posts they can open', async (_label, viewer, want) => {
    expect(await counted(viewer)).toBe(want)
    expect(await listed(viewer)).toBe(want)
  })
  it('replies and hidden posts are in neither the number nor the list', async () => {
    expect(await counted('p-author')).toBe(4)
    expect(await posts('p-author')).not.toContain('A reply inside the Circle')
    expect(await posts('p-author')).not.toContain('Words a moderator hid')
  })
  it('an author removed from the Circle is counted as an outsider to it, the same as the list', async () => {
    fx.tables.memberships = fx.tables.memberships.filter((m) => m.profile_id !== 'p-author')
    expect([await counted('p-author'), await listed('p-author')]).toEqual([2, 2])
  })
  it('the page prints this number and no other', async () => {
    const { readFileSync } = await import('node:fs')
    const page = readFileSync('app/(main)/people/[handle]/page.tsx', 'utf8')
    expect(page).toContain('profilePostCount(admin, profileId, myProfileId)')
    expect(page).toContain('const postCount = postsCountResult\n')
    expect(page.match(/\.from\('posts'\)/g)).toBeNull()
  })
})
