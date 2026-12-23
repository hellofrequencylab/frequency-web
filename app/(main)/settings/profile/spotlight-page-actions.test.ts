import { beforeEach, describe, expect, it, vi } from 'vitest'

// Changing the featured link of a personal Spotlight: one key of the caller's own row, never the publish state,
// never a Space, and a tampered link never stored. The database merge is a fake here.
const fx = vi.hoisted(() => ({ rpc: vi.fn(), revalidatePath: vi.fn(), user: { id: 'auth-1' } as { id: string } | null, tables: [] as string[] }))

vi.mock('next/cache', () => ({ revalidatePath: fx.revalidatePath }))
vi.mock('@/lib/pricing/member-leadership', () => ({ memberWithinLeadershipAllowance: async () => true }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: fx.rpc,
    auth: { getUser: async () => ({ data: { user: fx.user } }) },
    from: (table: string) => {
      fx.tables.push(table)
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'p1', handle: 'sample', meta: { spotlight: { published: true } }, membership_tier: 'free' } }) }) }) }
    },
  }),
}))

import { saveSpotlightPage } from './spotlight-page-actions'

const link = (id: string, highlight: boolean, url = `https://${id}.example.test/`) => ({ id, title: id, url, icon: 'link', hidden: false, highlight })
const stored = () => fx.rpc.mock.calls.map((c) => (c[1] as { p_patch: { spotlightPage: { links: { id: string; highlight: boolean }[] } } }).p_patch)

beforeEach(() => {
  vi.clearAllMocks()
  fx.rpc.mockResolvedValue({ data: {}, error: null })
  fx.user = { id: 'auth-1' }
  fx.tables = []
})

describe('changing the featured link', () => {
  it('stores the new one, sends only the link page, and expires the cached page', async () => {
    await saveSpotlightPage({ links: [link('book', true), link('shop', false)] })
    await saveSpotlightPage({ links: [link('book', false), link('shop', true)] })
    expect(stored().map((p) => p.spotlightPage.links.filter((l) => l.highlight).map((l) => l.id))).toEqual([['book'], ['shop']])
    for (const p of stored()) expect(Object.keys(p)).toEqual(['spotlightPage'])
    expect(new Set(fx.tables)).toEqual(new Set(['profiles']))
    expect(fx.revalidatePath).toHaveBeenCalledWith('/spotlight/sample')
  })

  it('keeps one featured link when two are sent, and drops an unsafe address', async () => {
    const res = await saveSpotlightPage({ links: [link('a', true), link('b', true), link('c', true, 'javascript:alert(1)')] })
    expect(res.saved?.links.map((l) => [l.id, l.highlight])).toEqual([['a', true], ['b', false]])
  })

  it('writes nothing for a signed-out caller', async () => {
    fx.user = null
    expect(await saveSpotlightPage({ links: [] })).toEqual({ error: 'Unauthorized' })
    expect(fx.rpc).not.toHaveBeenCalled()
  })
})
