import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4622. The feed reads a post with no Circle as open, so a closed Circle's members-only posts are hidden before
// the Circle is deleted. The real helper (lib/circles/post-audience.ts) runs here over an in-memory posts table.
type Post = { id: string; scope_id: string | null; visibility: string; hidden_at: string | null; hidden_by: string | null }
const db = vi.hoisted(() => ({
  access: 'request',
  posts: [] as Post[],
  circleGone: false,
  fail: '' as '' | 'read' | 'hide' | 'delete',
}))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'host' }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: async () => undefined }))
vi.mock('@/lib/core/load-capabilities', () => ({ getCircleCapabilities: async () => new Set(['circle.manageRoles']) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => {
  let op = 'select'
  let patch: Partial<Post> = {}
  const tests: ((p: Post) => boolean)[] = []
  const run = () => {
    const down = { data: null, error: { message: 'down', code: 'X' } }
    if (table === 'circles') {
      if (op === 'delete') { if (db.fail === 'delete') return down; db.circleGone = true; return { data: null, error: null } }
      return db.fail === 'read' ? down : { data: [{ id: 'c1', access: db.access }], error: null }
    }
    if (table === 'posts' && op === 'update') {
      if (db.fail === 'hide' && patch.hidden_at) return down
      for (const p of db.posts) if (tests.every((t) => t(p))) Object.assign(p, patch)
    }
    return { data: null, error: null }
  }
  const match = (c: string, v: unknown) => { tests.push((p) => p[c as keyof Post] === v); return q }
  const q: Record<string, unknown> = {
    select: () => q,
    update: (v: Partial<Post>) => { op = 'update'; patch = v; return q },
    delete: () => { op = 'delete'; return q },
    eq: match, is: match,
    in: (c: string, ids: string[]) => { tests.push((p) => ids.includes(String(p[c as keyof Post]))); return q },
    maybeSingle: async () => ({ data: { name: 'Quiet' }, error: null }),
    then: (done: (v: unknown) => unknown) => Promise.resolve(run()).then(done),
  }
  return q
} }) }))
import { deleteCircle } from './admin-actions'

const post = (id: string, visibility: string, hidden_at: string | null = null): Post => ({ id, scope_id: 'c1', visibility, hidden_at, hidden_by: hidden_at ? 'moderator' : null })
/** What a stranger could read afterwards: not hidden, and no longer behind the Circle. */
const readable = () => db.posts.filter((p) => !p.hidden_at && p.scope_id === null).map((p) => p.id)

beforeEach(() => {
  db.access = 'request'; db.circleGone = false; db.fail = ''
  db.posts = [post('private', 'group'), post('public', 'public'), post('removed', 'group', 'earlier')]
})

describe('deleteCircle', () => {
  it('keeps a closed Circle\'s members-only posts private', async () => {
    expect(await deleteCircle('c1', 'quiet')).toEqual({})
    expect(readable()).toEqual(['public'])
    expect(db.posts[0]).toMatchObject({ hidden_by: 'host' })
    expect(db.posts[2]).toMatchObject({ hidden_at: 'earlier', hidden_by: 'moderator' })
  })
  it('leaves an open Circle\'s posts as they were', async () => {
    db.access = 'open'
    expect(await deleteCircle('c1', 'quiet')).toEqual({})
    expect(readable()).toEqual(['private', 'public'])
  })
  it.each(['read', 'hide'] as const)('does not delete when the %s fails', async (step) => {
    db.fail = step
    expect((await deleteCircle('c1', 'quiet')).error).toMatch(/not deleted/)
    expect(db.circleGone).toBe(false)
    expect(readable()).toEqual([])
  })
  it('shows the posts again, still in the Circle, when the delete itself fails', async () => {
    db.fail = 'delete'
    expect((await deleteCircle('c1', 'quiet')).error).toBeTruthy()
    expect(db.posts.map((p) => [p.id, p.scope_id, p.hidden_at])).toEqual([['private', 'c1', null], ['public', 'c1', null], ['removed', 'c1', 'earlier']])
  })
})
