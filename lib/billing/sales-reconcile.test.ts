import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-2564: a sale paid in Stripe but still pending here is settled by the reconcile pass, through
// the same settle function the success page uses, and every repair is logged.
const m = vi.hoisted(() => ({
  rows: {} as Record<string, { stripe_checkout_session_id: string | null }[] | 'error'>,
  filters: [] as { table: string; op: string; args: unknown[] }[],
  ticket: vi.fn(async (_id: string): Promise<number | null> => null),
  donation: vi.fn(async (_id: string): Promise<number | null> => null),
  order: vi.fn(async (_id: string): Promise<boolean> => false),
  warn: vi.fn(),
  error: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/billing/tickets', () => ({ recordTicketFromSessionId: (id: string) => m.ticket(id) }))
vi.mock('@/lib/billing/space-donation-checkout', () => ({ recordSpaceDonationFromSessionId: (id: string) => m.donation(id) }))
vi.mock('@/lib/commerce/checkout', () => ({ recordCommerceOrderFromSessionId: (id: string) => m.order(id) }))
vi.mock('@/lib/log', () => ({ log: { warn: m.warn, error: m.error, info: vi.fn() }, briefError: (e: unknown) => String(e) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'not', 'gte', 'lte', 'order']) {
        q[op] = (...args: unknown[]) => {
          m.filters.push({ table, op, args })
          return q
        }
      }
      q.limit = async () => (m.rows[table] === 'error' ? { data: null, error: { message: 'down' } } : { data: m.rows[table] ?? [], error: null })
      return q
    },
  }),
}))

import { reconcilePendingSales, RECONCILE_MAX_AGE_MS, RECONCILE_MIN_AGE_MS } from './sales-reconcile'

beforeEach(() => {
  vi.clearAllMocks()
  m.rows = {}
  m.filters = []
})

describe('reconcilePendingSales', () => {
  it('settles a paid session that was still pending, once per session, and logs the repair', async () => {
    m.rows.event_tickets = [{ stripe_checkout_session_id: 'cs_1' }, { stripe_checkout_session_id: 'cs_1' }, { stripe_checkout_session_id: 'cs_2' }]
    m.ticket.mockImplementation(async (id) => (id === 'cs_1' ? 4400 : null))
    const res = await reconcilePendingSales()
    expect(m.ticket.mock.calls.map((c) => c[0])).toEqual(['cs_1', 'cs_2'])
    expect(res).toMatchObject({ checked: 2, repaired: { ticket: 1, donation: 0, order: 0 }, failed: 0, unreadable: [] })
    expect(m.warn).toHaveBeenCalledTimes(1)
    expect(m.warn.mock.calls[0][0]).toBe('sales.reconcile.repaired')
  })

  it('covers donations and shop orders too', async () => {
    m.rows.space_donations = [{ stripe_checkout_session_id: 'cs_d' }]
    m.rows.commerce_orders = [{ stripe_checkout_session_id: 'cs_o' }]
    m.donation.mockResolvedValue(1000)
    m.order.mockResolvedValue(true)
    const res = await reconcilePendingSales()
    expect(res.repaired).toEqual({ ticket: 0, donation: 1, order: 1 })
  })

  it('reads only pending rows inside the window: old enough to have been missed, young enough to still be payable', async () => {
    const now = Date.UTC(2026, 10, 28, 12)
    await reconcilePendingSales({ now })
    const t = m.filters.filter((f) => f.table === 'event_tickets')
    expect(t.find((f) => f.op === 'eq')?.args).toEqual(['status', 'pending'])
    expect(t.find((f) => f.op === 'lte')?.args).toEqual(['created_at', new Date(now - RECONCILE_MIN_AGE_MS).toISOString()])
    expect(t.find((f) => f.op === 'gte')?.args).toEqual(['created_at', new Date(now - RECONCILE_MAX_AGE_MS).toISOString()])
  })

  it('keeps going when one settle throws or one table cannot be read, and says so', async () => {
    m.rows.event_tickets = 'error'
    m.rows.space_donations = [{ stripe_checkout_session_id: 'cs_bad' }, { stripe_checkout_session_id: 'cs_ok' }]
    m.donation.mockImplementation(async (id) => {
      if (id === 'cs_bad') throw new Error('boom')
      return 500
    })
    const res = await reconcilePendingSales()
    expect(res).toMatchObject({ checked: 2, failed: 1, unreadable: ['ticket'], repaired: { donation: 1 } })
    expect(m.error).toHaveBeenCalledTimes(2)
  })

  it('stops on the clock', async () => {
    m.rows.event_tickets = [{ stripe_checkout_session_id: 'cs_1' }]
    const res = await reconcilePendingSales({ exhausted: () => true })
    expect(res.checked).toBe(0)
    expect(m.ticket).not.toHaveBeenCalled()
  })
})
