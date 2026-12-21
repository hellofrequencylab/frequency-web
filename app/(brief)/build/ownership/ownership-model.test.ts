import { describe, expect, it } from 'vitest'
import { calculateOwnership, DEFAULTS, PRESETS, type OwnershipInputs } from './ownership-model'

const model = (patch: Partial<OwnershipInputs> = {}) => calculateOwnership({ ...DEFAULTS, ...patch })

describe('The Fifth Seat', () => {
  it('keeps the platform, pairs and program budgets separate', () => {
    expect(model()).toMatchObject({
      earnings: 15_000, freeCash: 12_500, capacityToPay: 12_500, held: 6_250, dividend: 6_250,
      women: 3_750, seller: 1_250, coop: 1_250,
      netCoop: 1_000, pairCost: 50, pairs: 20, visits: 40, perMember: 1, unused: 0,
      sales: 6_000, surplus: 600, refund: 7.5, totalRefund: 300, balance: 300, breakEven: 36,
    })
    expect(model(PRESETS.grow)).toMatchObject({ earnings: 72_000, dividend: 36_000, coop: 7_200 })
  })

  it('blocks owner payments on a loss, a cash shortfall, full retention or withheld approval', () => {
    for (const scenario of [PRESETS.loss, PRESETS.thin, { retainPct: 100 }, { approved: false }]) {
      expect(model({ ...scenario, sponsor: 1_000 })).toMatchObject({
        dividend: 0, netCoop: 0, perMember: 0, budget: 1_000, pairs: 20, refund: 7.5,
      })
    }
    expect(model(PRESETS.thin)).toMatchObject({ earnings: 15_000, freeCash: -2_000, capacityToPay: 0 })
  })

  it('respects whole pairs and capacity, excluding sponsorship from the member comparison', () => {
    expect(model({ sponsor: 105, visitPrice: 30, capacity: 12 })).toMatchObject({
      pairs: 12, visits: 24, budget: 1_105, unused: 385, perMember: 1,
    })
    expect(model({ visitPrice: 30 })).toMatchObject({ pairs: 16, unused: 40 })
  })

  it('transfers earned and purchased ownership from the original founder only', () => {
    expect(model({ founderPct: 0 })).toMatchObject({
      womenPct: 0, sellerPct: 80, women: 0, seller: 5_000,
    })
    expect(model({ founderPct: 15 })).toMatchObject({
      womenPct: 15, sellerPct: 65, women: 937.5, seller: 4_062.5,
    })
    expect(model({ founderPct: 40 })).toMatchObject({
      womenPct: 40, sellerPct: 40, women: 2_500, seller: 2_500,
    })
    expect(model({ founderPct: 50.25 })).toMatchObject({
      womenPct: 50.25, sellerPct: 29.75, women: 3_140.62, seller: 1_859.37, held: 6_250.01,
    })
  })

  it('protects the co-op through every quarter-point transfer and membership change', () => {
    for (const members of [1, 1_000_000]) {
      for (let founderPct = 0; founderPct <= 60; founderPct += 0.25) {
        const result = model({ founderPct, members })
        expect(result).toMatchObject({
          womenPct: founderPct, sellerPct: 80 - founderPct, coopPct: 20, coop: 1_250,
        })
        expect(result.held + result.dividend).toBeCloseTo(result.capacityToPay, 2)
        expect(result.women + result.seller + result.coop).toBeCloseTo(result.dividend, 2)
      }
    }
  })

  it('keeps fractional cents and never allocates a program loss', () => {
    expect(model({
      revenue: 1, costs: 0, tax: 0, retainPct: 7,
      purchases: 3, price: 2, hosts: 2, other: 3,
    })).toMatchObject({
      coop: 0.18, netCoop: 0.14, dividend: 0.91, held: 0.09,
      refund: 0.16, totalRefund: 0.48, balance: 0.52,
    })
    expect(model({ purchases: 36 })).toMatchObject({ balance: 0, refund: 0 })
    expect(model({ purchases: 32 })).toMatchObject({ balance: -600, refund: 0 })
    expect(model({ purchases: 0 })).toMatchObject({ balance: -5_400, refund: 0 })
  })

  it('bounds invalid inputs, protects divisors and returns finite output', () => {
    const result = model({
      founderPct: 500, members: 0, price: 0, visitPrice: 0, capacity: -1, purchases: Number.NaN,
    })
    expect(result).toMatchObject({
      womenPct: 60, sellerPct: 20, coopPct: 20, pairCost: 2, pairs: 0, perMember: 1_000, refund: 0, breakEven: 5_400,
    })
    expect(Object.values(result).every(Number.isFinite)).toBe(true)
    expect(model({ founderPct: -1 })).toMatchObject({ womenPct: 0, sellerPct: 80 })
    expect(model({ founderPct: 40.49 })).toMatchObject({ womenPct: 40.25, sellerPct: 39.75 })
  })
})
