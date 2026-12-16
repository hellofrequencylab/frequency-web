import { describe, expect, it } from 'vitest'
import { boutiqueHeadlineRuns } from './boutique-site-card'

describe('the Boutique share card words', () => {
  it('splits the accent words out of the hero headline', () => {
    expect(boutiqueHeadlineRuns('Slow down, *you are here.*')).toEqual([
      { text: 'Slow down, ', accent: false },
      { text: 'you are here.', accent: true },
    ])
  })
  it('falls back to the kit’s own line, never a client’s, and reads unbalanced marks as plain', () => {
    expect(boutiqueHeadlineRuns(null).map((r) => r.text).join('')).toBe('Slow down, you are here.')
    expect(boutiqueHeadlineRuns('A *broken line')).toEqual([{ text: 'A broken line', accent: false }])
  })
})
