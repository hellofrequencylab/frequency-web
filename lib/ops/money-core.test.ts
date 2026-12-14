import { describe, expect, it } from 'vitest'
import {
  MIN_CHURN_BASE,
  MRR_TARGET_CENTS,
  agreementPaymentDates,
  dedupePayers,
  dollars,
  foundingYearMonthlyCents,
  invoiceEntry,
  lastMonthKeys,
  monthKey,
  revenueByMonth,
  subscriptionMonthlyCents,
  subscriptionOwner,
  summarizeChurn,
  summarizeMrr,
  targetPercent,
  totalMonths,
  windowStartIso,
  type ChurnEvent,
  type MoneyEntry,
  type PayerLine,
} from './money-core'

const NOW = new Date('2026-12-14T20:00:00Z')

const payer = (over: Partial<PayerLine>): PayerLine => ({
  key: 'space:a', name: 'A Space', href: '/spaces/a', plan: 'Business', basis: 'subscription', state: 'paying', monthlyCents: 4900, method: 'card', ...over,
})

describe('months', () => {
  it('reads a moment in the home time zone, so late evening Pacific stays in its own month', () => {
    // 07:30 UTC on December 1 is 11:30pm on November 30 in Los Angeles.
    expect(monthKey('2026-12-01T07:30:00Z')).toBe('2026-11')
    expect(monthKey('2026-12-01T08:30:00Z')).toBe('2026-12')
    expect(monthKey('not a date')).toBeNull()
  })

  it('lists the last twelve months ending with this one, across the year boundary', () => {
    const keys = lastMonthKeys(NOW)
    expect(keys).toHaveLength(12)
    expect(keys[0]).toBe('2026-01')
    expect(keys[11]).toBe('2026-12')
    expect(lastMonthKeys(new Date('2027-02-10T20:00:00Z'), 3)).toEqual(['2026-12', '2027-01', '2027-02'])
    expect(Date.parse(windowStartIso(NOW))).toBeLessThan(Date.parse('2026-01-01T08:00:00Z'))
  })
})

describe('revenue by month', () => {
  const entries: MoneyEntry[] = [
    { id: 'fy', at: '2026-12-07T23:08:14Z', kind: 'plans', cents: 44_100, method: 'card' },
    { id: 'cash', at: '2026-09-01T00:00:00Z', kind: 'plans', cents: 49_000, method: 'cash' },
    { id: 'fee', at: '2026-09-16T04:47:50Z', kind: 'fees', cents: 132, method: 'card', refundedAt: '2026-11-28T17:47:49Z' },
    { id: 'old', at: '2025-06-01T00:00:00Z', kind: 'plans', cents: 99_900, method: 'card' },
    { id: 'junk', at: '2026-12-02T00:00:00Z', kind: 'plans', cents: -5, method: 'card' },
  ]
  const rows = revenueByMonth(entries, [{ at: '2026-12-10T00:00:00Z', cents: 1_000 }], NOW)
  const row = (key: string) => rows.find((r) => r.key === key)!

  it('counts a payment in the month it came in and a refund in the month it went back', () => {
    // 2026-09-01T00:00Z is still August 31 in Los Angeles.
    expect(row('2026-08').grossCents).toBe(49_000)
    expect(row('2026-08').cashCents).toBe(49_000)
    expect(row('2026-09').byKind.fees).toBe(132)
    expect(row('2026-09').netCents).toBe(132)
    expect(row('2026-11').refundsCents).toBe(132)
    expect(row('2026-11').netCents).toBe(-132)
  })

  it('marks the current month as month to date and takes a Stripe-only refund off it', () => {
    const dec = row('2026-12')
    expect(dec.toDate).toBe(true)
    expect(dec.byKind.plans).toBe(44_100)
    expect(dec.refundsCents).toBe(1_000)
    expect(dec.netCents).toBe(43_100)
    expect(row('2026-11').toDate).toBe(false)
  })

  it('ignores money outside the window and amounts that are not money', () => {
    const totals = totalMonths(rows)
    expect(totals.grossCents).toBe(44_100 + 49_000 + 132)
    expect(totals.refundsCents).toBe(1_132)
    expect(totals.netCents).toBe(totals.grossCents - totals.refundsCents)
    expect(totals.cashCents).toBe(49_000)
  })

  it('never refunds more than the payment was', () => {
    const [only] = revenueByMonth([{ id: 'x', at: '2026-12-02T00:00:00Z', kind: 'courses', cents: 39_800, method: 'card', refundedAt: '2026-12-03T00:00:00Z', refundCents: 99_999 }], [], NOW, 1)
    expect(only.refundsCents).toBe(39_800)
    expect(only.netCents).toBe(0)
  })
})

describe('MRR', () => {
  it('counts a Founding Year at one twelfth and keeps it apart from what is billed', () => {
    expect(foundingYearMonthlyCents(44_100)).toBe(3_675)
    expect(foundingYearMonthlyCents(49_000)).toBe(4_083)
    const mrr = summarizeMrr([
      payer({ key: 'space:fy', basis: 'founding_year', monthlyCents: 3_675, upFrontCents: 44_100 }),
      payer({ key: 'space:cash', basis: 'founding_year', monthlyCents: 4_083, upFrontCents: 49_000, method: 'cash' }),
      payer({ key: 'space:sub', plan: 'Collective', monthlyCents: 9_900 }),
    ])
    expect(mrr.prepaidCents).toBe(7_758)
    expect(mrr.prepaidUpFrontCents).toBe(93_100)
    expect(mrr.prepaidCount).toBe(2)
    expect(mrr.billedCents).toBe(9_900)
    expect(mrr.mrrCents).toBe(17_658)
    expect(mrr.payingCount).toBe(3)
    expect(mrr.byPlan[0]).toEqual({ plan: 'Collective', basis: 'subscription', count: 1, monthlyCents: 9_900 })
    expect(mrr.byPlan[1]).toEqual({ plan: 'Business', basis: 'founding_year', count: 2, monthlyCents: 7_758 })
  })

  it('never counts a trial or a Founding Business monthly seat as MRR', () => {
    const mrr = summarizeMrr([
      payer({ key: 'space:t', state: 'trial', monthlyCents: 4_900 }),
      payer({ key: 'space:m1', state: 'founding_month', monthlyCents: 4_900 }),
      payer({ key: 'space:m2', state: 'founding_month', monthlyCents: 4_900 }),
    ])
    expect(mrr.mrrCents).toBe(0)
    expect(mrr.payingCount).toBe(0)
    expect(mrr.trials).toEqual({ count: 1, monthlyCents: 4_900 })
    expect(mrr.foundingMonth).toEqual({ count: 2, monthlyCents: 9_800 })
  })

  it('counts a past due account as paying, and says when an amount is not known', () => {
    const mrr = summarizeMrr([payer({ key: 'space:late', state: 'past_due' }), payer({ key: 'member:x', plan: 'Crew', monthlyCents: null })])
    expect(mrr.payingCount).toBe(2)
    expect(mrr.pastDueCount).toBe(1)
    expect(mrr.unknownAmounts).toBe(1)
    expect(mrr.mrrCents).toBe(4_900)
  })

  it('keeps one line per account: the Founding Year beats its own subscription and any agreement', () => {
    const lines = dedupePayers([
      payer({ key: 'space:a', basis: 'agreement', monthlyCents: 4_083, method: 'cash' }),
      payer({ key: 'space:a', basis: 'subscription', state: 'trial', monthlyCents: 4_083 }),
      payer({ key: 'space:a', basis: 'founding_year', monthlyCents: 3_675 }),
      payer({ key: 'space:b', basis: 'agreement', monthlyCents: 100 }),
    ])
    expect(lines).toHaveLength(2)
    expect(lines.find((l) => l.key === 'space:a')?.basis).toBe('founding_year')
  })

  it('measures MRR against the $20,000 target', () => {
    expect(MRR_TARGET_CENTS).toBe(2_000_000)
    expect(targetPercent(0)).toBe(0)
    expect(targetPercent(15_925)).toBe(0.8)
    expect(targetPercent(1_000_000)).toBe(50)
    expect(targetPercent(9_999_999)).toBe(100)
  })
})

describe('Stripe shapes', () => {
  const sub = (items: unknown[], metadata: Record<string, string> = {}) => ({ metadata, items: { data: items } })

  it('turns a subscription into a monthly amount', () => {
    expect(subscriptionMonthlyCents(sub([{ quantity: 1, price: { unit_amount: 4_900, recurring: { interval: 'month', interval_count: 1 } } }]))).toBe(4_900)
    expect(subscriptionMonthlyCents(sub([{ quantity: 1, price: { unit_amount: 49_000, recurring: { interval: 'year', interval_count: 1 } } }]))).toBe(4_083)
    expect(
      subscriptionMonthlyCents(
        sub([
          { quantity: 1, price: { unit_amount: 29_900, recurring: { interval: 'month' } } },
          { quantity: 6, price: { unit_amount: 5_900, recurring: { interval: 'month' } } },
        ]),
      ),
    ).toBe(65_300)
  })

  it('says null, not zero, when a price cannot be read', () => {
    expect(subscriptionMonthlyCents(sub([{ quantity: 1, price: { unit_amount: null, recurring: { interval: 'month' } } }]))).toBeNull()
    expect(subscriptionMonthlyCents(sub([]))).toBeNull()
    expect(subscriptionMonthlyCents(null)).toBeNull()
  })

  it('tells a Space plan, a Space membership and a Crew membership apart', () => {
    expect(subscriptionOwner(sub([], { kind: 'space_plan' }))).toBe('space_plan')
    expect(subscriptionOwner(sub([], { kind: 'space_membership' }))).toBe('space_membership')
    expect(subscriptionOwner(sub([], { tier: 'crew' }))).toBe('member')
  })

  it('reads a paid plan invoice whole and a Space membership invoice as its fee only', () => {
    const plan = invoiceEntry({ id: 'in_1', amount_paid: 44_100, created: 1_796_684_894, status_transitions: { paid_at: 1_796_684_900 }, parent: { subscription_details: { metadata: { kind: 'space_plan' } } } })
    expect(plan).toMatchObject({ id: 'invoice:in_1', kind: 'plans', cents: 44_100, method: 'card' })
    expect(plan?.at).toBe(new Date(1_796_684_900 * 1000).toISOString())
    const membership = invoiceEntry({ id: 'in_2', amount_paid: 2_000, created: 1_796_684_894, application_fee_amount: 200, parent: { subscription_details: { metadata: { kind: 'space_membership' } } } })
    expect(membership).toMatchObject({ kind: 'fees', cents: 200 })
    expect(invoiceEntry({ id: 'in_3', amount_paid: 2_000, created: 1_796_684_894, parent: { subscription_details: { metadata: { kind: 'space_membership' } } } })).toBeNull()
    expect(invoiceEntry({ id: 'in_4', amount_paid: 0, created: 1_796_684_894 })).toBeNull()
  })
})

describe('hand-recorded agreements', () => {
  it('reads one payment per paid interval', () => {
    expect(agreementPaymentDates('2026-07-27', '2027-07-27', 'year').map((d) => d.slice(0, 10))).toEqual(['2026-07-27'])
    expect(agreementPaymentDates('2026-10-01', '2027-01-01', 'month').map((d) => d.slice(0, 10))).toEqual(['2026-10-01', '2026-11-01', '2026-12-01'])
    expect(agreementPaymentDates('2026-10-01', '2026-10-01', 'month')).toEqual([])
    expect(agreementPaymentDates('2026-10-01', '2027-10-01', 'fortnight')).toEqual([])
  })
})

describe('churn', () => {
  const gone = (key: string, at: string): ChurnEvent => ({ key, name: key, href: null, plan: 'Business', at, reason: 'cancelled' })

  it('lists who stopped in 30 and 90 days, newest first, once each, leaving out anyone paying again', () => {
    const churn = summarizeChurn(
      [gone('space:a', '2026-11-25T15:24:36Z'), gone('space:a', '2026-11-01T00:00:00Z'), gone('space:b', '2026-10-01T00:00:00Z'), gone('space:c', '2026-12-10T00:00:00Z'), gone('space:old', '2026-06-01T00:00:00Z')],
      new Set(['space:c', 'space:d']),
      NOW,
    )
    expect(churn.last30.map((e) => e.key)).toEqual(['space:a'])
    expect(churn.last30[0].at).toBe('2026-11-25T15:24:36Z')
    expect(churn.last90.map((e) => e.key)).toEqual(['space:a', 'space:b'])
  })

  it('gives no percentage while the paying base is tiny', () => {
    const churn = summarizeChurn([gone('space:a', '2026-11-25T15:24:36Z')], new Set(['space:1', 'space:2', 'space:3', 'space:4']), NOW)
    expect(churn.rate30).toEqual({ kind: 'too_small', base: 5 })
  })

  it('gives a rate once enough accounts pay', () => {
    const paying = new Set(Array.from({ length: MIN_CHURN_BASE + 19 }, (_, i) => `space:${i}`))
    const churn = summarizeChurn([gone('space:x', '2026-12-01T00:00:00Z')], paying, NOW)
    expect(churn.rate30).toEqual({ kind: 'rate', percent: 2.5, base: 40 })
  })
})

describe('money in words', () => {
  it('drops the cents on whole dollars and keeps them otherwise', () => {
    expect(dollars(44_100)).toBe('$441')
    expect(dollars(3_675)).toBe('$36.75')
    expect(dollars(0)).toBe('$0')
    expect(dollars(-132)).toBe('-$1.32')
  })
})
