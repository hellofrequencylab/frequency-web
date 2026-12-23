// Someone on a Space's waitlist pays. Their waitlist row holds the one open row per person per Space, so the insert is
// refused; the payment must still become a membership, once.
import { beforeEach, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], circle: vi.fn(), receipt: vi.fn(async () => {}), updateError: null as null | { code?: string; message?: string } }))
vi.mock('./stripe', () => ({ stripe: { subscriptions: { retrieve: vi.fn() } } }))
vi.mock('@/lib/spaces/tier-circle', () => ({ syncTierCircleAccess: h.circle }))
vi.mock('./subscription-receipt', () => ({ sendSpaceMembershipReceipts: h.receipt }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      let rows = h.rows
      let patch: Row | null = null
      const run = () => {
        if (patch && h.updateError) return { data: null, error: h.updateError }
        if (patch) rows.forEach((r) => Object.assign(r, patch))
        return { data: rows.map((r) => ({ ...r })), error: null }
      }
      const q = {
        select: (): unknown => (patch ? Promise.resolve(run()) : q),
        update: (v: Row) => { patch = v; return q },
        eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return q },
        is: (k: string, v: unknown) => { rows = rows.filter((r) => (r[k] ?? null) === v); return q },
        limit: async () => run(),
        insert: async ([v]: Row[]) => {
          const open = h.rows.some((r) => r.space_id === v.space_id && r.member_profile_id === v.member_profile_id && r.status !== 'cancelled')
          if (open) return { error: { code: '23505', message: 'duplicate key' } }
          h.rows.push({ id: 'new', ...v })
          return { error: null }
        },
      }
      return q
    },
  }),
}))
import { reconcileSpaceMembershipSubscription as reconcile } from './space-subscriptions'

const sub = (status = 'active', id = 'sub_1') =>
  ({ id, status, metadata: { kind: 'space_membership', space_id: 's', member_id: 'mia', tier_id: 'gold' } }) as never
beforeEach(() => {
  h.circle.mockReset()
  h.receipt.mockClear()
  h.updateError = null
  h.rows = [
    { id: 'w', space_id: 's', member_profile_id: 'mia', tier_id: 'gold', status: 'waitlist', stripe_subscription_id: null },
    { id: 'other', space_id: 's', member_profile_id: 'sam', tier_id: 'gold', status: 'waitlist', stripe_subscription_id: null },
  ]
})

it('turns the waitlist spot into the paid membership, once, however often the event arrives', async () => {
  await reconcile(sub())
  await reconcile(sub())
  expect(h.rows).toHaveLength(2)
  expect(h.rows[0]).toMatchObject({ status: 'active', tier_id: 'gold', payment_status: 'active', stripe_subscription_id: 'sub_1' })
  expect(h.rows[1].status).toBe('waitlist')
  expect(h.circle).toHaveBeenCalledWith(expect.objectContaining({ profileId: 'mia', action: 'grant' }))
  expect(h.receipt).toHaveBeenCalledTimes(1)
})

it.each(['incomplete', 'past_due', 'canceled'])('leaves them waiting while nothing is paid (%s)', async (status) => {
  await reconcile(sub(status))
  expect(h.rows[0].status).toBe('waitlist')
  expect(h.circle).not.toHaveBeenCalled()
})

it('asks Stripe to retry when the spot could not be turned into a membership', async () => {
  h.updateError = { code: '57014', message: 'timeout' }
  await expect(reconcile(sub())).rejects.toThrow(/waitlist join failed/)
  expect(h.receipt).not.toHaveBeenCalled()
})
