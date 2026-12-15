import { describe, expect, it } from 'vitest'
import { shearHeadlineRuns, shearHomeHero } from './shear-site-card'

describe('the Shear share card words', () => {
  it('splits the accent words out of the hero headline', () => {
    expect(shearHeadlineRuns('Come home *to yourself.*')).toEqual([
      { text: 'Come home ', accent: false },
      { text: 'to yourself.', accent: true },
    ])
  })
  it('falls back to the theme line and reads unbalanced marks as plain', () => {
    expect(shearHeadlineRuns(null).map((r) => r.text).join('')).toBe('Come home to yourself.')
    expect(shearHeadlineRuns('A *broken line')).toEqual([{ text: 'A broken line', accent: false }])
  })
  it('reads the published home hero, and nothing from a snapshot without one', () => {
    const snap = { pages: [{ slug: 'home', doc: { content: [{ type: 'RoleHero', props: { title: 'Come home *to yourself.*', eyebrow: 'Salon · Spa · Healing' } }] } }] }
    expect(shearHomeHero(snap)).toEqual({ headline: 'Come home *to yourself.*', eyebrow: 'Salon · Spa · Healing' })
    expect(shearHomeHero({ pages: [] })).toEqual({ headline: null, eyebrow: null })
    expect(shearHomeHero(null)).toEqual({ headline: null, eyebrow: null })
  })
})
