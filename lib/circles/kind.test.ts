import { describe, expect, it } from 'vitest'
import { circleKind, FREQUENCY_PRIMARY_SLUGS, HOUSE_PROGRAM_SPACE_SLUGS, isProgramRoom } from './kind'

describe('circleKind', () => {
  it('puts a Space-owned circle on the business shelf', () => {
    expect(circleKind({ spaceType: 'business' })).toBe('business')
    expect(circleKind({ spaceType: 'nonprofit', featuredAt: '2026-10-01' })).toBe('business')
  })
  it('treats the platform root as no owner', () => {
    expect(circleKind({ spaceType: 'root' })).toBe('community')
    expect(circleKind({ spaceType: 'root', hubId: 'h1' })).toBe('frequency')
  })
  it('calls an unowned featured or hub circle Frequency, the rest community', () => {
    expect(circleKind({ featuredAt: '2026-10-01' })).toBe('frequency')
    expect(circleKind({ hubId: 'h1' })).toBe('frequency')
    expect(circleKind({})).toBe('community')
  })
  it('keeps the named primary circles on the Frequency shelf even when a Space owns them', () => {
    for (const slug of FREQUENCY_PRIMARY_SLUGS) expect(circleKind({ slug, spaceType: 'business' })).toBe('frequency')
    expect(circleKind({ slug: 'some-other-circle', spaceType: 'business' })).toBe('business')
  })
  it('puts every Circle a house program Space owns on the House shelf', () => {
    for (const spaceSlug of HOUSE_PROGRAM_SPACE_SLUGS) {
      expect(circleKind({ slug: 'any-chapter', spaceType: 'business', spaceSlug })).toBe('frequency')
    }
    expect(circleKind({ slug: 'temple-moon', spaceType: 'business', spaceSlug: 'royaltemple' })).toBe('business')
    expect(circleKind({ slug: 'meld-royal-temple', spaceType: 'business', spaceSlug: 'royaltemple' })).toBe('frequency')
    expect(circleKind({ slug: 'meld', spaceType: 'business', spaceSlug: 'meld' })).toBe('frequency')
  })
  it('calls every Circle on Frequency hq a program room, and nothing else', () => {
    expect(isProgramRoom({ spaceSlug: 'hq' })).toBe(true)
    expect(isProgramRoom({ spaceSlug: 'mindless' })).toBe(false)
    expect(isProgramRoom({ spaceSlug: 'frequency' })).toBe(false)
    expect(isProgramRoom({})).toBe(false)
  })
})
