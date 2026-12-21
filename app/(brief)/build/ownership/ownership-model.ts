// The Fifth Seat is an illustration. No billing state, balances or member records are read.
// Money inputs are whole dollars. The founder stake accepts quarter-point increments.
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
  founderPct: [0, 60],
  purchases: [0, 1_000_000],
  price: [1, 10_000],
  hosts: [0, 100_000_000],
  other: [0, 100_000_000],
  patronagePct: [0, 100],
} as const

export type NumericField = keyof typeof LIMITS
export type OwnershipInputs = Record<NumericField, number> & {
  approved: boolean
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
  founderPct: 60,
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

export const stepFor = (key: NumericField) => key === 'founderPct' ? 0.25 : 1

export function boundAmount(key: NumericField, value: number) {
  const [min, max] = LIMITS[key]
  if (!Number.isFinite(value)) return min
  const step = stepFor(key)
  return Math.trunc(Math.min(max, Math.max(min, value)) / step) * step
}

export function calculateOwnership(input: OwnershipInputs) {
  const read = (key: NumericField) => boundAmount(key, input[key])

  // All earned and purchased units transfer from the original founder. Membership never changes the co-op stake.
  const coopPct = 20
  const womenPct = read('founderPct')
  const sellerPct = 100 - coopPct - womenPct

  // Cash is a closing balance after expenses. Do not deduct costs from it a second time.
  const earnings = read('revenue') - read('costs') - read('tax')
  const freeCash = read('cash') - read('reserve')
  const capacityToPay = Math.max(0, Math.min(earnings, freeCash))
  const poolCents = input.approved ? capacityToPay * (100 - read('retainPct')) : 0
  const payout = (pct: number) => Math.floor((poolCents * pct) / 100)
  const womenCents = payout(womenPct)
  const sellerCents = payout(sellerPct)
  const coopCents = payout(coopPct)
  const paidCents = womenCents + sellerCents + coopCents

  // Only the co-op's own after-cost amount enters the per-member budget comparison.
  const netCents = Math.floor((coopCents * (100 - read('setAsidePct'))) / 100)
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
    seller: sellerCents / 100,
    coop: coopCents / 100,
    womenPct, sellerPct, coopPct,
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
