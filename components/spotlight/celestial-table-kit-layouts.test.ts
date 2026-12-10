import { describe, expect, it } from 'vitest'
import { celestialTableSpotlightHtml } from './celestial-table-kit-layouts'
import type { MwEvent } from '@/lib/sites/menswork-data'

const ev = (title: string, startsAt: string): MwEvent => ({ id: title, slug: title.toLowerCase().replace(/[^a-z]+/g, '-'), title, description: null, startsAt, endsAt: null, location: 'Encinitas' })
const doors = { home: '/', seat: '/seat', feasts: '/#wheel', evening: '/#how', questions: '/#questions', join: '/join', host: '/host', notes: '/notes' }
const NOW = new Date('2026-12-10T20:00:00Z')

describe('The Celestial Table Spotlight', () => {
  it('fills every look from the live calendar and resolves every door', () => {
    const c = { doors, origin: 'https://frequencylocal.com', events: [ev('The Celestial Table: Winter Solstice (Yule)', '2026-12-19T18:30:00Z'), ev('The Celestial Table: Imbolc', '2027-02-01T18:30:00Z')] }
    for (const look of ['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile'] as const) {
      const { html, season } = celestialTableSpotlightHtml(look, c, NOW)
      expect(season).toBe('winter')
      expect(html, look).not.toMatch(/§[A-Za-z]+§|href="ct:|<!--ct:/)
    }
    expect(celestialTableSpotlightHtml('story', c, NOW).html).toContain('Next at the table · 9 days')
    const cal = celestialTableSpotlightHtml('calendar-first', c, NOW).html
    expect(cal).toContain('<b>Winter Solstice</b>')
    expect(cal).toContain('<b>Imbolc</b>')
    expect(cal).not.toMatch(/seats taken|Full Moon in Leo/)
  })

  it('publishes no sample feast when the calendar is empty', () => {
    const { html } = celestialTableSpotlightHtml('calendar-first', { doors, origin: '', events: [] }, NOW)
    expect(html).toContain('The next feasts are being set')
    expect(html).not.toMatch(/data-part="date">Dec/)
  })
})
