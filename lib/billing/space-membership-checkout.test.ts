import { beforeEach, expect, it, vi } from 'vitest'
import { createSpaceMembershipCheckout as checkout } from './space-membership-checkout'

const fixture = vi.hoisted(() => ({
  create: vi.fn(),
  records: {} as Record<string, Record<string, unknown>[]>,
  unreadable: '',
}))
vi.mock('server-only', () => ({}))
vi.mock('./stripe', () => ({ appUrl: () => 'https://local.invalid', stripe: { checkout: { sessions: { create: fixture.create } } } }))
vi.mock('./space-subscriptions', () => ({ routeSpaceSubscription: vi.fn() }))
vi.mock('./connect', () => ({ getConnectStatus: async () => ({ ready: true, accountId: 'owner' }) }))
vi.mock('./receipt-address', () => ({ receiptEmailFor: async () => 'Signed@Example.org' }))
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
      let rows = fixture.records[table]
      const q = {
        select: () => q,
        eq: (key: string, value: unknown) => { rows = rows.filter(row => row[key] === value); return q },
        is: (key: string, value: unknown) => q.eq(key, value),
        maybeSingle: () => ({ data: rows[0] }),
        limit: () => table === fixture.unreadable ? { error: Error('read') } : { data: rows },
      }
      return q
    },
  }),
}))
const active = { space_id: 'space', member_profile_id: 'member', status: 'active', stripe_subscription_id: 'prior' }
const guest = { space_id: 'space', guest_email: 'signed@example.org', status: 'active', claimed_profile_id: null }
beforeEach(() => {
  fixture.unreadable = ''
  fixture.create.mockReset().mockResolvedValue({ id: 'cs_fake', url: 'https://local.invalid/checkout' })
  fixture.records = {
    spaces: [{ id: 'space', owner_profile_id: 'owner' }],
    space_membership_tiers: [{ id: 'tier', space_id: 'space', is_active: true, price_cents: 550, annual_price_cents: 5400 }],
    space_memberships: [], space_guest_memberships: [],
  }
})
it.each(['active', 'past_due', 'pending'])('stops a second subscription even on a different tier or cadence (%s)', async payment_status => {
  fixture.records.space_memberships.push({ ...active, payment_status, tier_id: 'original' })
  expect(await checkout('space','tier','member','year')).toEqual({ reason: 'already_subscribed' })
  expect(fixture.create).not.toHaveBeenCalled()
})
it.each(['space_memberships', 'space_guest_memberships'])('stops on an incomplete %s read', async table => {
  fixture.unreadable = table
  expect(await checkout('space','tier','member')).toEqual({ reason: 'error' })
  expect(fixture.create).not.toHaveBeenCalled()
})
it('keeps the guest refusal generic and checks the trusted address for a member', async () => {
  fixture.records.space_guest_memberships.push(guest)
  expect(await checkout('space','tier',null,'month',{ guestEmail: ' SIGNED@example.org ' })).toEqual({ reason: 'error' })
  expect(await checkout('space','tier','member','month',{ guestEmail: 'other@example.org' })).toEqual({ reason: 'already_subscribed' })
  expect(fixture.create).not.toHaveBeenCalled()
})
it('allows upgrades, rejoining and unrelated subscriptions, and keys concurrent signed-in retries', async () => {
  fixture.records.space_memberships.push(
    { ...active, stripe_subscription_id: null }, { ...active, status: 'cancelled' },
    { ...active, member_profile_id: 'different' }, { ...active, space_id: 'different' },
  )
  fixture.records.space_guest_memberships.push({ ...guest, claimed_profile_id: 'member' })
  const time = vi.spyOn(Date, 'now').mockReturnValue(100000)
  try {
    const results = await Promise.all([checkout('space','tier','member'), checkout('space','tier','member')])
    expect(results.map(r => r.sessionId)).toEqual(['cs_fake','cs_fake'])
    const keys = fixture.create.mock.calls.map(call => call[1].idempotencyKey)
    expect(keys).toEqual(['membership:space:member:hosted:0', 'membership:space:member:hosted:0'])
  } finally { time.mockRestore() }
})
it('never reuses a session via a guest address alone', async () => {
  expect((await checkout('space','tier',null,'month',{ guestEmail:'guest@example.org' })).sessionId).toBe('cs_fake')
  expect(fixture.create.mock.calls[0][1]).toBeUndefined()
})
