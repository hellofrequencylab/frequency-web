import { beforeEach, describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'

// Chargebacks on tickets and gifts. The database decides order and repeats (test/local-db/sale_disputes.py);
// here: which statuses reach it, what a loss records, and that no path refunds the buyer a second time. What the
// seller gives back is in lib/commerce/dispute-reversal.test.ts; the charge here paid no seller.
const m = vi.hoisted(() => ({
  states: [] as string[],
  writes: [] as Record<string, unknown>[],
  tickets: vi.fn(async (_pi: string, _o: unknown) => {}),
  gifts: vi.fn(async (_pi: string) => {}),
  retrieve: vi.fn(async (_id: string) => ({ amount_refunded: 1000 })),
  createRefund: vi.fn(),
  reverse: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/billing/stripe', () => ({
  stripe: { charges: { retrieve: m.retrieve }, refunds: { create: m.createRefund }, transfers: { createReversal: m.reverse } },
}))
vi.mock('@/lib/billing/tickets', () => ({
  recordTicketRefund: m.tickets,
  writeSaleDispute: async (d: Record<string, unknown>) => {
    m.writes.push(d)
    const s = m.states.shift()
    if (!s) throw new Error('database down')
    return s
  },
}))
vi.mock('@/lib/billing/space-donation-checkout', () => ({ recordLostSpaceDonation: m.gifts }))

import { disputeOutcome, recordSaleDispute } from './sale-disputes'

const dispute = (status: string, over: Record<string, unknown> = {}) =>
  ({ id: 'dp_1', status, amount: 4400, payment_intent: 'pi_1', charge: 'ch_1', ...over }) as unknown as Stripe.Dispute

beforeEach(() => {
  vi.clearAllMocks()
  m.states = []
  m.writes = []
})

describe('disputeOutcome', () => {
  it('holds only once the bank has taken the money', () => {
    expect(['needs_response', 'under_review', 'won', 'lost'].map(disputeOutcome)).toEqual(['open', 'open', 'won', 'lost'])
    expect(['warning_needs_response', 'warning_under_review', 'warning_closed', 'prevented', undefined].map(disputeOutcome)).toEqual([null, null, null, null, null])
  })
})

describe('recordSaleDispute', () => {
  it('records open and won, and touches no refund record', async () => {
    m.states = ['open', 'clear']
    await recordSaleDispute(dispute('needs_response'))
    await recordSaleDispute(dispute('won', { payment_intent: { id: 'pi_1' } }))
    expect(m.writes).toEqual([
      { disputeId: 'dp_1', paymentIntentId: 'pi_1', outcome: 'open', amountCents: 4400 },
      { disputeId: 'dp_1', paymentIntentId: 'pi_1', outcome: 'won', amountCents: 4400 },
    ])
    expect(m.tickets).not.toHaveBeenCalled()
    expect(m.gifts).not.toHaveBeenCalled()
  })

  it('records a loss through both refund records, quietly, and takes nothing where the charge paid no seller', async () => {
    m.states = ['lost']
    await recordSaleDispute(dispute('lost'))
    expect(m.tickets).toHaveBeenCalledExactlyOnceWith('pi_1', { notify: false })
    expect(m.gifts).toHaveBeenCalledExactlyOnceWith('pi_1')
    expect(m.createRefund).not.toHaveBeenCalled()
    expect(m.reverse).not.toHaveBeenCalled()
  })

  it('leaves a payment that is neither a ticket nor a gift to its own recorder', async () => {
    m.states = ['none']
    await recordSaleDispute(dispute('lost'))
    expect(m.tickets).not.toHaveBeenCalled()
  })

  it('counts what was already refunded when the dispute covers only the rest', async () => {
    m.states = ['partial', 'open']
    await recordSaleDispute(dispute('needs_response', { amount: 3400 }))
    expect(m.writes.map((w) => w.amountCents)).toEqual([3400, 4400])
  })

  it('leaves a genuinely partial chargeback recorded and the sale standing', async () => {
    m.states = ['partial']
    await recordSaleDispute(dispute('lost', { amount: 1000, charge: { amount_refunded: 0 } }))
    expect(m.writes).toHaveLength(1)
    expect(m.tickets).not.toHaveBeenCalled()
    expect(m.gifts).not.toHaveBeenCalled()
  })

  it('throws so Stripe sends it again when the database refuses', async () => {
    await expect(recordSaleDispute(dispute('lost'))).rejects.toThrow('database down')
    expect(m.tickets).not.toHaveBeenCalled()
  })

  it('ignores an inquiry and a dispute with no payment', async () => {
    await recordSaleDispute(dispute('warning_needs_response'))
    await recordSaleDispute(dispute('lost', { payment_intent: null }))
    expect(m.writes).toEqual([])
  })
})
