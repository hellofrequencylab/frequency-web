import { describe, expect, it } from 'vitest'
import * as kit from './celestial-table-pages'
import { celestialPageHtml, celestialPageOf, neutralKit } from './celestial-public'

const now = new Date('2027-01-05T12:00:00Z')
const events = [{ id: 'e1', slug: 'imbolc', title: 'Imbolc', startsAt: '2027-02-02T02:00:00Z', location: 'Your town', description: '' }] as never

describe('the public Celestial design pages (LIVE-4348)', () => {
  it('serves the design home and next-feast pages only on the public Celestial theme', () => {
    expect(celestialPageOf('celestial', 'home')).toBe('home')
    expect(celestialPageOf('celestial', 'feast')).toBe('feast')
    expect(celestialPageOf('celestial', 'gatherings')).toBeNull()
    expect(celestialPageOf('celestial-table', 'home')).toBeNull()
  })

  it('finds every client word it swaps (a re-port that moves one fails here)', () => {
    expect(() => neutralKit(kit, 'The Long Table')).not.toThrow()
  })

  for (const page of ['home', 'feast'] as const) {
    it(`carries no client name, town, badge or program on the ${page} page`, () => {
      const { html } = celestialPageHtml(kit, { page, slug: 'longtable', siteBase: '', origin: 'https://frequencylocal.com', contactHref: '/contact', events, now, brand: 'The Long Table' })
      for (const word of ['Celestial Table', 'Encinitas', 'Frequency Program', 'celestialtable.com', 'celestial-table-badge', 'circles/starter/celestial-table', 'data-house-theme="celestial-table"']) expect(html).not.toContain(word)
      expect(html).toContain('The Long Table')
    })
  }
})
