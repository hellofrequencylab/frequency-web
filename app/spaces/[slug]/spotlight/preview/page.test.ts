import { beforeEach, describe, expect, it, vi } from 'vitest'

// The hidden Space Spotlight's preview, through the real gate (resolveSpaceManageAccess): its own managers see it,
// an editor of another Space, a revoked editor and a signed-out visitor get the same 404 as a page that is not there.
const fx = vi.hoisted(() => ({ caller: null as { id: string; webRole: string } | null, seat: null as { role: string; status: string } | null, drawn: 0 }))

vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => fx.caller, isPlatformStaff: async () => false }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/spaces/membership', async (orig) => ({
  ...(await orig<typeof import('@/lib/spaces/membership')>()),
  getSpaceMembership: async (space: string, who: string) => (space === 'space-1' && who === 'editor' ? fx.seat : null),
}))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: 'space-1', slug: 'sample-studio', ownerProfileId: 'owner', preferences: { spotlight: { published: false } } }),
}))
vi.mock('@/lib/spaces/active-space', () => ({ setActiveSpace: () => {} }))
vi.mock('@/lib/spaces/tagline', () => ({ readTagline: async () => { fx.drawn += 1; return null } }))
vi.mock('@/components/spotlight/space-spotlight', () => ({ SpaceSpotlight: () => null }))
vi.mock('@/components/spotlight/spotlight-preview-bridge', () => ({ SpotlightPreviewBridge: () => null }))
vi.mock('@/components/templates', () => ({ FocusTemplate: () => null }))

import Preview, { metadata } from './page'

const open = (id: string | null) => {
  fx.caller = id ? { id, webRole: 'member' } : null
  return Preview({ params: Promise.resolve({ slug: 'sample-studio' }) })
}

beforeEach(() => {
  fx.seat = { role: 'editor', status: 'active' }
  fx.drawn = 0
})

describe('the hidden Space Spotlight preview', () => {
  it('opens for the owner and an active editor, and names nothing in the head', async () => {
    await open('owner')
    await open('editor')
    expect(fx.drawn).toBe(2)
    expect(metadata).toEqual({ title: 'Spotlight preview', robots: { index: false, follow: false } })
  })

  it('is a 404 for everyone else', async () => {
    fx.seat = { role: 'editor', status: 'suspended' }
    for (const who of ['editor', 'editor-of-another-space', null]) {
      await expect(open(who)).rejects.toMatchObject({ digest: expect.stringContaining('404') })
    }
    expect(fx.drawn).toBe(0)
  })
})
