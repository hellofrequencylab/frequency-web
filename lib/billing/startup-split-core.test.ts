import { describe, expect, it } from 'vitest'
import { STARTUP_SPLIT, countedCents, heldCents, splitMonth, type ChargeFacts } from './startup-split-core'

// LIVE-3870 (owner 2026-12-15): each month, what Frequency keeps is split 50/50 between Daniel and Emily
// until each has $5,000; the rest stays in the account.

const rule = { basis: 'after_fees' as const, scope: 'all_kept' as const, startsAtMs: Date.parse('2026-12-14T08:00:00Z') }
const at = Date.parse('2026-12-20T18:00:00Z')

function charge(over: Partial<ChargeFacts> = {}): ChargeFacts {
  return {
    id: 'ch_1',
    createdMs: at,
    amountCents: 10_000,
    refundedCents: 0,
    stripeFeeCents: 320,
    passedOnCents: 0,
    isSpaceSale: false,
    disputeNetCents: 0,
    label: null,
    ...over,
  }
}

describe('countedCents', () => {
  it('counts a plan payment after Stripe fees', () => {
    expect(countedCents(charge(), rule)).toBe(9_680)
  })
  it('counts the sticker price before fees when the basis says so', () => {
    expect(countedCents(charge(), { ...rule, basis: 'before_fees' })).toBe(10_000)
  })
  it('never counts a payment from before the start', () => {
    expect(countedCents(charge({ createdMs: Date.parse('2026-12-13T12:00:00Z') }), rule)).toBe(0)
  })
  it("counts only Frequency's part of a Space sale, never the host's", () => {
    // $100 ticket, $95 to the host, $5 fee kept, $3.20 Stripe fee: $1.80 counts.
    expect(countedCents(charge({ passedOnCents: 9_500, isSpaceSale: true }), rule)).toBe(180)
    expect(countedCents(charge({ passedOnCents: 9_500, isSpaceSale: true }), { ...rule, scope: 'plans_only' })).toBe(0)
  })
  it('takes refunds off, and a full refund counts nothing', () => {
    expect(countedCents(charge({ refundedCents: 5_000 }), rule)).toBe(4_680)
    expect(countedCents(charge({ refundedCents: 10_000 }), rule)).toBe(0)
  })
  it('takes a lost dispute off', () => {
    expect(countedCents(charge({ disputeNetCents: -11_500 }), rule)).toBe(0)
  })
})

describe('splitMonth', () => {
  const keys = ['daniel', 'emily']
  const cap = STARTUP_SPLIT.capPerPayeeCents

  it('splits equally and keeps the odd cent in the account', () => {
    const m = splitMonth('2026-12', [{ chargeId: 'a', createdMs: 1, label: null, countedCents: 9_681 }], keys, cap)
    expect(m.payments[0].shares).toEqual({ daniel: 4_840, emily: 4_840 })
    expect(m.payments[0].staysCents).toBe(1)
  })

  it('stops at $5,000 each; a payment that crosses the cap splits only up to it; the rest stays', () => {
    const m = splitMonth(
      '2027-01',
      [
        { chargeId: 'b', createdMs: 2, label: null, countedCents: 400_000 },
        { chargeId: 'a', createdMs: 1, label: null, countedCents: 500_000 },
        { chargeId: 'c', createdMs: 3, label: null, countedCents: 300_000 },
      ],
      keys,
      cap,
    )
    expect(m.payments.map((p) => p.chargeId)).toEqual(['a', 'b', 'c'])
    expect(m.payments[0].shares.emily).toBe(250_000)
    expect(m.payments[1].shares.emily).toBe(200_000)
    expect(m.payments[1].staysCents).toBe(0)
    expect(m.payments[2].shares).toEqual({ daniel: 50_000, emily: 50_000 })
    expect(m.payments[2].staysCents).toBe(200_000)
    expect(m.perPayeeCents).toBe(500_000)
    expect(m.staysCents).toBe(200_000)
    expect(m.countedCents).toBe(1_200_000)
  })

  it('gives nothing once the cap is reached', () => {
    const m = splitMonth(
      '2027-02',
      [
        { chargeId: 'a', createdMs: 1, label: null, countedCents: 1_000_000 },
        { chargeId: 'b', createdMs: 2, label: null, countedCents: 50_000 },
      ],
      keys,
      cap,
    )
    expect(m.payments[1].shares).toEqual({ daniel: 0, emily: 0 })
    expect(m.payments[1].staysCents).toBe(50_000)
  })

  it('lets a later payment take up room a refund freed', () => {
    const before = splitMonth('2027-03', [{ chargeId: 'a', createdMs: 1, label: null, countedCents: 1_000_000 }, { chargeId: 'b', createdMs: 2, label: null, countedCents: 200_000 }], keys, cap)
    expect(before.payments[1].shares.emily).toBe(0)
    const after = splitMonth('2027-03', [{ chargeId: 'a', createdMs: 1, label: null, countedCents: 0 }, { chargeId: 'b', createdMs: 2, label: null, countedCents: 200_000 }], keys, cap)
    expect(after.payments[0].shares.emily).toBe(0)
    expect(after.payments[1].shares.emily).toBe(100_000)
  })
})

describe('heldCents', () => {
  it('is transfers less reversals', () => {
    expect(heldCents([{ amount: 5_000, amount_reversed: 1_000 }, { amount: 200, amount_reversed: 0 }])).toBe(4_200)
  })
})
