// A member who cancels must never be left paying. These run the real cancelMembership with Stripe
// answering, refusing, or going quiet after it already cancelled.
import { beforeEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  cancel: vi.fn(),
  retrieve: vi.fn(),
  access: vi.fn(async () => ({ granted: false, reason: 'revoked' })),
}))
vi.mock('@/lib/billing/stripe', () => ({ stripe: { subscriptions: { cancel: h.cancel, retrieve: h.retrieve } } }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'mia', getCallerProfile: async () => ({ id: 'mia', webRole: 'none' }) }))
vi.mock('./store', () => ({ getSpaceById: async () => null, loadRootSpaceId: async () => 'root' }))
vi.mock('./tier-circle', () => ({ syncTierCircleAccess: h.access }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      let patch: Record<string, unknown> | null = null
      const q = {
        select: () => q,
        update: (v: Record<string, unknown>) => { patch = v; return q },
        eq: () => q,
        maybeSingle: async () => ({ data: h.row, error: null }),
        then: (done: (r: unknown) => unknown) => { if (patch) Object.assign(h.row, patch); return Promise.resolve({ error: null }).then(done) },
      }
      return q
    },
  }),
}))
import { cancelMembership } from './memberships'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.clearAllMocks()
  h.cancel.mockReset()
  h.retrieve.mockReset()
  h.row = { id: 'm', space_id: 'studio', member_profile_id: 'mia', tier_id: 'gold', status: 'active', stripe_subscription_id: 'sub_1' }
})

it('stops the payments, then ends the membership and its access', async () => {
  h.cancel.mockResolvedValue({ status: 'canceled' })
  expect(await cancelMembership('m')).not.toHaveProperty('error')
  expect(h.cancel).toHaveBeenCalledWith('sub_1')
  expect(h.row.status).toBe('cancelled')
  expect(h.access).toHaveBeenCalledWith(expect.objectContaining({ tierId: 'gold', action: 'revoke' }))
})

it.each([
  ['Stripe still bills them', async () => ({ status: 'active' })],
  ['Stripe cannot be reached at all', async () => { throw new Error('offline') }],
])('changes nothing and says to try again when %s', async (_name, answer) => {
  h.cancel.mockRejectedValue(new Error('offline'))
  h.retrieve.mockImplementation(answer)
  expect(await cancelMembership('m')).toEqual({ error: expect.stringMatching(/nothing has changed. Try again/) })
  expect(h.row.status).toBe('active')
  expect(h.access).not.toHaveBeenCalled()
})

it.each([
  ['the first answer was lost but the cancel landed', async () => ({ status: 'canceled' })],
  ['Stripe has no such subscription', async () => { throw Object.assign(new Error('none'), { code: 'resource_missing' }) }],
])('finishes when %s', async (_name, answer) => {
  h.cancel.mockRejectedValue(new Error('lost'))
  h.retrieve.mockImplementation(answer)
  expect(await cancelMembership('m')).not.toHaveProperty('error')
  expect(h.row.status).toBe('cancelled')
})

it('never calls Stripe for a free membership', async () => {
  h.row.stripe_subscription_id = null
  await cancelMembership('m')
  expect(h.cancel).not.toHaveBeenCalled()
  expect(h.row.status).toBe('cancelled')
})
