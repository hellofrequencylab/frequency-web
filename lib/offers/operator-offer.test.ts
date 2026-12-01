import { describe, expect, it } from 'vitest'
import { formatRemaining, offerEndsAtMs, readOperatorOffer, welcomeSessionExpiresAt } from './operator-offer'

const HOUR = 3_600_000

describe('timed Beta offer', () => {
  it('runs 7 days (owner card 2026-12-01)', () => {
    expect(offerEndsAtMs(0, null)).toBe(7 * 24 * HOUR)
  })
  it('never runs past a cap when one is given', () => {
    expect(offerEndsAtMs(0, 10 * HOUR)).toBe(10 * HOUR)
  })
  it('reads live, expired and missing records', () => {
    const meta = { operator_offer: { startedAt: new Date(0).toISOString(), endsAt: new Date(HOUR).toISOString() } }
    expect(readOperatorOffer(meta, HOUR - 1).status).toBe('live')
    expect(readOperatorOffer(meta, HOUR).status).toBe('expired')
    expect(readOperatorOffer({}, 0).status).toBe('none')
    expect(readOperatorOffer({ operator_offer: { startedAt: 'x', endsAt: 'y' } }, 0).status).toBe('none')
  })
  it('formats the remaining time', () => {
    expect(formatRemaining(2 * 86_400_000 + 4 * HOUR + 12 * 60_000)).toBe('2d 04h 12m')
    expect(formatRemaining(3 * HOUR + 5 * 60_000 + 9000)).toBe('3h 05m 09s')
    expect(formatRemaining(-5)).toBe('0h 00m 00s')
  })
  it('ends a welcome checkout with the clock, inside Stripe limits', () => {
    const now = 1_000_000_000_000
    expect(welcomeSessionExpiresAt(now + 2 * HOUR, now)).toBe(Math.floor((now + 2 * HOUR) / 1000))
    expect(welcomeSessionExpiresAt(now + 5 * 60_000, now)).toBe(Math.floor((now + 31 * 60_000) / 1000))
    expect(welcomeSessionExpiresAt(now + 6 * 24 * HOUR, now)).toBe(Math.floor((now + 24 * HOUR) / 1000))
  })
})
