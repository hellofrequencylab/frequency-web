import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TerminalQueueError } from '@/lib/queue/terminal-error'
import { runBookingRefund } from './booking-refund'

const f = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), record: vi.fn(), read: vi.fn(),
}))
vi.mock('@/lib/billing/stripe', () => ({ stripe: { refunds: { list: f.list, create: f.create } } }))
vi.mock('./checkout', () => ({ recordCommerceRefund: f.record }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from(table: string) {
    const filters: Record<string, unknown> = {}
    return {
      select() { return this },
      eq(k: string, v: unknown) { filters[k] = v; return this },
      maybeSingle() { return f.read(table, filters) },
    }
  },
}) }))

const start = '2026-11-11T12:00:00Z'
const cancelled = '2026-11-11T11:00:00Z'
const intent = 'pi_local'
const receipt = { amount: 750, status: 'succeeded', payment_intent: intent }
function fixture() {
  const payload = { bookingId: 'b', orderId: 'o', bySpace: false, start, cancelled, intent, paid: 1000, prior: 0, window: 2, fee: 25 }
  const booking = { status: 'cancelled', member_profile_id: 'm', order_id: 'o', refund_by_space: false,
    starts_at: start, cancelled_at: cancelled, space_id: 's' }
  const order = { owner_kind: 'space', owner_space_id: 's', buyer_profile_id: 'm', funds_flow: 'destination',
    amount_cents: 1000, status: 'paid', stripe_payment_intent_id: intent, metadata: {} }
  f.read.mockImplementation((table, filters) => {
    if (table === 'notification_queue' && filters.dedupe_key === 'booking_refund:b' && filters.kind === 'booking_refund') return { data: { payload, status: 'processing' } }
    if (table === 'space_bookings' && filters.id === 'b') return { data: booking }
    if (table === 'commerce_orders' && filters.id === 'o') return { data: order }
    throw Error('unexpected read')
  })
  return { payload, booking, order }
}
beforeEach(() => {
  vi.resetAllMocks()
  f.list.mockResolvedValue({ data: [], has_more: false })
  f.create.mockResolvedValue(receipt)
})
describe('cancelled appointment refund recovery', () => {
  it('reuses the cancellation amount and key after a provider outage', async () => {
    const { payload } = fixture()
    f.create.mockRejectedValueOnce(Error('offline'))
    await expect(runBookingRefund(payload)).rejects.toThrow('offline')
    await runBookingRefund(payload)
    expect(f.create.mock.calls[0]).toEqual(f.create.mock.calls[1])
    expect(f.create).toHaveBeenCalledWith(expect.objectContaining({
      amount: 750, payment_intent: intent, reverse_transfer: true, refund_application_fee: true,
    }), { idempotencyKey: 'commerce-refund:o:0:750' })
    expect(f.record).toHaveBeenCalledWith(intent, { refundedCents: 750, releaseBooking: true })
  })
  it('keeps a prior goodwill refund inside the total due and repairs only the ledger after a lost reply', async () => {
    const { payload, order } = fixture()
    payload.prior = 200
    order.metadata = { refund: { kind: 'partial', refunded_cents: 200 } }
    const prior = { ...receipt, amount: 200 }
    f.list.mockResolvedValueOnce({ has_more: false, data: [prior] }).mockResolvedValueOnce({ has_more: false, data: [prior, { ...receipt, amount: 550 }] })
    f.create.mockRejectedValueOnce(Error('lost reply'))
    await expect(runBookingRefund(payload)).rejects.toThrow('lost reply')
    await runBookingRefund(payload)
    expect(f.create).toHaveBeenCalledTimes(1)
    expect(f.create.mock.calls[0][0].amount).toBe(550)
    expect(f.record).toHaveBeenCalledWith(intent, { refundedCents: 750, releaseBooking: true })
  })
  it('keeps a full late fee without a zero charge and fully refunds the Space cancellation', async () => {
    const { payload, booking } = fixture()
    payload.fee = 100
    await runBookingRefund(payload)
    expect(f.create).not.toHaveBeenCalled()
    expect(f.record).not.toHaveBeenCalled()
    booking.refund_by_space = payload.bySpace = true
    f.create.mockResolvedValue({ ...receipt, amount: 1000 })
    await runBookingRefund(payload)
    expect(f.record).toHaveBeenCalledWith(intent, { refundedCents: 1000, releaseBooking: true })
  })
  it.each(['pending', 'failed', 'canceled', 'requires_action'])('does not repay or post %s funds', async status => {
    const { payload } = fixture()
    f.list.mockResolvedValue({ has_more: false, data: [{ ...receipt, status }] })
    await expect(runBookingRefund(payload)).rejects.toBeInstanceOf(status === 'pending' ? Error : TerminalQueueError)
    expect(f.create).not.toHaveBeenCalled()
    expect(f.record).not.toHaveBeenCalled()
  })
  it.each([{ owner_space_id: 'unrelated' }, { buyer_profile_id: 'unrelated' }, { status: 'pending' },
    { amount_cents: 999 }, { stripe_payment_intent_id: 'other' }, { funds_flow: 'separate' }])('refuses changed authority %o', async patch => {
    const { payload, order } = fixture()
    Object.assign(order, patch)
    await expect(runBookingRefund(payload)).rejects.toBeInstanceOf(TerminalQueueError)
    expect(f.list).not.toHaveBeenCalled()
  })
  it('rechecks incomplete history and does not trust a forged seller flag', async () => {
    const { payload } = fixture()
    await expect(runBookingRefund({ ...payload, bySpace: true })).rejects.toBeInstanceOf(TerminalQueueError)
    f.list.mockResolvedValue({ data: [] })
    await expect(runBookingRefund(payload)).rejects.toBeInstanceOf(TerminalQueueError)
    f.list.mockResolvedValue({ has_more: true, data: [] })
    await expect(runBookingRefund(payload)).rejects.toBeInstanceOf(TerminalQueueError)
    expect(f.create).not.toHaveBeenCalled()
  })
})
