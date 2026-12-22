import { describe, expect, it } from 'vitest'
import { boundAmount, calculateSeason, DEFAULTS, LIMITS, PRESETS, programPatronage, SPLIT, splitSeason, STAGES, type SeasonInputs } from './ownership-model'

const model = (patch: Partial<SeasonInputs> = {}) => calculateSeason({ ...DEFAULTS, ...patch })
const cents = (value: number) => Math.round(value * 100)

describe('The Fifth Seat', () => {
  it('defaults to the chosen model: the Commons at 25% and a 25 / 40 / 25 / 10 split', () => {
    expect(DEFAULTS).toEqual({ revenue: 60_000, costs: 42_000, tax: 3_000, cash: 54_500, commonsPct: 25, communityOwed: 0 })
    expect(SPLIT).toEqual({ reinvest: 25, builders: 40, people: 25, care: 10 })
    expect(model()).toEqual({
      earnings: 15_000, reserve: 42_000, freeCash: 12_500, toReserve: 2_500, split: 12_500,
      commonsPct: 25, reinvestPct: 25, buildersPct: 40, peoplePct: 25, carePct: 10,
      reinvest: 3_125, builders: 5_000, people: 3_125, care: 1_250,
      communityPaid: 0, communityShort: 0, patronage: 1_562.5, kept: 1_562.5,
    })
    expect(model(PRESETS.grow)).toMatchObject({
      earnings: 72_000, toReserve: 0, split: 72_000, reinvest: 18_000, builders: 28_800, people: 18_000, care: 7_200,
    })
  })

  it('fills the reserve first: three months of costs, one season of them', () => {
    for (const preset of Object.values(PRESETS)) expect(model(preset).reserve).toBe(preset.costs)
    expect(model()).toMatchObject({ earnings: 15_000, freeCash: 12_500, toReserve: 2_500, split: 12_500 })
    expect(model({ cash: 57_000 })).toMatchObject({ toReserve: 0, split: 15_000 })
    expect(model({ cash: 90_000 })).toMatchObject({ toReserve: 0, split: 15_000 })
  })

  it('pays nothing in a loss season, or while the reserve takes all the cash', () => {
    const nothing = {
      split: 0, reinvest: 0, builders: 0, people: 0, care: 0, communityPaid: 0, patronage: 0, kept: 0,
    }
    expect(model(PRESETS.loss)).toMatchObject({ earnings: -6_000, toReserve: 0, ...nothing })
    expect(model(PRESETS.thin)).toMatchObject({ earnings: 15_000, freeCash: -2_000, toReserve: 15_000, ...nothing })
    expect(model({ ...PRESETS.loss, communityOwed: 500 })).toMatchObject({ ...nothing, communityShort: 500 })
  })

  it('lifts the People’s Share with the Commons and takes the rise from the Builders', () => {
    expect(model({ commonsPct: 40 })).toMatchObject({
      commonsPct: 40, reinvestPct: 25, buildersPct: 25, peoplePct: 40, carePct: 10,
      reinvest: 3_125, builders: 3_125, people: 5_000, care: 1_250, patronage: 2_500, kept: 2_500,
    })
    expect(model({ commonsPct: 30 })).toMatchObject({ buildersPct: 35, peoplePct: 30, builders: 4_375, people: 3_750 })
    for (const season of [DEFAULTS, { ...DEFAULTS, ...PRESETS.grow }, { ...DEFAULTS, revenue: 1, costs: 0, tax: 0 }]) {
      for (let commonsPct = 25; commonsPct <= 40; commonsPct++) {
        const r = calculateSeason({ ...season, commonsPct })
        expect(r.peoplePct).toBe(commonsPct)
        expect(r.reinvestPct + r.buildersPct + r.peoplePct + r.carePct).toBe(100)
        expect(cents(r.reinvest) + cents(r.builders) + cents(r.people) + cents(r.care)).toBe(cents(r.split))
        expect(cents(r.communityPaid) + cents(r.patronage) + cents(r.kept)).toBe(cents(r.people))
      }
    }
  })

  it('never lets the Commons be set below 25, or above 40', () => {
    expect(LIMITS.commonsPct).toEqual([25, 40])
    for (const low of [24, 20, 0, -5, Number.NaN, Number.NEGATIVE_INFINITY]) {
      expect(boundAmount('commonsPct', low)).toBe(25)
      expect(model({ commonsPct: low })).toMatchObject({ commonsPct: 25, peoplePct: 25, buildersPct: 40, people: 3_125 })
      expect(splitSeason(100_000, low, 0)).toMatchObject({ commonsPct: 25, people: 25_000, builders: 40_000 })
    }
    for (const high of [41, 60, 500]) {
      expect(model({ commonsPct: high })).toMatchObject({ commonsPct: 40, peoplePct: 40, buildersPct: 25 })
    }
    // A value that is not a number at all falls back to the floor, never to the ceiling.
    expect(boundAmount('commonsPct', Number.POSITIVE_INFINITY)).toBe(25)
    expect(boundAmount('commonsPct', 32.9)).toBe(32)
  })

  it('pays Community Shares first, then half of the rest back as patronage', () => {
    expect(model({ communityOwed: 1_000 })).toMatchObject({
      people: 3_125, communityPaid: 1_000, communityShort: 0, patronage: 1_062.5, kept: 1_062.5,
    })
    expect(model({ communityOwed: 3_125 })).toMatchObject({ communityPaid: 3_125, communityShort: 0, patronage: 0, kept: 0 })
    expect(model({ communityOwed: 5_000 })).toMatchObject({ communityPaid: 3_125, communityShort: 1_875, patronage: 0, kept: 0 })
    // What is owed comes out of the People's Share only. The other three shares never move.
    expect(model({ communityOwed: 5_000 })).toMatchObject({ reinvest: 3_125, builders: 5_000, care: 1_250 })
    expect(splitSeason(100_000, 25, 0)).toMatchObject({ people: 25_000, communityPaid: 0, patronage: 12_500, kept: 12_500 })
  })

  it('keeps the odd cent in the cooperative', () => {
    expect(model({ revenue: 1, costs: 0, tax: 0 })).toMatchObject({
      split: 1, reinvest: 0.25, builders: 0.4, people: 0.25, care: 0.1, patronage: 0.12, kept: 0.13,
    })
  })

  it('pins the units table by role, with the Commons never below its floor', () => {
    expect(STAGES).toEqual({
      dayOne: { janitor: 75, stewards: 0, commons: 25, about: false },
      seatsFilled: { janitor: 40, stewards: 35, commons: 25, about: false },
      yearSeven: { janitor: 20, stewards: 40, commons: 40, about: true },
    })
    for (const stage of Object.values(STAGES)) {
      expect(stage.janitor + stage.stewards + stage.commons).toBe(100)
      expect(boundAmount('commonsPct', stage.commons)).toBe(stage.commons)
    }
    expect(DEFAULTS.commonsPct).toBe(STAGES.dayOne.commons)
    expect(SPLIT.people).toBe(LIMITS.commonsPct[0])
  })

  it('bounds invalid inputs and returns finite output', () => {
    const result = model({ revenue: Number.NaN, costs: -1, tax: Number.POSITIVE_INFINITY, cash: 1e12, commonsPct: 500, communityOwed: -40 })
    expect(result).toMatchObject({ earnings: 0, reserve: 0, split: 0, commonsPct: 40, communityPaid: 0, communityShort: 0 })
    expect(Object.values(result).every(Number.isFinite)).toBe(true)
    expect(boundAmount('revenue', 1_234.99)).toBe(1_234)
    expect(boundAmount('cash', -1)).toBe(0)
  })

  it('returns part of a program’s own surplus to the people who took part, and never a loss', () => {
    expect(programPatronage({ purchases: 40, price: 150, costs: 5_400, backPct: 50 })).toEqual({
      surplus: 600, perPurchase: 7.5, total: 300, kept: 300,
    })
    expect(programPatronage({ purchases: 3, price: 2, costs: 5, backPct: 50 })).toEqual({
      surplus: 1, perPurchase: 0.16, total: 0.48, kept: 0.52,
    })
    expect(programPatronage({ purchases: 36, price: 150, costs: 5_400, backPct: 50 })).toMatchObject({ surplus: 0, perPurchase: 0, kept: 0 })
    expect(programPatronage({ purchases: 32, price: 150, costs: 5_400, backPct: 50 })).toMatchObject({ surplus: -600, perPurchase: 0, total: 0, kept: 0 })
    expect(programPatronage({ purchases: 0, price: 150, costs: 5_400, backPct: 50 })).toMatchObject({ surplus: -5_400, perPurchase: 0 })
    const guarded = programPatronage({ purchases: Number.NaN, price: 0, costs: -1, backPct: 500 })
    expect(guarded).toEqual({ surplus: 0, perPurchase: 0, total: 0, kept: 0 })
    expect(Object.values(guarded).every(Number.isFinite)).toBe(true)
  })
})
