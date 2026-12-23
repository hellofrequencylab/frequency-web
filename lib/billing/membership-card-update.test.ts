// LIVE-4801. A member with a failed payment opens Stripe's card page for their own membership only, and the card
// they save there is the one Stripe charges. Stripe is faked; nothing here reaches it.
import { beforeEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  viewer: 'mia' as string | null,
  rows: [] as Record<string, unknown>[],
  sub: {} as Record<string, unknown>,
  calls: [] as [string, ...unknown[]][],
  portalFails: false,
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => h.viewer, getCallerProfile: async () => null }))
vi.mock('./portal-config', () => ({ portalConfigurationId: async () => 'bpc_1' }))
vi.mock('./stripe', () => ({
  appUrl: () => 'https://app.test',
  stripe: {
    subscriptions: {
      retrieve: async (...a: unknown[]) => { h.calls.push(['retrieve', ...a]); return h.sub },
      update: async (...a: unknown[]) => { h.calls.push(['sub.update', ...a]) },
    },
    customers: { update: async (...a: unknown[]) => { h.calls.push(['customer.update', ...a]) } },
    billingPortal: { sessions: { create: async (...a: unknown[]) => {
      h.calls.push(['portal', ...a])
      if (h.portalFails) throw new Error('No such configuration: bpc_1')
      return { url: 'https://billing.stripe.test/p/1' }
    } } },
  },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      let rows = h.rows
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return q },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      }
      return q
    },
  }),
}))
import { openMembershipCardUpdate } from '@/lib/spaces/memberships-actions'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  h.viewer = 'mia'
  h.portalFails = false
  h.calls = []
  h.rows = [{ id: 'm1', space_id: 'studio', member_profile_id: 'mia', status: 'active', stripe_subscription_id: 'sub_1' }]
  h.sub = { id: 'sub_1', status: 'past_due', customer: 'cus_1', default_payment_method: 'pm_dead', metadata: { kind: 'space_membership', space_id: 'studio' } }
})
const named = (name: string) => h.calls.filter((c) => c[0] === name)

it('opens the card page for that membership, on the platform account', async () => {
  expect(await openMembershipCardUpdate('m1')).toMatchObject({ data: { url: 'https://billing.stripe.test/p/1' } })
  const [, params, options] = named('portal')[0]
  expect(params).toMatchObject({ customer: 'cus_1', configuration: 'bpc_1', flow_data: { type: 'payment_method_update' } })
  expect(options).toBeUndefined()
})

it('moves the old card to the customer before unpinning it, so the new card is the one charged', async () => {
  await openMembershipCardUpdate('m1')
  expect(h.calls.map((c) => c[0])).toEqual(['retrieve', 'customer.update', 'sub.update', 'portal'])
  expect(named('customer.update')[0].slice(1)).toEqual(['cus_1', { invoice_settings: { default_payment_method: 'pm_dead' } }])
  expect(named('sub.update')[0].slice(1)).toEqual(['sub_1', { default_payment_method: '' }])
})

it('leaves a card the member already changed alone on a second visit', async () => {
  h.sub.default_payment_method = null
  await openMembershipCardUpdate('m1')
  expect(h.calls.map((c) => c[0])).toEqual(['retrieve', 'portal'])
})

it.each([
  ['someone else’s membership', () => { h.viewer = 'noah' }],
  ['a free membership', () => { h.rows[0].stripe_subscription_id = null }],
  ['a membership that ended', () => { h.rows[0].status = 'cancelled' }],
])('never reaches Stripe for %s', async (_name, change) => {
  change()
  expect(await openMembershipCardUpdate('m1')).toEqual({ error: 'There is no card to update on this membership.' })
  expect(h.calls).toEqual([])
})

it.each([
  ['belongs to another Space', { metadata: { kind: 'space_membership', space_id: 'other' } }],
  ['is a Space plan', { metadata: { kind: 'space_plan', space_id: 'studio' } }],
  ['already ended', { status: 'canceled' }],
])('opens nothing when the subscription %s', async (_name, change) => {
  Object.assign(h.sub, change)
  expect(await openMembershipCardUpdate('m1')).toHaveProperty('error')
  expect(h.calls.map((c) => c[0])).toEqual(['retrieve'])
})

it('asks a signed-out visitor to sign in, and shows a plain line when Stripe refuses', async () => {
  h.viewer = null
  expect(await openMembershipCardUpdate('m1')).toEqual({ error: 'Sign in to update your card.' })
  h.viewer = 'mia'
  h.portalFails = true
  expect(await openMembershipCardUpdate('m1')).toEqual({ error: 'We could not open the card page. Try again in a moment.' })
})
