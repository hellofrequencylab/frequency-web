import { describe, expect, it } from 'vitest'
import { readListedLow, shelfBand, sinkListedLow } from './listed-low'
import { buildDirectorySections } from './directory-sections'
import type { NetworkedSpace } from './discovery'

// LIVE-3964: a Space set to list low still lists, but never leads an index.

describe('readListedLow', () => {
  it('is on only for a literal true', () => {
    expect(readListedLow({ listedLow: true })).toBe(true)
    expect(readListedLow({ listedLow: 'true' })).toBe(false)
    expect(readListedLow({})).toBe(false)
    expect(readListedLow(null)).toBe(false)
    expect(readListedLow([true])).toBe(false)
  })
})

describe('sinkListedLow', () => {
  it('moves low rows after the rest, each group keeping its order', () => {
    const rows = ['g1', 'a', 'g2', 'b', 'c']
    expect(sinkListedLow(rows, (r) => r.startsWith('g'))).toEqual(['a', 'b', 'c', 'g1', 'g2'])
  })
  it('returns a copy unchanged when nothing is low', () => {
    const rows = ['a', 'b']
    const out = sinkListedLow(rows, () => false)
    expect(out).toEqual(rows)
    expect(out).not.toBe(rows)
  })
})

describe('the directory lead rows skip a low-listed Space', () => {
  const space = (over: Partial<NetworkedSpace>): NetworkedSpace =>
    ({
      id: 'x', slug: 'x', name: 'X', type: 'business', kind: 'business', kindLabel: 'Business', tagline: null,
      logoUrl: null, coverUrl: null, city: null, action: null, updatedAt: null, memberCount: null,
      followerCount: null, upcomingEventCount: null, isFoundingBusiness: false, standing: 0, boosted: false,
      directoryFeatured: false, listedLow: false, ...over,
    }) as NetworkedSpace
  const group = space({ id: 'group', name: 'The Group', standing: 0.99, isFoundingBusiness: true, listedLow: true })
  const a = space({ id: 'a', name: 'A', standing: 0.5, isFoundingBusiness: true })
  const b = space({ id: 'b', name: 'B', standing: 0.4 })

  it('never features it, even when an operator picked it', () => {
    const picked = { ...group, directoryFeatured: true }
    const s = buildDirectorySections([picked, a, b], [picked, a, b], {})
    expect(s.featured.map((x) => x.id)).toEqual(['a', 'b'])
    expect(s.founding.map((x) => x.id)).not.toContain('group')
  })
})

describe('shelfBand (LIVE-4487)', () => {
  const low = new Set(['group'])
  it('puts hosted gatherings first, found listings next, a low-listed Space last', () => {
    expect(shelfBand({ space_id: 'root', host_space_id: null, host_id: 'p1', claimed_at: null }, low)).toBe(0)
    expect(shelfBand({ space_id: 'root', host_space_id: 'yoga', host_id: null, claimed_at: null }, low)).toBe(0)
    expect(shelfBand({ space_id: 'root', host_space_id: null, host_id: null, claimed_at: '2026-12-11' }, low)).toBe(0)
    expect(shelfBand({ space_id: 'root', host_space_id: null, host_id: null, claimed_at: null }, low)).toBe(1)
    expect(shelfBand({ space_id: 'group', host_space_id: 'group', host_id: 'p2', claimed_at: null }, low)).toBe(2)
  })
})
