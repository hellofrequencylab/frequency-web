import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import { notificationHref } from '@/lib/notifications/href'

const m = vi.hoisted(() => ({ me: null as { id: string; community_role: string } | null, load: vi.fn(), caps: vi.fn(), item: vi.fn() }))
vi.mock('@/app/themes/active/members-a', () => ({}))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') }, redirect: (to: string) => { throw new Error(to) } }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => m.me }))
vi.mock('@/lib/feed/load-post', () => ({ loadPostForViewer: m.load }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: m.caps }))
vi.mock('@/components/templates/focus-template', () => ({ FocusTemplate: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/frequency/members/feed/posts', () => ({ PostItem: (p: { viewerRole: string }) => { m.item(p.viewerRole); return <p>the post</p> } }))

import PostPage, { metadata } from './page'

const ID = '00000000-0000-4000-8000-000000000001'
const open = (id = ID) => PostPage({ params: Promise.resolve({ id }) })

beforeEach(() => { vi.clearAllMocks(); m.me = { id: 'me', community_role: 'member' } })

it('asks a signed-out visitor to sign in without looking for the post', async () => {
  m.me = null
  await expect(open()).rejects.toThrow(`/sign-in?next=/posts/${ID}`)
  expect(m.load).not.toHaveBeenCalled()
})
it('answers a post they may not read, and an address that is no post, the same way', async () => {
  m.load.mockResolvedValue({ kind: 'none' })
  await expect(open()).rejects.toThrow('NOT_FOUND')
  await expect(open('nope')).rejects.toThrow('NOT_FOUND')
  expect(metadata).toMatchObject({ title: 'Post', robots: { index: false } })
})
it('opens a reply in its thread', async () => {
  m.load.mockResolvedValue({ kind: 'reply', parentId: 'root' })
  await expect(open()).rejects.toThrow('/posts/root')
})
it('draws the post with a link to copy, and gives a wall’s menu to its team only', async () => {
  m.load.mockResolvedValue({ kind: 'post', post: { id: ID }, scope: undefined, wallSpaceId: 's1' })
  m.caps.mockResolvedValueOnce({ canModerateWall: true }).mockResolvedValueOnce({ canModerateWall: false })
  const html = renderToStaticMarkup(await open())
  expect(html).toContain('the post')
  expect(html).toContain('Copy link')
  renderToStaticMarkup(await open())
  expect(m.item.mock.calls.map((c) => c[0])).toEqual(['host', 'member'])
})
it('is where a mention or reply notice goes', () => {
  expect(notificationHref({ type: 'mention', reference_type: 'post', reference_id: ID, actor: null } as never)).toBe(`/posts/${ID}`)
})
