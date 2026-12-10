import { describe, expect, it } from 'vitest'
import * as kit from './celestial-table-pages'
import { ctFeastName, ctNextFeast, ctPageHtml, ctPageOf } from './celestial-table-public'
import type { MwEvent } from '@/lib/sites/menswork-data'

const ev = (title: string, startsAt: string, extra: Partial<MwEvent> = {}): MwEvent => ({ id: title, slug: title.toLowerCase().replace(/[^a-z]+/g, '-'), title, description: null, startsAt, endsAt: null, location: null, ...extra })
const NOW = new Date('2026-12-10T20:00:00Z')
const draw = (page: 'home' | 'feast', events: MwEvent[]) => ctPageHtml(kit, { page, slug: 'celestial-table', siteBase: '', origin: 'https://frequencylocal.com', contactHref: '/contact', events, now: NOW })

describe('The Celestial Table public pages', () => {
  it('serves its two pages only to the Space that may wear the theme', () => {
    expect(ctPageOf('celestial-table', 'celestial-table', 'home')).toBe('home')
    expect(ctPageOf('celestial-table', 'celestial-table', 'feast')).toBe('feast')
    expect(ctPageOf('celestial-table', 'celestial-table', 'about')).toBeNull()
    expect(ctPageOf('celestial-table', 'someone-else', 'home')).toBeNull()
    expect(ctPageOf('meld', 'celestial-table', 'home')).toBeNull()
  })

  it('reads a live event title as the export feast it names', () => {
    expect(ctFeastName('The Celestial Table: Winter Solstice (Yule)')).toBe('Winter Solstice')
    expect(ctNextFeast([ev('The Celestial Table: Imbolc', '2027-02-01T18:30:00.000Z')], NOW)).toMatchObject({ name: 'Imbolc', season: 'spring', date: 'Mon, Feb 1' })
  })

  it('leaves no field or door unresolved, and keeps the export words for the Winter Solstice', () => {
    for (const page of ['home', 'feast'] as const) {
      const { html, season } = draw(page, [ev('The Celestial Table: Winter Solstice (Yule)', '2026-12-19T18:30:00.000Z', { location: 'Encinitas' })])
      expect(season).toBe('winter')
      expect(html).not.toMatch(/§[A-Za-z]+§|href="ct:/)
      expect(html).toContain('Sat, Dec 19')
      expect(html).toContain('href="https://frequencylocal.com/events/the-celestial-table-winter-solstice-yule-"')
    }
    expect(draw('feast', [ev('The Celestial Table: Winter Solstice (Yule)', '2026-12-19T18:30:00.000Z')]).html).toContain(kit.CT_WINTER.storyLead)
  })

  it('publishes no date the calendar does not hold', () => {
    const { html } = draw('home', [])
    expect(html).toContain('Date to come')
    expect(html).not.toMatch(/data-part="date">Jan 30</)
    expect(html).toContain('href="https://frequencylocal.com/spaces/celestial-table/events"')
  })

  it('stands the questions down for a feast the export does not list', () => {
    const { html, season } = draw('feast', [ev('The Celestial Table: Scorpio Season Full Moon', '2027-11-13T18:30:00.000Z', { description: 'A deep, honest table.' })])
    expect(season).toBe('autumn')
    expect(html).not.toContain('data-role="statement"')
    expect(html).toContain('A deep, honest table.')
  })
})
