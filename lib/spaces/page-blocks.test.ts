// LIVE-3126: a new Space's own page is born with the blocks that fit it, never over a layout the owner has.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const space = vi.hoisted(() => ({ type: 'business', entitlements: {} as unknown, prefs: {} as Record<string, unknown> }))
const errors = vi.hoisted(() => [] as string[])
vi.mock('./store', () => ({
  getSpaceById: async () => ({ id: 'space-1', slug: 's', type: space.type, entitlements: space.entitlements, preferences: space.prefs }),
  patchSpacePreferences: async (_id: string, patch: Record<string, unknown>) => { space.prefs = { ...space.prefs, ...patch }; return true },
}))
vi.mock('@/lib/log', () => ({ log: { info: () => undefined, warn: () => undefined, error: (e: string) => { errors.push(e) } } }))

import { birthPageRows, ensureSpacePageBlocks, hasPageBlocks } from './page-blocks'
import { resolveRows, parseEntityLayout } from '@/lib/entity-blocks/layout'

const ids = (rows: { cells: string[][] }[]) => rows.flatMap((r) => r.cells.flat())

describe('a new Space page, born with its blocks (LIVE-3126)', () => {
  beforeEach(() => { space.type = 'business'; space.entitlements = {}; space.prefs = {}; errors.length = 0 })

  it('gives every Space the universal sections, and the tool and type sections only when they fit', () => {
    const plain = ids(birthPageRows('business', new Set()))
    expect(plain).toEqual(expect.arrayContaining(['about', 'offerings', 'events', 'reviews', 'faq', 'contact']))
    expect(plain).not.toContain('booking')
    expect(plain).not.toContain('donate')
    expect(ids(birthPageRows('business', new Set(['availability', 'memberships', 'members'])))).toEqual(expect.arrayContaining(['booking', 'memberships', 'team']))
    expect(ids(birthPageRows('nonprofit', new Set()))).toContain('donate')
  })

  it('seeds a fresh Space page with a layout the renderer keeps whole', async () => {
    expect(await ensureSpacePageBlocks('space-1')).toBe(true)
    expect(hasPageBlocks(space.prefs)).toBe(true)
    const rendered = ids(resolveRows(parseEntityLayout(space.prefs.profileLayout), 'space'))
    expect(rendered[0]).toBe('about')
    expect(rendered).toContain('contact')
    expect(space.prefs.websiteEditor).toBeUndefined()
    expect(errors).toEqual([])
  })

  it('never writes over a layout or a draft the owner already has', async () => {
    const mine = { rows: [{ id: 'r0', columns: 1, cells: [['text']] }] }
    space.prefs = { profileLayoutDraft: mine }
    expect(await ensureSpacePageBlocks('space-1')).toBe(true)
    expect(space.prefs.profileLayout).toBeUndefined()
    space.prefs = { profileLayout: { order: ['about'] } }
    expect(await ensureSpacePageBlocks('space-1')).toBe(true)
    expect(space.prefs.profileLayout).toEqual({ order: ['about'] })
  })
})
