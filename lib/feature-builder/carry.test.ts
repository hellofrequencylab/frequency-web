import { describe, expect, it } from 'vitest'
import { fillEmpty, firstLine, knownFromDrafts, seedFor } from './carry'
import type { FeatureDraft } from './draft'

const BIO = 'My life is my art, art is my therapy and nature is my inspiration.. Writing and poetry saved my soul; yoga and asana practice provided a deep, caring connection to my body; and surfing is my passion.'

describe('builder carry (LIVE-3122)', () => {
  it('a Spotlight carries into Create a Space: name, address and a line that fits', () => {
    const seed = seedFor('space', { name: 'Coyote Christina', line: BIO, link: 'https://tkcdreams.net/', handle: 'coyotechristina' })
    expect(seed).toEqual({ name: 'Coyote Christina', handle: 'coyotechristina', tagline: 'My life is my art, art is my therapy and nature is my inspiration..' })
  })

  it('cuts a long line on a word, never mid-word, and keeps a short one whole', () => {
    expect(firstLine('Short line.', 160)).toBe('Short line.')
    const cut = firstLine('word '.repeat(60), 40)
    expect(cut.length).toBeLessThanOrEqual(40)
    expect(cut.endsWith('word')).toBe(true)
  })

  it('the website and email builders prefer the Space, then the person', () => {
    expect(seedFor('website', { name: 'Ann', line: 'Yoga by the sea.' })).toEqual({ name: 'Ann', headline: 'Yoga by the sea.', about: 'Yoga by the sea.' })
    expect(seedFor('website', { name: 'Ann', spaceName: 'Sea Yoga', spaceLine: 'Classes daily.' }).name).toBe('Sea Yoga')
    expect(seedFor('email', { name: 'Ann', spaceName: 'Sea Yoga' })).toEqual({ from: 'Sea Yoga' })
  })

  it('a visitor carries the Spotlight draft saved in this browser', () => {
    const drafts: Partial<Record<string, FeatureDraft>> = { spotlight: { name: 'Ann', line: 'Yoga by the sea.', link: '' } }
    const known = knownFromDrafts((f) => drafts[f] ?? null)
    expect(seedFor('space', known)).toEqual({ name: 'Ann', tagline: 'Yoga by the sea.' })
  })

  it('never overwrites what the person has, and never seeds blanks', () => {
    expect(fillEmpty({ name: 'Typed', tagline: '' }, { name: 'Carried', tagline: 'Line' })).toEqual({ name: 'Typed', tagline: 'Line' })
    expect(seedFor('event', { name: 'Ann' })).toEqual({})
    expect(seedFor('spotlight', {})).toEqual({})
  })
})
