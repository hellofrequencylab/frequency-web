import { beforeEach, describe, expect, it, vi } from 'vitest'

// MOCKED: the Spotlight reader, the old-handle reader, Next's navigation calls and the page's visual
// parts. This proves the one decision the route makes when a handle finds no published Spotlight:
// forward to the member's current handle while the old one is held for them, otherwise not found.
const world = vi.hoisted(() => ({ published: {} as Record<string, unknown>, moved: {} as Record<string, string>, asked: [] as string[] }))
class Nav extends Error { constructor(public kind: string, public to = '') { super(kind) } }
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Nav('notFound') },
  redirect: (to: string) => { throw new Nav('redirect', to) },
  permanentRedirect: (to: string) => { throw new Nav('permanentRedirect', to) },
}))
vi.mock('@/lib/spotlight/data', () => ({
  getPublishedSpotlight: async (handle: string) => world.published[handle] ?? null,
  listPublishedSpotlightHandles: async () => [],
}))
vi.mock('@/lib/profiles/public-profile', () => ({
  currentHandleForOldHandle: async (handle: string) => { world.asked.push(handle); return world.moved[handle] ?? null },
  movedHandlePath: (base: string, handle: string) => base + '/' + handle,
}))
vi.mock('@/components/spotlight/spotlight-shell', () => ({ SpotlightShell: () => null }))
// The page's font modules call next/font at import; any font is a class name here.
const font = () => ({ className: '', variable: '', style: {} })
vi.mock('next/font/google', () => new Proxy({}, { get: (_t, key) => (key === '__esModule' ? true : key === 'then' ? undefined : font), has: () => true }))
vi.mock('next/font/local', () => ({ default: font }))
vi.mock('@/components/widgets/member-profile/member-profile-modules', () => ({ MemberProfileModules: () => null }))
vi.mock('@/components/spotlight/link-in-bio', () => ({ LinkInBioPage: () => null }))

const visit = async (handle: string) => {
  const { default: Page } = await import('./page')
  try { await Page({ params: Promise.resolve({ handle }) }); return { kind: 'rendered', to: '' } } catch (e) {
    if (e instanceof Nav) return { kind: e.kind, to: e.to }
    throw e
  }
}
beforeEach(() => { world.published = {}; world.moved = {}; world.asked = [] })

describe('/spotlight/<handle> for a handle with no published Spotlight', () => {
  it('forwards an old handle to the same page under the new one, with a temporary redirect', async () => {
    world.moved = { river: 'delta' }
    expect(await visit('river')).toEqual({ kind: 'redirect', to: '/spotlight/delta' })
    expect(world.asked).toEqual(['river'])
  })
  it('answers not found when the handle forwards nowhere', async () => {
    expect(await visit('meadow')).toEqual({ kind: 'notFound', to: '' })
    expect(world.asked).toEqual(['meadow'])
  })
})
