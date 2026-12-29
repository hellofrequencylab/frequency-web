import { describe, it, expect } from 'vitest'
import {
  ENTITY_BLOCKS,
  entityBlockById,
  blockSupportsKind,
  blocksForKind,
  profilePaletteForKind,
  MEMBER_CHROME_BLOCK_IDS,
} from './registry'
import { PROFILE_BLOCKS } from '@/lib/entity-blocks/space-profile'

describe('unified entity-block registry', () => {
  it('has unique ids and ascending order', () => {
    const ids = ENTITY_BLOCKS.map((b) => b.id)
    expect(new Set(ids).size).toBe(ids.length)
    const orders = ENTITY_BLOCKS.map((b) => b.order)
    expect([...orders].sort((a, b) => a - b)).toEqual(orders)
  })

  it('carries no em dashes in copy (CONTENT-VOICE §10)', () => {
    expect(JSON.stringify(ENTITY_BLOCKS)).not.toContain('—')
  })

  it('every block supports at least one kind, and only known kinds', () => {
    for (const b of ENTITY_BLOCKS) {
      expect(b.kinds.length).toBeGreaterThan(0)
      for (const k of b.kinds) expect(['member', 'space', 'email']).toContain(k)
    }
  })

  it('only space DATA blocks may require a function', () => {
    for (const b of ENTITY_BLOCKS) {
      if (b.requiresFunction) {
        expect(b.category).toBe('data')
        expect(b.kinds).toEqual(['space'])
      }
    }
  })

  it('content blocks are authored (never function-gated) and support at least one kind', () => {
    // The legacy authored blocks are shared by both kinds; the ADR-542 free-form blocks (callout, features)
    // and the design blocks (photoHero / editorial / cardGrid / zigzag / accentBeat + the ADR-571 text blocks
    // displayHeading / prose) are SPACE-only. All are authored, so none is gated on a space function.
    const spaceOnly = new Set([
      'callout',
      'features',
      'photoHero',
      'editorial',
      'cardGrid',
      'zigzag',
      'accentBeat',
      'displayHeading',
      'prose',
      // A form posts into a Space's CRM, so there is no member or email equivalent to share it with.
      'contactForm',
    ])
    // Email-only content blocks: the data-bound `productCard` (Phase 4) and its `eventCard` / `circleCard`
    // siblings (EMAIL-025) resolve live rows at send time, so they belong only to the email kind (a Space
    // already shows its catalog, events and circles via the web data blocks).
    // EMAIL-238: the email Gallery (`photoGrid`) is email-only too: the web Gallery is `gallery`.
    const emailOnly = new Set(['productCard', 'eventCard', 'circleCard', 'photoGrid'])
    for (const b of ENTITY_BLOCKS.filter((x) => x.category === 'content')) {
      expect(b.kinds.length).toBeGreaterThan(0)
      if (emailOnly.has(b.id)) {
        expect(b.kinds).toContain('email')
      } else {
        expect(b.kinds).toContain('space')
        if (!spaceOnly.has(b.id)) expect(b.kinds).toContain('member')
      }
      expect(b.requiresFunction).toBeUndefined()
    }
  })

  it('subsumes every space profile block (S1) as a space-supporting block', () => {
    for (const pb of PROFILE_BLOCKS) {
      // S1 'highlights' unified to 'stats'; the rest keep their id.
      const id = pb.id === 'highlights' ? 'stats' : pb.id
      const unified = entityBlockById(id)
      expect(unified, `missing unified block for space profile block ${pb.id}`).not.toBeNull()
      expect(blockSupportsKind(unified!, 'space')).toBe(true)
    }
  })

  it('profilePaletteForKind narrows to the curated core (ADR-529 → ADR-536)', () => {
    const space = profilePaletteForKind('space').map((b) => b.id)
    // Core kept (SPACE, ADR-542): the 11 connected data sections + the 4 free-form blocks (Callout, Gallery,
    // Journeys, Features). `business` (Find us online) covers links.
    for (const id of ['about', 'story', 'offerings', 'booking', 'events', 'team', 'reviews', 'contact', 'business', 'callout', 'gallery', 'journeys', 'features', 'embed']) {
      expect(space).toContain(id)
    }
    // 🔴 `circles` and `faq` MOVED from the excluded list to here, because the reason they were excluded
    // ("no wired data") stopped being true and nobody came back. Both read live rows through
    // block-data-sources (listCircles / listFaqs) and both are already emitted by the FRESH DEFAULT layout,
    // so while they sat below this line the offer contradicted the default: a Space was given the block and
    // could never put it back after removing it. Asserted here so the offer and the default cannot diverge
    // again. (`faq` is placed on 11 of the 18 Spaces in the layout corpus; `circles` on none, which is what
    // the missing offer produced.)
    for (const id of ['circles', 'faq']) {
      expect(space).toContain(id)
    }
    // The owner asked for a Links list a Space fills in itself (2026-10-20), so `links` is offered to a Space.
    expect(space).toContain('links')
    // Excluded from the SPACE palette (ADR-542): the legacy authored blocks (heading/text/image →
    // covered by Callout + the connected sections) and the never-wired data blocks. Every id below must
    // still have NO data source; if one gains a renderer with live rows, it belongs above, not here.
    for (const id of ['highlights', 'stats', 'practices', 'updates', 'quote', 'divider', 'heading', 'text', 'image']) {
      expect(space).not.toContain(id)
    }
    // The member palette keeps guestbook + the authored links list + the content essentials; `business` is
    // space-only so it never reaches the member palette.
    const member = profilePaletteForKind('member').map((b) => b.id)
    expect(member).toContain('guestbook')
    expect(member).not.toContain('topfriends') // retired
    expect(member).toContain('links')
    expect(member).not.toContain('business')
    expect(member).not.toContain('gallery')
    expect(member).not.toContain('divider')
  })

  it('blocksForKind returns member vs space palettes', () => {
    const member = blocksForKind('member').map((b) => b.id)
    const space = blocksForKind('space').map((b) => b.id)
    expect(member).toContain('guestbook')
    expect(member).not.toContain('topfriends') // retired
    expect(member).not.toContain('offerings')
    expect(space).toContain('offerings')
    expect(space).not.toContain('guestbook')
    // shared blocks appear in both
    for (const id of ['about', 'stats', 'heading', 'links']) {
      expect(member).toContain(id)
      expect(space).toContain(id)
    }
  })

  it('member chrome blocks (about/stats) stay valid member+space registry blocks (ADR-522)', () => {
    // They are held out of the in-app MEMBER builder palette at the builder layer (lockedIds), NOT the
    // registry — so a SPACE profile keeps its own about/highlights and the generic layout mechanics are
    // unchanged. The chrome (bio band + Standing card) is what makes them redundant on a MEMBER profile.
    for (const id of MEMBER_CHROME_BLOCK_IDS) {
      const block = entityBlockById(id)
      expect(block, `unknown chrome block ${id}`).not.toBeNull()
      expect(blockSupportsKind(block!, 'member')).toBe(true)
      expect(blockSupportsKind(block!, 'space')).toBe(true)
    }
  })
})
