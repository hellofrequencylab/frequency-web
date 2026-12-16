import { describe, it, expect, beforeEach, vi } from 'vitest'

// LIVE-2541 — a paid Founding Year is recorded on the Space's Founder row from the PAID SESSION, since its
// subscription is held as `trialing` until February 1, 2028 and the ordinary founder grant refuses that.

const h = vi.hoisted(() => ({
  existing: null as Record<string, unknown> | null,
  writes: [] as { op: 'insert' | 'update'; row: Record<string, unknown> }[],
  // LIVE-3254: the course seat a Founding Year comes with, on its own tables.
  seated: null as Record<string, unknown> | null,
  enrolls: [] as Record<string, unknown>[],
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) =>
      t === 'spaces'
        ? { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { owner_profile_id: 'owner-1' }, error: null }) }) }) }
        : t === 'journey_plans'
          ? { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { id: 'boc-plan' }, error: null }) }) }) }
          : t === 'journey_enrollments'
            ? {
                select: () => ({ eq: () => ({ eq: () => ({ is: () => ({ maybeSingle: () => Promise.resolve({ data: h.seated, error: null }) }) }) }) }),
                insert: (row: Record<string, unknown>) => {
                  h.enrolls.push(row)
                  return Promise.resolve({ error: null })
                },
              }
            : {
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: h.existing, error: null }) }) }),
      update: (row: Record<string, unknown>) => ({
        eq: () => {
          h.writes.push({ op: 'update', row })
          return Promise.resolve({ error: null })
        },
      }),
      insert: (row: Record<string, unknown>) => {
        h.writes.push({ op: 'insert', row })
        return Promise.resolve({ error: null })
      },
    },
  }),
}))

import { recordCollectiveCourseSeatFromInvoice, recordCollectiveCourseSeatFromSession, recordFoundingYearFromSession } from './founding-year-record'
import type Stripe from 'stripe'

const session = (over: Partial<Stripe.Checkout.Session> = {}) =>
  ({
    id: 'cs_fy',
    created: Date.parse('2026-12-01T18:00:00Z') / 1000,
    payment_status: 'paid',
    amount_total: 44100,
    client_reference_id: 'space-1',
    metadata: { kind: 'space_plan', space_id: 'space-1', plan: 'business', founding_year: 'prepay' },
    ...over,
  }) as unknown as Stripe.Checkout.Session

beforeEach(() => {
  h.existing = null
  h.writes.length = 0
  h.seated = null
  h.enrolls.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('recordFoundingYearFromSession', () => {
  it('writes an active Founder row with the paid year on it', async () => {
    expect(await recordFoundingYearFromSession(session())).toBe(true)
    expect(h.writes).toHaveLength(1)
    const row = h.writes[0]!.row
    expect(h.writes[0]!.op).toBe('insert')
    expect(row.status).toBe('active')
    expect(row.space_id).toBe('space-1')
    expect(row.locked_rate_cents).toBe(4900)
    expect((row.meta as { founding_year: { paid_cents: number; year_ends: string } }).founding_year).toMatchObject({
      paid_cents: 44100,
      year_ends: '2028-02-01T08:00:00.000Z',
    })
  })

  it('records nothing for an unpaid, zero, or ordinary session', async () => {
    expect(await recordFoundingYearFromSession(session({ payment_status: 'unpaid' }))).toBe(false)
    expect(await recordFoundingYearFromSession(session({ amount_total: 0 }))).toBe(false)
    expect(await recordFoundingYearFromSession(session({ metadata: { kind: 'space_plan', space_id: 'space-1', plan: 'business' } }))).toBe(false)
    expect(h.writes).toHaveLength(0)
  })

  it('is a no-op on a redelivery of the same session', async () => {
    h.existing = { id: 'f1', meta: { founding_year: { session_id: 'cs_fy', paid_at: 'x' } } }
    expect(await recordFoundingYearFromSession(session())).toBe(true)
    expect(h.writes).toHaveLength(0)
  })

  it('keeps an existing row and its other notes', async () => {
    h.existing = { id: 'f1', status: 'active', locked_rate_cents: 4900, charged_at: null, meta: { source: 'owner_grant' } }
    await recordFoundingYearFromSession(session())
    expect(h.writes[0]!.op).toBe('update')
    expect((h.writes[0]!.row.meta as Record<string, unknown>).source).toBe('owner_grant')
  })

  it('enrols the Space owner in The Business of Community when paid by December 31 (LIVE-3254)', async () => {
    expect(await recordFoundingYearFromSession(session())).toBe(true)
    expect(h.enrolls).toEqual([{ plan_id: 'boc-plan', profile_id: 'owner-1' }])
  })

  it('seats a January buyer for the recordings and next live run (owner card 2026-12-11)', async () => {
    await recordFoundingYearFromSession(session({ created: Date.parse('2027-01-02T18:00:00Z') / 1000 }))
    expect(h.enrolls).toHaveLength(1)
  })

  it('gives no course seat for a Founding Year paid after January 31, or to someone already seated', async () => {
    await recordFoundingYearFromSession(session({ created: Date.parse('2027-02-02T18:00:00Z') / 1000 }))
    expect(h.enrolls).toHaveLength(0)
    h.existing = null
    h.writes.length = 0
    h.seated = { id: 'e1' }
    await recordFoundingYearFromSession(session())
    expect(h.enrolls).toHaveLength(0)
  })

  it('retries the course seat on a redelivery without rewriting the Founder row', async () => {
    h.existing = { id: 'f1', meta: { founding_year: { session_id: 'cs_fy', paid_at: '2026-12-01T18:00:00.000Z' } } }
    await recordFoundingYearFromSession(session())
    expect(h.writes).toHaveLength(0)
    expect(h.enrolls).toHaveLength(1)
  })
})

describe('recordCollectiveCourseSeatFromSession (owner card 2026-12-16)', () => {
  const collective = (over: Partial<Stripe.Checkout.Session> = {}) =>
    session({ id: 'cs_col', amount_total: 9900, metadata: { kind: 'space_plan', space_id: 'space-1', plan: 'collective', billing_interval: 'month' }, ...over })

  it('seats the owner of a paid Collective while the course bonus is open', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-20T18:00:00Z'))
    try {
      await recordCollectiveCourseSeatFromSession(collective())
      expect(h.enrolls).toEqual([{ plan_id: 'boc-plan', profile_id: 'owner-1' }])
    } finally {
      vi.useRealTimers()
    }
  })

  it('gives no seat to monthly Business, a trial, a Founding Year session, or after January 31', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-20T18:00:00Z'))
    try {
      await recordCollectiveCourseSeatFromSession(collective({ metadata: { kind: 'space_plan', space_id: 'space-1', plan: 'business', billing_interval: 'month' } }))
      await recordCollectiveCourseSeatFromSession(collective({ payment_status: 'no_payment_required', amount_total: 0 }))
      await recordCollectiveCourseSeatFromSession(collective({ metadata: { kind: 'space_plan', space_id: 'space-1', plan: 'collective', founding_year: 'prepay' } }))
      vi.setSystemTime(new Date('2027-02-02T18:00:00Z'))
      await recordCollectiveCourseSeatFromSession(collective())
      expect(h.enrolls).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('recordCollectiveCourseSeatFromInvoice (owner 2026-12-16, LIVE-4142)', () => {
  const invoice = (over: { paidAt?: string; amount?: number; meta?: Record<string, string> } = {}) =>
    ({
      id: 'in_col',
      amount_paid: over.amount ?? 9900,
      created: Date.parse('2026-12-01T18:00:00Z') / 1000,
      status_transitions: { paid_at: Date.parse(over.paidAt ?? '2026-12-28T18:00:00Z') / 1000 },
      parent: {
        subscription_details: {
          metadata: over.meta ?? { kind: 'space_plan', space_id: 'space-1', plan: 'collective', billing_interval: 'month' },
        },
      },
    }) as unknown as Stripe.Invoice

  it('seats the owner when a Collective trial is first paid while the course bonus is open', async () => {
    await recordCollectiveCourseSeatFromInvoice(invoice())
    expect(h.enrolls).toEqual([{ plan_id: 'boc-plan', profile_id: 'owner-1' }])
  })

  it('seats a Non Profit Collective paid in January (recordings and the next live run)', async () => {
    await recordCollectiveCourseSeatFromInvoice(
      invoice({ paidAt: '2027-01-20T18:00:00Z', meta: { kind: 'space_plan', space_id: 'space-1', plan: 'nonprofit_collective' } }),
    )
    expect(h.enrolls).toHaveLength(1)
  })

  it('gives no seat for a $0 invoice, Business, a Founding Year, a payment after January 31, or someone already seated', async () => {
    await recordCollectiveCourseSeatFromInvoice(invoice({ amount: 0 }))
    await recordCollectiveCourseSeatFromInvoice(invoice({ meta: { kind: 'space_plan', space_id: 'space-1', plan: 'business' } }))
    await recordCollectiveCourseSeatFromInvoice(
      invoice({ meta: { kind: 'space_plan', space_id: 'space-1', plan: 'collective', founding_year: 'prepay' } }),
    )
    await recordCollectiveCourseSeatFromInvoice(invoice({ paidAt: '2027-02-02T18:00:00Z' }))
    h.seated = { id: 'already' }
    await recordCollectiveCourseSeatFromInvoice(invoice())
    expect(h.enrolls).toEqual([])
  })
})
