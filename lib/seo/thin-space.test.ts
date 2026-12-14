import { describe, expect, it } from 'vitest'
import { isThinSpace } from './thin-space'

describe('isThinSpace (SCAN-1617)', () => {
  it('an empty Space with no events, no page and no words is thin', () => {
    expect(isThinSpace({ preferences: {}, about: null, tagline: null, upcomingEvents: 0 })).toBe(true)
  })
  it('a short tagline alone is still thin', () => {
    expect(isThinSpace({ preferences: null, tagline: 'Embody Joy & Be Free!', upcomingEvents: 0 })).toBe(true)
  })
  it('an upcoming event is enough to index', () => {
    expect(isThinSpace({ preferences: {}, upcomingEvents: 1 })).toBe(false)
  })
  it('an arranged page is enough to index', () => {
    expect(isThinSpace({ preferences: { profileLayout: { rows: [] } }, upcomingEvents: 0 })).toBe(false)
  })
  it('a dozen words of About is enough to index', () => {
    const about = 'We run weekly breathwork in Vista for people who want a calmer week ahead.'
    expect(isThinSpace({ preferences: {}, about, upcomingEvents: 0 })).toBe(false)
    expect(isThinSpace({ preferences: { profileData: { about } }, upcomingEvents: 0 })).toBe(false)
  })
  it('an unread event count never makes a Space thin', () => {
    expect(isThinSpace({ preferences: {}, upcomingEvents: null })).toBe(false)
  })
})
