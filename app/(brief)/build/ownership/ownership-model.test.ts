import { describe, expect, it } from 'vitest'
import { calculateOwnership, DEFAULTS, PRESETS, type OwnershipInputs } from './ownership-model'

const model = (patch: Partial<OwnershipInputs> = {}) => calculateOwnership({ ...DEFAULTS, ...patch })

describe('The Fifth Seat', () => {
  it('keeps the platform, pairs and program budgets separate', () => {
    expect(model()).toMatchObject({
      earnings: 15_000, freeCash: 12_500, capacityToPay: 12_500, held: 6_250, dividend: 6_250,
      women: 3_750, daniel: 1_250, coop: 1_250, outside: 0,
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

  it('treats a departure before issuance and separates board turnover from economics', () => {
    expect(model({ departure: 'retains' })).toEqual(model())
    expect(model({ departure: 'replace' })).toEqual(model())
    expect(model({ departure: 'redeem' })).toMatchObject({ womenPct: 50, coopPct: 25 })
    expect(model({ dilutionPct: 15 })).toMatchObject({ womenPct: 51, coopPct: 17 })
    expect(model({ departure: 'transfer', dilutionPct: 15 })).toMatchObject({
      womenPct: 34, coopPct: 17, danielPct: 17, outsidePct: 32,
    })
    expect(model({ departure: 'redeem', dilutionPct: 15 })).toMatchObject({
      womenPct: 42.5, coopPct: 21.25, held: 6_250.01, dividend: 6_249.99,
    })
  })

  it('keeps fractional cents and never allocates a program loss', () => {
    expect(model({
      revenue: 1, costs: 0, tax: 0, dilutionPct: 7, retainPct: 7,
      purchases: 3, price: 2, hosts: 2, other: 3,
    })).toMatchObject({
      coop: 0.17, netCoop: 0.13, dividend: 0.91, held: 0.09,
      refund: 0.16, totalRefund: 0.48, balance: 0.52,
    })
    expect(model({ purchases: 36 })).toMatchObject({ balance: 0, refund: 0 })
    expect(model({ purchases: 32 })).toMatchObject({ balance: -600, refund: 0 })
    expect(model({ purchases: 0 })).toMatchObject({ balance: -5_400, refund: 0 })
  })

  it('bounds invalid inputs, protects divisors and returns finite output', () => {
    const result = model({
      dilutionPct: 500, members: 0, price: 0, visitPrice: 0, capacity: -1, purchases: Number.NaN,
    })
    expect(result).toMatchObject({
      womenPct: 36, pairCost: 2, pairs: 0, perMember: 600, refund: 0, breakEven: 5_400,
    })
    expect(Object.values(result).every(Number.isFinite)).toBe(true)
  })
})
