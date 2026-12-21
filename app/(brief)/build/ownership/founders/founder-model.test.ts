import { describe, expect, it } from 'vitest'
import { EQUITY_VALUE, PURCHASE, founderExample } from './founder-model'

describe('Founder Buy-In Program', () => {
  it('separates purchasing existing units from earning through service', () => {
    expect(founderExample(5, 1_200_000, 'monthly')).toEqual({
      pricePerPoint: 12_000, payment: 5_000, total: 60_000, ownership: 15, earned: 10, distribution: 15_000,
      group: { women: 60, seller: 20, coop: 20, available: 0, proceeds: 240_000 },
    })
    expect(founderExample(0, 1_200_000, 'monthly')).toMatchObject({
      payment: 0, total: 0, ownership: 10, distribution: 10_000,
      group: { women: 40, seller: 40, coop: 20, available: 20, proceeds: 0 },
    })
  })

  it('transfers only the purchased points and preserves the whole co-op block', () => {
    expect(founderExample(0.25, 1_200_000, 'full')).toMatchObject({
      payment: 3_000, total: 3_000, ownership: 10.25,
      group: { women: 41, seller: 39, coop: 20, available: 19 },
    })
    expect(founderExample(2.5, 1_200_000, 'monthly').group.women).toBe(50)
    expect(founderExample(2.75, 1_200_000, 'monthly').group.women).toBe(51)
  })

  it('keeps both schedules equivalent and the ownership ledger balanced across every slider position', () => {
    for (let buy = PURCHASE.min; buy <= PURCHASE.max; buy += PURCHASE.step) {
      for (let value = EQUITY_VALUE.min; value <= EQUITY_VALUE.max; value += EQUITY_VALUE.step) {
        const monthly = founderExample(buy, value, 'monthly')
        const full = founderExample(buy, value, 'full')
        expect(full.payment).toBe(monthly.payment * 12)
        expect(full.total).toBe(buy * value / 100)
        expect(Number.isInteger(monthly.payment)).toBe(true)
        const { women, seller, coop, available, proceeds } = full.group
        expect(women + seller + coop).toBe(100)
        expect(coop).toBe(20)
        expect(seller).toBe(20 + available)
        expect(proceeds).toBe(4 * full.total)
      }
    }
  })
})
