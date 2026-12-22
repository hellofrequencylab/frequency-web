// The Fifth Seat is an illustration. It reads no billing state, balances or seat records.
// Money inputs are whole dollars and every share is a whole percentage point, so the four shares of a
// season are exact to the cent. The one odd cent that can appear, inside the People's Share, stays in
// the cooperative.
export type Scenario = 'base' | 'loss' | 'thin' | 'grow'
export type Stage = 'dayOne' | 'seatsFilled' | 'yearSeven'

// What a season splits once the reserve is filled, while the Commons holds 25% of the company.
export const SPLIT = { reinvest: 25, builders: 40, people: 25, care: 10 } as const

// How units move over time, by role. An illustration, not a promise: year seven is approximate.
// The Keeper Share is one unit beside these. It carries control and no money, so it is in no row.
export const STAGES = {
  dayOne: { janitor: 75, stewards: 0, commons: 25, about: false },
  seatsFilled: { janitor: 40, stewards: 35, commons: 25, about: false },
  yearSeven: { janitor: 20, stewards: 40, commons: 40, about: true },
} as const satisfies Record<Stage, { janitor: number; stewards: number; commons: number; about: boolean }>

type Range = readonly [number, number]
const MONEY: Range = [0, 100_000_000]

export const LIMITS = {
  revenue: MONEY,
  costs: MONEY,
  tax: MONEY,
  cash: MONEY,
  // The Commons is locked at 25%: it can never be sold and it can only grow. Year seven is about 40%.
  commonsPct: [25, 40],
  communityOwed: MONEY,
} as const satisfies Record<string, Range>

export type NumericField = keyof typeof LIMITS
export type SeasonInputs = Record<NumericField, number>

// Sample seasons. Picking one changes the season's own figures and nothing else.
export const PRESETS = {
  base: { revenue: 60_000, costs: 42_000, tax: 3_000, cash: 54_500 },
  loss: { revenue: 12_000, costs: 18_000, tax: 0, cash: 12_000 },
  thin: { revenue: 60_000, costs: 42_000, tax: 3_000, cash: 40_000 },
  grow: { revenue: 300_000, costs: 210_000, tax: 18_000, cash: 285_000 },
} satisfies Record<Scenario, Partial<SeasonInputs>>

export const DEFAULTS: SeasonInputs = { ...PRESETS.base, commonsPct: 25, communityOwed: 0 }

const whole = (value: number, [min, max]: Range) =>
  Number.isFinite(value) ? Math.trunc(Math.min(max, Math.max(min, value))) : min

export function boundAmount(key: NumericField, value: number) {
  return whole(value, LIMITS[key])
}

// What a season leaves after the reserve, split four ways, and then the People's Share in its own order.
export function splitSeason(leftToSplit: number, commonsPct: number, communityOwed: number) {
  const left = whole(leftToSplit, MONEY)
  const commons = whole(commonsPct, LIMITS.commonsPct)

  // ASSUMPTION, awaiting the owner: the model says the People's Share rises to match the Commons once
  // the Commons owns more than 25%, and does not say which share gives way. Here the rise comes out of
  // the Builders' share. Reinvest stays 25 and Care stays 10.
  const peoplePct = commons
  const buildersPct = SPLIT.builders - (commons - SPLIT.people)

  // Whole dollars times whole points is a whole number of cents, so nothing is rounded here.
  const peopleCents = left * peoplePct

  // ASSUMPTION, awaiting the owner: no rate for Community Shares may appear in this repository, so what
  // is owed to them this season is a plain dollar amount the reader types. It is paid first.
  const owedCents = whole(communityOwed, MONEY) * 100
  const communityCents = Math.min(owedCents, peopleCents)
  // Half of what is left goes back to seatholders as patronage. The rest, odd cent included, stays in
  // the cooperative.
  const patronageCents = Math.floor((peopleCents - communityCents) / 2)

  return {
    commonsPct: commons,
    reinvestPct: SPLIT.reinvest, buildersPct, peoplePct, carePct: SPLIT.care,
    reinvest: (left * SPLIT.reinvest) / 100,
    builders: (left * buildersPct) / 100,
    people: peopleCents / 100,
    care: (left * SPLIT.care) / 100,
    communityPaid: communityCents / 100,
    communityShort: (owedCents - communityCents) / 100,
    patronage: patronageCents / 100,
    kept: (peopleCents - communityCents - patronageCents) / 100,
  }
}

export function calculateSeason(input: SeasonInputs) {
  const read = (key: NumericField) => boundAmount(key, input[key])

  // A season is three months and the reserve is three months of costs: one season of costs.
  const costs = read('costs')
  const reserve = costs
  const earnings = read('revenue') - costs - read('tax')
  // Cash is a closing balance after costs. Do not deduct costs from it a second time.
  const freeCash = read('cash') - reserve
  // The reserve is filled first, so a season splits the smaller of what it earned and the cash above
  // the reserve. A loss season splits nothing.
  const split = Math.max(0, Math.min(earnings, freeCash))

  return {
    earnings, reserve, freeCash, split,
    toReserve: Math.max(0, earnings) - split,
    ...splitSeason(split, input.commonsPct, input.communityOwed),
  }
}

// A program the cooperative runs itself, apart from the company's season. Part of the program's own
// surplus goes back to the seatholders who took part, by what they bought: that is patronage. Whole
// cents left over stay in the cooperative, and a program that loses money returns nothing.
export function programPatronage(program: { purchases: number; price: number; costs: number; backPct: number }) {
  const purchases = whole(program.purchases, [0, 1_000_000])
  const surplus = purchases * whole(program.price, [1, 10_000]) - whole(program.costs, MONEY)
  const perPurchaseCents = purchases
    ? Math.floor((Math.max(0, surplus) * whole(program.backPct, [0, 100])) / purchases)
    : 0
  const totalCents = perPurchaseCents * purchases
  return {
    surplus,
    perPurchase: perPurchaseCents / 100,
    total: totalCents / 100,
    kept: (Math.max(0, surplus) * 100 - totalCents) / 100,
  }
}
