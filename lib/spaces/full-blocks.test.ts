// LIVE-3126: the launch guard. A new Space ends with its look's General kit published, blocks on every page; a picked
// look with no starter kit falls back to the house default; a Space that still ends empty is logged, never silent.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { planMegaTheme } from '@/lib/theme/apply-mega-theme'

const space = vi.hoisted(() => ({ prefs: {} as Record<string, unknown> }))
const errors = vi.hoisted(() => [] as string[])
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async () => ({ id: 'space-1', slug: 'starter', preferences: space.prefs }),
  saveStarterWebsiteState: async (_id: string, state: unknown) => {
    if (space.prefs.websiteEditor) return false
    space.prefs = { ...space.prefs, websiteEditor: state }
    return true
  },
}))
vi.mock('@/lib/theme/apply-mega-theme', async (orig) => {
  const real = await orig<typeof import('@/lib/theme/apply-mega-theme')>()
  return {
    ...real,
    applyMegaTheme: async (_id: string, theme: string) => {
      if (theme === 'daniel-tyack') return { ok: false, error: 'Choose one of the themes.' }
      space.prefs = { ...space.prefs, ...real.planMegaTheme(space.prefs, theme as Parameters<typeof real.planMegaTheme>[1]) }
      return { ok: true }
    },
  }
})
vi.mock('@/lib/sites/site-cache', () => ({ refreshSite: () => undefined }))
vi.mock('@/lib/sites/vercel-domains', () => ({ addSiteSubdomain: async () => ({ ok: true }) }))
vi.mock('@/lib/log', () => ({ log: { info: () => undefined, warn: () => undefined, error: (event: string) => { errors.push(event) } } }))

import { ensureFullBlocks, hasFullBlocks } from './starter-site'

describe('the launch guard (LIVE-3126)', () => {
  beforeEach(() => { space.prefs = {}; errors.length = 0 })

  it('publishes the house default with blocks on every page when no look was picked', async () => {
    space.prefs = planMegaTheme({}, 'new-world')
    expect(await ensureFullBlocks('space-1', null)).toBe(true)
    expect(hasFullBlocks(space.prefs)).toBe(true)
    expect(errors).toEqual([])
  })

  it('publishes the picked look\'s kit', async () => {
    space.prefs = planMegaTheme({}, 'mindless')
    expect(await ensureFullBlocks('space-1', 'mindless')).toBe(true)
    expect(hasFullBlocks(space.prefs)).toBe(true)
  })

  it('dresses the Space again when the site landed but the look did not', async () => {
    expect(await ensureFullBlocks('space-1', 'cyberwitch')).toBe(true)
    expect(hasFullBlocks(space.prefs)).toBe(true)
  })

  it('falls back to the house default when the picked look has no starter kit', async () => {
    expect(await ensureFullBlocks('space-1', 'daniel-tyack')).toBe(true)
    expect(hasFullBlocks(space.prefs)).toBe(true)
  })

  it('never replaces an owner\'s website, and logs a Space left without full blocks', async () => {
    const empty = { theme: 'NewWorld', pages: [{ slug: 'home', label: 'Home', seo: {}, comments: [], doc: { root: {}, content: [] } }] }
    space.prefs = { ...planMegaTheme({}, 'new-world'), websiteEditor: { v: 1, revision: 3, draft: empty, published: empty, versions: [] } }
    expect(hasFullBlocks(space.prefs)).toBe(false)
    expect(await ensureFullBlocks('space-1', 'new-world')).toBe(false)
    expect((space.prefs.websiteEditor as { revision: number }).revision).toBe(3)
    expect(errors).toEqual(['space_launched_without_full_blocks'])
  })
})
