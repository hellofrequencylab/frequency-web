// The "one stamp away" push is the reward notice a Space is metered on (space_reward_notices). What
// matters at this call site: the notice carries the identity of the visit that caused it, a full month
// or a repeat sends nothing, the stamp and the Zaps are never affected by the meter, and a push that
// reached nobody gives its place back. The accept itself is tested in
// lib/spaces/planner-meters.test.ts and raced on PostgreSQL in test/local-db/space_reward_notices.py.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  accept: vi.fn(),
  release: vi.fn(async () => undefined),
  pushes: 0,
  enqueued: 1,
  awards: 0,
}))
vi.mock('@/lib/spaces/counted-meters', () => ({ acceptRewardNotice: (...a: unknown[]) => h.accept(...a) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    // One stamp short of the reward: this is the visit that sends the nudge.
    rpc: async () => ({ data: { stamped: true, stamps: 5, required: 6, earned: false }, error: null }),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { slug: 'corner', name: 'The Corner', brand_name: null } }) }) }) }),
  }),
}))
vi.mock('@/lib/zaps', () => ({ awardZapsForAction: vi.fn(async () => (h.awards++, { awarded: true, amount: 25 })) }))
vi.mock('@/lib/notifications/router', () => ({
  routeNotification: vi.fn(async () => (h.pushes++, { event: 'loyalty.nudge', outcomes: [], enqueuedCount: h.enqueued })),
}))
vi.mock('./store', () => ({ loyaltyEnabled: () => true, getLoyaltyProgram: async () => ({ status: 'on', rewardTitle: 'Free coffee' }) }))

import { recordLoyaltyVisit } from './visit'

beforeEach(() => {
  h.pushes = 0
  h.awards = 0
  h.enqueued = 1
  h.release.mockClear()
  h.accept.mockReset().mockResolvedValue({ send: true, release: h.release })
})

const visit = () => recordLoyaltyVisit('space-1', 'member-1', '2026-12-21')

describe('the reward notice at the check-in', () => {
  it('asks for a place with the visit as its identity, then sends once', async () => {
    await visit()
    expect(h.accept).toHaveBeenCalledTimes(1)
    const [space, key] = h.accept.mock.calls[0] as [string, string]
    expect(space).toBe('space-1')
    expect(key).toBe('loyalty.nudge:member-1:2026-12-21')
    expect(h.pushes).toBe(1)
    expect(h.release).not.toHaveBeenCalled()
  })

  it('a retried check-in asks with the same identity', async () => {
    await visit()
    await visit()
    const keys = h.accept.mock.calls.map((c) => c[1])
    expect(keys[0]).toBe(keys[1])
  })

  it.each([
    ['the month is full', 'full'],
    ['the same visit was already accepted', 'duplicate'],
  ])('when %s nothing is pushed, and the stamp and its Zaps stand', async (_name, reason) => {
    h.accept.mockResolvedValue({ send: false, reason })
    const res = await visit()
    expect(h.pushes).toBe(0)
    expect(res.outcome).toMatchObject({ stamps: 5, required: 6 })
    expect(h.awards).toBeGreaterThan(0)
  })

  it('a push that reached nobody gives its place back', async () => {
    h.enqueued = 0
    await visit()
    expect(h.pushes).toBe(1)
    expect(h.release).toHaveBeenCalledTimes(1)
  })
})
