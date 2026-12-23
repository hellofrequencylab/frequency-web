// A paid tier's member limit, enforced where the checkout is created. No Stripe: session creation is a fake.
import { beforeEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  create: vi.fn(),
  rows: {} as Record<string, Record<string, unknown>[]>,
  countFails: '',
}))
vi.mock('server-only', () => ({}))
vi.mock('./stripe', () => ({ appUrl: () => 'https://local.invalid', stripe: { checkout: { sessions: { create: h.create } } } }))
vi.mock('./space-subscriptions', () => ({ routeSpaceSubscription: vi.fn() }))
vi.mock('./connect', () => ({ getConnectStatus: async () => ({ ready: true, accountId: 'owner' }) }))
vi.mock('./receipt-address', () => ({ receiptEmailFor: async () => 'mia@example.org' }))
vi.mock('./fees', () => ({ spaceTakeRateCents: async () => 0 }))
vi.mock('./card-fee', () => ({ cardFeePassesThrough: () => false }))
vi.mock('./guest-card-fee', () => ({ guestCardFeeApplies: () => false }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ checkoutGaMetadata: async () => ({}) }))
vi.mock('@/lib/commerce/order-source', () => ({ classifyOrderSource: async () => ({ source: 'self' }) }))
vi.mock('@/lib/pricing/settings', () => ({ billingLive: async () => true }))
vi.mock('@/lib/pricing/network-world', () => ({ effectiveOrderSource: () => 'self' }))
vi.mock('@/lib/pricing/payments-gate', () => ({ spacePaymentsVerdict: async () => ({ ok: true }) }))
vi.mock('@/lib/spaces/sandbox-guard', () => ({ isSandboxSpace: async () => false }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let rows = h.rows[table] ?? []
      let head = false
      const keep = (f: (r: Record<string, unknown>) => boolean) => { rows = rows.filter(f); return q }
      const q = {
        select: (_c: string, o?: { head?: boolean }) => { head = !!o?.head; return q },
        eq: (k: string, v: unknown) => keep((r) => r[k] === v),
        neq: (k: string, v: unknown) => keep((r) => r[k] !== v),
        is: (k: string, v: unknown) => keep((r) => (r[k] ?? null) === v),
        not: (k: string, _o: string, v: unknown) => keep((r) => (r[k] ?? null) !== v),
        maybeSingle: async () => ({ data: rows[0] ?? null }),
        limit: async () => ({ data: rows, error: null }),
        then: (done: (r: unknown) => unknown) =>
          Promise.resolve(head && h.countFails === table ? { count: null, error: new Error('read') } : { count: rows.length, error: null }).then(done),
      }
      return q
    },
  }),
}))
import { createSpaceMembershipCheckout as checkout } from './space-membership-checkout'

const member = (id: string, over = {}) => ({ space_id: 'space', tier_id: 'tier', member_profile_id: id, status: 'active', stripe_subscription_id: `sub_${id}`, ...over })
const guest = (email: string, over = {}) => ({ space_id: 'space', tier_id: 'tier', guest_email: email, status: 'active', claimed_profile_id: null, ...over })
const cap = (capacity: number | null) => { h.rows.space_membership_tiers[0].capacity = capacity }

beforeEach(() => {
  h.countFails = ''
  h.create.mockReset().mockResolvedValue({ id: 'cs_fake', url: 'https://local.invalid/checkout' })
  h.rows = {
    spaces: [{ id: 'space', owner_profile_id: 'owner' }],
    space_membership_tiers: [{ id: 'tier', space_id: 'space', is_active: true, price_cents: 2500, capacity: 2 }],
    space_memberships: [member('a')],
    space_guest_memberships: [],
  }
})

it('sells the last place, then refuses the next person before any session exists', async () => {
  expect((await checkout('space', 'tier', 'mia')).sessionId).toBe('cs_fake')
  h.rows.space_memberships.push(member('mia'))
  h.create.mockClear()
  expect(await checkout('space', 'tier', 'sam')).toEqual({ reason: 'tier_full' })
  expect(await checkout('space', 'tier', null, 'month', { guestEmail: 'guest@example.org' })).toEqual({ reason: 'tier_full' })
  expect(h.create).not.toHaveBeenCalled()
})

it('counts a website guest who paid and has not signed in, once', async () => {
  h.rows.space_guest_memberships.push(guest('g@example.org'))
  expect(await checkout('space', 'tier', 'mia')).toEqual({ reason: 'tier_full' })
  h.rows.space_guest_memberships[0].claimed_profile_id = 'a'
  expect((await checkout('space', 'tier', 'mia')).sessionId).toBe('cs_fake')
})

it('ignores cancelled members, waitlist spots, other tiers and other Spaces', async () => {
  h.rows.space_memberships.push(member('b', { status: 'cancelled' }), member('c', { status: 'waitlist' }), member('d', { tier_id: 'other' }), member('e', { space_id: 'other' }))
  expect((await checkout('space', 'tier', 'mia')).sessionId).toBe('cs_fake')
})

it('lets a member who already holds a place on the full tier start paying for it', async () => {
  h.rows.space_memberships.push(member('mia', { stripe_subscription_id: null }))
  expect((await checkout('space', 'tier', 'mia')).sessionId).toBe('cs_fake')
})

it('keeps an offered place for the person it was offered to', async () => {
  h.rows.space_memberships.push(member('mia', { status: 'waitlist', stripe_subscription_id: null, place_offered_at: '2026-12-02' }))
  expect(await checkout('space', 'tier', 'sam')).toEqual({ reason: 'tier_full' })
  expect((await checkout('space', 'tier', 'mia')).sessionId).toBe('cs_fake')
})

it('a limit of zero sells nothing, and no limit never counts', async () => {
  cap(0)
  expect(await checkout('space', 'tier', 'mia')).toEqual({ reason: 'tier_full' })
  cap(null)
  h.countFails = 'space_memberships'
  expect((await checkout('space', 'tier', 'mia')).sessionId).toBe('cs_fake')
})

it.each(['space_memberships', 'space_guest_memberships'])('charges nobody when the %s count cannot be read', async (table) => {
  h.countFails = table
  expect(await checkout('space', 'tier', 'mia')).toEqual({ reason: 'error' })
  expect(h.create).not.toHaveBeenCalled()
})
