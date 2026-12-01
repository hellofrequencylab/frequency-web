import { describe, expect, it } from 'vitest'
import { journeyScore, rankCreators, sortByScore, type JourneySignals } from './creator-rank'

const sig = (planId: string, authorId: string | null, o: Partial<JourneySignals> = {}): JourneySignals => ({
  planId, authorId, adopts: 0, finishes: 0, remixes: 0, remixAdopts: 0, ...o,
})

describe('journey ranking (owner 2026-12-01)', () => {
  it('weighs a remix above a finish above an adopt', () => {
    expect(journeyScore(sig('a', 'x', { remixes: 1 }))).toBeGreaterThan(journeyScore(sig('b', 'x', { finishes: 1 })))
    expect(journeyScore(sig('a', 'x', { finishes: 1 }))).toBeGreaterThan(journeyScore(sig('b', 'x', { adopts: 1 })))
  })

  it('credits the original creator when a remix of their Journey is adopted', () => {
    expect(journeyScore(sig('a', 'x', { remixAdopts: 4 }))).toBe(4)
  })

  it('sums a creator across their Journeys and puts the most built-on first', () => {
    const ranked = rankCreators([
      sig('a', 'ana', { adopts: 10 }),
      sig('b', 'ben', { remixes: 2, finishes: 1 }),
      sig('c', 'ana', { finishes: 1 }),
    ])
    expect(ranked.map((r) => r.authorId)).toEqual(['ana', 'ben'])
    expect(ranked[0]).toMatchObject({ score: 13, journeys: 2, finishes: 1 })
    expect(ranked[1]).toMatchObject({ score: 13, journeys: 1, remixes: 2 })
  })

  it('leaves out creators with nothing yet and Journeys with no author', () => {
    expect(rankCreators([sig('a', 'ana'), sig('b', null, { adopts: 5 })])).toEqual([])
  })

  it('keeps the incoming order when nothing has a score', () => {
    const plans = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    expect(sortByScore(plans, []).map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(sortByScore(plans, [sig('c', 'x', { remixes: 1 })]).map((p) => p.id)).toEqual(['c', 'a', 'b'])
  })
})
