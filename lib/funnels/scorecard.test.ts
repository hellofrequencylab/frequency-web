import { describe, it, expect } from 'vitest'
import { buildFunnelScorecard, scorecardBucket, scorecardSince, type ScorecardInput } from '@/lib/funnels/scorecard'

const NOW = new Date('2026-12-08T20:00:00Z')
const ago = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString()

const EMPTY: ScorecardInput = {
  leads: [], joined: [], memberRsvps: [], guestRsvps: [], thisWeekSent: [],
  walkthroughsPicked: [], walkthroughsConfirmed: [], eventsClaimed: [],
}

describe('funnel scorecard (LIVE-3238)', () => {
  it('sorts a moment into the last 7 days, the 7 before, or neither', () => {
    expect(scorecardBucket(ago(1), NOW)).toBe('now')
    expect(scorecardBucket(ago(6.9), NOW)).toBe('now')
    expect(scorecardBucket(ago(7), NOW)).toBe('before')
    expect(scorecardBucket(ago(13.9), NOW)).toBe('before')
    expect(scorecardBucket(ago(14), NOW)).toBeNull()
    expect(scorecardBucket(ago(-1), NOW)).toBeNull()
    expect(scorecardBucket('not a date', NOW)).toBeNull()
    expect(scorecardSince(NOW)).toBe(ago(14))
  })

  it('counts every step in both columns, in funnel order', () => {
    const card = buildFunnelScorecard(
      { ...EMPTY, joined: [ago(1), ago(2), ago(9)], guestRsvps: [ago(8)], eventsClaimed: [ago(30)] },
      NOW,
    )
    expect(card.steps.map((s) => s.key)).toEqual([
      'started', 'joined', 'member_rsvps', 'guest_rsvps', 'this_week_sent',
      'walkthroughs_picked', 'walkthroughs_confirmed', 'events_claimed',
    ])
    expect(card.steps.find((s) => s.key === 'joined')).toMatchObject({ now: 2, before: 1 })
    expect(card.steps.find((s) => s.key === 'guest_rsvps')).toMatchObject({ now: 0, before: 1 })
    expect(card.steps.find((s) => s.key === 'events_claimed')).toMatchObject({ now: 0, before: 0 })
  })

  it('groups new people by channel, busiest first, and names a missing channel plainly', () => {
    const card = buildFunnelScorecard(
      {
        ...EMPTY,
        leads: [
          { at: ago(1), channel: 'ai_answer' }, { at: ago(2), channel: 'ai_answer' },
          { at: ago(3), channel: 'qr_scan' }, { at: ago(10), channel: 'paid_search' },
          { at: ago(4), channel: null }, { at: ago(5), channel: 'made_up' },
        ],
      },
      NOW,
    )
    expect(card.steps[0]).toMatchObject({ key: 'started', now: 5, before: 1 })
    expect(card.channels.map((c) => [c.label, c.now, c.before])).toEqual([
      ['AI answer', 2, 0],
      ['Not recorded', 2, 0],
      ['QR scan', 1, 0],
      ['Paid search', 0, 1],
    ])
  })
})
