import { afterEach, describe, expect, it } from 'vitest'
import { cardProcessingCents, guestCoversCardFeeCents } from './processing-fee'
import { guestCardFeeApplies, guestCoversCardFeePref } from './guest-card-fee'

// LIVE-2472 (ADR-1978 item 6): guest covers the card fee on shop, membership and donation sales.

describe('guestCoversCardFeeCents', () => {
  it('adds just enough that the seller keeps the price after card processing', () => {
    for (const price of [100, 300, 1999, 2000, 4400, 14900, 100000]) {
      const add = guestCoversCardFeeCents(price)
      const charged = price + add
      expect(charged - cardProcessingCents(charged)).toBeGreaterThanOrEqual(price)
      // And not a cent more than needed: one cent less would leave the seller short.
      expect(charged - 1 - cardProcessingCents(charged - 1)).toBeLessThan(price)
    }
  })

  it('is 91 cents on a $20 sale', () => {
    expect(guestCoversCardFeeCents(2000)).toBe(91)
  })

  it('adds nothing to a price that is not a positive amount', () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(guestCoversCardFeeCents(bad)).toBe(0)
  })
})

describe('the Space opt-in', () => {
  const before = process.env.CARD_FEE_PASS_THROUGH_FROM
  afterEach(() => {
    if (before === undefined) delete process.env.CARD_FEE_PASS_THROUGH_FROM
    else process.env.CARD_FEE_PASS_THROUGH_FROM = before
  })

  it('is off unless the stored value is exactly true', () => {
    expect(guestCoversCardFeePref({ guestCoversCardFee: true })).toBe(true)
    for (const off of [null, undefined, {}, { guestCoversCardFee: 'true' }, { guestCoversCardFee: 1 }, 'x']) {
      expect(guestCoversCardFeePref(off)).toBe(false)
    }
  })

  it('adds nothing before the card fee passes through to sellers, even when opted in', () => {
    delete process.env.CARD_FEE_PASS_THROUGH_FROM
    expect(guestCardFeeApplies({ guestCoversCardFee: true })).toBe(false)
    process.env.CARD_FEE_PASS_THROUGH_FROM = '2027-02-01T08:00:00Z'
    expect(guestCardFeeApplies({ guestCoversCardFee: true }, new Date('2027-01-31T00:00:00Z'))).toBe(false)
    expect(guestCardFeeApplies({ guestCoversCardFee: true }, new Date('2027-02-01T08:00:00Z'))).toBe(true)
    expect(guestCardFeeApplies({}, new Date('2027-03-01T00:00:00Z'))).toBe(false)
  })
})
