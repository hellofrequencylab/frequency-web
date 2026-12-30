import { describe, it, expect, vi, beforeEach } from 'vitest'
import type Stripe from 'stripe'

// COMMERCE CHECKOUT + REFUND (lib/commerce/checkout.ts). MONEY CODE. Three locks from scan L6
// (2026-09-05), each written against the fake-client pattern of ./orders.test.ts:
//   L6-03  createCommerceCheckout writes the pending order + items BEFORE the Stripe session, checks
//          every write, and never hands out a URL for an order that does not exist.
//   L6-08  a policy PARTIAL refund is recorded as partial: status kept, refunded_at stamped once,
//          ledger reversal pro-rated; the charge.refunded webhook understands partials too.
//   L6-16  a FULL refund restores tracked stock once per order. LIVE-161 (2026-09-06) moved that
//          restore into restore_commerce_stock_atomic: one RPC, one transaction, no app-side
//          compare-and-swap loop and no separate marker write to race.
// The admin client is a scripted fake: every builder call is recorded (table, op, payload, filters)
// and resolved by a per-test handler, so the assertions read the WRITES, not the return values.

interface Call {
  table: string
  op: 'select' | 'insert' | 'update' | 'delete' | 'rpc'
  payload?: unknown
  filters: [string, string, unknown][]
  single?: boolean
}

const state = vi.hoisted(() => {
  const calls: Call[] = []
  const events: string[] = []
  let handler: (call: Call) => { data?: unknown; error?: { message: string } | null } = () => ({})
  return {
    calls,
    events,
    setHandler(h: typeof handler) {
      handler = h
    },
    run(call: Call) {
      calls.push(call)
      events.push(`${call.op}:${call.table}`)
      const out = handler(call)
      if (out.data === undefined && !out.error && call.table === 'rpc:claim_commerce_settlement') return { data: { state: 'claimed', steps: {} }, error: null }
      if (out.data === undefined && !out.error && call.table === 'rpc:advance_commerce_settlement') return { data: true, error: null }
      return { data: out.data === undefined ? (call.single ? null : []) : out.data, error: out.error ?? null }
    },
    reset() {
      calls.length = 0
      events.length = 0
      handler = () => ({})
    },
  }
})

const stripeFake = vi.hoisted(() => ({
  checkout: {
    sessions: {
      create: vi.fn(),
      expire: vi.fn(),
      retrieve: vi.fn(),
    },
  },
  refunds: { create: vi.fn(), list: vi.fn() },
}))

const ledger = vi.hoisted(() => ({ recordFinancialTransaction: vi.fn(async (_row: Record<string, unknown>) => {}) }))
const booking = vi.hoisted(() => ({
  confirmBookingByOrder: vi.fn(async () => {}),
  cancelBookingByOrder: vi.fn(async () => {}),
}))
const tierGate = vi.hoisted(() => ({
  checkJourneyTier: vi.fn(async (): Promise<{ ok: true } | { ok: false; error: string; href: string | null }> => ({
    ok: true,
  })),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const call: Call = { table, op: 'select', filters: [] }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const b: any = {
        select: () => b,
        insert: (v: unknown) => {
          call.op = 'insert'
          call.payload = v
          return b
        },
        update: (v: unknown) => {
          call.op = 'update'
          call.payload = v
          return b
        },
        delete: () => {
          call.op = 'delete'
          return b
        },
        eq: (k: string, v: unknown) => {
          call.filters.push(['eq', k, v])
          return b
        },
        in: (k: string, v: unknown) => {
          call.filters.push(['in', k, v])
          return b
        },
        is: (k: string, v: unknown) => {
          call.filters.push(['is', k, v])
          return b
        },
        neq: () => b,
        gte: () => b,
        order: () => b,
        limit: () => b,
        maybeSingle: () => {
          call.single = true
          return b
        },
        then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
          Promise.resolve(state.run(call)).then(resolve, reject),
      }
      return b
    },
    rpc: (name: string, args: unknown) => {
      const call: Call = { table: `rpc:${name}`, op: 'rpc', payload: args, filters: [] }
      return Promise.resolve(state.run(call))
    },
  }),
}))
vi.mock('@/lib/billing/stripe', () => ({ stripe: stripeFake, appUrl: () => 'https://app.test' }))
vi.mock('@/lib/billing/connect', () => ({
  getConnectStatus: vi.fn(async () => ({ accountId: 'acct_1', ready: true })),
  payoutsLive: vi.fn(async () => true),
}))
vi.mock('@/lib/billing/fees', () => ({
  spaceTakeRateCents: vi.fn(async () => 0),
  memberTakeRateCents: vi.fn(async () => 0),
}))
vi.mock('./order-source', () => ({ classifyOrderSource: vi.fn(async () => ({ source: 'self', attributionRef: null })) }))
vi.mock('@/lib/pricing/network-world', () => ({ effectiveOrderSource: (s: string) => s }))
vi.mock('@/lib/spaces/booking', () => booking)
vi.mock('@/lib/finance/record', () => ledger)
// The role gate. Production truth since OWN-046 (2026-09-08): EVERY owner kind may take payments.
// This mock previously defaulted `profile` to false and carried an `allowProfile` escape hatch so
// the individual-seller branch of resolveCharge could be exercised at all — that branch was
// unreachable from this entry point. It is reachable now, so the hatch is gone and the mock states
// the real predicate. A mock that disagrees with production is a test that proves nothing.
vi.mock('./selling', () => ({
  canTakePayments: (k: string) => k === 'space' || k === 'platform' || k === 'profile',
}))
vi.mock('./variants', () => ({ getVariantsByIds: vi.fn(async () => new Map()) }))
vi.mock('./journey-fulfilment', () => ({
  enrolByOrder: vi.fn(async () => {}),
  revokeJourneyByOrder: vi.fn(async () => {}),
}))
vi.mock('@/lib/journeys/tier-gate', () => tierGate)
vi.mock('./order-receipt', () => ({ sendOrderReceipts: vi.fn(async () => {}) }))
const cartStore = vi.hoisted(() => ({ takePaidOutOfStoredCart: vi.fn(async (_profileId: string, _paid: unknown[]) => {}) }))
vi.mock('./cart-store', () => cartStore)

import {
  createCommerceCheckout,
  recordCommerceOrderFromSession,
  recordCommerceOrderFromSessionId,
  abandonCommerceOrderFromSession,
  closePendingBookingCheckout,
  refundCommerceOrder,
  runOrderRefund,
  recordCommerceRefund,
  recordCommerceRefundFromCharge,
} from './checkout'

const PRODUCT = {
  id: 'p1',
  owner_kind: 'platform',
  owner_profile_id: null,
  owner_space_id: null,
  entity_id: 'ent-1',
  title: 'Tee',
  price_cents: 1000,
  currency: 'usd',
  stock: 5,
  status: 'active',
}

// Supply just the provider fields consumed by the offline deposit scenarios.
function depositSession(fields: Pick<Stripe.Checkout.Session, 'id' | 'payment_status' | 'metadata'> &
  Partial<Stripe.Checkout.Session>): Stripe.Checkout.Session {
  return fields as Stripe.Checkout.Session
}

function firstCall(pred: (c: Call) => boolean): Call | undefined {
  return state.calls.find(pred)
}
function hasFilter(c: Call, op: string, k: string, v?: unknown): boolean {
  return c.filters.some((f) => f[0] === op && f[1] === k && (v === undefined || JSON.stringify(f[2]) === JSON.stringify(v)))
}

beforeEach(() => {
  state.reset()
  vi.clearAllMocks()
  tierGate.checkJourneyTier.mockResolvedValue({ ok: true })
  stripeFake.checkout.sessions.create.mockImplementation(async () => ({ id: 'cs_1', url: 'https://stripe.test/cs_1' }))
  stripeFake.checkout.sessions.expire.mockImplementation(async () => ({}))
  stripeFake.refunds.list.mockResolvedValue({ data: [], has_more: false })
  stripeFake.refunds.create.mockImplementation(async (args) => ({
    id: 're_1', amount: args.amount ?? (args.payment_intent === 'pi_split' ? 3000 : args.payment_intent === 'pi_dest' ? 2000 : 1000),
    payment_intent: args.payment_intent, status: 'succeeded',
  }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

// ── L6-03 ────────────────────────────────────────────────────────────────────────────────────────

describe('createCommerceCheckout — the order exists before Stripe can take money (L6-03)', () => {
  const input = { items: [{ productId: 'p1', qty: 2 }], buyerProfileId: 'buyer-1' }

  function happyHandler(overrides: Partial<Record<string, (c: Call) => { data?: unknown; error?: { message: string } | null }>> = {}) {
    state.setHandler((c) => {
      if (c.table === 'commerce_products' && c.op === 'select') return { data: [PRODUCT] }
      if (c.table === 'commerce_orders' && c.op === 'insert') return overrides.orderInsert?.(c) ?? { data: { id: 'o1' } }
      if (c.table === 'commerce_order_items' && c.op === 'insert') return overrides.itemsInsert?.(c) ?? { data: [] }
      if (c.table === 'commerce_orders' && c.op === 'update') {
        const patch = c.payload as Record<string, unknown>
        if ('stripe_checkout_session_id' in patch) return overrides.link?.(c) ?? { data: [{ id: 'o1' }] }
        return { data: [{ id: 'o1' }] }
      }
      return {}
    })
  }

  it('inserts the pending order + items FIRST, then creates the session carrying order_id, then links it', async () => {
    happyHandler()
    const res = await createCommerceCheckout(input)
    expect(res).toEqual({ url: 'https://stripe.test/cs_1', orderId: 'o1' })

    // Order of operations, by the recorded event stream: order insert → items insert → (Stripe) → link.
    const orderIdx = state.events.indexOf('insert:commerce_orders')
    const itemsIdx = state.events.indexOf('insert:commerce_order_items')
    const linkIdx = state.events.indexOf('update:commerce_orders')
    expect(orderIdx).toBeGreaterThanOrEqual(0)
    expect(itemsIdx).toBeGreaterThan(orderIdx)
    expect(linkIdx).toBeGreaterThan(itemsIdx)
    // The pending row is written WITHOUT a session id (there is none yet), status pending.
    const orderInsert = firstCall((c) => c.table === 'commerce_orders' && c.op === 'insert')!
    const row = orderInsert.payload as Record<string, unknown>
    expect(row.status).toBe('pending')
    expect(row.amount_cents).toBe(2000)
    expect('stripe_checkout_session_id' in row).toBe(false)
    // The session was created AFTER the items insert and carries the order id in both metadata slots.
    expect(stripeFake.checkout.sessions.create).toHaveBeenCalledTimes(1)
    const args = stripeFake.checkout.sessions.create.mock.calls[0][0] as Stripe.Checkout.SessionCreateParams
    expect(args.metadata).toEqual({ kind: 'commerce_order', buyer_profile_id: 'buyer-1', order_id: 'o1' })
    // The link is a CHECKED conditional update on the pending row, and it is what the webhook keys on.
    const link = firstCall((c) => c.table === 'commerce_orders' && c.op === 'update')!
    expect(link.payload).toEqual({ stripe_checkout_session_id: 'cs_1' })
    expect(hasFilter(link, 'eq', 'id', 'o1')).toBe(true)
    expect(hasFilter(link, 'eq', 'status', 'pending')).toBe(true)
    expect(stripeFake.checkout.sessions.expire).not.toHaveBeenCalled()
  })

  it('a failed order insert returns the error shape and NEVER creates a Stripe session', async () => {
    happyHandler({ orderInsert: () => ({ data: null, error: { message: 'rls' } }) })
    const res = await createCommerceCheckout(input)
    expect(res.url).toBeUndefined()
    expect(res.error).toMatch(/Could not start checkout/)
    expect(stripeFake.checkout.sessions.create).not.toHaveBeenCalled()
    expect(firstCall((c) => c.table === 'commerce_order_items')).toBeUndefined()
  })

  it('a failed items insert marks the order failed (guarded on pending) and creates no session', async () => {
    happyHandler({ itemsInsert: () => ({ error: { message: 'fk' } }) })
    const res = await createCommerceCheckout(input)
    expect(res.error).toMatch(/Could not start checkout/)
    expect(stripeFake.checkout.sessions.create).not.toHaveBeenCalled()
    const failed = firstCall((c) => c.table === 'commerce_orders' && c.op === 'update')!
    expect(failed.payload).toEqual({ status: 'failed', metadata: { checkout_failure: 'items_insert_failed' } })
    expect(hasFilter(failed, 'eq', 'id', 'o1')).toBe(true)
    expect(hasFilter(failed, 'eq', 'status', 'pending')).toBe(true)
  })

  it('a Stripe failure marks the order failed and returns an error (no dangling pending row)', async () => {
    happyHandler()
    stripeFake.checkout.sessions.create.mockRejectedValueOnce(new Error('stripe down'))
    const res = await createCommerceCheckout(input)
    expect(res.error).toMatch(/Could not start checkout/)
    const failed = firstCall((c) => c.table === 'commerce_orders' && c.op === 'update')!
    expect((failed.payload as { status: string }).status).toBe('failed')
    expect((failed.payload as { metadata: { checkout_failure: string } }).metadata.checkout_failure).toBe('stripe_session_failed')
  })

  it('a failed session link expires the session (so it can never be paid into a void) and marks the order failed', async () => {
    happyHandler({ link: () => ({ data: [], error: { message: 'timeout' } }) })
    const res = await createCommerceCheckout(input)
    expect(res.error).toMatch(/Could not start checkout/)
    expect(stripeFake.checkout.sessions.expire).toHaveBeenCalledWith('cs_1')
    const updates = state.calls.filter((c) => c.table === 'commerce_orders' && c.op === 'update')
    expect(updates.map((u) => (u.payload as { status?: string }).status)).toEqual([undefined, 'failed'])
  })
})

// ── L6-08 ────────────────────────────────────────────────────────────────────────────────────────

const PAID_ORDER = {
  id: 'o1',
  owner_kind: 'platform',
  status: 'paid',
  amount_cents: 1000,
  stripe_payment_intent_id: 'pi_1',
  refunded_at: null,
}
const REFUND_ROW = {
  id: 'o1',
  owner_kind: 'platform',
  entity_id: 'ent-1',
  amount_cents: 1000,
  platform_fee_cents: 0,
  buyer_profile_id: 'buyer-1',
  currency: 'usd',
  metadata: {},
}

describe('refundCommerceOrder — a policy PARTIAL refund is recorded as partial (L6-08)', () => {
  function bookingHandler(opts: { feePct?: number; stampRows?: unknown[]; refundedAt?: string | null } = {}) {
    state.setHandler((c) => {
      if (c.table === 'notification_queue' && c.op === 'select') {
        const queued = state.calls.find(call => call.table === 'notification_queue' && call.op === 'insert')
        return { data: { status: 'processing', ...(queued?.payload as object) } }
      }
      if (c.table === 'commerce_orders' && c.op === 'select' && hasFilter(c, 'eq', 'id', 'o1')) {
        return { data: { ...PAID_ORDER, ...REFUND_ROW, refunded_at: opts.refundedAt ?? null } }
      }
      if (c.table === 'commerce_orders' && c.op === 'select' && hasFilter(c, 'eq', 'stripe_payment_intent_id', 'pi_1')) {
        return { data: { id: 'o1', amount_cents: 1000 } }
      }
      // A booking one hour out, on a service with a 50% fee inside a 24h window → refund 50%.
      if (c.table === 'space_bookings') {
        return { data: { starts_at: new Date(Date.now() + 3_600_000).toISOString(), product_id: 'svc-1' } }
      }
      if (c.table === 'commerce_products') {
        return { data: { product_kind: 'service', metadata: { service: { noShowFeePct: opts.feePct ?? 50, cancellationWindowHours: 24 } } } }
      }
      if (c.table === 'commerce_orders' && c.op === 'update') return { data: opts.stampRows ?? [{ id: 'o1' }] }
      return {}
    })
  }

  it('does not attempt a zero-value refund under a 100 percent late fee', async () => {
    bookingHandler({ feePct: 100 })
    expect(await refundCommerceOrder('o1')).toEqual({ ok: true })
    expect(stripeFake.refunds.create).not.toHaveBeenCalled()
    expect(ledger.recordFinancialTransaction).not.toHaveBeenCalled()
  })

  it('sends back the part a seller chose, not the policy amount, and leaves the booking standing (LIVE-4730)', async () => {
    bookingHandler()
    stripeFake.refunds.create.mockResolvedValueOnce({ amount: 200, status: 'succeeded', payment_intent: 'pi_1' } as never)
    expect(await refundCommerceOrder('o1', { part: { amountCents: 200, remainingCents: 1000 } })).toEqual({ ok: true })
    expect(stripeFake.refunds.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 200 }), expect.anything())
    const stamp = state.calls.find((c) => c.table === 'commerce_orders' && c.op === 'update')
    expect(stamp?.payload).toMatchObject({ metadata: { refund: { kind: 'partial', refunded_cents: 200, release_booking: false } } })
  })

  it.each([
    { amountCents: 0, remainingCents: 1000 },
    { amountCents: 1001, remainingCents: 1000 },
    { amountCents: 1.5, remainingCents: 1000 },
    { amountCents: Number.NaN, remainingCents: 1000 },
    { amountCents: 200, remainingCents: 800 },
  ])('refuses a part that is not on this order, or was chosen on a stale page: %o', async (part) => {
    bookingHandler()
    expect(await refundCommerceOrder('o1', { part })).toHaveProperty('error')
    expect(stripeFake.refunds.create).not.toHaveBeenCalled()
  })

  it('reuses the refund key after losing the response to a partial refund', async () => {
    bookingHandler()
    stripeFake.refunds.create.mockRejectedValueOnce(new Error('lost response'))
    expect(await refundCommerceOrder('o1')).toHaveProperty('error')
    expect(await refundCommerceOrder('o1')).toEqual({ ok: true })
    expect(stripeFake.refunds.create.mock.calls.map(args => args[1]?.idempotencyKey)).toEqual([
      'commerce-refund:o1:0:500', 'commerce-refund:o1:0:500',
    ])
  })

  it('replays the queued policy amount after a lost response, without requesting more money', async () => {
    bookingHandler()
    stripeFake.refunds.create.mockRejectedValueOnce(Error('lost response'))
    expect(await refundCommerceOrder('o1')).toHaveProperty('error')
    const queued = state.calls.find(c => c.table === 'notification_queue' && c.op === 'insert')
    const job = queued?.payload as { payload: Record<string, unknown> }
    expect(job).toMatchObject({ kind: 'commerce_order_refund', payload: { target: 500, prior: 0, orderId: 'o1' } })
    stripeFake.refunds.list.mockResolvedValueOnce({ data: [{ payment_intent: 'pi_1', amount: 500, status: 'succeeded' }], has_more: false })
    await runOrderRefund(job.payload)
    expect(stripeFake.refunds.create).toHaveBeenCalledTimes(1)
    expect(ledger.recordFinancialTransaction).toHaveBeenCalledWith(expect.objectContaining({ amountCents: -500 }))
    await expect(runOrderRefund({ ...job.payload, space: 'different' })).rejects.toThrow(/review/)
  })

  it('keeps unconfirmed processor results out of the refund ledger', async () => {
    bookingHandler()
    stripeFake.refunds.create.mockResolvedValueOnce({ payment_intent: 'pi_1', amount: 500, status: 'pending' })
    expect(await refundCommerceOrder('o1')).toHaveProperty('error')
    expect(ledger.recordFinancialTransaction).not.toHaveBeenCalled()
    expect(booking.cancelBookingByOrder).not.toHaveBeenCalled()
  })

  it('sends the partial amount to Stripe, keeps the status, stamps refunded_at once, reverses only the refunded share', async () => {
    bookingHandler()
    const res = await refundCommerceOrder('o1')
    expect(res).toEqual({ ok: true })
    expect(stripeFake.refunds.create).toHaveBeenCalledTimes(1)
    expect((stripeFake.refunds.create.mock.calls[0][0] as { amount?: number }).amount).toBe(500)

    const updates = state.calls.filter((c) => c.table === 'commerce_orders' && c.op === 'update')
    expect(updates).toHaveLength(1)
    const stamp = updates[0]
    const patch = stamp.payload as { status?: string; refunded_at: string; metadata: { refund: Record<string, unknown> } }
    // NOT flipped to 'refunded': the schema has no partial state, so the settled status stands.
    expect(patch.status).toBeUndefined()
    expect(typeof patch.refunded_at).toBe('string')
    expect(patch.metadata.refund).toMatchObject({ kind: 'partial', refunded_cents: 500, retained_cents: 500, revenue_reversed_cents: 500 })
    // The once-only guard: status still settled AND no partial recorded yet (SCAN-714: the guard is
    // the partial record, not refunded_at, so a later cumulative partial can still land).
    expect(hasFilter(stamp, 'in', 'status', ['paid', 'fulfilled'])).toBe(true)
    expect(hasFilter(stamp, 'is', 'metadata->refund', null)).toBe(true)
    // Ledger: the refunded share only, on its own idempotency key (keyed on the cumulative amount).
    expect(ledger.recordFinancialTransaction).toHaveBeenCalledTimes(1)
    expect(ledger.recordFinancialTransaction.mock.calls[0][0]).toMatchObject({
      revenueType: 'refund',
      amountCents: -500,
      idempotencyKey: 'commerce_order-refund:o1:partial:500',
    })
    // The policy cancel releases the slot.
    expect(booking.cancelBookingByOrder).toHaveBeenCalledWith('o1', { strict: true })
  })

  it('a second call on the partially refunded order is a no-op (refunded_at is the guard), never a second Stripe refund', async () => {
    bookingHandler({ refundedAt: '2026-09-05T00:00:00.000Z' })
    const res = await refundCommerceOrder('o1')
    expect(res).toEqual({ ok: true })
    expect(stripeFake.refunds.create).not.toHaveBeenCalled()
    expect(ledger.recordFinancialTransaction).not.toHaveBeenCalled()
  })

  // SCAN-714: a partial on record is money still owed, not a finished refund. A dispute approved after
  // a $5 goodwill partial used to close as "Approved and refunded" with no Stripe call.
  it('a full refund AFTER a recorded partial sends the remainder to Stripe and completes the refund', async () => {
    stripeFake.refunds.list.mockResolvedValueOnce({ data: [{ payment_intent: 'pi_1', amount: 500, status: 'succeeded' }], has_more: false })
    const partial = { kind: 'partial', refunded_cents: 500, retained_cents: 500, revenue_reversed_cents: 500, recorded_at: '2026-09-05T00:00:00.000Z' }
    state.setHandler((c) => {
      if (c.table === 'commerce_orders' && c.op === 'select' && hasFilter(c, 'eq', 'id', 'o1')) {
        return { data: { ...PAID_ORDER, ...REFUND_ROW, refunded_at: partial.recorded_at, metadata: { refund: partial } } }
      }
      if (c.table === 'commerce_orders' && c.op === 'select' && hasFilter(c, 'eq', 'stripe_payment_intent_id', 'pi_1')) {
        return { data: { id: 'o1', amount_cents: 1000 } }
      }
      if (c.table === 'commerce_orders' && c.op === 'update') return { data: [{ id: 'o1' }] }
      return {}
    })
    const res = await refundCommerceOrder('o1')
    expect(res).toEqual({ ok: true })
    expect(stripeFake.refunds.create).toHaveBeenCalledTimes(1)
    // The remainder, not the whole order and not nothing.
    expect((stripeFake.refunds.create.mock.calls[0][0] as { amount?: number }).amount).toBe(500)
    // Recorded as a FULL refund: the order flips to refunded.
    const flips = state.calls.filter(
      (c) => c.table === 'commerce_orders' && c.op === 'update' && (c.payload as { status?: string }).status === 'refunded',
    )
    expect(flips).toHaveLength(1)
  })

  it('the charge.refunded webhook for that same partial refund records nothing twice', async () => {
    bookingHandler({ stampRows: [] }) // the guard finds refunded_at already set → zero rows stamped
    await recordCommerceRefundFromCharge({ amount: 1000, amount_refunded: 500, payment_intent: 'pi_1' } as unknown as Stripe.Charge)
    // It took the partial path (no status flip was even attempted)...
    const flips = state.calls.filter(
      (c) => c.table === 'commerce_orders' && c.op === 'update' && (c.payload as { status?: string }).status === 'refunded',
    )
    expect(flips).toHaveLength(0)
    // ...and with zero rows stamped, no ledger row and no booking release.
    expect(ledger.recordFinancialTransaction).not.toHaveBeenCalled()
    expect(booking.cancelBookingByOrder).not.toHaveBeenCalled()
  })

  it('re-reads a racing stock marker and retries a failed partial ledger entry with the same key', async () => {
    let metadata: Record<string, unknown> = {}
    let writes = 0
    state.setHandler(c => {
      if (c.table !== 'commerce_orders') return {}
      if (c.op === 'select') return { data: { ...PAID_ORDER, ...REFUND_ROW, metadata } }
      if (++writes === 1) {
        expect(hasFilter(c, 'is', 'metadata->>inventory_decremented', null)).toBe(true)
        metadata = { inventory_decremented: true }
        return { data: [] }
      }
      expect(hasFilter(c, 'eq', 'metadata->>inventory_decremented', 'true')).toBe(true)
      metadata = (c.payload as { metadata: Record<string, unknown> }).metadata
      return { data: [{ id: 'o1' }] }
    })
    ledger.recordFinancialTransaction.mockRejectedValueOnce(new Error('ledger outage'))
    await expect(recordCommerceRefund('pi_1', { refundedCents: 500 })).rejects.toThrow('ledger outage')
    await recordCommerceRefund('pi_1', { refundedCents: 500 })
    expect(metadata).toMatchObject({ inventory_decremented: true, refund: { refunded_cents: 500 } })
    expect(writes).toBe(2)
    expect(ledger.recordFinancialTransaction.mock.calls.map(([row]) => row.idempotencyKey)).toEqual([
      'commerce_order-refund:o1:partial:500', 'commerce_order-refund:o1:partial:500',
    ])
    expect(firstCall(c => c.table === 'rpc:restore_commerce_stock_atomic')).toBeUndefined()
  })

  it('a later FULL refund reverses only the revenue the partial did not already reverse', async () => {
    state.setHandler((c) => {
      if (c.table === 'commerce_orders' && c.op === 'update' && (c.payload as { status?: string }).status === 'refunded') {
        return {
          data: [
            {
              ...REFUND_ROW,
              metadata: { refund: { kind: 'partial', refunded_cents: 500, retained_cents: 500, revenue_reversed_cents: 500 } },
            },
          ],
        }
      }
      return {}
    })
    await recordCommerceRefundFromCharge({ amount: 1000, amount_refunded: 1000, payment_intent: 'pi_1' } as unknown as Stripe.Charge)
    expect(ledger.recordFinancialTransaction).toHaveBeenCalledTimes(1)
    expect(ledger.recordFinancialTransaction.mock.calls[0][0]).toMatchObject({
      amountCents: -500,
      idempotencyKey: 'commerce_order-refund:o1',
    })
  })
})

// ── L6-16 ────────────────────────────────────────────────────────────────────────────────────────

describe('recordCommerceRefund — a full refund puts tracked stock back on the shelf, atomically (L6-16 / LIVE-161)', () => {
  // LIVE-161 (2026-09-06): the restore used to be, per item, a stock read + a compare-and-swap
  // write retried five times, then a fourth request stamping metadata.inventory_restored. That is
  // four round trips over a money path, and it could exhaust its retries and drop the units.
  // It is now ONE call to restore_commerce_stock_atomic (migration 20270345001600), which owns the
  // idempotency check, both increments and the marker inside one transaction under a for-update
  // lock on the order. These tests assert the CALL and the absence of the old table traffic —
  // whether the SQL restores the right rows is proven in the migration, against Postgres.
  function handler(opts: { rpcError?: { message: string } } = {}) {
    state.setHandler((c) => {
      if (c.table === 'commerce_orders' && c.op === 'update' && (c.payload as { status?: string }).status === 'refunded') {
        return { data: [{ ...REFUND_ROW, metadata: { inventory_decremented: true } }] }
      }
      if (c.table === 'rpc:restore_commerce_stock_atomic' && opts.rpcError) return { error: opts.rpcError }
      return {}
    })
  }

  it('hands the whole restore to ONE atomic RPC, keyed on the order it just flipped', async () => {
    handler()
    await recordCommerceRefund('pi_1')
    const flip = firstCall((c) => c.table === 'commerce_orders' && (c.payload as { status?: string })?.status === 'refunded')
    expect(flip).toBeDefined()
    const rpc = firstCall((c) => c.table === 'rpc:restore_commerce_stock_atomic')!
    expect(rpc.payload).toEqual({ _order: 'o1' })
    // The ledger reversal and the booking release still happen.
    expect(ledger.recordFinancialTransaction).toHaveBeenCalledTimes(1)
    expect(booking.cancelBookingByOrder).toHaveBeenCalledWith('o1', { strict: true })
  })

  it('no longer reads or writes stock from the app at all — no item walk, no compare-and-swap, no marker write', async () => {
    handler()
    await recordCommerceRefund('pi_1')
    // The four round trips the RPC replaced. Any of these coming back means the race came back.
    expect(firstCall((c) => c.table === 'commerce_order_items')).toBeUndefined()
    expect(firstCall((c) => c.table === 'commerce_products')).toBeUndefined()
    expect(firstCall((c) => c.table === 'commerce_variants')).toBeUndefined()
    expect(
      firstCall((c) => c.table === 'commerce_orders' && c.op === 'update' && 'metadata' in (c.payload as object)),
    ).toBeUndefined()
  })

  it('a failed restore rejects so verified redelivery can repair it', async () => {
    handler({ rpcError: { message: 'deadlock detected' } })
    await expect(recordCommerceRefund('pi_1')).rejects.toThrow('stock restore failed: deadlock detected')
  })

  it('a redelivered charge.refunded flips nothing and therefore restores nothing (exactly once)', async () => {
    state.setHandler(() => ({})) // the flip finds no paid/fulfilled row
    await recordCommerceRefund('pi_1')
    expect(firstCall((c) => c.table === 'rpc:restore_commerce_stock_atomic')).toBeUndefined()
    expect(ledger.recordFinancialTransaction).not.toHaveBeenCalled()
  })
})

// ── SCAN-539 ─────────────────────────────────────────────────────────────────────────────────────
// resolveCharge reads the seller's REAL `profiles.membership_tier` to pick the take-rate rung (free
// Member 10%, Crew 8%). A PostgREST failure arrives in `error`, not as a throw, so the unchecked read
// fell through as `sellerTier = null` and billed a Crew seller the free rung's 10% on a rate they had
// paid to buy down to 8%. DIRECTION: fail CLOSED on the TRANSACTION — refuse rather than take real
// money at a rate we could not verify. A genuinely absent row (no error) still prices at the free rung.

describe('createCommerceCheckout — an unreadable seller tier never charges an unverified rate (SCAN-539)', () => {
  const PROFILE_PRODUCT = {
    ...PRODUCT,
    owner_kind: 'profile',
    owner_profile_id: 'seller-1',
    owner_space_id: null,
  }
  const input = { items: [{ productId: 'p1', qty: 2 }], buyerProfileId: 'buyer-1' }

  function handler(profilesResult: { data?: unknown; error?: { message: string } | null }) {
    state.setHandler((c) => {
      if (c.table === 'commerce_products' && c.op === 'select') return { data: [PROFILE_PRODUCT] }
      if (c.table === 'profiles' && c.op === 'select') return profilesResult
      if (c.table === 'commerce_orders' && c.op === 'insert') return { data: { id: 'o1' } }
      if (c.table === 'commerce_order_items' && c.op === 'insert') return { data: [] }
      if (c.table === 'commerce_orders' && c.op === 'update') return { data: [{ id: 'o1' }] }
      return {}
    })
  }

  it('refuses the checkout, writes no order and opens no session', async () => {
    handler({ data: null, error: { message: '57014 statement timeout' } })

    const res = await createCommerceCheckout(input)

    expect(res.url).toBeUndefined()
    expect(res.error).toMatch(/Could not start checkout/)
    expect(stripeFake.checkout.sessions.create).not.toHaveBeenCalled()
    // The refusal happens in fee resolution, BEFORE the pending order is written.
    expect(state.events).not.toContain('insert:commerce_orders')
  })

  it('still sells on a clean read (the guard bites only on an unreadable tier)', async () => {
    handler({ data: { membership_tier: 'crew' } })

    const res = await createCommerceCheckout(input)

    expect(res.url).toBe('https://stripe.test/cs_1')
    expect(stripeFake.checkout.sessions.create).toHaveBeenCalledTimes(1)
  })
})

// ── LIVE-346 ────────────────────────────────────────────────────────────────────────────────────
// Physical goods had no Stripe shipping collection and no in-app address form. The pending order
// stored `input.shipping ?? {}`. A physical cart now asks Stripe for an address and writes it on
// settle. Intangible carts stay on-page.

describe('createCommerceCheckout — physical goods collect a Stripe shipping address (LIVE-346)', () => {
  function handler(product: Record<string, unknown>) {
    state.setHandler((c) => {
      if (c.table === 'commerce_products' && c.op === 'select') return { data: [product] }
      if (c.table === 'commerce_orders' && c.op === 'insert') return { data: { id: 'o1' } }
      if (c.table === 'commerce_order_items' && c.op === 'insert') return { data: [] }
      if (c.table === 'commerce_orders' && c.op === 'update') return { data: [{ id: 'o1' }] }
      return {}
    })
  }

  // SCAN-1461 (owner 2026-12-01: one-page checkout for products, no Stripe page). Rewritten from the
  // LIVE-346 pin that sent a physical cart to hosted Checkout: the address is now Stripe's Shipping
  // Address Element on our own form, and Stripe still validates it through the session.
  it('asks Stripe for a shipping address on a physical cart and keeps the on-page form', async () => {
    handler({ ...PRODUCT, product_kind: 'physical' })
    stripeFake.checkout.sessions.create.mockImplementationOnce(async () => ({
      id: 'cs_1',
      url: null,
      client_secret: 'cs_secret_1',
    }))
    const res = await createCommerceCheckout({
      items: [{ productId: 'p1', qty: 1 }],
      buyerProfileId: 'buyer-1',
      ui: 'elements',
    })
    expect(res.clientSecret).toBe('cs_secret_1')
    expect(res.url).toBeUndefined()
    expect(res.collectShipping).toBe(true)
    const args = stripeFake.checkout.sessions.create.mock.calls[0][0] as Stripe.Checkout.SessionCreateParams
    expect(args.shipping_address_collection?.allowed_countries).toContain('US')
    expect(args.ui_mode).toBe('elements')
  })

  it('still collects the address on the hosted fallback', async () => {
    handler({ ...PRODUCT, product_kind: 'physical' })
    const res = await createCommerceCheckout({
      items: [{ productId: 'p1', qty: 1 }],
      buyerProfileId: 'buyer-1',
      ui: 'hosted',
    })
    expect(res.url).toBe('https://stripe.test/cs_1')
    expect(res.collectShipping).toBeUndefined()
    const args = stripeFake.checkout.sessions.create.mock.calls[0][0] as Stripe.Checkout.SessionCreateParams
    expect(args.shipping_address_collection?.allowed_countries).toContain('US')
    expect(args.success_url).toMatch(/session_id=/)
  })

  it('does not collect shipping on a Journey and still issues an on-page session', async () => {
    handler({ ...PRODUCT, product_kind: 'journey' })
    stripeFake.checkout.sessions.create.mockImplementationOnce(async () => ({
      id: 'cs_1',
      url: null,
      client_secret: 'cs_secret_1',
    }))
    const res = await createCommerceCheckout({
      items: [{ productId: 'p1', qty: 1 }],
      buyerProfileId: 'buyer-1',
      ui: 'elements',
    })
    expect(res.clientSecret).toBe('cs_secret_1')
    expect(res.url).toBeUndefined()
    const args = stripeFake.checkout.sessions.create.mock.calls[0][0] as Stripe.Checkout.SessionCreateParams
    expect(args.shipping_address_collection).toBeUndefined()
    expect(args.ui_mode).toBe('elements')
  })

  it('refuses a Journey the buyer is not in the required membership for (LIVE-411)', async () => {
    handler({ ...PRODUCT, product_kind: 'journey', journey_plan_id: 'jp-1' })
    tierGate.checkJourneyTier.mockResolvedValueOnce({
      ok: false,
      error: 'This Journey is for Royal Temple members. Join Patron first.',
      href: '/spaces/royal-temple',
    })
    const res = await createCommerceCheckout({
      items: [{ productId: 'p1', qty: 1 }],
      buyerProfileId: 'buyer-1',
    })
    expect(res).toEqual({ error: 'This Journey is for Royal Temple members. Join Patron first.' })
    expect(stripeFake.checkout.sessions.create).not.toHaveBeenCalled()
  })
})

describe('recordCommerceOrderFromSession — persists Stripe shipping (LIVE-346)', () => {
  it('writes shipping_details onto the paid order', async () => {
    const shipping = {
      name: 'Ada Lovelace',
      address: { line1: '1 Market St', city: 'Austin', country: 'US' },
    }
    state.setHandler((c) => {
      if (c.table === 'commerce_orders' && c.op === 'update') {
        return {
          data: [
            {
              id: 'o1',
              owner_kind: 'platform',
              owner_profile_id: null,
              owner_space_id: null,
              entity_id: 'ent-1',
              amount_cents: 1000,
              platform_fee_cents: 0,
              buyer_profile_id: 'buyer-1',
              currency: 'usd',
            },
          ],
        }
      }
      return {}
    })

    await recordCommerceOrderFromSession({
      id: 'cs_1',
      metadata: { kind: 'commerce_order' },
      payment_status: 'paid', amount_total: 1000, currency: 'usd',
      payment_intent: 'pi_1',
      shipping_details: shipping,
    } as unknown as Stripe.Checkout.Session)

    const paid = firstCall((c) => c.table === 'commerce_orders' && c.op === 'update')!
    expect(paid.payload).toMatchObject({
      status: 'paid',
      stripe_payment_intent_id: 'pi_1',
      shipping,
    })
  })

  it('leaves shipping alone when Stripe collected none', async () => {
    state.setHandler((c) => {
      if (c.table === 'commerce_orders' && c.op === 'update') {
        return {
          data: [
            {
              id: 'o1',
              owner_kind: 'platform',
              owner_profile_id: null,
              owner_space_id: null,
              entity_id: 'ent-1',
              amount_cents: 1000,
              platform_fee_cents: 0,
              buyer_profile_id: 'buyer-1',
              currency: 'usd',
            },
          ],
        }
      }
      return {}
    })

    await recordCommerceOrderFromSession({
      id: 'cs_1',
      metadata: { kind: 'commerce_order' },
      payment_status: 'paid', amount_total: 1000, currency: 'usd',
      payment_intent: 'pi_1',
    } as unknown as Stripe.Checkout.Session)

    const paid = firstCall((c) => c.table === 'commerce_orders' && c.op === 'update')!
    expect(paid.payload).toEqual({
      status: 'paid',
      paid_at: expect.any(String),
      stripe_payment_intent_id: 'pi_1',
    })
  })
})

// ── A DROPPED UPDATE ERROR IS A STRANDED ORDER (SCAN-710) ────────────────────────────────────────
// supabase-js never throws; it returns { data: null, error }. Both status flips used to read only
// data, so a transient database error left the loop empty, the webhook acked 200, Stripe never
// redelivered and the paid order stayed pending forever. Both now throw, so the webhook releases
// its claim and 500s; the retry is safe because each update is guarded by status = 'pending'.
describe('commerce_orders status flips surface the update error (SCAN-710)', () => {
  const failing = (c: Call) =>
    c.table === 'commerce_orders' && c.op === 'update' ? { data: null, error: { message: 'pooler blip' } } : {}

  it('the pending-to-paid flip throws on a database error', async () => {
    state.setHandler(failing)
    await expect(
      recordCommerceOrderFromSession({
        id: 'cs_err',
        metadata: { kind: 'commerce_order' },
        payment_status: 'paid', amount_total: 1000, currency: 'usd',
        payment_intent: 'pi_1',
      } as unknown as Stripe.Checkout.Session),
    ).rejects.toThrow(/cs_err.*pooler blip/)
  })

  it('a failed paid flip runs no stock, ledger or fulfilment work (SCAN-764)', async () => {
    // The throw above is only half the contract: nothing downstream may act on a flip that failed,
    // or a redelivery would decrement stock and grant goods twice.
    state.setHandler(failing)
    await expect(
      recordCommerceOrderFromSession({
        id: 'cs_err',
        metadata: { kind: 'commerce_order' },
        payment_status: 'paid', amount_total: 1000, currency: 'usd',
        payment_intent: 'pi_1',
      } as unknown as Stripe.Checkout.Session),
    ).rejects.toThrow(/settle flip failed|paid flip failed/)
    expect(state.calls.filter((c) => c.op === 'rpc')).toHaveLength(0)
    expect(ledger.recordFinancialTransaction).not.toHaveBeenCalled()
    expect(booking.confirmBookingByOrder).not.toHaveBeenCalled()
  })

  it('a paid session whose amount does not match its pending order throws instead of acking (SCAN-823)', async () => {
    state.setHandler((c) => {
      const pendingRead = c.table === 'commerce_orders' && c.op === 'select' && c.filters.some(([, col, v]) => col === 'status' && v === 'pending')
      return pendingRead ? { data: [{ id: 'o-1', amount_cents: 1000, currency: 'usd' }], error: null } : { data: [], error: null }
    })
    await expect(
      recordCommerceOrderFromSession({
        id: 'cs_mismatch',
        metadata: { kind: 'commerce_order' },
        payment_status: 'paid', amount_total: 1200, currency: 'usd',
        payment_intent: 'pi_1',
      } as unknown as Stripe.Checkout.Session),
    ).rejects.toThrow(/does not match the pending order.*cs_mismatch/)
  })

  it('does not acknowledge a paid session when the pending-order lookup failed', async () => {
    state.setHandler(c => hasFilter(c, 'eq', 'status', 'pending') && c.op === 'select'
      ? { error: { message: 'read unavailable' } } : { data: [] })
    await expect(recordCommerceOrderFromSession(depositSession({
      id: 'cs_order', payment_intent: 'pi_1', metadata: { kind: 'commerce_order' },
      payment_status: 'paid', amount_total: 1000, currency: 'usd',
    }))).rejects.toThrow('read unavailable')
    expect(booking.confirmBookingByOrder).not.toHaveBeenCalled()
  })

  it('the expired-session cancel throws on a database error', async () => {
    state.setHandler(failing)
    await expect(
      abandonCommerceOrderFromSession({
        id: 'cs_err',
        metadata: { kind: 'commerce_order' },
      } as unknown as Stripe.Checkout.Session),
    ).rejects.toThrow(/cs_err.*pooler blip/)
    expect(booking.cancelBookingByOrder).not.toHaveBeenCalled()
  })
})

describe('deposit checkout expiration and recovery', () => {
  const expired = depositSession({ id: 'cs_hold', metadata: { kind: 'commerce_order' }, status: 'expired', payment_status: 'unpaid' })
  function order(initial = 'pending') {
    let status = initial
    state.setHandler(c => {
      if (c.table !== 'commerce_orders') return {}
      if (c.single && hasFilter(c, 'eq', 'id', 'held') && hasFilter(c, 'eq', 'status', status)) {
        return { data: { stripe_checkout_session_id: expired.id } }
      }
      if (!hasFilter(c, 'eq', 'stripe_checkout_session_id', expired.id) || !hasFilter(c, 'eq', 'status', status)) return { data: [] }
      if (c.op === 'update') status = (c.payload as { status: string }).status
      return { data: [{ id: 'held' }] }
    })
    return () => status
  }

  it('does not tell a buyer a stale paid session settled after a refund', async () => {
    const status = order('refunded')
    stripeFake.checkout.sessions.retrieve.mockResolvedValueOnce({
      ...expired, status: 'complete', payment_status: 'paid', amount_total: 1000, currency: 'usd', payment_intent: 'pi_old',
    })
    expect(await recordCommerceOrderFromSessionId(expired.id)).toBe(false)
    expect(status()).toBe('refunded')
    expect(booking.confirmBookingByOrder).not.toHaveBeenCalled()
  })

  it('recovers if the order was cancelled but the booking release failed', async () => {
    const status = order()
    booking.cancelBookingByOrder.mockRejectedValueOnce(new Error('booking store busy'))
    await expect(abandonCommerceOrderFromSession(expired)).rejects.toThrow('booking store busy')
    expect(status()).toBe('cancelled')
    await abandonCommerceOrderFromSession(expired)
    expect(booking.cancelBookingByOrder).toHaveBeenCalledTimes(2)
    expect(booking.cancelBookingByOrder).toHaveBeenLastCalledWith('held', { strict: true, pendingOnly: true })
  })

  it('cannot release a paid order on an outdated expiry event', async () => {
    const status = order('paid')
    await abandonCommerceOrderFromSession(expired)
    expect(status()).toBe('paid')
    expect(booking.cancelBookingByOrder).not.toHaveBeenCalled()
  })

  it('checks the exact unpaid session again after a lost expiration response', async () => {
    const status = order()
    stripeFake.checkout.sessions.expire.mockRejectedValueOnce(new Error('reply lost'))
    stripeFake.checkout.sessions.retrieve.mockResolvedValueOnce(expired)
    expect(await closePendingBookingCheckout('held')).toBe(true)
    expect(stripeFake.checkout.sessions.retrieve).toHaveBeenCalledWith(expired.id)
    expect(status()).toBe('cancelled')
    expect(booking.cancelBookingByOrder).toHaveBeenCalledTimes(1)
  })

  it.each([{ id: 'other' }, { status: 'complete' }, { payment_status: 'paid' }, { metadata: {} }])(
    'keeps the booking pending when the checkout cannot be verified (%o)', async changed => {
      const status = order()
      stripeFake.checkout.sessions.expire.mockResolvedValueOnce({ ...expired, ...changed })
      expect(await closePendingBookingCheckout('held')).toBe(false)
      expect(status()).toBe('pending')
      expect(booking.cancelBookingByOrder).not.toHaveBeenCalled()
    })
})

// ── THE GUEST DOOR (LIVE-396) ────────────────────────────────────────────────────────────────────
// A Journey could not be bought without an account, and forced account creation is 19-26% of
// checkout abandonment. Production on 2026-09-21 read 24 checkout.session.expired against 1
// completed. These pin the three things that keep the door safe:
//   * EXACTLY ONE of buyerProfileId / guestEmail — the invariant commerce_orders carries in SQL,
//     enforced here because this is the only writer of a new order;
//   * the guest entry is Journeys and shop products only (SCAN-1462 widened it from Journeys, now
//     that the address is collected on the page and the seller sees the guest's email); a service,
//     booking or ticket keeps its own door;
//   * the address reaches the row, the Stripe customer and the receipt, because it is the only way
//     to reach the buyer before they have an account — and it is what claim_guest_orders() matches.
describe('createCommerceCheckout — the guest door (LIVE-396)', () => {
  const JOURNEY_PRODUCT = { ...PRODUCT, product_kind: 'journey', journey_plan_id: null }

  function handler(product: Record<string, unknown> = JOURNEY_PRODUCT) {
    state.setHandler((c) => {
      if (c.table === 'commerce_products' && c.op === 'select') return { data: [product] }
      if (c.table === 'commerce_orders' && c.op === 'insert') return { data: { id: 'o1' } }
      if (c.table === 'commerce_order_items' && c.op === 'insert') return { data: [] }
      if (c.table === 'commerce_orders' && c.op === 'update') return { data: [{ id: 'o1' }] }
      return {}
    })
  }

  it('refuses when NEITHER identity is given, and writes no order', async () => {
    handler()
    const res = await createCommerceCheckout({ items: [{ productId: 'p1', qty: 1 }] })
    expect(res.error).toBeTruthy()
    expect(res.url).toBeUndefined()
    expect(firstCall((c) => c.table === 'commerce_orders' && c.op === 'insert')).toBeUndefined()
    expect(stripeFake.checkout.sessions.create).not.toHaveBeenCalled()
  })

  it('refuses when BOTH identities are given, and writes no order', async () => {
    handler()
    const res = await createCommerceCheckout({
      items: [{ productId: 'p1', qty: 1 }],
      buyerProfileId: 'buyer-1',
      guestEmail: 'sam@example.com',
    })
    expect(res.error).toBeTruthy()
    expect(firstCall((c) => c.table === 'commerce_orders' && c.op === 'insert')).toBeUndefined()
    expect(stripeFake.checkout.sessions.create).not.toHaveBeenCalled()
  })

  it('refuses a guest buying a service, booking or ticket', async () => {
    for (const kind of ['service', 'booking', 'ticket']) {
      handler({ ...PRODUCT, product_kind: kind })
      const res = await createCommerceCheckout({
        items: [{ productId: 'p1', qty: 1 }],
        guestEmail: 'sam@example.com',
      })
      expect(res.error).toBe('Sign in to buy this.')
    }
    expect(firstCall((c) => c.table === 'commerce_orders' && c.op === 'insert')).toBeUndefined()
    expect(stripeFake.checkout.sessions.create).not.toHaveBeenCalled()
  })

  it('lets a guest buy a shop product with just an email (SCAN-1462)', async () => {
    for (const kind of ['physical', 'digital']) {
      handler({ ...PRODUCT, product_kind: kind })
      const res = await createCommerceCheckout({
        items: [{ productId: 'p1', qty: 1 }],
        guestEmail: 'sam@example.com',
      })
      expect(res.error).toBeUndefined()
    }
    expect(stripeFake.checkout.sessions.create).toHaveBeenCalledTimes(2)
  })

  it('writes the guest address on the order with a NULL buyer, and normalizes it once', async () => {
    handler()
    const res = await createCommerceCheckout({
      items: [{ productId: 'p1', qty: 1 }],
      guestEmail: '  SAM@Example.COM  ',
    })
    expect(res.orderId).toBe('o1')
    const row = firstCall((c) => c.table === 'commerce_orders' && c.op === 'insert')!
      .payload as Record<string, unknown>
    expect(row.guest_email).toBe('sam@example.com')
    expect(row.buyer_profile_id).toBeNull()
    expect(row.status).toBe('pending')
  })

  it('locks the address onto the Stripe session so the receipt and the claim agree', async () => {
    handler()
    await createCommerceCheckout({ items: [{ productId: 'p1', qty: 1 }], guestEmail: 'sam@example.com' })
    const args = stripeFake.checkout.sessions.create.mock.calls[0][0] as Stripe.Checkout.SessionCreateParams
    expect(args.customer_email).toBe('sam@example.com')
    // No client_reference_id: there is no profile to reference yet.
    expect(args.client_reference_id).toBeUndefined()
    // Both metadata slots name the guest rather than carrying an undefined buyer.
    expect(args.metadata).toMatchObject({ kind: 'commerce_order', guest_email: 'sam@example.com', order_id: 'o1' })
    expect('buyer_profile_id' in (args.metadata ?? {})).toBe(false)
    expect(args.payment_intent_data?.receipt_email).toBe('sam@example.com')
  })

  it('leaves the member path exactly as it was', async () => {
    handler({ ...PRODUCT })
    await createCommerceCheckout({ items: [{ productId: 'p1', qty: 1 }], buyerProfileId: 'buyer-1' })
    const row = firstCall((c) => c.table === 'commerce_orders' && c.op === 'insert')!
      .payload as Record<string, unknown>
    expect(row.buyer_profile_id).toBe('buyer-1')
    expect(row.guest_email).toBeNull()
    const args = stripeFake.checkout.sessions.create.mock.calls[0][0] as Stripe.Checkout.SessionCreateParams
    expect(args.client_reference_id).toBe('buyer-1')
    expect(args.customer_email).toBeUndefined()
    expect(args.metadata).toMatchObject({ buyer_profile_id: 'buyer-1' })
    expect(args.success_url).toBe('https://app.test/orders?ok=1&session_id={CHECKOUT_SESSION_ID}')
  })

  // ── THE WELCOME (PROG-GD5) ─────────────────────────────────────────────────────────────────────
  // Measured 2026-09-21: a guest came back from Stripe to /orders, a member page with no public
  // twin, and the shell dropped them on the marketing home with no acknowledgement, no sign-in
  // door and no settle. The return is now the sign-in door to the Journey's welcome, carrying the
  // session id BARE so Stripe substitutes it and the welcome can settle the order itself.
  it('sends a guest back through sign-in to the Journey welcome, session id bare, address prefilled', async () => {
    state.setHandler((c) => {
      if (c.table === 'commerce_products' && c.op === 'select') return { data: [{ ...JOURNEY_PRODUCT, journey_plan_id: 'plan-1' }] }
      if (c.table === 'journey_plans' && c.op === 'select') return { data: [{ id: 'plan-1', slug: 'heart-on-fire' }] }
      if (c.table === 'commerce_orders' && c.op === 'insert') return { data: { id: 'o1' } }
      if (c.table === 'commerce_order_items' && c.op === 'insert') return { data: [] }
      if (c.table === 'commerce_orders' && c.op === 'update') return { data: [{ id: 'o1' }] }
      return {}
    })
    await createCommerceCheckout({ items: [{ productId: 'p1', qty: 1 }], guestEmail: 'sam@example.com' })
    const args = stripeFake.checkout.sessions.create.mock.calls[0][0] as Stripe.Checkout.SessionCreateParams
    expect(args.success_url).toBe(
      'https://app.test/sign-in?next=/journeys/heart-on-fire/welcome?session_id={CHECKOUT_SESSION_ID}&email=sam%40example.com',
    )
    expect(args.success_url).not.toContain('%7B')
    expect(args.success_url).not.toContain('/orders')
  })

  it('a guest whose Journey slug cannot be read still returns through sign-in, never to a member page bare', async () => {
    handler()
    await createCommerceCheckout({ items: [{ productId: 'p1', qty: 1 }], guestEmail: 'sam@example.com' })
    const args = stripeFake.checkout.sessions.create.mock.calls[0][0] as Stripe.Checkout.SessionCreateParams
    expect(args.success_url).toMatch(/^https:\/\/app\.test\/sign-in\?next=/)
    expect(args.success_url).toContain('email=sam%40example.com')
  })
})

// LIVE-882: a paid flip must not erase the retry boundary for later fulfillment.
describe('paid-order fulfillment continuity', () => {
  it('surfaces a transient finance failure after the paid flip', async () => {
    state.setHandler((c) => c.table === 'commerce_orders' && c.op === 'update'
      ? { data: [{ id: 'o1', owner_kind: 'platform', entity_id: 'ent-1', amount_cents: 1000, platform_fee_cents: 0, buyer_profile_id: 'buyer-1', currency: 'usd', funds_flow: 'destination' }] }
      : {})
    ledger.recordFinancialTransaction.mockRejectedValueOnce(new Error('ledger temporarily unavailable'))
    await expect(recordCommerceOrderFromSession({ id: 'cs_recovery', metadata: { kind: 'commerce_order' }, payment_status: 'paid', amount_total: 1000, currency: 'usd', payment_intent: 'pi_recovery' } as unknown as Stripe.Checkout.Session)).rejects.toThrow('ledger temporarily unavailable')
  })
})

import { enrolByOrder, revokeJourneyByOrder } from './journey-fulfilment'
import { sendOrderReceipts } from './order-receipt'

describe('LIVE-882 retries the ordinary verified-session dispatcher', () => {
  const session = { id: 'cs_resume', metadata: { kind: 'commerce_order' }, payment_status: 'paid', payment_intent: 'pi_resume', amount_total: 1000, currency: 'usd' } as unknown as Stripe.Checkout.Session
  function recoveringOrder(initialSteps: Record<string, unknown> = {}, failFirstDelivery = false) {
    let paid = false
    let lease: string | null = null
    const steps = { ...initialSteps }
    const row = { id: 'o_resume', owner_kind: 'platform', owner_profile_id: null, owner_space_id: null, entity_id: 'ent-1', amount_cents: 1000, platform_fee_cents: 0, buyer_profile_id: 'buyer-1', currency: 'usd', funds_flow: 'destination' }
    state.setHandler((c) => {
      if (c.table === 'commerce_orders' && c.op === 'update') {
        if (paid) return { data: [] }
        paid = true
        return { data: [row] }
      }
      if (c.table === 'commerce_orders' && c.op === 'select' && c.single) {
        if (failFirstDelivery) {
          failFirstDelivery = false
          return { error: { message: 'delivery read offline' } }
        }
        return { data: { ...row, status: 'paid', fulfillment_status: 'delivered' } }
      }
      if (c.table === 'commerce_order_items' && c.op === 'select') {
        return { data: [{ id: 'i1', title: 'Course', qty: 1, unit_cents: 1000,
          commerce_products: { product_kind: 'digital', metadata: { delivery: { mode: 'link', url: 'https://example.org/course' } } } }] }
      }
      if (c.table === 'commerce_orders' && c.op === 'select') return { data: [row] }
      const args = c.payload as Record<string, unknown>
      if (c.table === 'rpc:claim_commerce_settlement') {
        if (lease) return { data: { state: 'busy' } }
        if (['inventory', 'finance', 'booking', 'journey'].every((s) => steps[s] === true) && (steps.receipts === true || steps.receipts === 'suppressed_legacy')) return { data: { state: 'complete' } }
        lease = String(args._token)
        return { data: { state: 'claimed', steps: { ...steps } } }
      }
      if (c.table === 'rpc:advance_commerce_settlement') {
        if (lease !== args._token) return { data: false }
        if (args._step) steps[String(args._step)] = true
        return { data: true }
      }
      if (c.table === 'rpc:release_commerce_settlement') { lease = null; return { data: null } }
      return {}
    })
    return steps
  }

  it('retries a failed digital handover without losing the link or repeating successful settlement steps', async () => {
    const steps = recoveringOrder({}, true)
    await expect(recordCommerceOrderFromSession(session)).rejects.toThrow('delivery read offline')
    expect(steps).toEqual({ inventory: true, finance: true, booking: true, journey: true })
    expect(sendOrderReceipts).not.toHaveBeenCalled()
    await recordCommerceOrderFromSession(session)
    await recordCommerceOrderFromSession(session)
    expect(sendOrderReceipts).toHaveBeenCalledTimes(1)
    expect(sendOrderReceipts).toHaveBeenCalledWith(expect.objectContaining({
      deliveries: [{ mode: 'link', title: 'Course', url: 'https://example.org/course' }],
    }), { strict: true })
    expect(ledger.recordFinancialTransaction).toHaveBeenCalledTimes(1)
    expect(state.calls.filter(c => c.table === 'rpc:decrement_commerce_stock_atomic')).toHaveLength(1)
    expect(steps.receipts).toBe(true)
  })

  it('recovers access after a paid Journey failure, without repeating successful stock or finance steps', async () => {
    const steps = recoveringOrder()
    vi.mocked(enrolByOrder).mockRejectedValueOnce(new Error('enrollment write failed'))
    await expect(recordCommerceOrderFromSession(session)).rejects.toThrow('enrollment write failed')
    expect(steps).toEqual({ inventory: true, finance: true, booking: true })
    expect(sendOrderReceipts).not.toHaveBeenCalled()
    await recordCommerceOrderFromSession(session)
    await recordCommerceOrderFromSession(session)
    expect(state.calls.filter((c) => c.table === 'rpc:decrement_commerce_stock_atomic')).toHaveLength(1)
    expect(ledger.recordFinancialTransaction).toHaveBeenCalledTimes(1)
    expect(enrolByOrder).toHaveBeenCalledTimes(2)
    expect(sendOrderReceipts).toHaveBeenCalledTimes(1)
    expect(steps).toEqual({ inventory: true, finance: true, booking: true, journey: true, receipts: true })
  })

  it('fences overlapping deliveries and lets the holder finish exactly one grant and receipt', async () => {
    recoveringOrder()
    let finish!: () => void
    let entered!: () => void
    const started = new Promise<void>((resolve) => { entered = resolve })
    vi.mocked(enrolByOrder).mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; entered() }))
    const holder = recordCommerceOrderFromSession(session)
    await started
    await expect(recordCommerceOrderFromSession(session)).rejects.toThrow('already in progress')
    finish()
    await holder
    expect(enrolByOrder).toHaveBeenCalledTimes(1)
    expect(sendOrderReceipts).toHaveBeenCalledTimes(1)
    expect(state.calls.filter((c) => c.table === 'rpc:decrement_commerce_stock_atomic')).toHaveLength(1)
  })

  it('retries a receipt failure without re-running completed access or inventory', async () => {
    const steps = recoveringOrder()
    vi.mocked(sendOrderReceipts).mockRejectedValueOnce(new Error('email outbox offline'))
    await expect(recordCommerceOrderFromSession(session)).rejects.toThrow('email outbox offline')
    expect(steps.receipts).toBeUndefined()
    await recordCommerceOrderFromSession(session)
    expect(enrolByOrder).toHaveBeenCalledTimes(1)
    expect(sendOrderReceipts).toHaveBeenCalledTimes(2)
    expect(steps.receipts).toBe(true)
  })

  it('does not turn unknown historical receipts into new email, while repairing required access', async () => {
    const steps = recoveringOrder({ receipts: 'suppressed_legacy' })
    await recordCommerceOrderFromSession(session)
    expect(enrolByOrder).toHaveBeenCalledWith('o_resume', { strict: true })
    expect(sendOrderReceipts).not.toHaveBeenCalled()
    expect(steps.receipts).toBe('suppressed_legacy')
  })

  it('keeps finance incomplete on failure and records it on replay under the same durable key', async () => {
    const steps = recoveringOrder()
    ledger.recordFinancialTransaction.mockRejectedValueOnce(new Error('ledger outage'))
    await expect(recordCommerceOrderFromSession(session)).rejects.toThrow('ledger outage')
    expect(steps).toEqual({})
    await recordCommerceOrderFromSession(session)
    expect(ledger.recordFinancialTransaction).toHaveBeenCalledTimes(2)
    expect(ledger.recordFinancialTransaction.mock.calls.map(([input]) => input.idempotencyKey)).toEqual(['commerce_order:o_resume', 'commerce_order:o_resume'])
    expect(state.calls.filter((c) => c.table === 'rpc:decrement_commerce_stock_atomic')).toHaveLength(1)
  })
})


describe('LIVE-882 full refund access cleanup can recover after status changed', () => {
  it('retries a failed order-owned revoke and delegates repeated restoration to the atomic marker', async () => {
    let refunded = false
    state.setHandler((c) => {
      if (c.table === 'commerce_orders' && c.op === 'update') {
        if (refunded) return { data: [] }
        refunded = true
        return { data: [REFUND_ROW] }
      }
      if (c.table === 'commerce_orders' && c.op === 'select' && hasFilter(c, 'eq', 'status', 'refunded')) return { data: [REFUND_ROW] }
      return {}
    })
    vi.mocked(revokeJourneyByOrder).mockRejectedValueOnce(new Error('access deletion unavailable'))
    await expect(recordCommerceRefund('pi_1')).rejects.toThrow('access deletion unavailable')
    await recordCommerceRefund('pi_1')
    expect(revokeJourneyByOrder).toHaveBeenCalledTimes(2)
    expect(revokeJourneyByOrder).toHaveBeenLastCalledWith('o1', { strict: true })
    expect(ledger.recordFinancialTransaction).toHaveBeenCalledTimes(2)
    expect(state.calls.filter((c) => c.table === 'rpc:restore_commerce_stock_atomic')).toHaveLength(2)
  })
})


describe('LIVE-882 full refund required unwind recovers every boundary', () => {
  it.each(['finance', 'booking', 'stock'] as const)('repairs a transient %s failure after status committed, through both replay entrances', async (boundary) => {
    let refunded = false
    let restored = false
    let stockEffects = 0
    let failStock = boundary === 'stock'
    const financeKeys = new Set<string>()
    state.setHandler((c) => {
      if (c.table === 'commerce_orders' && c.op === 'update') {
        if (refunded) return { data: [] }
        refunded = true
        return { data: [REFUND_ROW] }
      }
      if (c.table === 'commerce_orders' && c.op === 'select') return { data: c.single ? { ...REFUND_ROW, status: 'refunded' } : [REFUND_ROW] }
      if (c.table === 'rpc:restore_commerce_stock_atomic') {
        if (failStock) { failStock = false; return { error: { message: 'stock outage' } } }
        if (!restored) { restored = true; stockEffects++ }
      }
      return {}
    })
    ledger.recordFinancialTransaction.mockImplementation(async (input) => { financeKeys.add(String(input.idempotencyKey)); return undefined })
    if (boundary === 'finance') ledger.recordFinancialTransaction.mockRejectedValueOnce(new Error('finance outage'))
    if (boundary === 'booking') booking.cancelBookingByOrder.mockRejectedValueOnce(new Error('booking outage'))
    await expect(recordCommerceRefund('pi_1')).rejects.toThrow('outage')
    expect(refunded).toBe(true)
    await recordCommerceRefund('pi_1', { refundedCents: REFUND_ROW.amount_cents })
    await recordCommerceRefund('pi_1')
    expect(financeKeys).toEqual(new Set(['commerce_order-refund:o1']))
    expect(stockEffects).toBe(1)
    expect(booking.cancelBookingByOrder).toHaveBeenLastCalledWith('o1', { strict: true })
    expect(revokeJourneyByOrder).toHaveBeenLastCalledWith('o1', { strict: true })
  })
})

describe('a paid order leaves the saved cart (DEF-ETSY P5 slice 5)', () => {
  const session = { id: 'cs_cart', metadata: { kind: 'commerce_order' }, payment_status: 'paid', payment_intent: 'pi_cart', amount_total: 1000, currency: 'usd' } as unknown as Stripe.Checkout.Session
  const row = { id: 'o_cart', owner_kind: 'platform', owner_profile_id: null, owner_space_id: null, entity_id: 'ent-1', amount_cents: 1000, platform_fee_cents: 0, buyer_profile_id: 'buyer-1', currency: 'usd', funds_flow: 'destination' }
  function paidOnce(over: { buyer?: string | null } = {}) {
    let paid = false
    const order = { ...row, buyer_profile_id: over.buyer === undefined ? 'buyer-1' : over.buyer }
    state.setHandler((c) => {
      if (c.table === 'commerce_orders' && c.op === 'update') {
        if (paid) return { data: [] }
        paid = true
        return { data: [order] }
      }
      if (c.table === 'commerce_orders' && c.op === 'select') return { data: [order] }
      if (c.table === 'commerce_order_items' && c.op === 'select') {
        return { data: [{ product_id: 'p1', variant_id: null, qty: 2 }, { product_id: 'p2', variant_id: 'v9', qty: 1 }, { product_id: null, variant_id: null, qty: 1 }] }
      }
      return {}
    })
  }
  const on = () => {
    vi.stubEnv('COMMERCE_CART_ENABLED', '1')
    vi.stubEnv('COMMERCE_CART_CHECKOUT_ENABLED', '1')
  }

  it('takes the order lines out of the buyer cart on the paid flip, and only once across redeliveries', async () => {
    on()
    paidOnce()
    try {
      await recordCommerceOrderFromSession(session)
      await recordCommerceOrderFromSession(session)
      await recordCommerceOrderFromSession(session)
    } finally {
      vi.unstubAllEnvs()
    }
    expect(cartStore.takePaidOutOfStoredCart).toHaveBeenCalledTimes(1)
    expect(cartStore.takePaidOutOfStoredCart).toHaveBeenCalledWith('buyer-1', [
      { productId: 'p1', variantId: null, qty: 2 },
      { productId: 'p2', variantId: 'v9', qty: 1 },
    ])
    const read = firstCall((c) => c.table === 'commerce_order_items' && c.op === 'select')!
    expect(hasFilter(read, 'eq', 'order_id', 'o_cart')).toBe(true)
  })

  it('does nothing for a session that is not paid', async () => {
    on()
    paidOnce()
    try {
      await recordCommerceOrderFromSession({ ...session, payment_status: 'unpaid' } as unknown as Stripe.Checkout.Session)
    } finally {
      vi.unstubAllEnvs()
    }
    expect(state.calls).toHaveLength(0)
    expect(cartStore.takePaidOutOfStoredCart).not.toHaveBeenCalled()
  })

  // SCAN-1463 changed one pin here at the owner's request: the settle now reads the order's lines to
  // hand over a digital order (gift card codes, a download, a link), so "no item read at all" no
  // longer holds. What the row protects, no cart write while the switch is blank, is still pinned.
  it('is dark with the checkout switch blank: no cart write', async () => {
    vi.stubEnv('COMMERCE_CART_ENABLED', '1')
    vi.stubEnv('COMMERCE_CART_CHECKOUT_ENABLED', '')
    paidOnce()
    try {
      await recordCommerceOrderFromSession(session)
    } finally {
      vi.unstubAllEnvs()
    }
    expect(cartStore.takePaidOutOfStoredCart).not.toHaveBeenCalled()
  })

  it('skips a guest order, which has no saved cart', async () => {
    on()
    paidOnce({ buyer: null })
    try {
      await recordCommerceOrderFromSession(session)
    } finally {
      vi.unstubAllEnvs()
    }
    expect(cartStore.takePaidOutOfStoredCart).not.toHaveBeenCalled()
  })

  it('never fails the settlement when the cart cannot be updated, and logs it', async () => {
    on()
    paidOnce()
    cartStore.takePaidOutOfStoredCart.mockRejectedValueOnce(new Error('[cart] save failed: down'))
    try {
      await recordCommerceOrderFromSession(session)
    } finally {
      vi.unstubAllEnvs()
    }
    expect(ledger.recordFinancialTransaction).toHaveBeenCalledTimes(1)
    expect(sendOrderReceipts).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith('[commerce] could not take a paid order out of the saved cart', expect.objectContaining({ orderId: 'o_cart' }))
  })
})
