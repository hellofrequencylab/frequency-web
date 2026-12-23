import type Stripe from 'stripe'
import { beforeEach, expect, it, vi } from 'vitest'

// ONE MULTI-SELLER ORDER, START TO FINISH (the audit's release check): paid out to two Spaces, partly
// refunded, then refunded in full. The refund recorder, the seller reversals, the payout ledger and the
// earnings each Space sees are the real modules, joined by one ledger and one Stripe that both remember.
// Each part's own edge cases stay in ./checkout, ./transfers and ./split-refund.test.ts. The restore RPC is
// a port of restore_commerce_stock_atomic; the SQL has supabase/tests/commerce_stock_refund_ordering.test.sql.
vi.mock('server-only', () => ({}))
type Row = Record<string, unknown>
const w = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>, seq: 0,
  transfers: [] as { id: string; destination: string; amount: number; amount_reversed: number; transfer_group: string }[],
  keys: new Map<string, unknown>(), failReversal: null as string | null, ledger: new Map<string, number>(),
}))
const at = (row: Row, path: string): unknown =>
  path.split(/->>?/).reduce<unknown>((v, k) => (v as Row | null | undefined)?.[k] ?? null, row)

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (fn: string, args: { _order: string }) => {
      if (fn !== 'restore_commerce_stock_atomic') throw new Error('unexpected ' + fn)
      const order = w.tables.commerce_orders.find((o) => o.id === args._order)!
      const meta = order.metadata as Row
      if (meta.inventory_decremented && !meta.inventory_restored) {
        for (const i of w.tables.commerce_order_items) {
          const p = w.tables.commerce_products.find((x) => x.id === i.product_id)!
          p.stock = Number(p.stock) + Number(i.qty)
        }
        order.metadata = { ...meta, inventory_restored: true }
      }
      return { data: null, error: null }
    },
    from: (table: string) => {
      const tests: ((r: Row) => boolean)[] = []
      let patch: Row | null = null, single = false, added: Row[] | null = null, max = Infinity
      const run = () => {
        const all = (w.tables[table] ??= [])
        if (added) {
          const fresh = added.filter((r) => !all.some((x) => x.order_id === r.order_id && x.seller_key === r.seller_key))
          const rows = fresh.map((r) => ({
            id: 't' + ++w.seq, status: 'planned', attempts: 0, reversed_cents: 0, refund_reversal_cents: 0, reversal_attempts: 0,
            reversal_refusals: 0, reversal_attempt_floor: 0, reversal_lease_until: '1970-01-01T00:00:00Z', stripe_transfer_id: null,
            source_charge_id: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), currency: 'usd', ...r,
          }))
          all.push(...rows)
          return { data: structuredClone(rows), error: null }
        }
        for (const r of table === 'commerce_order_transfers' ? all : []) {
          r.reversal_owed_cents = Math.max(0, Number(r.refund_reversal_cents) - Number(r.reversed_cents))
          r.reversal_attempts_since_target = Number(r.reversal_attempts) - Number(r.reversal_attempt_floor)
        }
        const hits = all.filter((r) => tests.every((t) => t(r))).slice(0, max)
        if (patch) hits.forEach((r) => Object.assign(r, patch))
        const data = structuredClone(hits).map((r) => (table === 'commerce_order_transfers'
          ? { ...r, commerce_orders: structuredClone(w.tables.commerce_orders.find((o) => o.id === r.order_id)) } : r))
        return { data: single ? data[0] ?? null : data, error: null }
      }
      const where = (t: (r: Row) => boolean) => { tests.push(t); return q }
      const q: Record<string, unknown> = {
        eq: (k: string, v: unknown) => where((r) => k.includes('.') || String(at(r, k)) === String(v)),
        neq: (k: string, v: unknown) => where((r) => k.includes('.') || at(r, k) !== v),
        in: (k: string, v: unknown[]) => where((r) => k.includes('.') || v.includes(at(r, k))),
        is: (k: string, v: unknown) => where((r) => (at(r, k) ?? null) === v),
        not: () => q, or: () => q, order: () => q,
        gt: (k: string, v: number) => where((r) => (at(r, k) as number) > v), gte: (k: string, v: number) => where((r) => (at(r, k) as number) >= v),
        lt: (k: string, v: number) => where((r) => (at(r, k) as number) < v), lte: (k: string, v: number) => where((r) => (at(r, k) as number) <= v),
        select: () => q, limit: (n: number) => { max = n; return q },
        update: (v: Row) => { patch = v; return q }, upsert: (v: Row[]) => { added = v; return q },
        maybeSingle: () => { single = true; return q },
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/billing/stripe', () => ({
  appUrl: () => 'https://app.test',
  stripe: {
    paymentIntents: { retrieve: async () => ({ id: 'pi', latest_charge: 'ch' }) },
    transfers: {
      create: async (p: { destination: string; amount: number; transfer_group: string }, o: { idempotencyKey: string }) => {
        if (w.keys.has(o.idempotencyKey)) return w.keys.get(o.idempotencyKey)
        const t = { ...p, id: 'tr_' + p.destination, amount_reversed: 0 }
        w.transfers.push(t); w.keys.set(o.idempotencyKey, t)
        return t
      },
      list: async () => ({ data: w.transfers }),
      retrieve: async (id: string) => ({ ...w.transfers.find((t) => t.id === id)! }),
      createReversal: async (id: string, p: { amount: number }, o: { idempotencyKey: string }) => {
        const t = w.transfers.find((x) => x.id === id)!
        if (w.failReversal === t.destination) throw new Error('socket hang up')
        if (w.keys.has(o.idempotencyKey)) return w.keys.get(o.idempotencyKey)
        t.amount_reversed += p.amount
        const r = { id: 'trr_' + ++w.seq, amount: p.amount }
        w.keys.set(o.idempotencyKey, r)
        return r
      },
    },
  },
}))
vi.mock('@/lib/finance/record', () => ({
  recordFinancialTransaction: async (e: { idempotencyKey: string; amountCents: number }) => { if (!w.ledger.has(e.idempotencyKey)) w.ledger.set(e.idempotencyKey, e.amountCents) },
}))
vi.mock('@/lib/spaces/booking', () => ({ cancelBookingByOrder: async () => {}, confirmBookingByOrder: async () => {} }))
vi.mock('./journey-fulfilment', () => ({ revokeJourneyByOrder: async () => {}, enrolByOrder: async () => {} }))
vi.mock('./order-receipt', () => ({ sendOrderReceipts: async () => {}, sendRecoveredSplitSaleNotices: async (_: string, ids: string[]) => ids.length }))
vi.mock('@/lib/billing/sale-refund-notify', () => ({ notifyOrderRefund: async () => {} }))
vi.mock('@/lib/log', () => ({ log: { info() {}, warn() {}, error() {} }, briefError: String }))

import { recordCommerceRefundFromCharge } from './checkout'
import { spaceEarningsSummary } from './orders'
import { reconcileSplitReversals } from './split-refund'
import { settleSplitOrderTransfers } from './transfers'

const seller = (space: string, gross: number, fee: number) => ({
  owner_kind: 'space', owner_profile_id: null, owner_space_id: space, stripe_account_id: 'acct_' + space, gross_cents: gross, platform_fee_cents: fee,
})
const refunded = (cents: number) => recordCommerceRefundFromCharge({ payment_intent: 'pi', amount: 3000, amount_refunded: cents } as Stripe.Charge)
const order = () => w.tables.commerce_orders[0]
const stock = () => w.tables.commerce_products.map((p) => p.stock)
/** What each seller holds at Stripe must be what their Space says they earned. */
async function reconciled() {
  const out = []
  for (const s of ['a', 'b']) {
    const held = w.transfers.find((t) => t.destination === 'acct_' + s)!
    const says = await spaceEarningsSummary(s)
    expect(says.netCents).toBe(held.amount - held.amount_reversed)
    out.push(says)
  }
  return { nets: out.map((o) => o.netCents), refunds: out[0].refundedCents + out[1].refundedCents }
}

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(w, { seq: 0, transfers: [], keys: new Map(), failReversal: null, ledger: new Map() })
  w.tables = {
    commerce_orders: [{
      id: 'o', owner_kind: 'split', owner_space_id: null, owner_profile_id: null, entity_id: 'e', buyer_profile_id: 'buyer', funds_flow: 'separate',
      status: 'paid', amount_cents: 3000, platform_fee_cents: 150, currency: 'usd', stripe_payment_intent_id: 'pi', refunded_at: null,
      created_at: '2026-12-01T00:00:00Z', paid_at: '2026-12-01T00:00:00Z',
      metadata: { split: [seller('a', 1000, 50), seller('b', 2000, 100)], inventory_decremented: true },
    }],
    commerce_order_items: [{ product_id: 'pa', qty: 1 }, { product_id: 'pb', qty: 2 }],
    commerce_products: [{ id: 'pa', stock: 4 }, { id: 'pb', stock: 0 }],
  }
  await settleSplitOrderTransfers('o')
})

it('reconciles payout, partial refund, full refund and stock, with every delivery repeated', async () => {
  expect(await reconciled()).toEqual({ nets: [950, 1900], refunds: 0 })

  await refunded(1000)
  await refunded(1000)
  const part = await reconciled()
  expect(part.refunds).toBe(1000)
  expect(part.nets).toEqual([634, 1267])
  expect(order().status).toBe('paid')
  expect(stock()).toEqual([4, 0])

  await refunded(3000)
  await refunded(3000)
  await refunded(1000) // the older event, arriving last
  expect(await reconciled()).toEqual({ nets: [0, 0], refunds: 3000 })
  expect(order().status).toBe('refunded')
  expect(stock()).toEqual([5, 2])
  expect([...w.ledger.values()].reduce((a, b) => a + b, 0)).toBe(-150)
})

it('keeps a reversal that failed as owed, and settles it once after the full refund', async () => {
  w.failReversal = 'acct_b'
  await refunded(3000)
  const held = () => w.transfers.map((t) => t.amount - t.amount_reversed)
  expect(held()).toEqual([0, 1900])
  expect(stock()).toEqual([5, 2])
  w.failReversal = null
  const later = Date.now() + 7 * 86_400_000
  vi.useFakeTimers({ toFake: ['Date'], now: later })
  try {
    await reconcileSplitReversals({ limit: 10, now: later })
    await reconcileSplitReversals({ limit: 10, now: later })
  } finally { vi.useRealTimers() }
  expect(await reconciled()).toEqual({ nets: [0, 0], refunds: 3000 })
  expect(stock()).toEqual([5, 2])
})
