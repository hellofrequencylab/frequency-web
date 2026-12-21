// A founder buys existing units from the original founder. Amounts are dollars and percentages of the whole company.
// These step sizes give whole-dollar installments even for the smallest purchase.
export const PURCHASE = { min: 0, max: 5, step: 0.25, initial: 5 }
export const EQUITY_VALUE = { min: 600_000, max: 3_000_000, step: 120_000, initial: 1_200_000 }
export type Schedule = 'monthly' | 'full'

export function founderExample(purchase: number, equityValue: number, schedule: Schedule) {
  const earned = 10
  const pricePerPoint = equityValue / 100
  const total = purchase * pricePerPoint
  const ownership = earned + purchase
  const women = ownership * 4
  const coop = 20
  return {
    earned, ownership, pricePerPoint, total,
    payment: schedule === 'monthly' ? total / 12 : total,
    distribution: 100_000 * ownership / 100,
    group: {
      women,
      coop,
      seller: 100 - coop - women,
      available: 60 - women,
      proceeds: total * 4,
    },
  }
}
