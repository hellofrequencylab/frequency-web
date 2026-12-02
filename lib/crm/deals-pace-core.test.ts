import { describe, expect, it } from 'vitest'
import { dealsPaceLine, foundingSince } from './deals-pace-core'

describe('dealsPaceLine', () => {
  it('reads as one plain line', () => {
    expect(dealsPaceLine({ booked: 3, held: 2, paid: 1, paidCents: 99_000 })).toBe(
      'This week: 3 calls booked · 2 held · 1 Founding Year paid · $990 of $20,000 by Dec 31',
    )
    expect(dealsPaceLine({ booked: 1, held: 0, paid: 0, paidCents: 0 })).toBe(
      'This week: 1 call booked · 0 held · 0 Founding Years paid · $0 of $20,000 by Dec 31',
    )
  })
})

describe('foundingSince', () => {
  it('counts only years paid from Dec 1 Pacific', () => {
    const rows = [
      { paid_at: '2026-10-06T18:58:22.861Z', paid_cents: 49_000 },
      { paid_at: '2026-12-01T09:00:00.000Z', paid_cents: 44_100 },
      { paid_at: '2026-12-10T20:00:00.000Z', paid_cents: 99_000 },
      { paid_cents: 10 },
    ]
    expect(foundingSince(rows)).toEqual({ paid: 2, paidCents: 143_100 })
  })
})
