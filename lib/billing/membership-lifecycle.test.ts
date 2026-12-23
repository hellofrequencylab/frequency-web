// ONE MEMBERSHIP, START TO END, THROUGH THE REAL RULES. The Stripe webhook reconcile, the Circle and
// Crew engine, the ticket gate, the ticket discount and the queued access retry all run here against one
// in-memory ledger. Only Stripe, the receipt mail and Postgres itself are stand-ins.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Stripe } from 'stripe'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  /** `${table}:${op}` writes or reads that fail until removed. */
  broken: new Set<string>(),
  retrieve: vi.fn(),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const rows = () => (h.tables[table] ??= [])
      const filters: ((r: Row) => boolean)[] = []
      let op: 'select' | 'insert' | 'update' | 'delete' = 'select'
      let values: Row[] = []
      let count = false
      const run = () => {
        if (h.broken.has(`${table}:${op}`)) return { data: null, error: { code: '08006', message: 'offline' } }
        const hit = rows().filter((r) => filters.every((f) => f(r)))
        if (op === 'insert') {
          for (const v of values) {
            const clash = rows().some((r) =>
              (table === 'space_memberships' && r.status === 'active' && r.space_id === v.space_id && r.member_profile_id === v.member_profile_id) ||
              (table === 'memberships' && r.circle_id === v.circle_id && r.profile_id === v.profile_id) ||
              (table === 'entitlement_grants' && r.profile_id === v.profile_id && r.granted_by_tier_id === v.granted_by_tier_id))
            if (clash) return { data: null, error: { code: '23505', message: 'duplicate' } }
            rows().push({ id: `${table}-${rows().length + 1}`, ...v })
          }
          return { data: null, error: null }
        }
        if (op === 'update') for (const r of hit) Object.assign(r, values[0])
        if (op === 'delete') h.tables[table] = rows().filter((r) => !hit.includes(r))
        return count ? { data: null, error: null, count: hit.length } : { data: hit, error: null }
      }
      const q = {
        select: (_c?: string, o?: { head?: boolean }) => { count = !!o?.head; return q },
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q },
        is: (k: string, v: unknown) => { filters.push((r) => (r[k] ?? null) === v); return q },
        limit: () => q,
        insert: (v: Row | Row[]) => { op = 'insert'; values = Array.isArray(v) ? v : [v]; return q },
        update: (v: Row) => { op = 'update'; values = [v]; return q },
        delete: () => { op = 'delete'; return q },
        maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (done: (r: unknown) => unknown) => Promise.resolve(run()).then(done),
      }
      return q
    },
  }),
}))
vi.mock('./stripe', () => ({ appUrl: () => 'https://example.test', stripe: { subscriptions: { retrieve: h.retrieve } } }))
vi.mock('./subscription-receipt', () => ({ sendSpaceMembershipReceipts: vi.fn(async () => {}) }))

import { routeSpaceSubscription } from './space-subscriptions'
import { sendSpaceMembershipReceipts } from './subscription-receipt'
import { benefitAdjustedUnitCents, spaceMembershipGateError } from './tickets'
import { MEMBERSHIP_ACCESS_KIND, runMembershipAccessSync } from '@/lib/spaces/membership-access-retry'
import { syncTierCircleAccess } from '@/lib/spaces/tier-circle'

const IDS = { space_id: 'studio', member_id: 'mia', tier_id: 'gold' }
const deliver = (status: string, meta: Row = {}, id = 'sub_1') => {
  const sub = { id, status, metadata: { kind: 'space_membership', ...IDS, ...meta } } as unknown as Stripe.Subscription
  h.retrieve.mockResolvedValue(sub)
  return routeSpaceSubscription(sub, { type: 'customer.subscription.updated', created: 1 })
}
const standing = () =>
  (h.tables.space_memberships ?? []).find((r) => r.member_profile_id === 'mia' && r.status === 'active') as
    { tier_id: string; status: string; payment_status: string } | undefined
const circles = () => (h.tables.memberships ?? []).filter((r) => r.profile_id === 'mia' && r.status === 'active').map((r) => r.circle_id)
const crew = () => (h.tables.entitlement_grants ?? []).filter((r) => r.profile_id === 'mia').map((r) => r.granted_by_tier_id)
const queued = () => (h.tables.notification_queue ?? []).filter((r) => r.kind === MEMBERSHIP_ACCESS_KIND)
/** What a $100 members ticket costs Mia right now, or the refusal she reads. */
const ticket = (needsTier: string | null = null) => {
  const now = standing()
  const refused = spaceMembershipGateError(
    { space_members_only: true, space_tier_id: needsTier },
    now ? { tier_id: now.tier_id, status: now.status } : null, 'Sample Studio')
  if (refused) return refused
  return benefitAdjustedUnitCents({
    mode: 'fixed', listUnitCents: 10_000, tierId: now!.tier_id, benefits: [
      { id: 'b1', spaceId: 'studio', kind: 'percent', value: 1500, scope: 'all', label: 'Gold, 15% off', maxUses: null,
        period: 'month', startsAt: null, endsAt: null, isActive: true, tierIds: ['gold'] },
    ],
  }).unitCents
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  h.broken.clear()
  h.retrieve.mockReset()
  vi.mocked(sendSpaceMembershipReceipts).mockClear()
  h.tables = {
    spaces: [{ id: 'studio', owner_profile_id: 'owner' }],
    space_members: [],
    space_membership_tiers: [
      { id: 'gold', space_id: 'studio', price_cents: 5000, circle_id: 'gold-circle' },
      { id: 'silver', space_id: 'studio', price_cents: 2000, circle_id: 'silver-circle' },
    ],
    circles: [{ id: 'gold-circle', space_id: 'studio' }, { id: 'silver-circle', space_id: 'studio' }],
    event_tickets: [{ id: 'held', buyer_profile_id: 'mia', status: 'paid', amount_cents: 8500 }],
  }
})

describe('failed renewal, recovery and cancellation', () => {
  it('moves the discount, the members ticket, the Circle and Crew together at every step', async () => {
    expect(ticket()).toMatch(/Join their membership first/)
    await deliver('active')
    expect([ticket('gold'), circles(), crew()]).toEqual([8500, ['gold-circle'], ['gold']])

    await deliver('past_due')
    expect(standing()?.payment_status).toBe('past_due')
    expect([ticket('gold'), circles(), crew()]).toEqual([8500, ['gold-circle'], ['gold']])

    await deliver('active')
    expect(standing()?.payment_status).toBe('active')
    expect([ticket('gold'), circles(), crew()]).toEqual([8500, ['gold-circle'], ['gold']])

    await deliver('canceled')
    await deliver('canceled')
    expect(ticket()).toMatch(/Join their membership first/)
    expect([circles(), crew()]).toEqual([[], []])
    // A ticket she already paid for is hers: ending the membership never touches it.
    expect(h.tables.event_tickets).toEqual([{ id: 'held', buyer_profile_id: 'mia', status: 'paid', amount_cents: 8500 }])
    expect(queued()).toHaveLength(0)
  })

  it('holds a tier change until the failed payment recovers', async () => {
    await deliver('active', { tier_id: 'silver' })
    await deliver('past_due', { tier_id: 'gold' })
    expect([ticket('gold'), circles(), crew()]).toEqual([expect.stringMatching(/different Sample Studio membership tier/), ['silver-circle'], ['silver']])
    await deliver('active', { tier_id: 'gold' })
    expect([ticket('gold'), circles(), crew()]).toEqual([8500, ['gold-circle'], ['gold']])
  })

  it('keeps a Circle she joined herself after the membership ends', async () => {
    h.tables.memberships = [{ id: 'own', profile_id: 'mia', circle_id: 'gold-circle', status: 'active', granted_by_tier_id: null }]
    await deliver('active')
    await deliver('canceled')
    expect(circles()).toEqual(['gold-circle'])
  })
})

// LIVE-4672, owner ruling 2026-12-22: benefits end after Stripe's last retry, and never stay on because Stripe
// leaves the subscription open as `unpaid`.
describe('the last retry fails', () => {
  /** A subscription bought long enough ago to have reached a renewal. */
  const renew = (status: string, meta: Row = {}, id = 'sub_1') => {
    const sub = { id, status, created: 1, metadata: { kind: 'space_membership', ...IDS, ...meta } } as unknown as Stripe.Subscription
    h.retrieve.mockResolvedValue(sub)
    return routeSpaceSubscription(sub, { type: 'customer.subscription.updated', created: 1 })
  }
  const everything = () => [ticket('gold'), circles(), crew()]
  const all = [8500, ['gold-circle'], ['gold']]

  it('keeps every benefit while Stripe retries, ends them all on unpaid, and gives them back when the bill is paid', async () => {
    await renew('active')
    await renew('past_due')
    await renew('past_due')
    expect(everything()).toEqual(all)

    await renew('unpaid')
    await renew('unpaid')
    expect(standing()).toBeUndefined()
    expect(everything()).toEqual([expect.stringMatching(/Join their membership first/), [], []])

    await renew('active')
    await renew('active')
    expect(standing()).toMatchObject({ tier_id: 'gold', payment_status: 'active' })
    expect(everything()).toEqual(all)
    // The same membership opened again, not a second one, and nobody was welcomed twice.
    expect(h.tables.space_memberships).toHaveLength(1)
    expect(vi.mocked(sendSpaceMembershipReceipts)).toHaveBeenCalledTimes(1)
  })

  it('never disturbs a membership she bought again in the meantime', async () => {
    await renew('active')
    await renew('unpaid')
    await renew('active', { tier_id: 'silver' }, 'sub_2')
    await renew('unpaid')
    expect(standing()).toMatchObject({ tier_id: 'silver', stripe_subscription_id: 'sub_2' })
    expect(circles()).toEqual(['silver-circle'])
  })
})

describe('access that could not be written is queued and converges', () => {
  it('takes back the Circle and Crew after a cancellation whose deletes failed', async () => {
    await deliver('active')
    h.broken.add('memberships:delete').add('entitlement_grants:delete')
    await deliver('canceled')
    expect([circles(), crew()]).toEqual([['gold-circle'], ['gold']])
    expect(queued()).toHaveLength(1)

    const job = queued()[0].payload as Row
    await expect(runMembershipAccessSync(job)).rejects.toThrow('not in line')
    expect(queued()).toHaveLength(1) // a retry never queues another retry
    h.broken.clear()
    await runMembershipAccessSync(job)
    await runMembershipAccessSync(job)
    expect([circles(), crew()]).toEqual([[], []])
  })

  it('never evicts a member who rejoined before the late retry ran', async () => {
    await deliver('active')
    h.broken.add('memberships:delete')
    await deliver('canceled')
    h.broken.clear()
    await deliver('active', {}, 'sub_2')
    await runMembershipAccessSync(queued()[0].payload as Row)
    expect([circles(), crew()]).toEqual([['gold-circle'], ['gold']])
  })

  it('finishes a grant that failed, and never grants one whose membership has since ended', async () => {
    h.broken.add('memberships:insert')
    await deliver('active')
    expect(circles()).toEqual([])
    const job = queued()[0].payload as Row
    h.broken.clear()
    await runMembershipAccessSync(job)
    expect(circles()).toEqual(['gold-circle'])
    await deliver('canceled')
    await runMembershipAccessSync(job)
    expect(circles()).toEqual([])
  })

  it('queues both tiers when a switch could not clear the old one', async () => {
    await deliver('active', { tier_id: 'silver' })
    h.broken.add('memberships:delete')
    await deliver('active', { tier_id: 'gold' })
    h.broken.clear()
    for (const job of queued()) await runMembershipAccessSync(job.payload as Row)
    expect([circles(), crew()]).toEqual([['gold-circle'], ['gold']])
  })

  it('waits when the membership cannot be read, and refuses a job with no member', async () => {
    h.broken.add('space_memberships:select')
    await expect(runMembershipAccessSync({ spaceId: 'studio', profileId: 'mia', tierId: 'gold' })).rejects.toThrow('Could not read')
    await expect(runMembershipAccessSync({ spaceId: 'studio' })).rejects.toMatchObject({ terminalQueueFailure: true })
  })

  it('stays quiet when even the queue is down, so the payment still settles', async () => {
    h.broken.add('notification_queue:insert').add('memberships:delete')
    await expect(syncTierCircleAccess({ spaceId: 'studio', profileId: 'mia', tierId: 'gold', action: 'revoke' }))
      .resolves.toMatchObject({ reason: 'error' })
  })
})
