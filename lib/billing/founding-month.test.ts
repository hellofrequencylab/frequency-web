import { describe, expect, it } from 'vitest'
import {
  FOUNDING_MONTH,
  foundingMonthApplies,
  foundingMonthFirstChargeUnix,
  foundingMonthNote,
  founderSeatInstant,
  isFoundingMonthMetadata,
} from './founding-month'

// The monthly Founding Business (owner card 2026-12-02, LIVE-2952): free through January 31, then $49 a
// month locked, the same 150 seats, and a seat that goes back if the first $49 is never paid.

describe('the monthly Founding Business', () => {
  const before = new Date('2026-12-10T00:00:00.000Z')
  const after = new Date('2027-02-01T08:00:00.000Z')
  it('sells monthly Business only, while the Founding offer is open, to a Space with no locked price', () => {
    expect(foundingMonthApplies({ plan: 'business', interval: 'month', baseLocked: false, now: before })).toBe(true)
    expect(foundingMonthApplies({ plan: 'business', interval: 'year', baseLocked: false, now: before })).toBe(false)
    expect(foundingMonthApplies({ plan: 'collective', interval: 'month', baseLocked: false, now: before })).toBe(false)
    expect(foundingMonthApplies({ plan: 'business', interval: 'month', baseLocked: true, now: before })).toBe(false)
    expect(foundingMonthApplies({ plan: 'business', interval: 'month', baseLocked: false, now: after })).toBe(false)
  })
  it('holds the first charge until the paid year starts, at $49', () => {
    expect(foundingMonthFirstChargeUnix()).toBe(Date.parse('2027-02-01T08:00:00.000Z') / 1000)
    expect(FOUNDING_MONTH.monthlyRateCents).toBe(4900)
    expect(foundingMonthNote()).toContain('free through January 31, then $49 a month')
    // The setup call rides the Founding Year (owner card 2026-12-11, "Founding Year, two stages").
    expect(foundingMonthNote()).toContain('get the setup call')
    expect(isFoundingMonthMetadata({ founding_year: 'monthly' })).toBe(true)
    expect(isFoundingMonthMetadata({ founding_year: 'prepay' })).toBe(false)
  })
  it('counts a live claim and a paid Founder as seats, and gives an unpaid released claim back', () => {
    const claimed = '2026-12-05T00:00:00.000Z'
    expect(founderSeatInstant({ founding_month: { claimed_at: claimed } })).toBe(claimed)
    expect(founderSeatInstant({ founding_month: { claimed_at: claimed, released_at: '2027-01-10T00:00:00.000Z' } })).toBeNull()
    // Paid: the seat is kept for good, in the order it was claimed.
    expect(
      founderSeatInstant({
        founding_month: { claimed_at: claimed, released_at: '2027-03-01T00:00:00.000Z' },
        founding_year: { paid_at: '2027-02-01T08:00:00.000Z' },
      }),
    ).toBe(claimed)
    expect(founderSeatInstant({ founding_year: { paid_at: '2026-12-01T00:00:00.000Z' } })).toBe('2026-12-01T00:00:00.000Z')
    expect(founderSeatInstant({})).toBeNull()
    expect(founderSeatInstant(null)).toBeNull()
  })
})
