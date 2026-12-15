import { describe, expect, it } from 'vitest'
import { spotlightSiteHref } from './site-link-scope'

// LIVE-3881: a Spotlight's doors go to the Space's website once it has one.
const map = {
  origin: 'https://frequencylocal.com',
  slug: 'shearkarma',
  siteBase: 'https://shearkarma.frequencylocal.com',
  pages: ['home', 'salon', 'memberships'],
  contactHref: 'https://shearkarma.frequencylocal.com/contact',
  bookHref: null,
  email: 'hello@example.com',
}

describe('spotlightSiteHref', () => {
  it('sends the Space page and its pages to the website', () => {
    expect(spotlightSiteHref('https://frequencylocal.com/spaces/shearkarma', map)).toBe('https://shearkarma.frequencylocal.com')
    expect(spotlightSiteHref('https://frequencylocal.com/spaces/shearkarma/salon', map)).toBe('https://shearkarma.frequencylocal.com/salon')
    expect(spotlightSiteHref('/spaces/shearkarma/memberships', map)).toBe('https://shearkarma.frequencylocal.com/memberships')
  })

  it('sends Book to the site Contact page when the site takes no bookings', () => {
    expect(spotlightSiteHref('https://frequencylocal.com/spaces/shearkarma/book', map)).toBe('https://shearkarma.frequencylocal.com/contact')
  })

  it('leaves another Space, other sites, anchors and mail links alone', () => {
    expect(spotlightSiteHref('https://frequencylocal.com/spaces/someone-else', map)).toBeNull()
    expect(spotlightSiteHref('https://instagram.com/shearkarma', map)).toBeNull()
    expect(spotlightSiteHref('#top', map)).toBeNull()
    expect(spotlightSiteHref('mailto:hello@example.com', map)).toBeNull()
  })
})
