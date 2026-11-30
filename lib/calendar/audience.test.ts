import { describe, expect, it } from 'vitest'
import { asksForPublicCalendar, audienceHref, audienceLinks } from './audience'

describe('calendar audience', () => {
  // Owner 2026-11-30: "Make sure console links stay in the console." Both views live on each page.
  it('keeps both views on the page they are asked from', () => {
    expect(audienceHref('ocean-house', 'team')).toBe('/spaces/ocean-house/settings/calendar')
    expect(audienceHref('ocean-house', 'public')).toBe('/spaces/ocean-house/settings/calendar?as=public')
    expect(audienceHref('ocean-house', 'team', 'tab')).toBe('/spaces/ocean-house/calendar')
    expect(audienceHref('ocean-house', 'public', 'tab')).toBe('/spaces/ocean-house/calendar?as=public')
    expect(audienceLinks('ocean-house').map((l) => l.label)).toEqual(['Team view', 'Public view'])
  })

  it('reads the public ask from ?as=public and from the old ?view=guest', () => {
    expect(asksForPublicCalendar({ as: 'public' })).toBe(true)
    expect(asksForPublicCalendar({ as: ['public'] })).toBe(true)
    expect(asksForPublicCalendar({ view: 'guest' })).toBe(true)
    expect(asksForPublicCalendar({})).toBe(false)
    expect(asksForPublicCalendar({ as: 'team', view: 'list' })).toBe(false)
  })
})
