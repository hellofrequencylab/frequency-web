import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'

// THE DECISION (round 5). A person removed from a closed Circle keeps reading the members-only posts
// THEY wrote, in their own Journal and nowhere else. Their writing stays theirs. It gives no window
// into the Circle: no reply, no reaction, no count, no other member's post, and nobody else's
// Journal shows it. The Journal reads on the service role, where no policy runs, so this is the
// rule the page itself has to keep. Mocked client standing in for the service role as it behaves:
// it returns every row that matches. The same read is run on real Postgres, beside the database's
// own refusal of the removed author, in test/local-db/circles_runner_reads.py section 3.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ posts: [] as Row[], viewer: null as string | null, search: '', selected: [] as string[] }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  const q: Record<string, unknown> = {}
  q.select = (cols: string) => { fx.selected.push(`${table}: ${cols}`); return q }
  for (const m of ['order', 'limit']) q[m] = () => q
  q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
  q.is = (k: string, v: unknown) => { tests.push((r) => (r[k] ?? null) === v); return q }
  q.ilike = (k: string, v: string) => { tests.push((r) => String(r[k] ?? '').toLowerCase().includes(v.replace(/%/g, '').toLowerCase())); return q }
  q.then = (resolve: (v: unknown) => void) => resolve({ data: table === 'posts' ? fx.posts.filter((r) => tests.every((t) => t(r))) : [], error: null })
  return q
} }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: fx.viewer ? { id: `auth-${fx.viewer}` } : null } }) },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: fx.viewer ? { id: fx.viewer } : null }) }) }) }),
}) }))
vi.mock('next/headers', () => ({ headers: async () => new Headers(fx.search ? { 'x-search': fx.search } : {}) }))
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))
vi.mock('next/image', () => ({ default: () => null }))

const { JournalEntries } = await import('./journal-entries')
const html = async () => {
  const el = (await JournalEntries()) as ReactElement | null
  return el ? renderToStaticMarkup(el) : ''
}

const post = (id: string, author_id: string, body: string, extra: Row = {}): Row => ({
  id, author_id, body, visibility: 'group', scope_id: 'c-private', parent_id: null, hidden_at: null, post_type: 'feed',
  media_urls: null, created_at: '2026-12-01T00:00:00Z', reaction_count: 7741, comment_count: 3319, ...extra,
})

beforeEach(() => {
  fx.viewer = 'p-removed'; fx.search = ''; fx.selected = []
  // p-removed wrote in the private Circle c-private and has since been removed: no membership row
  // exists anywhere in this fixture, and the Journal never asks for one.
  fx.posts = [
    post('1', 'p-removed', 'My members only words'),
    post('2', 'p-removed', 'My reply inside the Circle', { parent_id: '9' }),
    post('3', 'p-removed', 'My public words', { visibility: 'public', scope_id: 'p-removed' }),
    post('4', 'p-removed', 'My words a moderator hid', { hidden_at: '2026-12-02T00:00:00Z' }),
    post('5', 'p-member', 'Another member in the same Circle'),
    post('6', 'p-host', 'The Host answering the removed author', { parent_id: '1' }),
  ]
})

describe('a removed author and their Journal', () => {
  it('still shows them the members-only post they wrote, beside their public one', async () => {
    const page = await html()
    expect(page).toContain('My members only words')
    expect(page).toContain('My public words')
  })
  it('shows nothing anyone else wrote in the Circle, and no reply to their post', async () => {
    const page = await html()
    expect(page).not.toContain('Another member in the same Circle')
    expect(page).not.toContain('The Host answering the removed author')
  })
  it('shows no reply of their own from inside a thread, and nothing a moderator hid', async () => {
    const page = await html()
    expect(page).not.toContain('My reply inside the Circle')
    expect(page).not.toContain('My words a moderator hid')
  })
  it('asks the database for five plain columns: no reactions, no counts, no author, no Circle', async () => {
    await html()
    expect(fx.selected).toEqual(['posts: id, body, media_urls, post_type, created_at'])
    const page = await html()
    expect(page).not.toMatch(/7741|3319/)
    expect(page).not.toContain('/circles/')
  })
  it('search stays inside their own rows', async () => {
    fx.search = 'q=words'
    const page = await html()
    expect(page).toContain('My members only words')
    expect(page).not.toContain('Another member')
  })
  it('another member\'s Journal does not show the removed author\'s post', async () => {
    fx.viewer = 'p-member'
    const page = await html()
    expect(page).toContain('Another member in the same Circle')
    expect(page).not.toContain('My members only words')
  })
  it('a person in no Circle, and a signed-out visitor, see none of it', async () => {
    fx.viewer = 'p-outsider'
    expect(await html()).not.toContain('words')
    fx.viewer = null
    expect(await html()).toBe('')
  })
})
