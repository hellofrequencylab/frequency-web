import { describe, expect, it } from 'vitest'
import { shearSpotlightHtml } from '@/components/spotlight/shear-kit-layouts'
import { shearSpacePage } from '@/lib/spotlight/shear-space-page'
import { isShearKitLayout, spotlightLayoutsFor } from '@/lib/spotlight/layouts'

// THE SHEAR SPOTLIGHT (LIVE-3854): the design system's six looks in their paired door styles, the real gatherings only, and the
// doors opening the studio's own pages.
const prefs = { siteStyle: { theme: 'shear' } }
const space = { slug: 'shearkarma', name: 'Shear Karma', preferences: prefs } as unknown as Parameters<typeof shearSpacePage>[0]
const EVENTS = [{ title: 'New moon sound bath', href: 'https://frequencylocal.com/events/new-moon', startsAt: '2027-01-18T19:00:00Z', place: 'The studio' }]

describe('Shear Spotlight', () => {
  it('opens the studio’s doors, on the website when it has one', () => {
    const c = shearSpacePage(space, null, 'https://frequencylocal.com', 'https://shearkarma.com', EVENTS)
    expect(c).not.toBeNull()
    expect(c!.doors.book).toBe('https://frequencylocal.com/spaces/shearkarma/book')
    expect(c!.doors.salon).toBe('https://shearkarma.com/salon')
    expect(c!.doors.gatherings).toBe('https://frequencylocal.com/spaces/shearkarma/events')
    expect(shearSpacePage({ ...space, slug: 'someone-else' }, null, 'https://frequencylocal.com', 'https://x.com')).toBeNull()
  })

  it('draws each look in the door style the design pairs it with', () => {
    const c = shearSpacePage(space, 'A non-toxic salon.', 'https://frequencylocal.com', 'https://frequencylocal.com/spaces/shearkarma', EVENTS)!
    const html = (l: Parameters<typeof shearSpotlightHtml>[0]) => shearSpotlightHtml(l, c)
    expect(html('stack')).toContain('shk-door--button is-first')
    expect(html('card-wall')).toContain('shk-door--card')
    expect(html('calendar-first')).toContain('shk-door--text')
    expect(html('profile')).toContain('shk-sp__avatar')
    expect(html('story')).toContain('shk-sp__story')
    expect(html('shop-front')).toContain('shk-sp__shop')
    expect(html('stack')).toContain('New moon sound bath')
    expect(html('calendar-first')).toContain('Jan')
  })

  it('leaves out the ticket and says what is coming when nothing is on the calendar', () => {
    const c = shearSpacePage(space, null, 'https://frequencylocal.com', 'https://frequencylocal.com/spaces/shearkarma', [])!
    expect(shearSpotlightHtml('stack', c)).not.toContain('shk-sp__feature')
    expect(shearSpotlightHtml('calendar-first', c)).toContain('New dates are on the way')
  })

  it('keeps its looks private: offered to the theme, never to a member Spotlight', () => {
    expect(spotlightLayoutsFor('shear').every((l) => isShearKitLayout(l.id))).toBe(true)
    expect(spotlightLayoutsFor('shear')).toHaveLength(6)
  })
})
