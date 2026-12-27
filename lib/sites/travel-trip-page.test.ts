import { describe, expect, it } from 'vitest'
import { TRAVEL_TRIP_PAGE, siteDrawsTripPages, travelTripFocus, tripPageHref } from './travel-trip-page'

const pages = [{ slug: 'home' }, { slug: 'trips' }, { slug: TRAVEL_TRIP_PAGE }]
const upcoming = [{ slug: 'coast-week' }, { slug: 'desert', isCancelled: true }]

describe('one page per trip (LIVE-4910)', () => {
  it('draws the trip page for an upcoming trip of a Travel site that has one', () => {
    expect(travelTripFocus({ theme: 'travel', pages, eventSlug: 'coast-week', upcoming })).toBe('coast-week')
  })
  it('keeps the plain event page for anything else', () => {
    expect(travelTripFocus({ theme: 'new-world', pages, eventSlug: 'coast-week', upcoming })).toBeNull()
    expect(travelTripFocus({ theme: 'travel', pages: [{ slug: 'home' }], eventSlug: 'coast-week', upcoming })).toBeNull()
    expect(travelTripFocus({ theme: 'travel', pages, eventSlug: 'desert', upcoming })).toBeNull()
    expect(travelTripFocus({ theme: 'travel', pages, eventSlug: 'someone-elses', upcoming })).toBeNull()
    expect(travelTripFocus({ theme: 'travel', pages, eventSlug: null, upcoming })).toBeNull()
  })
  it('links a trip to the site trip page only on the site host', () => {
    expect(siteDrawsTripPages({ siteBase: '', pages: ['trip'] })).toBe(true)
    expect(siteDrawsTripPages({ siteBase: 'https://trips.example', pages: ['trip'] })).toBe(true)
    expect(siteDrawsTripPages({ siteBase: '/sites/x', pages: ['trip'] })).toBe(false)
    expect(siteDrawsTripPages({ siteBase: '', pages: ['trips'] })).toBe(false)
    expect(tripPageHref('coast', { siteBase: '', pages: ['trip'] }, 'https://f.example/events/coast')).toBe('/events/coast')
    expect(tripPageHref('coast', null, 'https://f.example/events/coast')).toBe('https://f.example/events/coast')
  })
})
