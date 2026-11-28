import { describe, it, expect, beforeEach, vi } from 'vitest'
import type Stripe from 'stripe'

// SCAN-1387: a paid Frequency sale wins the payer's open deal on the Frequency pipeline, once, and
// a Space's own sale (ticket, tip, order) never does.

const h = vi.hoisted(() => ({
  open: null as { id: string; value: number; title: string } | null,
  finds: [] as { spaceId: string; payer: Record<string, unknown> }[],
  closes: [] as { dealId: string; opts: Record<string, unknown> }[],
  closeResult: true,
  frameworks: [] as { dealId: string; by: string | null }[],
}))

vi.mock('@/lib/crm/pipeline', () => ({
  findOpenDealForPayer: vi.fn(async (spaceId: string, payer: Record<string, unknown>) => {
    h.finds.push({ spaceId, payer })
    return h.open
  }),
  closeDealAsWon: vi.fn(async (dealId: string, opts: Record<string, unknown>) => {
    h.closes.push({ dealId, opts })
    return h.closeResult
  }),
}))
vi.mock('@/lib/crm/frameworks', () => ({
  startFrameworkForWonDeal: vi.fn(async (dealId: string, by: string | null) => {
    h.frameworks.push({ dealId, by })
  }),
}))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: vi.fn(async () => 'root') }))

import { dealWonOnPayment, isFrequencySale, markDealWon, paidLabel } from './deal-won'

const session = (over: Partial<Stripe.Checkout.Session>): Stripe.Checkout.Session =>
  ({
    id: 'cs_1',
    mode: 'subscription',
    payment_status: 'paid',
    amount_total: 44100,
    currency: 'usd',
    metadata: { kind: 'space_plan', space_id: 'space-9', plan: 'business' },
    client_reference_id: 'space-9',
    customer_details: { email: 'Sam@Example.com' },
    ...over,
  }) as unknown as Stripe.Checkout.Session

beforeEach(() => {
  h.open = { id: 'd1', value: 0, title: 'Sam' }
  h.finds.length = 0
  h.closes.length = 0
  h.frameworks.length = 0
  h.closeResult = true
})

describe('isFrequencySale', () => {
  it('is a Space plan or a Crew subscription, and nothing a Space sells', () => {
    expect(isFrequencySale({ mode: 'subscription', metadata: { kind: 'space_plan' } })).toBe(true)
    expect(isFrequencySale({ mode: 'subscription', metadata: {} })).toBe(true)
    expect(isFrequencySale({ mode: 'payment', metadata: { kind: 'ticket' } })).toBe(false)
    expect(isFrequencySale({ mode: 'payment', metadata: { kind: 'commerce_order' } })).toBe(false)
    expect(isFrequencySale({ mode: 'subscription', metadata: { kind: 'space_membership' } })).toBe(false)
    expect(isFrequencySale({ mode: 'payment', metadata: {} })).toBe(false)
  })
})

describe('dealWonOnPayment', () => {
  it('wins the payer open deal on the root Space, fills the value and notes the payment', async () => {
    expect(await dealWonOnPayment(session({}))).toBe('d1')
    expect(h.finds[0]).toEqual({
      spaceId: 'root',
      payer: { profileIds: [undefined, null], email: 'Sam@Example.com', ownerOfSpaceId: 'space-9' },
    })
    expect(h.closes[0]!.dealId).toBe('d1')
    expect(h.closes[0]!.opts.value).toBe(441)
    expect(h.closes[0]!.opts.note).toBe('Paid $441.00 for a business plan. Moved to Won automatically. Stripe checkout cs_1.')
  })

  it('matches a Crew buyer on their profile and keeps a value someone typed', async () => {
    h.open = { id: 'd2', value: 500, title: 'Ana' }
    await dealWonOnPayment(session({ metadata: { profile_id: 'p1' }, client_reference_id: 'p1', amount_total: 1100 }))
    expect(h.finds[0]!.payer).toMatchObject({ profileIds: ['p1', 'p1'], ownerOfSpaceId: null })
    expect(h.closes[0]!.opts.value).toBeNull()
    expect(h.closes[0]!.opts.note).toContain('Crew membership')
  })

  it('does nothing for an unpaid or free session, a Space sale, or a payer with no open deal', async () => {
    expect(await dealWonOnPayment(session({ payment_status: 'unpaid' }))).toBeNull()
    expect(await dealWonOnPayment(session({ amount_total: 0 }))).toBeNull()
    expect(await dealWonOnPayment(session({ mode: 'payment', metadata: { kind: 'ticket' } }))).toBeNull()
    expect(h.finds).toHaveLength(0)
    h.open = null
    expect(await dealWonOnPayment(session({}))).toBeNull()
    expect(h.closes).toHaveLength(0)
  })

  it('returns null on a replay, when the deal was already won', async () => {
    h.closeResult = false
    expect(await dealWonOnPayment(session({}))).toBeNull()
  })
})

describe('markDealWon + paidLabel', () => {
  it('passes the stage and the person through', async () => {
    expect(await markDealWon('d5', { stageId: 's-won', by: 'me' })).toBe(true)
    expect(h.closes[0]).toEqual({ dealId: 'd5', opts: { stageId: 's-won', by: 'me' } })
  })
  it('formats minor units', () => {
    expect(paidLabel(44100, 'usd')).toBe('$441.00')
  })
})

describe('a won deal starts its Client Plan framework (SCAN-1389)', () => {
  it('starts the framework once, in the name of whoever pressed Won', async () => {
    await markDealWon('d5', { by: 'me' })
    expect(h.frameworks).toEqual([{ dealId: 'd5', by: 'me' }])
  })

  it('starts it for a payment too, with nobody at the keyboard', async () => {
    await dealWonOnPayment(session({}))
    expect(h.frameworks).toEqual([{ dealId: 'd1', by: null }])
  })

  it('starts nothing for a deal that was already won', async () => {
    h.closeResult = false
    await markDealWon('d5', { by: 'me' })
    expect(h.frameworks).toEqual([])
  })
})
