import { describe, expect, it } from 'vitest'
import {
  awaitingOrganizer,
  eventHasPassed,
  organizerAgreed,
  originalPageUrl,
  postedOnBehalf,
  publicWithoutConsent,
  readListingConsent,
  withListingConsent,
} from './listing-consent'

// LIVE-3252: the Flow Tide listing, as it sat before the organizer asked us to take it down.
const IMPORTED = {
  details: { imported: 'north-county-seed-2026-11-12', source_url: 'https://www.eventbrite.com/e/flow-tide-1', source_name: 'Eventbrite' },
  visibility: 'public',
  source: 'poster_scan',
  host_id: null,
  claimed_at: null,
  posted_by_profile_id: 'c1d40f58',
  removed_at: null,
}

describe('ask before listing', () => {
  it('reads an imported, unclaimed listing as posted on their behalf and not agreed to', () => {
    expect(postedOnBehalf(IMPORTED)).toBe(true)
    expect(organizerAgreed(IMPORTED)).toBe(false)
    expect(awaitingOrganizer(IMPORTED)).toBe(true)
    expect(publicWithoutConsent(IMPORTED)).toBe(true)
  })

  it('a yes, a claim or a host makes it theirs', () => {
    const yes = { ...IMPORTED, details: withListingConsent(IMPORTED.details, 'consented', '2026-12-08T00:00:00Z', 'link') }
    expect(organizerAgreed(yes)).toBe(true)
    expect(awaitingOrganizer(yes)).toBe(false)
    expect(organizerAgreed({ ...IMPORTED, claimed_at: '2026-12-08T00:00:00Z' })).toBe(true)
    expect(postedOnBehalf({ ...IMPORTED, host_id: 'p1' })).toBe(false)
  })

  it('keeps every other details key when it records an answer, and ignores a junk state', () => {
    const d = withListingConsent(IMPORTED.details, 'declined', '2026-12-08T00:00:00Z', 'link')
    expect(d.source_name).toBe('Eventbrite')
    expect(readListingConsent(d)).toEqual({ state: 'declined', at: '2026-12-08T00:00:00Z', via: 'link' })
    expect(readListingConsent({ listing: { state: 'maybe' } })).toBeNull()
    expect(readListingConsent(null)).toBeNull()
  })

  it('a removed listing is not waiting on anyone', () => {
    expect(awaitingOrganizer({ ...IMPORTED, removed_at: '2026-12-08T23:29:13Z' })).toBe(false)
  })

  it('finds the organizer page we found it on, and only a real http link', () => {
    expect(originalPageUrl(IMPORTED.details)).toBe('https://www.eventbrite.com/e/flow-tide-1')
    expect(originalPageUrl({ flowweb: { event_url: 'https://example.org/e' } })).toBe('https://example.org/e')
    expect(originalPageUrl({ source_url: 'javascript:alert(1)' })).toBeNull()
  })

  it('an event with no readable date counts as passed', () => {
    const now = Date.parse('2026-12-08T00:00:00Z')
    expect(eventHasPassed('2026-12-10T18:00:00Z', now)).toBe(false)
    expect(eventHasPassed('2026-11-15T09:00:00Z', now)).toBe(true)
    expect(eventHasPassed(null, now)).toBe(true)
  })
})
