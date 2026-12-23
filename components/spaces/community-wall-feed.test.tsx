import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'

// LIVE-4667. The wall showed its latest 30 posts and nothing older. The stand-in below answers as
// public.space_wall_feed does: pinned posts first, then newest, older than _before, 100 at most.
type Post = { id: string; created_at: string; is_pinned: boolean }
const m = vi.hoisted(() => ({ posts: [] as { id: string; created_at: string; is_pinned: boolean }[], failFrom: Infinity, calls: [] as { _limit: number; _before?: string }[] }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: async (_n: string, a: { _limit: number; _before?: string }) => {
  m.calls.push(a)
  if (m.calls.length >= m.failFrom) return { data: null, error: { message: 'timeout' } }
  const found = m.posts.filter((p) => !a._before || p.created_at < a._before)
  found.sort((x, y) => Number(y.is_pinned) - Number(x.is_pinned) || (x.created_at < y.created_at ? 1 : -1))
  return { data: found.slice(0, Math.min(a._limit, 100)), error: null }
} }) }))
vi.mock('@/components/feed/post-card', () => ({ PostCard: ({ post }: { post: Post }) => <i>{post.id};</i> }))
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }))
import { CommunityWallFeed, wallPostsShown } from './community-wall-feed'

const wall = (n: number, pinned: number[] = []) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, created_at: new Date(Date.UTC(2026, 0, 1) - i * 60_000).toISOString(), is_pinned: pinned.includes(i) }))
const render = async (shown?: number) => {
  const html = renderToStaticMarkup((await CommunityWallFeed({ spaceId: 's', slug: 'oak', shown, myProfileId: null, viewerRole: 'member', emptyTitle: 'Nothing yet', emptyBody: '' })) as ReactElement)
  return { html, ids: [...html.matchAll(/(p\d+);/g)].map((x) => x[1]), next: /href="([^"]+)"/.exec(html)?.[1] }
}
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); Object.assign(m, { posts: [], failFrom: Infinity, calls: [] }) })

describe('older posts on a wall', () => {
  it('shows 30 and a way to the next 30', async () => {
    m.posts = wall(45)
    const first = await render()
    expect(first.ids).toEqual(wall(30).map((p) => p.id))
    expect(first.next).toBe('/spaces/oak/community?posts=60')
    const all = await render(60)
    expect([all.ids.length, all.next]).toEqual([45, undefined])
  })
  it('offers nothing more when the wall ends exactly there', async () => {
    m.posts = wall(30)
    expect((await render()).next).toBeUndefined()
  })
  it('reads on past what one answer holds, with every post once and pinned ones on top', async () => {
    m.posts = wall(260, [3, 150, 255])
    const { ids, next } = await render(270)
    expect(ids).toHaveLength(260)
    expect(new Set(ids).size).toBe(260)
    expect(ids.slice(0, 3)).toEqual(['p3', 'p150', 'p255'])
    expect(next).toBeUndefined()
  })
  it('keeps what loaded and says so when the older posts fail, and a wall that never loaded is not empty', async () => {
    Object.assign(m, { posts: wall(200), failFrom: 2 })
    const part = await render(150)
    expect(part.ids).toHaveLength(100)
    expect(part.html).toContain('The older posts did not load.')
    expect(part.next).toBe('/spaces/oak/community?posts=150')
    Object.assign(m, { failFrom: 1, calls: [] })
    expect((await render()).html).toContain('The wall did not load')
  })
  it('reads a number from the address and nothing else', () => {
    expect([undefined, '60', '61', '-5', 'x', '999999999', ['90', '30'], 'Infinity'].map((v) => wallPostsShown(v))).toEqual([30, 60, 90, 30, 30, 990, 90, 30])
  })
})
