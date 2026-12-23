import { describe, it, expect, vi, beforeEach } from 'vitest'

// Pricing P2 (ADR-363) — the PURE webhook-routing logic (no IO / no Stripe / no Supabase): how a
// subscription's metadata.kind + Stripe status map to a payment_status and a Space plan. Plus an IO test
// for reconcileSpaceMembershipSubscription's insert-if-absent path (the paid-membership money fix), over
// a recording mock of the admin client.

// A minimal recording mock: `activeRows` seeds the select() result (the member's current active row, or
// none); `ops` records every update/insert so a test can assert what was written.
const { state } = vi.hoisted(() => ({
  state: {
    activeRows: [] as { id: string; tier_id?: string; stripe_subscription_id: string | null }[],
    retrieve: vi.fn(),
    circle: vi.fn(),
    readError: null as null | {message: string},
    ops: [] as Array<Record<string, unknown>>,
    // Seed a write error to exercise the throw-on-failure / swallow-23505 paths.
    writeError: null as { code?: string; message?: string } | null,
  },
}))
vi.mock('./stripe', () => ({ stripe: { subscriptions: { retrieve: state.retrieve } } }))
vi.mock('@/lib/spaces/tier-circle', () => ({ syncTierCircleAccess: state.circle }))
vi.mock('./subscription-receipt', () => ({ sendSpaceMembershipReceipts: vi.fn(async () => {}) }))
vi.mock('@/lib/supabase/admin', () => {
  const makeSelect = () => {
    const chain: Record<string, unknown> = {}
    chain.eq = () => chain
    chain.limit = () => Promise.resolve({ data: state.activeRows, error: state.readError })
    return chain
  }
  return {
    createAdminClient: () => ({
      from: (table: string) => ({
        select: () => makeSelect(),
        update: (v: Record<string, unknown>) => {
          state.ops.push({ op: 'update', table, v })
          const update = {
            eq: () => update,
            is: () => update,
            select: () => Promise.resolve({ error: state.writeError, data: state.activeRows }),
          }
          return update
        },
        insert: (rows: Record<string, unknown>[]) => {
          state.ops.push({ op: 'insert', table, rows })
          return Promise.resolve({ error: state.writeError })
        },
      }),
    }),
  }
})

import {
  paymentStatusForSubscription,
  subscriptionKind,
  planForSubscription,
  reconcileSpaceMembershipSubscription,
  routeSpaceSubscription,
} from './space-subscriptions'

describe('paymentStatusForSubscription', () => {
  it('active/trialing → active', () => {
    expect(paymentStatusForSubscription('active')).toBe('active')
    expect(paymentStatusForSubscription('trialing')).toBe('active')
  })

  it('past_due → past_due', () => {
    expect(paymentStatusForSubscription('past_due')).toBe('past_due')
  })

  it('unpaid/canceled/incomplete_expired → canceled', () => {
    expect(paymentStatusForSubscription('unpaid')).toBe('canceled')
    expect(paymentStatusForSubscription('canceled')).toBe('canceled')
    expect(paymentStatusForSubscription('incomplete_expired')).toBe('canceled')
  })

  it('anything else (incomplete / null / unknown) → pending', () => {
    expect(paymentStatusForSubscription('incomplete')).toBe('pending')
    expect(paymentStatusForSubscription(null)).toBe('pending')
    expect(paymentStatusForSubscription(undefined)).toBe('pending')
    expect(paymentStatusForSubscription('nonsense')).toBe('pending')
  })
})

describe('subscriptionKind', () => {
  it('narrows to the two known Space kinds, else null', () => {
    expect(subscriptionKind({ kind: 'space_plan' })).toBe('space_plan')
    expect(subscriptionKind({ kind: 'space_membership' })).toBe('space_membership')
    // the member Crew/Supporter checkout has NO kind → null (left to the member path)
    expect(subscriptionKind({ profile_id: 'p1', tier: 'crew' })).toBeNull()
    expect(subscriptionKind({ kind: 'tip' })).toBeNull()
    expect(subscriptionKind(null)).toBeNull()
    expect(subscriptionKind(undefined)).toBeNull()
  })
})

describe('planForSubscription', () => {
  it('an active sub sets the metadata tier (narrowed through asSpacePlan · ADR-552)', () => {
    expect(planForSubscription('business', 'active')).toBe('business')
    expect(planForSubscription('nonprofit', 'trialing')).toBe('nonprofit')
    // Retired legacy labels narrow forward: pro/practitioner -> business; whitelabel -> independent
    // (ADR-811 un-folds white-label into the Independent tier); organization -> nonprofit.
    expect(planForSubscription('pro', 'active')).toBe('business')
    expect(planForSubscription('practitioner', 'trialing')).toBe('business')
    expect(planForSubscription('whitelabel', 'active')).toBe('independent')
    expect(planForSubscription('organization', 'active')).toBe('nonprofit')
  })

  it('a past-due sub keeps the tier (still entitled until canceled)', () => {
    expect(planForSubscription('business', 'past_due')).toBe('business')
    expect(planForSubscription('nonprofit', 'past_due')).toBe('nonprofit')
  })

  it('a canceled / incomplete sub reverts to free', () => {
    expect(planForSubscription('business', 'canceled')).toBe('free')
    expect(planForSubscription('business', 'incomplete')).toBe('free')
    expect(planForSubscription('business', null)).toBe('free')
  })

  it('an unknown plan label narrows to free (default-deny)', () => {
    expect(planForSubscription('nonsense', 'active')).toBe('free')
    expect(planForSubscription(null, 'active')).toBe('free')
  })
})

// ── IO: reconcileSpaceMembershipSubscription records a PAID membership (ADR-363 money fix) ─────────────
// createSpaceMembershipCheckout does not pre-create a space_memberships row, so before this fix the
// reconcile's UPDATE matched zero rows and a paying member got nothing. The reconcile now inserts on the
// first-payment case and updates an existing active row otherwise.
function membershipSub(status: string, meta: Record<string, string>) {
  return { id: 'sub_1', status, metadata: meta } as unknown as import('stripe').Stripe.Subscription
}

describe('reconcileSpaceMembershipSubscription (records a paid membership)', () => {
  beforeEach(() => {
    state.activeRows = []
    state.ops = []
    state.writeError = null
    state.readError = null
    state.retrieve.mockReset()
    state.circle.mockReset()
  })

  it('INSERTS the membership on first payment when none exists yet', async () => {
    state.activeRows = []
    await reconcileSpaceMembershipSubscription(membershipSub('active', { space_id: 's1', member_id: 'm1', tier_id: 't1' }))
    const ins = state.ops.find((o) => o.op === 'insert') as { rows: Record<string, unknown>[] } | undefined
    expect(ins, 'should insert a membership row on first payment').toBeTruthy()
    expect(ins!.rows[0]).toMatchObject({
      space_id: 's1',
      member_profile_id: 'm1',
      tier_id: 't1',
      status: 'active',
      payment_status: 'active',
      stripe_subscription_id: 'sub_1',
    })
    expect(state.ops.find((o) => o.op === 'update')).toBeFalsy()
  })

  it('UPDATES the existing active membership instead of inserting', async () => {
    state.activeRows = [{ id: 'mem1', stripe_subscription_id: 'sub_1' }]
    await reconcileSpaceMembershipSubscription(membershipSub('past_due', { space_id: 's1', member_id: 'm1', tier_id: 't1' }))
    const upd = state.ops.find((o) => o.op === 'update') as { v: Record<string, unknown> } | undefined
    expect(upd).toBeTruthy()
    expect(upd!.v).toMatchObject({ payment_status: 'past_due', status: 'active', stripe_subscription_id: 'sub_1' })
    expect(state.ops.find((o) => o.op === 'insert')).toBeFalsy()
  })

  it('does NOT create a membership from a cancel event for a member who never had one', async () => {
    state.activeRows = []
    await reconcileSpaceMembershipSubscription(membershipSub('canceled', { space_id: 's1', member_id: 'm1', tier_id: 't1' }))
    expect(state.ops.length).toBe(0)
  })

  it('cancels the existing active membership on a canceled event', async () => {
    state.activeRows = [{ id: 'mem1', stripe_subscription_id: 'sub_1' }]
    await reconcileSpaceMembershipSubscription(membershipSub('canceled', { space_id: 's1', member_id: 'm1', tier_id: 't1' }))
    const upd = state.ops.find((o) => o.op === 'update') as { v: Record<string, unknown> } | undefined
    expect(upd!.v).toMatchObject({ status: 'cancelled', payment_status: 'canceled' })
  })

  it('no-ops on missing space_id / member_id metadata', async () => {
    await reconcileSpaceMembershipSubscription(membershipSub('active', {}))
    expect(state.ops.length).toBe(0)
  })

  it('does NOT grant an active membership for an incomplete (unpaid) subscription', async () => {
    state.activeRows = []
    // 'incomplete' -> payment_status 'pending'; a new membership must not be inserted active before the
    // first payment settles (it self-heals on the later .updated event once active).
    await reconcileSpaceMembershipSubscription(membershipSub('incomplete', { space_id: 's1', member_id: 'm1', tier_id: 't1' }))
    expect(state.ops.find((o) => o.op === 'insert')).toBeFalsy()
  })

  it('THROWS on a non-unique write error so the webhook retries (never silently drops a paid membership)', async () => {
    state.activeRows = []
    state.writeError = { code: '40001', message: 'deadlock detected' }
    await expect(
      reconcileSpaceMembershipSubscription(membershipSub('active', { space_id: 's1', member_id: 'm1', tier_id: 't1' })),
    ).rejects.toThrow(/space_membership insert failed/)
  })

  it('SWALLOWS the benign 23505 unique-violation from the concurrent-events race', async () => {
    state.activeRows = []
    state.writeError = { code: '23505', message: 'duplicate key' }
    await expect(
      reconcileSpaceMembershipSubscription(membershipSub('active', { space_id: 's1', member_id: 'm1', tier_id: 't1' })),
    ).resolves.toBeUndefined()
  })
  const meta = { kind: 'space_membership', space_id: 's1', member_id: 'm1', tier_id: 't1' }

  it('keeps the original tier through failed renewal, switches on recovery and revokes on expiry', async () => {
    await reconcileSpaceMembershipSubscription(membershipSub('trialing', meta))
    state.activeRows = [{ id: 'm', stripe_subscription_id: 'sub_1', tier_id: 't1' }]
    const next = { ...meta, tier_id: 't2' }
    await reconcileSpaceMembershipSubscription(membershipSub('past_due', next))
    expect(state.ops[1].v).not.toHaveProperty('tier_id')
    expect(state.circle).toHaveBeenLastCalledWith(expect.objectContaining({ tierId: 't1', action: 'grant' }))
    await reconcileSpaceMembershipSubscription(membershipSub('active', next))
    expect(state.circle).toHaveBeenLastCalledWith(expect.objectContaining({ previousTierId: 't1', tierId: 't2', action: 'grant' }))
    state.activeRows[0].tier_id = 't2'
    await reconcileSpaceMembershipSubscription(membershipSub('incomplete_expired', next))
    expect(state.circle).toHaveBeenLastCalledWith(expect.objectContaining({ tierId: 't2', action: 'revoke' }))
  })

  it.each(['sub_new', null])('does not cancel a replacement membership (%s)', async (replacement) => {
    state.activeRows = [{ id: 'm', stripe_subscription_id: replacement, tier_id: 'new' }]
    await routeSpaceSubscription(membershipSub('canceled', meta), { type: 'customer.subscription.deleted', created: 1 })
    expect(state.ops).toEqual([])
    expect(state.retrieve).not.toHaveBeenCalled()
    expect(state.circle).not.toHaveBeenCalled()
  })

  it('resolves old paid events against the current cancellation without adding access', async () => {
    state.retrieve.mockResolvedValue(membershipSub('canceled', meta))
    for (let i = 0; i < 2; i++) {
      await routeSpaceSubscription(membershipSub('active', meta), { type: 'customer.subscription.updated', created: 1 })
    }
    expect(state.retrieve).toHaveBeenCalledWith('sub_1')
    expect(state.ops).toEqual([])
    expect(state.circle).not.toHaveBeenCalled()
  })

  it('retries an unavailable or mismatched subscription and a failed membership read', async () => {
    state.retrieve.mockRejectedValueOnce(new Error('provider unavailable'))
      .mockResolvedValueOnce(membershipSub('active', { ...meta, space_id: 'other' }))
    const event = () => routeSpaceSubscription(membershipSub('active', meta), { created: 1 })
    await expect(event()).rejects.toThrow('provider unavailable')
    await expect(event()).rejects.toThrow('identity')
    state.readError = { message: 'read failure' }
    await expect(reconcileSpaceMembershipSubscription(membershipSub('active', meta))).rejects.toThrow('read failure')
    expect(state.ops).toEqual([])
    expect(state.circle).not.toHaveBeenCalled()
  })

  it('does not grant a competing tier when a different subscription wins the insert race', async () => {
    state.writeError = { code: '23505', message: 'duplicate key' }
    await reconcileSpaceMembershipSubscription(membershipSub('active', meta))
    expect(state.circle).not.toHaveBeenCalled()
  })
})
