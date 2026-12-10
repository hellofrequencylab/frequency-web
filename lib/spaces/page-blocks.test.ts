// LIVE-3126: a new Space's own page is born with the blocks that fit it, never over a layout the owner has.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const space = vi.hoisted(() => ({ type: 'business', entitlements: {} as unknown, prefs: {} as Record<string, unknown> }))
const errors = vi.hoisted(() => [] as string[])
vi.mock('./store', () => ({
  getSpaceById: async () => ({ id: 'space-1', slug: 's', type: space.type, entitlements: space.entitlements, preferences: space.prefs }),
  patchSpacePreferences: async (_id: string, patch: Record<string, unknown>) => { space.prefs = { ...space.prefs, ...patch }; return true },
}))
const flags = vi.hoisted(() => ({ nodes: false }))
vi.mock('@/lib/platform-flags', () => ({ renderPathEnabled: async () => flags.nodes }))
const tagline = vi.hoisted(() => ({ value: null as string | null }))
vi.mock('./tagline', () => ({ readTagline: async () => tagline.value }))
vi.mock('@/lib/log', () => ({ log: { info: () => undefined, warn: () => undefined, error: (e: string) => { errors.push(e) } } }))

import { birthPageRows, ensureSpacePageBlocks, hasPageBlocks, isBareBirthSeed } from './page-blocks'
import { resolveNodeRows } from '@/lib/entity-blocks/node-ops'
import { resolveRows, parseEntityLayout } from '@/lib/entity-blocks/layout'

const ids = (rows: { cells: string[][] }[]) => rows.flatMap((r) => r.cells.flat())

describe('a new Space page, born with its blocks (LIVE-3126)', () => {
  beforeEach(() => { space.type = 'business'; space.entitlements = {}; space.prefs = {}; errors.length = 0; flags.nodes = false })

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

  it('is born as the standard page (the danieltyack Space page shape) when the Space page renders from nodes (LIVE-3133)', async () => {
    flags.nodes = true
    expect(await ensureSpacePageBlocks('space-1')).toBe(true)
    const rows = resolveNodeRows(space.prefs.profileLayout as never, 'space')
    const types = rows.flatMap((r) => r.cells.flat().map((n) => n.type))
    expect(types).toEqual(['editorial', 'cardGrid', 'offerings', 'booking', 'zigzag', 'features', 'memberships', 'faq', 'contactForm', 'accentBeat', 'contact', 'business'])
    // The closing call opens Contact: a new Space has no bookings yet (LIVE-3342).
    expect(JSON.stringify(space.prefs.profileLayout)).toContain('/spaces/s/contact')
  })

  it('opens the standard page with the owner\'s own line when the Space was born with one (LIVE-3342)', async () => {
    flags.nodes = true
    tagline.value = 'Weekly breathwork classes in Encinitas.'
    expect(await ensureSpacePageBlocks('space-1')).toBe(true)
    tagline.value = null
    const rows = resolveNodeRows(space.prefs.profileLayout as never, 'space')
    const opening = JSON.stringify(rows[0])
    expect(opening).toContain('Weekly breathwork classes in Encinitas.')
    expect(opening).not.toContain('Edit this block')
  })

  it('upgrades a page still holding only the bare birth seed, and nothing an owner touched (LIVE-3133)', async () => {
    const bare = { rows: birthPageRows('business', new Set()) }
    expect(isBareBirthSeed(bare)).toBe(true)
    expect(isBareBirthSeed({ rows: [{ id: 'r0', columns: 1, cells: [['about', 'text']] }] })).toBe(false)
    flags.nodes = true
    space.prefs = { profileLayout: bare }
    expect(await ensureSpacePageBlocks('space-1')).toBe(true)
    expect(isBareBirthSeed(space.prefs.profileLayout)).toBe(false)
    expect(JSON.stringify(space.prefs.profileLayout)).toContain('editorial')
  })
})
