import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4231: Own This Theme! refunds. Full refund within 14 days while no published site wears the theme (owner card
// 2026-12-16); the row becomes refunded only after Stripe takes the refund.
const DAY = 24 * 60 * 60 * 1000
const m = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  wearers: [] as { id: string }[],
  updates: [] as Record<string, unknown>[],
  refunds: [] as unknown[][],
  stripeFails: false,
}))

function chain(table: string) {
  let patch: Record<string, unknown> | null = null
  const q: Record<string, unknown> = {}
  const self = () => q
  for (const k of ['eq', 'filter', 'limit', 'in', 'order', 'select']) q[k] = self
  q.update = (p: Record<string, unknown>) => ((patch = p), m.updates.push(p), q)
  q.maybeSingle = async () => ({ data: m.row, error: null })
  q.then = (resolve: (v: unknown) => unknown) => {
    if (table === 'spaces') return Promise.resolve({ data: m.wearers, error: null }).then(resolve)
    if (patch) return Promise.resolve({ data: null, error: null }).then(resolve)
    return Promise.resolve({ data: m.row ? [m.row] : [], error: null }).then(resolve)
  }
  return q
}

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => chain(t) }) }))
vi.mock('@/lib/billing/stripe', () => ({
  stripe: {
    refunds: {
      create: async (...a: unknown[]) => {
        if (m.stripeFails) throw new Error('card_declined')
        m.refunds.push(a)
        return {}
      },
    },
  },
}))

import { refundThemeExclusiveSale } from './exclusive-refund'

const sale = (over: Record<string, unknown> = {}) => ({
  id: '00000000-0000-4000-8000-000000000001',
  theme_id: 'bold',
  space_id: 's1',
  status: 'sold',
  amount_cents: 99700,
  sold_at: new Date(Date.now() - 3 * DAY).toISOString(),
  refunded_at: null,
  refund_note: null,
  stripe_payment_intent_id: 'pi_1',
  ...over,
})

describe('Own This Theme! refund', () => {
  beforeEach(() => {
    m.row = sale()
    m.wearers = []
    m.updates = []
    m.refunds = []
    m.stripeFails = false
  })

  it('refunds in full inside 14 days and gives the theme back', async () => {
    expect(await refundThemeExclusiveSale('x', 'changed mind')).toBe('done')
    expect(m.refunds).toHaveLength(1)
    expect(m.refunds[0][1]).toEqual({ idempotencyKey: 'theme-exclusive-owner-refund:00000000-0000-4000-8000-000000000001' })
    expect(m.updates[0]).toMatchObject({ status: 'refunded', refund_note: 'changed mind' })
  })

  it('refuses after 14 days', async () => {
    m.row = sale({ sold_at: new Date(Date.now() - 15 * DAY).toISOString() })
    expect(await refundThemeExclusiveSale('x', '')).toBe('blocked')
    expect(m.refunds).toHaveLength(0)
  })

  it('refuses while their published site wears the theme', async () => {
    m.wearers = [{ id: 's1' }]
    expect(await refundThemeExclusiveSale('x', '')).toBe('blocked')
    expect(m.refunds).toHaveLength(0)
  })

  it('refuses a sale already refunded, and one that does not exist', async () => {
    m.row = sale({ status: 'refunded', refunded_at: new Date().toISOString() })
    expect(await refundThemeExclusiveSale('x', '')).toBe('blocked')
    m.row = null
    expect(await refundThemeExclusiveSale('x', '')).toBe('gone')
  })

  it('changes nothing when Stripe refuses', async () => {
    m.stripeFails = true
    expect(await refundThemeExclusiveSale('x', '')).toBe('stripe_failed')
    expect(m.updates).toHaveLength(0)
  })
})
