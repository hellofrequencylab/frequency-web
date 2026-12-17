import { describe, expect, it } from 'vitest'
import { claimEventVerdict, claimTokenFromLink } from './claim-event-check'

const live = { startsAt: '2027-01-15T18:00:00+00:00', timeZone: 'America/Los_Angeles', removedAt: null, claimedAt: null, hostId: null }
const now = new Date('2026-12-20T16:00:00Z')

describe('the event re-check (EMAIL-126)', () => {
  it('reads the token only from a claim page link', () => {
    expect(claimTokenFromLink('https://frequencylocal.com/events/claim/JNYjGgX5SjS809J-dO31w6NeIZuGOa7M')).toBe('JNYjGgX5SjS809J-dO31w6NeIZuGOa7M')
    expect(claimTokenFromLink('https://frequencylocal.com/events/claim/GL1KYZPKwC3L?utm_source=outreach')).toBe('GL1KYZPKwC3L')
    expect(claimTokenFromLink('https://frequencylocal.com/for/studios')).toBeNull()
    expect(claimTokenFromLink(undefined)).toBeNull()
  })

  it('lets a note about a live, unclaimed, upcoming event go', () => {
    expect(claimEventVerdict(live, now)).toBe('ok')
  })

  it('stops when the organizer took it down or it was deleted', () => {
    expect(claimEventVerdict({ ...live, removedAt: '2026-12-19T00:00:00Z' }, now)).toBe('removed')
    expect(claimEventVerdict(null, now)).toBe('removed')
  })

  it('stops when they already published it', () => {
    expect(claimEventVerdict({ ...live, claimedAt: '2026-12-19T00:00:00Z' }, now)).toBe('claimed')
    expect(claimEventVerdict({ ...live, hostId: 'p1' }, now)).toBe('claimed')
  })

  it('holds when the date has gone by, reading the stored time as the event wall clock', () => {
    // 6 PM Pacific on Dec 20 is still ahead at 8 AM Pacific that morning, though its stored UTC parts read 18:00Z.
    expect(claimEventVerdict({ ...live, startsAt: '2026-12-20T18:00:00+00:00' }, now)).toBe('ok')
    expect(claimEventVerdict({ ...live, startsAt: '2026-12-18T06:00:00+00:00' }, now)).toBe('passed')
    expect(claimEventVerdict({ ...live, startsAt: null }, now)).toBe('passed')
  })
})
