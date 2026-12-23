import type Stripe from 'stripe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  recordLostSpaceDonation,
  recordSpaceDonationFromSession,
  recordSpaceDonationRefundFromCharge,
  retryDonationReceipt,
} from './space-donation-checkout'
import { huntGiftTotals, huntsAfterDonationRefund, huntsAfterDonationSession } from '@/lib/hunts/donation-sync'
import { listSpaceTicketAndDonationSales } from '@/lib/commerce/space-sales'

type Row = Record<string, unknown>
const calls = vi.hoisted(() => ({
  ledger: vi.fn(),
  notice: vi.fn(),
  retrieve: vi.fn(),
  refundNotice: vi.fn(),
}))
const paid = {
  id: 'cs_test', metadata: { kind: 'space_donation', space_id: 's1', hunt_ask_id: 'campaign' },
  payment_status: 'paid', payment_intent: 'pi_test', customer_details: { email: 'guest@example.test' },
} as unknown as Stripe.Checkout.Session
const reversed = { amount: 2200, amount_refunded: 2200, payment_intent: 'pi_test' } as Stripe.Charge
let gift: Row
let tables: Record<string, Row[]>
const ledger = new Map<string, number>()
const writes = new Set<string>()

function table(name: string) {
  const filters: ((row: Row) => boolean)[] = []
  let patch: Row | undefined
  const run = () => {
    const data = tables[name].filter(row => filters.every(fn => fn(row)))
    if (patch) for (const row of data) Object.assign(row, patch)
    return { data: data.map(row => ({ ...row })), error: null }
  }
  const builder = {
    select: () => builder,
    update: (value: Row) => { patch = value; writes.add(name); return builder },
    eq: (key: string, value: unknown) => { filters.push(row => row[key] === value); return builder },
    in: (key: string, values: unknown[]) => { filters.push(row => values.includes(row[key])); return builder },
    upsert: async (value: Row) => {
      writes.add(name)
      tables[name].push({ ...value, id: 'mirror' })
      return { error: null }
    },
    not: () => builder, order: () => builder, limit: () => builder, or: () => builder,
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => resolve(run()),
  }
  return builder
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: table }) }))
vi.mock('@/lib/finance/record', () => ({ ENTITY_ID: { labs: 'labs' }, recordFinancialTransaction: calls.ledger }))
vi.mock('./stripe', () => ({ stripe: { checkout: { sessions: { retrieve: calls.retrieve } } }, appUrl: () => 'https://example.test' }))
vi.mock('./connect', () => ({ payoutsLive: async () => false }))
vi.mock('./donation-receipt', () => ({ sendDonationReceipts: calls.notice }))
vi.mock('./sale-refund-notify', () => ({ notifyDonationRefund: calls.refundNotice }))
vi.mock('@/lib/spaces/donations', () => ({ getDonationAsk: vi.fn() }))

beforeEach(() => {
  vi.stubEnv('HUNTS_ENABLED', 'on')
  vi.stubEnv('HUNTS_COMMERCE_ENABLED', 'on')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  gift = {
    id: 'gift', space_id: 's1', status: 'pending', amount_cents: 2200, currency: 'usd',
    platform_fee_cents: 100, donor_profile_id: null, stripe_checkout_session_id: 'cs_test',
  }
  tables = {
    space_donations: [gift], events: [], event_tickets: [], hunt_donation_gifts: [],
    hunt_donation_asks: [{ id: 'campaign', beneficiary_space_id: 's1' }],
  }
  writes.clear()
  ledger.clear()
  calls.notice.mockReset().mockResolvedValue(undefined)
  calls.refundNotice.mockReset().mockResolvedValue(undefined)
  calls.retrieve.mockReset().mockResolvedValue(paid)
  calls.ledger.mockReset().mockImplementation(async (entry: { idempotencyKey: string; amountCents: number }) => {
    ledger.set(entry.idempotencyKey, entry.amountCents)
  })
})
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('a single synthetic gift through settlement, receipt and campaign correction', () => {
  it('preserves the gift when a notice fails, retries without a charge, then reverses once', async () => {
    calls.notice.mockRejectedValueOnce(new Error('unavailable'))
    await recordSpaceDonationFromSession(paid)
    expect(gift).toMatchObject({ status: 'succeeded', receipt_state: 'failed' })
    await huntsAfterDonationSession(paid)
    expect(await huntGiftTotals('campaign')).toMatchObject([{ raisedMinor: 2200, settledCount: 1 }])
    expect(await listSpaceTicketAndDonationSales('s1')).toMatchObject([{ id: 'gift', receiptNeedsAttention: true }])
    expect(await retryDonationReceipt('other', 'gift')).toBe(false)
    expect(calls.retrieve).not.toHaveBeenCalled()
    calls.retrieve.mockResolvedValueOnce({ ...paid, payment_intent: 'other' })
    expect(await retryDonationReceipt('s1', 'gift')).toBe(false)
    expect(await retryDonationReceipt('s1', 'gift')).toBe(true)
    expect(calls.notice).toHaveBeenLastCalledWith(expect.objectContaining({
      strict: true, donorEmail: 'guest@example.test', amountCents: 2200, succeededAt: gift.succeeded_at,
    }))
    await recordSpaceDonationFromSession(paid)
    expect(await retryDonationReceipt('s1', 'gift')).toBe(false)
    expect(calls.notice).toHaveBeenCalledTimes(2)
    expect(gift.receipt_state).toBe('queued')
    expect(ledger.size).toBe(1)

    calls.ledger.mockRejectedValueOnce(new Error('ledger unavailable'))
    await expect(recordSpaceDonationRefundFromCharge(reversed)).rejects.toThrow('ledger unavailable')
    expect(gift).toMatchObject({ status: 'refunded', refund_ledger_pending: true })
    expect(await huntGiftTotals('campaign')).toMatchObject([{ raisedMinor: 0 }])
    await recordSpaceDonationRefundFromCharge(reversed)
    await recordSpaceDonationRefundFromCharge(reversed)
    await huntsAfterDonationRefund(reversed)
    expect(await huntGiftTotals('campaign')).toMatchObject([{ raisedMinor: 0, refundedMinor: 2200 }])
    expect(gift.refund_ledger_pending).toBe(false)
    expect(calls.refundNotice).toHaveBeenCalledTimes(1)
    expect([...ledger.values()]).toEqual([100, -100])
    expect([...writes]).toEqual(['space_donations', 'hunt_donation_gifts'])
  })

  it('repairs a fee failure before a refund and never queues a late settlement notice', async () => {
    calls.ledger.mockRejectedValueOnce(new Error('fee unavailable'))
    await expect(recordSpaceDonationFromSession(paid)).rejects.toThrow('fee unavailable')
    expect(gift.receipt_state).toBe('pending')
    await recordSpaceDonationRefundFromCharge(reversed)
    await recordSpaceDonationFromSession(paid)
    expect(await retryDonationReceipt('s1', 'gift')).toBe(false)
    expect(calls.notice).not.toHaveBeenCalled()
    expect([...ledger.values()]).toEqual([100, -100])
  })

  it('holds a disputed gift out of the total and its receipt, and a loss reverses once without a notice', async () => {
    calls.notice.mockRejectedValueOnce(new Error('unavailable'))
    await recordSpaceDonationFromSession(paid)
    await huntsAfterDonationSession(paid)
    gift.disputed_at = '2026-12-20T00:00:00Z'
    expect(await huntGiftTotals('campaign')).toEqual([])
    const [listed] = await listSpaceTicketAndDonationSales('s1')
    expect(listed).toMatchObject({ id: 'gift', status: 'disputed' })
    expect(listed.receiptNeedsAttention).toBeUndefined()
    expect(await retryDonationReceipt('s1', 'gift')).toBe(false)
    await recordSpaceDonationFromSession(paid)
    expect(calls.notice).toHaveBeenCalledTimes(1)

    // Won: the gift counts again and its receipt can be sent.
    gift.disputed_at = null
    expect(await huntGiftTotals('campaign')).toMatchObject([{ raisedMinor: 2200 }])
    expect(await retryDonationReceipt('s1', 'gift')).toBe(true)

    // Lost: one reversal of our fee, however often it is replayed, and a failed ledger write is finished.
    calls.ledger.mockRejectedValueOnce(new Error('ledger unavailable'))
    await expect(recordLostSpaceDonation('pi_test')).rejects.toThrow('ledger unavailable')
    await recordLostSpaceDonation('pi_test')
    await recordLostSpaceDonation('pi_test')
    expect(gift).toMatchObject({ status: 'refunded', refund_ledger_pending: false })
    expect(await huntGiftTotals('campaign')).toMatchObject([{ raisedMinor: 0, refundedMinor: 2200 }])
    expect([...ledger.values()]).toEqual([100, -100])
    expect(calls.refundNotice).not.toHaveBeenCalled()
  })

  it('does not replay previously settled gifts without a receipt state', async () => {
    gift.status = 'succeeded'
    await recordSpaceDonationFromSession(paid)
    expect(calls.notice).not.toHaveBeenCalled()
    expect(calls.ledger).not.toHaveBeenCalled()
  })
})
