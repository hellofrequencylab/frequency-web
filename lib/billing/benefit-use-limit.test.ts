import { beforeEach, describe, expect, it, vi } from 'vitest'

// The use limit of a member benefit AT THE CHECKOUT ("1 use a month"). A use is held before the link is
// handed out, a refused hold never leaves a payable session behind, and a checkout that could not open
// gives its hold back. What turns a hold into a use is SQL: test/local-db/benefit_uses.py.

vi.mock('server-only', () => ({}))
const H = vi.hoisted(() => ({
  holds: [] as Record<string, unknown>[],
  rpc: [] as { name: string; args: Record<string, unknown> }[],
  expired: [] as string[],
  expireFails: false,
  sessionStatus: 'complete',
  sessions: 0,
  reserved: true,
  maxUses: 1 as number | null,
  kind: 'percent',
}))

vi.mock('./stripe', () => ({
  appUrl: () => 'https://frequencylocal.com',
  stripe: {
    checkout: {
      sessions: {
        create: async () => ({ id: `cs_${++H.sessions}`, url: `https://checkout.stripe.com/c/${H.sessions}` }),
        expire: async (id: string) => {
          if (H.expireFails) throw new Error('not open')
          H.expired.push(id)
        },
        retrieve: async () => ({ status: H.sessionStatus }),
      },
    },
  },
}))

vi.mock('./connect', () => ({
  payoutsLive: () => Promise.resolve(true),
  getConnectStatus: () => Promise.resolve({ accountId: 'acct_host', ready: true }),
}))

// The take-rate, standing in for the operator-configured rungs with ONE arithmetic rule so the
// expected fee is readable in the test body. It records what it was GIVEN, which is the whole point.
vi.mock('./fees', () => ({
  platformFeePct: () => 3,
  platformFeeCents: () => 0,
  memberTakeRateCents: async () => 0,
  resolvedNetworkRate: async () => ({ free: 0, paid: 0, nonprofit: 0, memberFree: 0, member: 0 }),
  spaceNetworkBps: async () => 0,
  spaceTakeRateCents: async () => 0,
}))
vi.mock('@/lib/commerce/order-source', () => ({ classifyOrderSource: async () => ({ source: 'self', attributionRef: null }) }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => 'root-space' }))
vi.mock('@/lib/spaces/benefits-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/spaces/benefits-store')>()),
  listBenefitsForTier: async () => [{
    id: 'ben-1', spaceId: 'space-1', kind: H.kind, value: 1500, scope: 'space_events', label: 'Member pass',
    maxUses: H.maxUses, period: 'month', startsAt: null, endsAt: null, isActive: true, tierIds: ['mt-1'],
  }],
  usesForMember: async () => ({ 'ben-1': 0 }),
}))

const TIER = {
  id: 'tt-1', event_id: 'ev-1', name: 'General', pricing_mode: 'fixed', price_cents: 10_000, min_cents: null,
  suggested_cents: null, quantity: null, sold: 0, member_only: false, space_members_only: true,
  space_tier_id: 'mt-1', active: true,
}
const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

const EVENT_ROW = {
  id: 'ev-1',
  title: 'Full Moon Circle',
  slug: 'full-moon-circle',
  price_cents: null,
  is_cancelled: false,
  ends_at: FUTURE,
  starts_at: FUTURE,
  host_id: 'host-1',
  space_id: 'space-1',
  host_space_id: 'space-1',
}

// One row per table, wide enough to answer every `select` the checkout makes of it.
function rowFor(table: string): unknown {
  switch (table) {
    case 'events':
      return EVENT_ROW
    case 'spaces':
      return {
        id: 'space-1',
        owner_profile_id: 'owner-1',
        name: 'Royal Temple',
        brand_name: null,
        plan: 'business',
        network_connected: true,
        slug: 'royal-temple',
      }
    case 'event_ticket_types':
      return TIER
    case 'space_memberships':
      return { tier_id: 'mt-1' }
    case 'profiles':
      return { membership_tier: 'crew' }
    default:
      return null
  }
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {}
      for (const m of ['select', 'update', 'eq']) chain[m] = () => chain
      chain.maybeSingle = async () => ({ data: rowFor(table), error: null })
      chain.then = (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null })
      return chain
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      H.rpc.push({ name, args })
      if (name === 'hold_benefit_use') return { data: H.holds.shift(), error: null }
      if (name === 'release_benefit_use') return { data: true, error: null }
      return { data: { reserved: H.reserved }, error: null }
    },
  }),
}))

import { createTicketCheckout } from './tickets'

const buy = () => createTicketCheckout({ buyerProfileId: 'buyer-1', eventId: 'ev-1', ticketTypeId: 'tt-1', qty: 2 })
const calls = () => H.rpc.map((c) => c.name)

beforeEach(() => {
  Object.assign(H, { holds: [{ reserved: true }], rpc: [], expired: [], expireFails: false, sessionStatus: 'complete', sessions: 0, reserved: true, maxUses: 1, kind: 'percent' })
})

describe('a capped benefit at the ticket checkout', () => {
  it('holds one use for the session before the seat, whatever the quantity', async () => {
    expect((await buy()).url).toBeTruthy()
    expect(calls()).toEqual(['hold_benefit_use', 'reserve_ticket_atomic'])
    expect(H.rpc[0].args).toMatchObject({ _benefit_id: 'ben-1', _member: 'buyer-1', _source_key: 'ticket:cs_1', _amount_cents: 17_000 })
    expect(H.rpc[0].args._period_key).toMatch(/^\d{4}-\d{2}$/)
  })

  it('never counts a benefit with no limit', async () => {
    H.maxUses = null
    await buy()
    expect(calls()).toEqual(['reserve_ticket_atomic'])
  })

  it('the loser of two checkouts gets no link, no seat, and its session is closed', async () => {
    H.holds = [{ reserved: false, reason: 'used' }]
    const r = await buy()
    expect(r.url).toBeUndefined()
    expect(r.error).toMatch(/used up/)
    expect(H.expired).toEqual(['cs_1'])
    expect(calls()).toEqual(['hold_benefit_use'])
  })

  it('replaces the member’s own unpaid checkout, but never one that may have been paid', async () => {
    H.holds = [{ reserved: false, reason: 'held', blocking: ['ticket:cs_old'] }, { reserved: true }]
    expect((await buy()).url).toBeTruthy()
    expect(H.expired).toEqual(['cs_old'])

    H.holds = [{ reserved: false, reason: 'held', blocking: ['ticket:cs_old'] }]
    H.expireFails = true
    H.rpc = []
    expect((await buy()).error).toMatch(/another checkout/)
    expect(calls()).toEqual(['hold_benefit_use'])
  })

  it('gives the use back when the seat could not be reserved', async () => {
    H.reserved = false
    expect((await buy()).error).toBeTruthy()
    expect(calls()).toEqual(['hold_benefit_use', 'reserve_ticket_atomic', 'release_benefit_use'])
  })

  it('hands a fully covered ticket to the claim path with the use to hold, and counts nothing itself', async () => {
    H.kind = 'included'
    const r = await buy()
    expect(r).toMatchObject({ free: true, benefitUse: { benefitId: 'ben-1', memberProfileId: 'buyer-1', amountCents: 0 } })
    expect(H.rpc).toEqual([])
  })
})
