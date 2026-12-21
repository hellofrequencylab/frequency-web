// The Fifth Seat is an illustration. No billing state, balances or member records are read.
// Inputs are whole dollars, counts or percentage points. Output money is in dollars.
export type Departure = 'none' | 'retains' | 'transfer' | 'redeem' | 'replace'
export type Scenario = 'base' | 'loss' | 'thin' | 'grow'

export const LIMITS = {
  revenue: [0, 100_000_000],
  costs: [0, 100_000_000],
  tax: [0, 100_000_000],
  cash: [0, 100_000_000],
  reserve: [0, 100_000_000],
  retainPct: [0, 100],
  sponsor: [0, 100_000_000],
  visitPrice: [1, 100_000_000],
  capacity: [0, 1_000_000],
  members: [1, 1_000_000],
  setAsidePct: [0, 100],
  dilutionPct: [0, 40],
  purchases: [0, 1_000_000],
  price: [1, 10_000],
  hosts: [0, 100_000_000],
  other: [0, 100_000_000],
  patronagePct: [0, 100],
} as const

export type NumericField = keyof typeof LIMITS
export type OwnershipInputs = Record<NumericField, number> & {
  approved: boolean
  departure: Departure
}

const policy = { retainPct: 50, approved: true }

// Only the platform assumptions change when a preset is selected.
export const PRESETS = {
  base: { revenue: 60_000, costs: 42_000, tax: 3_000, cash: 54_500, reserve: 42_000, ...policy },
  loss: { revenue: 12_000, costs: 18_000, tax: 0, cash: 12_000, reserve: 18_000, ...policy },
  thin: { revenue: 60_000, costs: 42_000, tax: 3_000, cash: 40_000, reserve: 42_000, ...policy },
  grow: { revenue: 300_000, costs: 210_000, tax: 18_000, cash: 285_000, reserve: 210_000, ...policy },
} satisfies Record<Scenario, Partial<OwnershipInputs>>

export const DEFAULTS: OwnershipInputs = {
  ...PRESETS.base,
  departure: 'none',
  dilutionPct: 0,
  setAsidePct: 20,
  sponsor: 0,
  visitPrice: 25,
  capacity: 20,
  members: 1_000,
  purchases: 40,
  price: 150,
  hosts: 2_800,
  other: 2_600,
  patronagePct: 50,
}

export function calculateOwnership(input: OwnershipInputs) {
  const read = (key: NumericField) => {
    const [min, max] = LIMITS[key]
    const value = input[key]
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.trunc(value))) : min
  }

  // A director leaving the board alone does not transfer her economic rights.
  // Apply departure before new issuance. Percent times percent gives basis points.
  const remaining = 100 - read('dilutionPct')
  const retired = input.departure === 'redeem'
  const sold = input.departure === 'transfer'
  const womenBps = (retired ? 50 : sold ? 40 : 60) * remaining
  const blockBps = (retired ? 25 : 20) * remaining
  const outsideBps = 10_000 - womenBps - 2 * blockBps

  // Cash is a closing balance after expenses. Do not deduct costs from it a second time.
  const earnings = read('revenue') - read('costs') - read('tax')
  const freeCash = read('cash') - read('reserve')
  const capacityToPay = Math.max(0, Math.min(earnings, freeCash))
  const poolCents = input.approved ? capacityToPay * (100 - read('retainPct')) : 0
  const payout = (bps: number) => Math.floor((poolCents * bps) / 10_000)
  const womenCents = payout(womenBps)
  const blockCents = payout(blockBps)
  const outsideCents = payout(outsideBps)
  const paidCents = womenCents + 2 * blockCents + outsideCents

  // Only the co-op's own after-cost amount enters the per-member comparison.
  const netCents = Math.floor((blockCents * (100 - read('setAsidePct'))) / 100)
  const budgetCents = netCents + read('sponsor') * 100
  const pairCost = 2 * read('visitPrice')
  const pairs = Math.min(read('capacity'), Math.floor(budgetCents / (pairCost * 100)))

  // Model a separate member program. Whole cents left after refunds stay in the co-op.
  const purchases = read('purchases')
  const price = read('price')
  const expenses = read('hosts') + read('other')
  const sales = purchases * price
  const surplus = sales - expenses
  const refundCents = purchases ? Math.floor((Math.max(0, surplus) * read('patronagePct')) / purchases) : 0
  const totalCents = refundCents * purchases

  return {
    earnings, freeCash, capacityToPay,
    held: (capacityToPay * 100 - paidCents) / 100,
    dividend: paidCents / 100,
    women: womenCents / 100,
    daniel: blockCents / 100,
    coop: blockCents / 100,
    outside: outsideCents / 100,
    womenPct: womenBps / 100,
    danielPct: blockBps / 100,
    coopPct: blockBps / 100,
    outsidePct: outsideBps / 100,
    netCoop: netCents / 100,
    budget: budgetCents / 100,
    pairCost, pairs,
    visits: 2 * pairs,
    unused: (budgetCents - pairs * pairCost * 100) / 100,
    perMember: Math.round(netCents / read('members')) / 100,
    sales, surplus,
    refund: refundCents / 100,
    totalRefund: totalCents / 100,
    balance: (surplus * 100 - totalCents) / 100,
    breakEven: Math.ceil(expenses / price),
  }
}

export type OwnershipResult = ReturnType<typeof calculateOwnership>
