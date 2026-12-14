import { beforeEach, describe, expect, it, vi } from 'vitest'

// The loader against a fake database shaped like production on 2026-12-14: one card Founding Year, three
// cash Founding Years (two of them also written as agreements), one Founder who lapsed, a comped Network
// agreement at $0, one Space's ticket sale with no fee and one refunded ticket whose fee went back.

type Row = Record<string, unknown>
const tables: Record<string, Row[] | Error> = {}
const stripeState: { client: unknown } = { client: null }

function query(table: string) {
  const result = () => {
    const rows = tables[table]
    return rows instanceof Error || rows === undefined ? { data: null, error: { message: 'unreadable' } } : { data: rows, error: null }
  }
  const chain: Record<string, unknown> = {}
  for (const m of ['select', 'limit', 'not', 'or', 'gte', 'in', 'eq', 'order']) chain[m] = () => chain
  chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject)
  return chain
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => query(t) }) }))
vi.mock('@/lib/billing/stripe', () => ({
  get stripe() {
    return stripeState.client
  },
}))

import { loadMoney, loadMoneySummary } from './money'

const NOW = new Date('2026-12-14T20:00:00Z')
const YEAR = { year_starts: '2027-02-01T08:00:00.000Z', year_ends: '2028-02-01T08:00:00.000Z' }

function production() {
  tables.spaces = [
    { id: 'jack', name: 'Jack Up the Vibe', slug: 'jack-up-the-vibe', plan: 'business', is_comped: false },
    { id: 'aset', name: 'Temple of Aset', slug: 'templeofaset', plan: 'business', is_comped: false },
    { id: 'whw', name: 'Women Helping Women', slug: 'women-helping-women', plan: 'business', is_comped: false },
    { id: 'fates', name: 'House of Fates', slug: 'house-of-fates', plan: 'collective', is_comped: false },
    { id: 'royal', name: 'Royal Temple', slug: 'royaltemple', plan: 'business', is_comped: false },
    { id: 'group', name: 'The Group', slug: 'the-group', plan: 'network', is_comped: true },
    { id: 'vanta', name: 'Vanta', slug: 'vanta', plan: 'collective', is_comped: false },
  ]
  tables.founding_members = [
    { id: 'f1', space_id: 'jack', status: 'active', charged_at: '2026-12-07T23:08:14Z', updated_at: '2026-12-07T23:09:32Z', meta: { founding_year: { plan: 'business', method: 'card', paid_at: '2026-12-07T23:08:14.000Z', paid_cents: 44_100, session_id: 'cs_live_1', ...YEAR } } },
    { id: 'f2', space_id: 'aset', status: 'active', charged_at: '2026-07-27T23:20:46Z', updated_at: '2026-11-25T00:34:02Z', meta: { method: 'cash', paid_cents: 49_000, founding_year: { plan: 'business', method: 'cash', paid_at: '2026-07-27T23:20:46.131Z', paid_cents: 49_000, session_id: null, ...YEAR } } },
    { id: 'f3', space_id: 'whw', status: 'active', charged_at: '2026-09-01T00:00:00Z', updated_at: '2026-11-25T00:34:02Z', meta: { method: 'cash', paid_cents: 49_000, founding_year: { plan: 'business', method: 'cash', paid_at: '2026-09-01T00:00:00.000Z', paid_cents: 49_000, session_id: null, ...YEAR } } },
    { id: 'f4', space_id: 'fates', status: 'active', charged_at: '2026-10-06T18:58:22Z', updated_at: '2026-11-25T00:34:02Z', meta: { method: 'cash', paid_cents: 49_000, founding_year: { plan: 'business', method: 'cash', paid_at: '2026-10-06T18:58:22.861Z', paid_cents: 49_000, session_id: null, ...YEAR } } },
    { id: 'f5', space_id: 'royal', status: 'lapsed', charged_at: '2026-07-27T23:20:46Z', updated_at: '2026-12-03T19:42:41Z', meta: { method: 'cash', paid_cents: 49_000, lapsed: { at: '2026-11-25T15:24:36.954239+00:00' }, recognition: { revoked_at: '2026-12-03 19:42:41.87042+00' } } },
    { id: 'f6', space_id: 'vanta', status: 'active', charged_at: '2026-08-26T16:18:59Z', updated_at: '2026-08-26T16:18:59Z', meta: { method: 'comp', paid_cents: 0 } },
  ]
  tables.space_billing_agreements = [
    { id: 'a1', space_id: 'aset', plan: 'business', interval: 'year', amount_cents: 49_000, method: 'cash', started_at: '2026-07-27', paid_through: '2027-07-27', status: 'active', updated_at: '2026-09-19T13:50:08Z' },
    { id: 'a2', space_id: 'fates', plan: 'business', interval: 'year', amount_cents: 49_000, method: 'cash', started_at: '2026-10-06', paid_through: '2027-10-06', status: 'active', updated_at: '2026-10-06T18:58:22Z' },
    { id: 'a3', space_id: 'group', plan: 'network', interval: 'month', amount_cents: 0, method: 'other', started_at: '2026-10-28', paid_through: '2026-12-31', status: 'active', updated_at: '2026-12-01T04:10:21Z' },
  ]
  tables.space_subscription_items = [{ space_id: 'jack', item_key: 'business', status: 'trialing', trial_ends_at: null, updated_at: '2026-12-07T23:09:32Z' }]
  tables.profiles = []
  tables.event_tickets = [
    { id: 't1', amount_cents: 4_400, platform_fee_cents: 132, succeeded_at: '2026-09-16T04:47:50Z', refunded_at: '2026-11-28T17:47:49Z', stripe_payment_intent_id: 'pi_1' },
    { id: 't2', amount_cents: 4_400, platform_fee_cents: 0, succeeded_at: '2026-11-27T04:27:46Z', refunded_at: null, stripe_payment_intent_id: 'pi_2' },
  ]
  tables.commerce_orders = []
  tables.commerce_products = []
  tables.space_donations = []
  tables.tips = []
  tables.space_domain_purchases = []
  tables.stripe_webhook_events = []
  tables.engagement_events = [{ id: 'e1', created_at: '2026-12-07T23:09:33Z', context: { kind: 'space_plan', value: 441, transaction_id: 'cs_live_1' } }]
}

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k]
  stripeState.client = null
  production()
})

describe('the money view on production-shaped data, Stripe not connected', () => {
  it('counts four prepaid Founding Years as MRR at one twelfth, and nothing as billed', async () => {
    const view = await loadMoney(NOW)
    expect(view.mrr.payingCount).toBe(4)
    expect(view.mrr.billedCents).toBe(0)
    expect(view.mrr.prepaidCents).toBe(3_675 + 3 * 4_083)
    expect(view.mrr.mrrCents).toBe(15_924)
    expect(view.mrr.prepaidUpFrontCents).toBe(44_100 + 3 * 49_000)
    expect(view.mrr.byPlan).toEqual([{ plan: 'Business', basis: 'founding_year', count: 4, monthlyCents: 15_924 }])
    // The trialing subscription behind the card Founding Year and the two agreement twins add nobody.
    expect(view.payers.map((p) => p.key).sort()).toEqual(['space:aset', 'space:fates', 'space:jack', 'space:whw'])
    expect(view.mrr.trials.count).toBe(0)
    expect(view.mrr.foundingMonth.count).toBe(0)
  })

  it('puts the card Founding Year in December once, and each cash payment once', async () => {
    const view = await loadMoney(NOW)
    const month = (key: string) => view.months.find((m) => m.key === key)!
    expect(month('2026-12').byKind.plans).toBe(44_100)
    expect(month('2026-12').netCents).toBe(44_100)
    expect(month('2026-07').cashCents).toBe(98_000) // Temple of Aset and the older Royal Temple record
    expect(month('2026-08').cashCents).toBe(49_000) // September 1 UTC is August 31 Pacific
    expect(month('2026-10').cashCents).toBe(49_000)
    expect(view.cashReceipts).toHaveLength(4)
    expect(view.totals.cashCents).toBe(196_000)
    // The refunded ticket's fee came in in September and went back in November.
    expect(month('2026-09').byKind.fees).toBe(132)
    expect(month('2026-11').refundsCents).toBe(132)
    expect(view.totals.netCents).toBe(44_100 + 196_000)
  })

  it("keeps a Space's own sale out of revenue and shows it apart", async () => {
    const view = await loadMoney(NOW)
    expect(view.spaceSales).toEqual([{ label: 'Tickets', count: 1, volumeCents: 4_400, feeCents: 0 }])
  })

  it('names who stopped, and refuses a churn percentage on a base of five', async () => {
    const view = await loadMoney(NOW)
    expect(view.churn.last30.map((e) => e.name)).toEqual(['Royal Temple'])
    expect(view.churn.last30[0].href).toBe('/spaces/royaltemple')
    expect(view.churn.rate30).toEqual({ kind: 'too_small', base: 5 })
    expect(view.compedCount).toBe(1)
  })

  it('returns the summary the goals page reads, and says renewals are missing without Stripe', async () => {
    const summary = await loadMoneySummary(NOW)
    expect(summary).toMatchObject({
      mrrCents: 15_924, mrrTargetCents: 2_000_000, payingCount: 4, netThisMonthCents: 44_100, netLastMonthCents: -132, churned30d: 1, available: true, href: '/admin/money',
    })
    expect(summary.partial).toBe(true)
    expect(summary.missing.join(' ')).toMatch(/renewals/)
  })
})

describe('the money view when something cannot be read', () => {
  it('says not available, with no made-up zero passed off as real, when the core tables fail', async () => {
    tables.spaces = new Error('down')
    tables.founding_members = new Error('down')
    const summary = await loadMoneySummary(NOW)
    expect(summary.available).toBe(false)
    expect(summary.missing.join(' ')).toMatch(/Spaces/)
  })

  it('still renders when Stripe throws, and says which numbers are missing', async () => {
    const boom = { list: () => Promise.reject(new Error('network')) }
    stripeState.client = { subscriptions: boom, invoices: boom, refunds: boom, charges: boom }
    const view = await loadMoney(NOW)
    expect(view.stripe.state).toBe('unreachable')
    expect(view.summary.available).toBe(true)
    expect(view.mrr.mrrCents).toBe(15_924)
    expect(view.missing.join(' ')).toMatch(/Stripe did not answer/)
  })
})

describe('the money view with Stripe answering', () => {
  it('reads amounts and renewals from Stripe, and never double counts the Founding Year', async () => {
    const paidAt = Math.floor(Date.parse('2026-12-07T23:09:00Z') / 1000)
    const price = (unit_amount: number, interval: string) => ({ unit_amount, recurring: { interval, interval_count: 1 } })
    const list = (data: Row[]) => ({ list: () => Promise.resolve({ data, has_more: false }) })
    stripeState.client = {
      subscriptions: list([
        // The Founding Year's own subscription: trialing until 2028, adds nothing.
        { id: 'sub_1', status: 'trialing', trial_end: 1_832_918_400, metadata: { kind: 'space_plan', space_id: 'jack', plan: 'business', founding_year: 'prepay' }, items: { data: [{ quantity: 1, price: price(49_000, 'year') }] } },
        // A Founding Business monthly seat: $0 until February 1.
        { id: 'sub_2', status: 'trialing', trial_end: 1_801_468_800, metadata: { kind: 'space_plan', space_id: 'vanta', plan: 'business', founding_year: 'monthly' }, items: { data: [{ quantity: 1, price: price(4_900, 'month') }] } },
        // A Space on Collective, billed monthly.
        { id: 'sub_3', status: 'active', metadata: { kind: 'space_plan', space_id: 'royal', plan: 'collective' }, items: { data: [{ quantity: 1, price: price(9_900, 'month') }] } },
        // A member paying a Space: not ours.
        { id: 'sub_4', status: 'active', metadata: { kind: 'space_membership' }, items: { data: [{ quantity: 1, price: price(2_000, 'month') }] } },
      ]),
      invoices: list([{ id: 'in_1', amount_paid: 44_100, created: paidAt, status_transitions: { paid_at: paidAt }, parent: { subscription_details: { metadata: { kind: 'space_plan' } } } }]),
      refunds: list([]),
      charges: list([
        { id: 'ch_1', status: 'succeeded', paid: true, amount: 44_100, created: paidAt, payment_intent: 'pi_fy' },
        { id: 'ch_2', status: 'succeeded', paid: true, amount: 4_400, created: Math.floor(Date.parse('2026-11-27T04:27:46Z') / 1000), payment_intent: 'pi_2', transfer_data: { destination: 'acct_1' } },
        { id: 'ch_0', status: 'succeeded', paid: true, amount: 4_400, created: Math.floor(Date.parse('2026-09-16T04:47:50Z') / 1000), payment_intent: 'pi_1', transfer_data: { destination: 'acct_1' } },
        { id: 'ch_3', status: 'succeeded', paid: true, amount: 39_800, created: Math.floor(Date.parse('2026-12-09T04:27:46Z') / 1000), payment_intent: 'pi_link' },
      ]),
    }
    const view = await loadMoney(NOW)
    expect(view.stripe.state).toBe('ok')
    expect(view.mrr.billedCents).toBe(9_900)
    expect(view.mrr.mrrCents).toBe(15_924 + 9_900)
    expect(view.mrr.foundingMonth).toEqual({ count: 1, monthlyCents: 4_900 })
    expect(view.mrr.payingCount).toBe(5)
    // Royal Temple pays again, so it is no longer listed as gone.
    expect(view.churn.last30).toHaveLength(0)
    expect(view.months.find((m) => m.key === '2026-12')!.byKind.plans).toBe(44_100)
    // The check: Stripe took a $398 payment link our records do not explain.
    expect(view.stripe.check?.months).toEqual([{ key: '2026-12', stripeCents: 83_900, recordedCents: 44_100 }])
    expect(view.missing).toEqual([])
  })
})
