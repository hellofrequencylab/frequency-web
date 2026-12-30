import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4986: last month's health-line finder's fees go on one Stripe invoice per Space, once.
const H = vi.hoisted(() => ({
  orders: [] as Record<string, unknown>[],
  customer: 'cus_123' as string | null,
  marks: [] as Record<string, unknown>[],
  invoices: [] as Record<string, unknown>[],
  create: vi.fn(async (p: Record<string, unknown>) => ({ id: 'in_1', status: 'draft', total: 0, ...p })),
  item: vi.fn(async () => ({ id: 'ii_1' })),
  del: vi.fn(async (_id: string) => ({ deleted: true })),
  retrieve: vi.fn(async () => ({ id: 'in_1', status: 'draft', total: 550 })),
  finalize: vi.fn(async () => ({ id: 'in_1', status: 'open', total: 550 })),
  flag: true,
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/env/string', () => ({ envFlag: () => H.flag }))
vi.mock('@/lib/billing/stripe', () => ({
  stripe: {
    invoices: {
      list: async (p: { status?: string }) => ({ data: p.status ? H.invoices.filter((i) => i.status === p.status) : H.invoices }),
      create: (p: Record<string, unknown>) => H.create(p),
      finalizeInvoice: () => H.finalize(),
      retrieve: () => H.retrieve(),
    },
    invoiceItems: { create: () => H.item(), list: async () => ({ data: [{ id: 'ii_old' }] }), del: (id: string) => H.del(id) },
  },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let writing = false
      let single = false
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'is', 'lt', 'gt', 'order', 'limit']) q[m] = () => q
      q.update = (v: Record<string, unknown>) => {
        H.marks.push(v)
        writing = true
        return q
      }
      q.maybeSingle = async () => {
        single = true
        return { data: table === 'spaces' ? { stripe_customer_id: H.customer } : { metadata: {} }, error: null }
      }
      q.then = (r: (x: unknown) => void) => r(writing ? { data: [{ id: 'x' }], error: null } : { data: single ? null : H.orders, error: null })
      return q
    },
  }),
}))

import { healthLineFeesOverdue, invoiceHealthLineFees } from './finder-invoice'

const run = () => invoiceHealthLineFees({ limit: 100, exhausted: () => false, now: new Date('2027-01-03T00:00:00Z') })
const KEY = 'space-1:2027-01:usd:b1'
const order = (id: string, fee: number, batch?: string) => ({ id, owner_space_id: 'space-1', platform_fee_cents: fee, currency: 'usd', status: 'paid', metadata: batch ? { fee_batch: batch } : {} })

beforeEach(() => {
  H.orders = [order('o1', 200), order('o2', 350)]
  H.customer = 'cus_123'
  H.marks.length = 0
  H.invoices = []
  H.flag = true
  for (const f of [H.create, H.item, H.del, H.retrieve, H.finalize]) f.mockClear()
})

describe('invoiceHealthLineFees', () => {
  it('bills the sum on one sent invoice, then marks each order', async () => {
    const out = await run()
    expect(out).toMatchObject({ invoiced: 1, ordersBilled: 2 })
    expect(H.create).toHaveBeenCalledWith(expect.objectContaining({ customer: 'cus_123', collection_method: 'send_invoice', days_until_due: 14, pending_invoice_items_behavior: 'exclude' }))
    expect(H.item).toHaveBeenCalledTimes(1)
    expect(H.finalize).toHaveBeenCalledTimes(1)
    const billed = H.marks.filter((m) => 'fee_invoiced' in (m.metadata as Record<string, unknown>))
    expect(billed).toHaveLength(2)
    expect(billed.every((m) => (m.metadata as Record<string, unknown>).fee_invoiced === 'in_1')).toBe(true)
    // The batch is claimed before any invoice exists.
    expect(H.marks.slice(0, 2).every((m) => typeof (m.metadata as Record<string, unknown>).fee_batch === 'string')).toBe(true)
  })

  it('never creates a second invoice for the same batch', async () => {
    H.orders = [order('o1', 200, KEY), order('o2', 350, KEY)]
    H.invoices = [{ id: 'in_0', status: 'open', total: 550, metadata: { health_line_fees: KEY } }]
    const out = await run()
    expect(H.create).not.toHaveBeenCalled()
    expect(out?.invoiced).toBe(1)
  })

  it('adds the missing line to an empty draft left by a failed pass, then finalizes', async () => {
    H.orders = [order('o1', 200, KEY), order('o2', 350, KEY)]
    H.invoices = [{ id: 'in_1', status: 'draft', total: 0, metadata: { health_line_fees: KEY } }]
    const out = await run()
    expect(H.create).not.toHaveBeenCalled()
    expect(H.item).toHaveBeenCalledTimes(1)
    expect(H.finalize).toHaveBeenCalledTimes(1)
    expect(out?.ordersBilled).toBe(2)
  })

  it('never marks orders against an invoice for another amount', async () => {
    H.orders = [order('o1', 200, KEY), order('o2', 350, KEY)]
    H.invoices = [{ id: 'in_0', status: 'open', total: 999, metadata: { health_line_fees: KEY } }]
    const out = await run()
    expect(out?.failed).toBe(1)
    expect(H.marks).toHaveLength(0)
  })

  it('bills a straggler after a finished invoice on an invoice of its own', async () => {
    H.invoices = [{ id: 'in_0', status: 'open', total: 550, metadata: { health_line_fees: KEY } }]
    H.orders = [order('o3', 550)]
    const out = await run()
    expect(H.create).toHaveBeenCalledTimes(1)
    expect((H.create.mock.calls[0][0].metadata as Record<string, string>).health_line_fees).not.toBe(KEY)
    expect(out?.invoiced).toBe(1)
  })

  it('leaves out a batch order refunded before billing', async () => {
    H.orders = [order('o1', 200, KEY), { ...order('o2', 350, KEY), status: 'refunded' }]
    H.invoices = [{ id: 'in_1', status: 'draft', total: 0, metadata: { health_line_fees: KEY } }]
    H.retrieve.mockResolvedValueOnce({ id: 'in_1', status: 'draft', total: 200 })
    H.retrieve.mockResolvedValueOnce({ id: 'in_1', status: 'draft', total: 200 })
    H.finalize.mockResolvedValueOnce({ id: 'in_1', status: 'open', total: 200 })
    const out = await run()
    expect(out?.failed).toBe(0)
    expect(out?.invoiced).toBe(1)
  })

  it('replaces a draft line that still bills an order refunded since', async () => {
    H.orders = [order('o1', 200, KEY), { ...order('o2', 350, KEY), status: 'refunded' }]
    H.invoices = [{ id: 'in_1', status: 'draft', total: 550, metadata: { health_line_fees: KEY } }]
    H.retrieve.mockResolvedValueOnce({ id: 'in_1', status: 'draft', total: 200 })
    H.retrieve.mockResolvedValueOnce({ id: 'in_1', status: 'draft', total: 200 })
    H.finalize.mockResolvedValueOnce({ id: 'in_1', status: 'open', total: 200 })
    const out = await run()
    expect(H.del).toHaveBeenCalledWith('ii_old')
    expect(H.item).toHaveBeenCalledTimes(1)
    expect(out?.failed).toBe(0)
  })

  it('passes over a finished invoice left empty by an overlapping pass and bills on a fresh one', async () => {
    H.orders = [order('o1', 200, KEY), order('o2', 350, KEY)]
    H.invoices = [{ id: 'in_dead', status: 'paid', total: 0, metadata: { health_line_fees: KEY } }]
    const out = await run()
    expect(H.create).toHaveBeenCalledTimes(1)
    expect(out?.failed).toBe(0)
    expect(out?.ordersBilled).toBe(2)
  })

  it('waits when the Space has no Stripe customer', async () => {
    H.customer = null
    expect((await run())?.skippedNoCustomer).toBe(1)
    expect(H.create).not.toHaveBeenCalled()
  })

  it('does nothing while switched off', async () => {
    H.flag = false
    expect(await run()).toBeNull()
  })
})

describe('healthLineFeesOverdue', () => {
  it('is true only for an open fee invoice past its due date', async () => {
    const past = Math.floor(Date.now() / 1000) - 86_400
    H.invoices = [{ id: 'in_9', status: 'open', due_date: past, metadata: { health_line_fees: 'k', space_id: 'space-1' } }]
    expect(await healthLineFeesOverdue('space-1')).toBe(true)
    expect(await healthLineFeesOverdue('space-2')).toBe(false)
    H.invoices = [{ id: 'in_9', status: 'open', due_date: past + 2 * 86_400, metadata: { health_line_fees: 'k', space_id: 'space-1' } }]
    expect(await healthLineFeesOverdue('space-1')).toBe(false)
  })
})
