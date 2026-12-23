import { describe, expect, it } from 'vitest'
import { closedCirclesShutTo, countPostsShutTo, keepPostsViewerMayRead } from './post-audience'

// The app-side rule for members-only posts, over an in-memory stand-in for the three tables it
// reads. Mocked client; the database's own rule is proven as real roles on Postgres in
// test/local-db/circles_members_only_posts.py.

type Row = Record<string, unknown>
function fakeDb(tables: Record<string, Row[]>, failing: string[] = []) {
  const reads: string[] = []
  const db = {
    reads,
    from(table: string) {
      reads.push(table)
      const tests: Array<(r: Row) => boolean> = []
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
      q.is = (k: string, v: unknown) => { tests.push((r) => (r[k] ?? null) === v); return q }
      q.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q }
      q.limit = () => q
      q.then = (resolve: (v: unknown) => unknown) =>
        resolve(failing.includes(table)
          ? { data: null, error: { message: 'boom' } }
          : { data: (tables[table] ?? []).filter((r) => tests.every((t) => t(r))), error: null })
      return q
    },
  }
  return db
}

const TABLES = {
  circles: [
    { id: 'c-private', access: 'circle_members', host_id: 'p-host' },
    { id: 'c-other', access: 'invite', host_id: 'p-host' },
    { id: 'c-open', access: 'open', host_id: 'p-host' },
    { id: 'c-space-two', access: 'tier', host_id: 'p-host-two', space_id: 's-two' },
    { id: 'c-root', access: 'invite', host_id: 'p-host-two', space_id: 's-root' },
    { id: 'c-paused', access: 'invite', host_id: 'p-host-two', space_id: 's-paused' },
  ],
  spaces: [
    { id: 's-two', type: 'business', status: 'active', owner_profile_id: 'p-owner-two' },
    { id: 's-root', type: 'root', status: 'active', owner_profile_id: 'p-owner-two' },
    { id: 's-paused', type: 'business', status: 'suspended', owner_profile_id: 'p-owner-two' },
  ],
  space_members: [
    { space_id: 's-two', profile_id: 'p-editor-two', role: 'editor', status: 'active' },
    { space_id: 's-two', profile_id: 'p-viewer-two', role: 'viewer', status: 'active' },
    { space_id: 's-two', profile_id: 'p-former-two', role: 'admin', status: 'removed' },
    { space_id: 's-paused', profile_id: 'p-editor-two', role: 'editor', status: 'active' },
  ],
  memberships: [
    { profile_id: 'p-member', circle_id: 'c-private', status: 'active' },
    { profile_id: 'p-elsewhere', circle_id: 'c-other', status: 'active' },
    { profile_id: 'p-space-two', circle_id: 'c-space-two', status: 'active' },
    { profile_id: 'p-left', circle_id: 'c-private', status: 'inactive' },
    // p-removed has no row: remove_circle_member deletes it.
  ],
  posts: [
    { id: '1', author_id: 'p-member', scope_id: 'c-private', visibility: 'group' },
    { id: '2', author_id: 'p-member', scope_id: 'c-private', visibility: 'group' },
    { id: '3', author_id: 'p-member', scope_id: 'c-open', visibility: 'group' },
    { id: '4', author_id: 'p-member', scope_id: 'c-private', visibility: 'public' },
    { id: '5', author_id: 'p-member', scope_id: 'c-private', visibility: 'group', parent_id: '1' },
    { id: '6', author_id: 'p-member', scope_id: 'c-private', visibility: 'group', hidden_at: 'x' },
  ],
}
const ROWS = [
  { id: 'inside', visibility: 'group', scope_id: 'c-private' },
  { id: 'open', visibility: 'group', scope_id: 'c-open' },
  { id: 'public-inside', visibility: 'public', scope_id: 'c-private' },
  { id: 'announce', visibility: 'cluster', scope_id: 'c-private' },
  { id: 'wall', visibility: 'public', scope_id: 'p-member' },
  { id: 'space-two', visibility: 'group', scope_id: 'c-space-two' },
]
const ids = (rows: Array<{ id: string }>) => rows.map((r) => r.id)

describe('keepPostsViewerMayRead', () => {
  it('a member of the private Circle reads its members-only post', async () => {
    expect(ids(await keepPostsViewerMayRead(fakeDb(TABLES), ROWS, 'p-member'))).toEqual(
      ['inside', 'open', 'public-inside', 'announce', 'wall'])
  })
  it('the Host reads it without a membership row', async () => {
    expect(ids(await keepPostsViewerMayRead(fakeDb(TABLES), ROWS, 'p-host'))).toContain('inside')
  })
  it.each([
    ['another signed-in member', 'p-nobody'],
    ['a removed member', 'p-removed'],
    ['a member whose membership is no longer active', 'p-left'],
    ['a member of another Circle', 'p-elsewhere'],
    ['a member of a Circle in a second Space', 'p-space-two'],
    ['a signed-out visitor', null],
  ])('%s does not', async (_label, viewer) => {
    const kept = ids(await keepPostsViewerMayRead(fakeDb(TABLES), ROWS, viewer))
    expect(kept).not.toContain('inside')
    // Everything that is not a closed Circle's members-only post is untouched, in order.
    expect(kept.filter((id) => id !== 'space-two')).toEqual(['open', 'public-inside', 'announce', 'wall'])
  })
  it('the second Space keeps its own post to its own member', async () => {
    expect(ids(await keepPostsViewerMayRead(fakeDb(TABLES), ROWS, 'p-space-two'))).toContain('space-two')
    expect(ids(await keepPostsViewerMayRead(fakeDb(TABLES), ROWS, 'p-member'))).not.toContain('space-two')
  })
  it('reads nothing when no row is members-only', async () => {
    const db = fakeDb(TABLES)
    await keepPostsViewerMayRead(db, [{ visibility: 'public', scope_id: 'c-private' }], 'p-nobody')
    expect(db.reads).toEqual([])
  })
  it.each(['circles', 'memberships'])('withholds every members-only row when the %s read fails', async (table) => {
    const kept = ids(await keepPostsViewerMayRead(fakeDb(TABLES, [table]), ROWS, 'p-member'))
    expect(kept).toEqual(['public-inside', 'announce', 'wall'])
  })
})

describe('whoever runs the Circle reads it without a membership row', () => {
  const STUDIO = [
    { id: 'space-two', visibility: 'group', scope_id: 'c-space-two' },
    { id: 'inside', visibility: 'group', scope_id: 'c-private' },
    { id: 'root', visibility: 'group', scope_id: 'c-root' },
    { id: 'paused', visibility: 'group', scope_id: 'c-paused' },
  ]
  it.each([
    ['the owner of the Space that owns the Circle', 'p-owner-two'],
    ['an active editor of that Space', 'p-editor-two'],
  ])('%s reads its members-only post, and nothing of a Circle outside that Space', async (_label, viewer) => {
    expect(ids(await keepPostsViewerMayRead(fakeDb(TABLES), STUDIO, viewer))).toEqual(['space-two'])
  })
  it.each([
    ['a viewer seat', 'p-viewer-two'],
    ['a seat that is no longer active', 'p-former-two'],
    ['the Host of a different Circle', 'p-host'],
    ['a signed-in member with no seat', 'p-nobody'],
  ])('%s on that Space does not', async (_label, viewer) => {
    expect(ids(await keepPostsViewerMayRead(fakeDb(TABLES), STUDIO, viewer))).not.toContain('space-two')
  })
  it('the root Space is nobody\'s to steward, and a suspended Space gives no stewardship', async () => {
    const kept = ids(await keepPostsViewerMayRead(fakeDb(TABLES), STUDIO, 'p-owner-two'))
    expect(kept).not.toContain('root')
    expect(kept).not.toContain('paused')
  })
  it.each(['spaces', 'space_members'])('a failed %s read gives nobody stewardship', async (table) => {
    const kept = ids(await keepPostsViewerMayRead(fakeDb(TABLES, [table]), STUDIO, 'p-editor-two'))
    expect(kept).toEqual([])
  })
  it('a member and the Host are answered as before when the Space reads fail', async () => {
    const db = fakeDb(TABLES, ['spaces', 'space_members'])
    expect(ids(await keepPostsViewerMayRead(db, STUDIO, 'p-space-two'))).toEqual(['space-two'])
    expect(ids(await keepPostsViewerMayRead(db, STUDIO, 'p-host-two'))).toEqual(['space-two', 'root', 'paused'])
  })
  it('a profile count leaves nothing out for the steward', async () => {
    const tables = { ...TABLES, posts: [{ id: '9', author_id: 'p-space-two', scope_id: 'c-space-two', visibility: 'group' }] }
    expect(await countPostsShutTo(fakeDb(tables), 'p-space-two', 'p-owner-two')).toBe(0)
    expect(await countPostsShutTo(fakeDb(tables), 'p-space-two', 'p-viewer-two')).toBe(1)
  })
})

describe('closedCirclesShutTo', () => {
  it('names only the closed Circles the viewer is outside', async () => {
    const shut = await closedCirclesShutTo(fakeDb(TABLES), ['c-private', 'c-other', 'c-open', 'not-a-circle'], 'p-member')
    expect([...(shut ?? [])]).toEqual(['c-other'])
  })
})

describe('countPostsShutTo', () => {
  it('counts the top-level, visible members-only posts an outsider may not read', async () => {
    expect(await countPostsShutTo(fakeDb(TABLES), 'p-member', 'p-nobody')).toBe(2)
    expect(await countPostsShutTo(fakeDb(TABLES), 'p-member', null)).toBe(2)
  })
  it('is zero for the author and for a fellow member', async () => {
    expect(await countPostsShutTo(fakeDb(TABLES), 'p-member', 'p-member')).toBe(0)
    expect(await countPostsShutTo(fakeDb(TABLES), 'p-member', 'p-host')).toBe(0)
  })
})
