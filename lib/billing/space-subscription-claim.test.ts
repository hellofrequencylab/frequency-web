import type Stripe from 'stripe'
import { expect, it, vi } from 'vitest'
import { routeSpaceSubscription } from './space-subscriptions'

type Row = Record<string, unknown>
const state = vi.hoisted(() => ({
  retrieve: vi.fn(), circle: vi.fn(), receipt: vi.fn(), guestReceipt: vi.fn(),
  memberships: [] as Row[], guests: [] as Row[], onGuestUpdate: null as null | (() => void),
}))
vi.mock('./stripe', () => ({ stripe: { subscriptions: { retrieve: state.retrieve } } }))
vi.mock('@/lib/spaces/tier-circle', () => ({ syncTierCircleAccess: state.circle }))
vi.mock('./subscription-receipt', () => ({
  sendSpaceMembershipReceipts: state.receipt,
  sendGuestSpaceMembershipReceipts: state.guestReceipt,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const rows = table === 'space_memberships' ? state.memberships : table === 'space_guest_memberships' ? state.guests : null
      if (!rows) throw new Error('Unexpected table ' + table)
      const filters: Row = {}
      const matches = () => rows.filter(row => Object.entries(filters).every(([key, value]) => row[key] === value))
      const by = (key: string, value: unknown) => { filters[key] = value; return query }
      let patch: Row | null = null
      const run = () => {
        if (patch && rows === state.guests) state.onGuestUpdate?.()
        const data = matches().map(row => ({ ...Object.assign(row, patch) }))
        return { data, error: null }
      }
      const query = {
        eq: by, is: by, select: () => query,
        update: (next: Row) => { patch = next; return query },
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        limit: async (n: number) => ({ data: run().data.slice(0,n), error: null }),
        then: (done: (result: unknown) => unknown) => done(run()),
      }
      return query
    },
  }),
}))

it('cancellation that races a guest claim retries against the new membership without cancelling another account', async () => {
  const metadata = { kind: 'space_membership', guest_email: 'visitor@example.test', space_id: 'a', tier_id: 'basic' }
  const sub = (status: string) => ({ id: 'sub_local', metadata, status }) as unknown as Stripe.Subscription
  state.guests = [{ id: 'guest', space_id: 'a', guest_email: metadata.guest_email, tier_id: 'basic',
    stripe_subscription_id: 'sub_local', claimed_profile_id: null, status: 'active', payment_status: 'active' }]
  state.memberships = [{ id: 'other', member_profile_id: 'second', space_id: 'a',
    stripe_subscription_id: 'sub_other', status: 'active', tier_id: 'basic' }]
  const event = { type: 'customer.subscription.updated', created: 1 }
  state.retrieve.mockResolvedValue(sub('past_due'))
  await routeSpaceSubscription(sub('active'), event)
  expect(state.guests[0].payment_status).toBe('past_due')
  state.retrieve.mockResolvedValue(sub('active'))
  await routeSpaceSubscription(sub('past_due'), event)
  expect(state.guests[0].payment_status).toBe('active')
  // A verified guest signs in between the webhook read and its attempted write.
  state.onGuestUpdate = () => {
    state.onGuestUpdate = null
    state.guests[0].claimed_profile_id = 'first'
    state.memberships.push({ id:'new', member_profile_id:'first', space_id:'a', tier_id:'basic',
      stripe_subscription_id:'sub_local', status:'active', payment_status:'active' })
  }
  const cancel = () => routeSpaceSubscription(sub('canceled'), { type: 'customer.subscription.deleted', created: 2 })
  await expect(cancel()).rejects.toThrow(/claim|retry/)
  await cancel()
  await cancel()
  expect(state.memberships.map(row => row.status)).toEqual(['active', 'cancelled'])
  state.retrieve.mockResolvedValue(sub('canceled'))
  await routeSpaceSubscription(sub('active'), event)
  expect(state.memberships.map(row => row.status)).toEqual(['active', 'cancelled'])
  expect(state.circle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ action:'revoke', profileId:'first', tierId:'basic' }))
  expect(state.receipt).not.toHaveBeenCalled()
  expect(state.guestReceipt).not.toHaveBeenCalled()
})

// LIVE-4672: a guest who joined on a Space website is held to the same rule as a signed-in member.
it('a guest membership stays while Stripe retries, ends on unpaid and returns when the bill is paid', async () => {
  const metadata = { kind: 'space_membership', guest_email: 'visitor@example.test', space_id: 'a', tier_id: 'basic' }
  state.memberships = []
  state.guests = [{ id: 'guest', stripe_subscription_id: 'sub_guest', claimed_profile_id: null, status: 'active', payment_status: 'active', tier_id: 'basic' }]
  const seen: unknown[] = []
  for (const status of ['past_due', 'unpaid', 'active']) {
    state.retrieve.mockResolvedValue({ id: 'sub_guest', metadata, status })
    await routeSpaceSubscription({ id: 'sub_guest', metadata, status } as unknown as Stripe.Subscription, { type: 'customer.subscription.updated', created: 1 })
    seen.push([state.guests[0].status, state.guests[0].payment_status])
  }
  expect(seen).toEqual([['active', 'past_due'], ['cancelled', 'canceled'], ['active', 'active']])
})
