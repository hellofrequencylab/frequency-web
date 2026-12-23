import { beforeEach, describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'

// A LOST CHARGEBACK ON A SINGLE-SELLER ORDER (LIVE-4671, ADR-2038), from the webhook's recorder to Stripe and
// back, against one in-memory ledger and one in-memory Stripe that enforces what the real one does: a
// transfer is never reversed past its amount, and a repeated idempotency key returns the first answer,
// refusals included.
type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  brokenUpdates: 0,
  charge: { id: 'ch_1', amount: 2000, amount_refunded: 0, application_fee_amount: 100, transfer: 'tr_1' as string | null },
  transfer: { id: 'tr_1', amount: 2000, amount_reversed: 0 },
  reversals: [] as { id: string; amount: number; metadata: Record<string, string> }[],
  calls: [] as { amount: number; key: string; params: Record<string, unknown> }[],
  answers: new Map<string, unknown>(),
  fail: null as null | (() => Error),
  landThenFail: false,
  stuck: vi.fn(async () => true),
  saleState: 'lost',
  saleRecorded: vi.fn(async () => {}),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: true, error: null }),
    from(table: string) {
      const read = (r: Row, path: string): unknown =>
        path.split(/->>?/).reduce<unknown>((v, k) => (v as Row | null | undefined)?.[k] ?? null, r)
      const filters: ((r: Row) => boolean)[] = []
      let op: 'select' | 'insert' | 'update' = 'select'
      let values: Row = {}
      const run = () => {
        const rows = (h.tables[table] ??= [])
        if (op === 'insert') {
          if (table === 'commerce_dispute_reversals') {
            if (rows.some((r) => r.dispute_id === values.dispute_id)) return { data: null, error: { code: '23505', message: 'duplicate' } }
            rows.push({ status: 'owed', reversed_cents: 0, attempts: 0, refusals: 0, next_attempt_at: new Date(0).toISOString(), staff_told_at: null, ...values })
          } else rows.push({ ...values })
          return { data: null, error: null }
        }
        const hit = rows.filter((r) => filters.every((f) => f(r)))
        if (op === 'update') {
          if (table === 'commerce_dispute_reversals' && values.status === 'reversed' && h.brokenUpdates-- > 0) return { data: null, error: { message: 'connection reset' } }
          for (const r of hit) Object.assign(r, values)
        }
        return { data: hit.map((r) => ({ ...r })), error: null }
      }
      const q = {
        select: () => q, order: () => q, limit: () => q,
        insert: (v: Row) => { op = 'insert'; values = v; return q },
        update: (v: Row) => { op = 'update'; values = v; return q },
        eq: (k: string, v: unknown) => { filters.push((r) => read(r, k) === v || String(read(r, k)) === v); return q },
        is: (k: string, v: unknown) => { filters.push((r) => read(r, k) === v); return q },
        in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(read(r, k))); return q },
        lte: (k: string, v: string) => { filters.push((r) => String(read(r, k)) <= v); return q },
        maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (done: (r: unknown) => unknown) => Promise.resolve(run()).then(done),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/billing/stripe', () => ({
  appUrl: () => 'https://app.test',
  stripe: {
    charges: { retrieve: async () => ({ ...h.charge, transfer: h.charge.transfer ? { ...h.transfer } : null }) },
    transfers: {
      retrieve: async () => ({ ...h.transfer }),
      listReversals: async () => ({ data: h.reversals.map((r) => ({ ...r })), has_more: false }),
      createReversal: async (_id: string, params: { amount: number; metadata: Record<string, string> }, opts: { idempotencyKey: string }) => {
        const key = opts.idempotencyKey
        h.calls.push({ amount: params.amount, key, params })
        const before = h.answers.get(key)
        if (before instanceof Error) throw before
        if (before) return before
        if (h.fail) {
          const err = h.fail()
          if ((err as { type?: string }).type === 'StripeInvalidRequestError') h.answers.set(key, err)
          throw err
        }
        if (h.transfer.amount_reversed + params.amount > h.transfer.amount) throw Object.assign(new Error('over the transfer'), { type: 'StripeInvalidRequestError' })
        h.transfer.amount_reversed += params.amount
        const made = { id: `trr_${h.reversals.length + 1}`, amount: params.amount, metadata: params.metadata }
        h.reversals.push(made)
        h.answers.set(key, made)
        if (h.landThenFail) { h.landThenFail = false; throw new Error('socket hang up') }
        return made
      },
    },
  },
}))
vi.mock('@/lib/billing/dispute-notify', () => ({ notifyDisputeReversalStuck: h.stuck }))
vi.mock('@/lib/finance/record', () => ({ recordFinancialTransaction: vi.fn(async () => {}) }))
vi.mock('@/lib/spaces/booking', () => ({ confirmBookingByOrder: vi.fn(async () => {}), cancelBookingByOrder: vi.fn(async () => {}) }))
vi.mock('./journey-fulfilment', () => ({ enrolByOrder: vi.fn(async () => {}), revokeJourneyByOrder: vi.fn(async () => {}) }))
vi.mock('@/lib/trust/emitters', () => ({ emitDisputeLost: vi.fn(async () => {}) }))

// Where the ticket or gift stands is the database's answer (test/local-db/sale_disputes.py).
vi.mock('@/lib/billing/tickets', () => ({ writeSaleDispute: async () => h.saleState, recordTicketRefund: h.saleRecorded }))
vi.mock('@/lib/billing/space-donation-checkout', () => ({ recordLostSpaceDonation: h.saleRecorded }))

import { recordSaleDispute } from '@/lib/billing/sale-disputes'
import { recordCommerceDisputeClosed, reconcileDisputeReversals } from './checkout'
import { partialRefundedCents } from './orders'
import { disputeShareCents } from './dispute-reversal'
import { recordFinancialTransaction } from '@/lib/finance/record'

const close = (over: Row = {}) =>
  recordCommerceDisputeClosed({ id: 'dp_1', status: 'lost', amount: 2000, currency: 'usd', charge: 'ch_1', payment_intent: 'pi_1', ...over } as unknown as Stripe.Dispute)
const row = () => h.tables.commerce_dispute_reversals?.[0] as Row
const order = () => h.tables.commerce_orders[0] as Row
const due = () => { row().next_attempt_at = new Date(0).toISOString() }
const refusal = () => Object.assign(new Error('Insufficient funds in the connected account'), { type: 'StripeInvalidRequestError' })

beforeEach(() => {
  vi.clearAllMocks()
  for (const k of ['error', 'warn', 'log', 'info'] as const) vi.spyOn(console, k).mockImplementation(() => {})
  Object.assign(h, { brokenUpdates: 0, reversals: [], calls: [], answers: new Map(), fail: null, landThenFail: false, saleState: 'lost' })
  h.charge = { id: 'ch_1', amount: 2000, amount_refunded: 0, application_fee_amount: 100, transfer: 'tr_1' }
  h.transfer = { id: 'tr_1', amount: 2000, amount_reversed: 0 }
  h.stuck.mockResolvedValue(true)
  h.tables = {
    commerce_orders: [{
      id: 'o1', owner_kind: 'space', owner_profile_id: null, owner_space_id: 'sp', funds_flow: 'destination', entity_id: 'ent', status: 'paid',
      amount_cents: 2000, platform_fee_cents: 100, buyer_profile_id: 'b', currency: 'usd', stripe_payment_intent_id: 'pi_1', refunded_at: null, metadata: null,
    }],
  }
})

describe('the share, worked out', () => {
  it('is the whole transfer for a whole dispute, a part for a part, and never past what is left', () => {
    const base = { disputedCents: 2000, chargeCents: 2000, transferCents: 2000, alreadyReversedCents: 0 }
    expect(disputeShareCents(base)).toBe(2000)
    expect(disputeShareCents({ ...base, disputedCents: 500 })).toBe(500)
    expect(disputeShareCents({ ...base, alreadyReversedCents: 1500 })).toBe(500)
    expect(disputeShareCents({ ...base, alreadyReversedCents: 2000 })).toBe(0)
    // A transfer smaller than the charge gives back its own part, floored: the odd cent is never the seller's.
    expect(disputeShareCents({ ...base, disputedCents: 333, transferCents: 1000 })).toBe(166)
    expect(disputeShareCents({ ...base, chargeCents: 0 })).toBe(0)
  })
})

describe('a dispute closed lost', () => {
  it('takes the disputed amount back from the seller and returns our fee on it in the same call', async () => {
    await close()
    expect(h.calls).toHaveLength(1)
    expect(h.calls[0].params).toMatchObject({ amount: 2000, refund_application_fee: true, metadata: { dispute_id: 'dp_1', order_id: 'o1' } })
    expect(row()).toMatchObject({ status: 'reversed', reversed_cents: 2000, stripe_reversal_id: 'trr_1' })
    // The seller's statement: the order is refunded, and the fee Frequency had recorded is reversed.
    expect(order().status).toBe('refunded')
    expect(recordFinancialTransaction).toHaveBeenCalledWith(expect.objectContaining({ revenueType: 'refund', amountCents: -100 }))
  })

  it('takes only the disputed part, and the statement counts only that part', async () => {
    await close({ amount: 500 })
    expect(h.transfer.amount_reversed).toBe(500)
    expect(order().status).toBe('paid')
    expect(partialRefundedCents(order().metadata, 2000)).toBe(500)
    expect(recordFinancialTransaction).toHaveBeenCalledWith(expect.objectContaining({ amountCents: -25 }))
  })

  it('takes no more than an earlier refund left', async () => {
    h.charge.amount_refunded = 1500
    h.transfer.amount_reversed = 1500
    await close({ amount: 500 })
    expect(h.transfer.amount_reversed).toBe(2000)
    expect(order().status).toBe('refunded')
  })

  it('calls nothing when earlier refunds already took the whole transfer', async () => {
    h.transfer.amount_reversed = 2000
    await close()
    expect(h.calls).toEqual([])
    expect(row()).toMatchObject({ status: 'reversed', reversed_cents: 0 })
  })

  it('adds up two disputes on one order', async () => {
    await close({ amount: 500 })
    await close({ id: 'dp_2', amount: 700 })
    expect(h.transfer.amount_reversed).toBe(1200)
    expect(partialRefundedCents(order().metadata, 2000)).toBe(1200)
  })

  it('leaves the fee flag off when the charge carried no fee', async () => {
    h.charge.application_fee_amount = 0
    await close()
    expect(h.calls[0].params).not.toHaveProperty('refund_application_fee')
  })
})

describe('nothing else moves money', () => {
  it.each(['won', 'warning_closed', 'needs_response', 'under_review'])('a dispute that is %s changes nothing', async (status) => {
    await close({ status })
    expect([h.calls, h.tables.commerce_dispute_reversals, order().status]).toEqual([[], undefined, 'paid'])
  })

  it('the Frequency Store has no seller to take it from', async () => {
    Object.assign(order(), { owner_kind: 'platform', owner_space_id: null })
    await close()
    expect([h.calls, h.tables.commerce_dispute_reversals, order().status]).toEqual([[], undefined, 'refunded'])
  })
})

describe('once, however often it is told', () => {
  it('a replayed webhook reverses nothing more', async () => {
    await close()
    await close()
    await reconcileDisputeReversals({ limit: 10 })
    expect([h.calls.length, h.transfer.amount_reversed]).toEqual([1, 2000])
  })

  it('two deliveries at the same moment make one reversal', async () => {
    await Promise.all([close({ amount: 500 }), close({ amount: 500 })])
    expect(h.transfer.amount_reversed).toBe(500)
    expect(h.tables.commerce_dispute_reversals).toHaveLength(1)
  })

  it('a reversal that landed but was never written here is found, not repeated', async () => {
    h.brokenUpdates = 1
    await close({ amount: 500 })
    expect(row().status).toBe('owed')
    due()
    await reconcileDisputeReversals({ limit: 10 })
    expect([h.calls.length, h.transfer.amount_reversed, row().status, row().reversed_cents]).toEqual([1, 500, 'reversed', 500])
  })

  it('a dropped connection after Stripe said yes takes it once', async () => {
    h.landThenFail = true
    await close({ amount: 500 })
    expect(row()).toMatchObject({ status: 'owed', last_error: expect.stringContaining('socket hang up') })
    due()
    await reconcileDisputeReversals({ limit: 10 })
    expect([h.transfer.amount_reversed, row().status]).toEqual([500, 'reversed'])
  })
})

describe('a reversal that fails', () => {
  it('stays owed, waits its turn, and asks with a new key after a refusal', async () => {
    h.fail = refusal
    await close()
    expect(row()).toMatchObject({ status: 'owed', attempts: 1, refusals: 1 })
    expect(order().status).toBe('refunded')
    await reconcileDisputeReversals({ limit: 10 }) // not due yet
    expect(h.calls).toHaveLength(1)
    h.fail = null
    due()
    expect(await reconcileDisputeReversals({ limit: 10 })).toMatchObject({ reversed: 1 })
    expect(h.calls.map((c) => c.key)).toEqual(['dispute-reversal:dp_1:2000', 'dispute-reversal:dp_1:2000:r1'])
    expect(row().status).toBe('reversed')
  })

  it('tells staff once after eight tries, and keeps trying', async () => {
    h.fail = refusal
    await close()
    for (let i = 0; i < 9; i++) {
      if (i === 7) h.stuck.mockClear()
      due()
      await reconcileDisputeReversals({ limit: 10 })
      if (i === 6) {
        expect(h.stuck).toHaveBeenCalledTimes(1)
        expect(h.stuck).toHaveBeenCalledWith({ disputeId: 'dp_1', paymentIntentId: 'pi_1', disputedCents: 2000, currency: 'usd' })
        // From here on it is tried once a day.
        expect(Date.parse(String(row().next_attempt_at))).toBeGreaterThan(Date.now() + 23 * 3600_000)
      }
    }
    expect(h.stuck).not.toHaveBeenCalled()
    expect(row()).toMatchObject({ status: 'owed', attempts: 10 })
  })

  it('tells staff again next time when nobody could be told', async () => {
    h.fail = refusal
    h.stuck.mockResolvedValue(false)
    await close()
    row().attempts = 7
    for (let i = 0; i < 2; i++) { due(); await reconcileDisputeReversals({ limit: 10 }) }
    expect(h.stuck).toHaveBeenCalledTimes(2)
  })

  it('a charge with no transfer on it is a failure to look at, not a quiet success', async () => {
    h.charge.transfer = null
    await close()
    expect(row()).toMatchObject({ status: 'owed', last_error: expect.stringContaining('no transfer') })
  })
})

// The same ledger, from the ticket and gift recorder (LIVE-4674).
describe('a lost chargeback on a ticket or a gift', () => {
  const lose = (over: Row = {}) =>
    recordSaleDispute({ id: 'dp_1', status: 'lost', amount: 2000, currency: 'usd', charge: 'ch_1', payment_intent: 'pi_1', ...over } as unknown as Stripe.Dispute)

  it('takes the seller’s share back, returns our fee on it, and records the sale refunded', async () => {
    await lose()
    expect(h.calls).toHaveLength(1)
    expect(h.calls[0].params).toMatchObject({ amount: 2000, refund_application_fee: true, metadata: { dispute_id: 'dp_1' } })
    expect((h.calls[0].params.metadata as Row)).not.toHaveProperty('order_id')
    expect(row()).toMatchObject({ order_id: null, stripe_payment_intent_id: 'pi_1', status: 'reversed', reversed_cents: 2000 })
    expect(h.saleRecorded).toHaveBeenCalledTimes(2)
  })

  it('takes only the disputed part, and leaves the sale standing', async () => {
    h.saleState = 'partial'
    await lose({ amount: 500 })
    expect([h.transfer.amount_reversed, row().reversed_cents]).toEqual([500, 500])
    expect(h.saleRecorded).not.toHaveBeenCalled()
  })

  it('takes no more than an earlier refund left', async () => {
    h.charge.amount_refunded = 1500
    h.transfer.amount_reversed = 1500
    await lose({ amount: 2000 })
    expect([h.transfer.amount_reversed, row().reversed_cents]).toEqual([2000, 500])
  })

  it('a replay, two at once and the cron come to one reversal', async () => {
    await Promise.all([lose({ amount: 500 }), lose({ amount: 500 })])
    await lose({ amount: 500 })
    await reconcileDisputeReversals({ limit: 10 })
    expect([h.calls.length, h.transfer.amount_reversed, h.tables.commerce_dispute_reversals.length]).toEqual([1, 500, 1])
  })

  it('a refusal stays owed, still records the sale, and lands on a later pass', async () => {
    h.fail = refusal
    await lose()
    expect(row()).toMatchObject({ status: 'owed', attempts: 1, refusals: 1 })
    expect(h.saleRecorded).toHaveBeenCalledTimes(2)
    h.fail = null
    due()
    expect(await reconcileDisputeReversals({ limit: 10 })).toMatchObject({ reversed: 1 })
    expect(h.transfer.amount_reversed).toBe(2000)
  })

  it('owes nothing when the charge paid no seller, which is how a shared ticket is charged', async () => {
    h.charge.transfer = null
    await lose()
    expect([h.calls, h.tables.commerce_dispute_reversals]).toEqual([[], undefined])
    expect(h.saleRecorded).toHaveBeenCalledTimes(2)
  })

  it.each([['won', 'clear'], ['under_review', 'open'], ['lost', 'none'], ['lost', 'clear']])('a dispute that is %s on a sale that reads %s takes nothing', async (status, state) => {
    h.saleState = state
    await lose({ status })
    expect([h.calls, h.tables.commerce_dispute_reversals]).toEqual([[], undefined])
  })
})
