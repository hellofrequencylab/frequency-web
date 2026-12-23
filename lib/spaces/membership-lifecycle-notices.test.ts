// The waitlist of a PAID tier: joining it is free, being offered a place never makes anyone a member, and the place is
// held until they pay. Then who is told when a membership ends. In-memory rows; no Stripe, no outbox.
import { beforeEach, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  me: 'owner',
  admin: true,
  billing: true,
  countFails: false,
  tiersFail: false,
  tables: {} as Record<string, Record<string, unknown>[]>,
  beforeOffer: null as null | (() => void),
  route: vi.fn(async (..._a: unknown[]) => ({})),
  access: vi.fn(async () => ({})),
  stop: vi.fn(async (_id: string) => ({})),
}))
vi.mock('server-only', () => ({}))
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: (f: unknown) => f }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => h.me, getCallerProfile: async () => ({ id: h.me, webRole: 'none' }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id, slug: 'river', name: 'River Studio', ownerProfileId: 'owner', type: 'space', plan: 'business' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ isAdmin: h.admin, canEditProfile: h.admin }) }))
vi.mock('@/lib/pricing/settings', () => ({ billingLive: async () => h.billing }))
vi.mock('@/lib/billing/stripe', () => ({ stripe: { subscriptions: { cancel: h.stop, retrieve: async () => ({ status: 'active' }) } } }))
vi.mock('@/lib/spaces/tier-circle', () => ({ syncTierCircleAccess: h.access }))
vi.mock('@/lib/spaces/drip-enroll', () => ({ fireSpaceTrigger: vi.fn() }))
vi.mock('@/lib/crm/lead-capture', () => ({ ensureSpaceMemberContact: vi.fn() }))
vi.mock('@/lib/crm/interactions', () => ({ recordSpaceMemberActivity: vi.fn() }))
vi.mock('@/lib/collective/shared-membership', () => ({ resolveSharedMembership: async () => null }))
vi.mock('@/lib/notifications/router', () => ({ routeNotification: h.route }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const all = (h.tables[table] ??= [])
      let tests: ((r: Row) => boolean)[] = []
      let patch: Row | null = null
      let added: Row | null = null
      let head = false
      const run = () => {
        if (added) return { data: [added], error: null }
        if (patch?.place_offered_at && h.beforeOffer) { const f = h.beforeOffer; h.beforeOffer = null; f() }
        const rows = all.filter((r) => tests.every((t) => t(r)))
        if (patch) rows.forEach((r) => Object.assign(r, patch))
        if (head) return h.countFails ? { count: null, error: new Error('read') } : { count: rows.length, error: null }
        if (table === 'space_membership_tiers' && h.tiersFail) return { data: null, error: new Error('read') }
        return { data: rows.map((r) => ({ ...r })), error: null }
      }
      const keep = (t: (r: Row) => boolean) => { tests = [...tests, t]; return q }
      const q = {
        select: (_c: string, o?: { head?: boolean }) => { head = !!o?.head; return q },
        insert: (rows: Row[]) => { added = { id: `m${all.length}`, started_at: '2026-12-01', place_offered_at: null, ...rows[0] }; all.push(added); return q },
        update: (v: Row) => { patch = v; return q },
        eq: (k: string, v: unknown) => keep((r) => r[k] === v),
        neq: (k: string, v: unknown) => keep((r) => r[k] !== v),
        is: (k: string, v: unknown) => keep((r) => (r[k] ?? null) === v),
        not: (k: string, _o: string, v: unknown) => keep((r) => (r[k] ?? null) !== v),
        in: (k: string, v: unknown[]) => keep((r) => v.includes(r[k])),
        order: () => q, range: () => q, limit: () => q,
        maybeSingle: async () => { const { data, error } = run() as { data: Row[] | null; error: unknown }; return { data: data?.[0] ?? null, error } },
        then: (done: (r: unknown) => unknown) => Promise.resolve(run()).then(done),
      }
      return q
    },
  }),
}))
import { cancelMembership, joinTier, promoteMembership } from './memberships'
import { placeOnTier } from './membership-places'

const row = (id: string, status: string, over: Row = {}): Row => ({ id, space_id: 's', member_profile_id: `p-${id}`, tier_id: 'gold', status, started_at: '2026-12-01', place_offered_at: null, ...over })
const members = () => h.tables.space_memberships
const get = (id: string) => members().find((r) => r.id === id)!
const place = (memberId: string) => placeOnTier({ spaceId: 's', tierId: 'gold', capacity: h.tables.space_membership_tiers[0].capacity as number, memberId })

beforeEach(() => {
  Object.assign(h, { me: 'owner', admin: true, billing: true, countFails: false, tiersFail: false, beforeOffer: null })
  h.route.mockClear()
  h.access.mockClear()
  h.tables = {
    space_membership_tiers: [{ id: 'gold', space_id: 's', name: 'Gold', price_cents: 2500, interval: 'month', benefits: [], capacity: 1, waitlist: true, sort: 0, is_active: true }],
    space_memberships: [row('a', 'active')],
    space_guest_memberships: [],
  }
})

it('joins the waitlist of a full paid tier without paying, and without any benefit', async () => {
  h.me = 'mia'
  expect(await joinTier('s', 'gold')).toEqual({ data: { waitlisted: true } })
  expect(members()[1]).toMatchObject({ member_profile_id: 'mia', status: 'waitlist' })
  expect(h.access).not.toHaveBeenCalled()
})

it('still refuses a paid tier with a place left, and a full one with no waitlist', async () => {
  h.me = 'mia'
  h.tables.space_membership_tiers[0].waitlist = false
  expect(await joinTier('s', 'gold')).toEqual({ error: 'This tier is full.' })
  members().length = 0
  expect(await joinTier('s', 'gold')).toEqual({ error: expect.stringMatching(/takes payment/) })
  h.countFails = true
  expect(await joinTier('s', 'gold')).toEqual({ error: expect.stringMatching(/takes payment/) })
  expect(members()).toHaveLength(0)
})

it('refuses to offer a place while the tier is full, or when the count cannot be read', async () => {
  members().push(row('w', 'waitlist'))
  expect(await promoteMembership('w')).toEqual({ error: expect.stringMatching(/full/) })
  members()[0].status = 'cancelled'
  h.countFails = true
  expect(await promoteMembership('w')).toEqual({ error: expect.stringMatching(/could not count/) })
  expect(get('w').place_offered_at).toBeNull()
  expect(h.route).not.toHaveBeenCalled()
})

it('offers the place, tells the person, holds it for them alone, and never activates them', async () => {
  members()[0].status = 'cancelled'
  members().push(row('w', 'waitlist'))
  expect(await promoteMembership('w')).toEqual({ data: { offered: true } })
  expect(get('w')).toMatchObject({ status: 'waitlist', place_offered_at: expect.any(String) })
  expect(h.access).not.toHaveBeenCalled()
  expect(h.route).toHaveBeenCalledWith('space.membership', { profileId: 'p-w' }, expect.objectContaining({ type: 'membership_place_open', url: '/spaces/river/memberships' }))
  expect(await place('p-w')).toBe('open')
  expect(await place('stranger')).toBe('full')
  // Pressing it again offers nothing new and does not write to them twice.
  expect(await promoteMembership('w')).toEqual({ error: expect.stringMatching(/already has a place/) })
  expect(h.route).toHaveBeenCalledTimes(1)
})

it('honours an offer after the owner lowers the limit, and frees the place when they leave', async () => {
  members().push(row('w', 'waitlist', { place_offered_at: '2026-12-02' }))
  expect(await place('p-w')).toBe('open')
  get('w').status = 'cancelled'
  members()[0].status = 'cancelled'
  expect(await place('stranger')).toBe('open')
})

it('two admins offering the last place at once never hand it to two people', async () => {
  members()[0].status = 'cancelled'
  members().push(row('w', 'waitlist'), row('x', 'waitlist'))
  // The other admin's offer lands after this one counted and before it writes.
  h.beforeOffer = () => { get('x').place_offered_at = '2026-12-02' }
  expect(await promoteMembership('w')).toEqual({ error: expect.stringMatching(/full/) })
  expect(get('w').place_offered_at).toBeNull()
  expect(get('x').place_offered_at).toBe('2026-12-02')
  expect(h.route).not.toHaveBeenCalled()
})

it('lets nobody in when the tier cannot be read', async () => {
  members()[0].status = 'cancelled'
  members().push(row('w', 'waitlist'))
  h.tiersFail = true
  expect(await promoteMembership('w')).toEqual({ error: expect.stringMatching(/nothing has changed/) })
  expect(get('w').status).toBe('waitlist')
})

it('is for admins, and a free tier still promotes straight to a member', async () => {
  members()[0].status = 'cancelled'
  members().push(row('w', 'waitlist'))
  h.admin = false
  expect(await promoteMembership('w')).toHaveProperty('error')
  h.admin = true
  h.tables.space_membership_tiers[0].price_cents = 0
  expect(await promoteMembership('w')).toEqual({ data: { offered: false } })
  expect(get('w').status).toBe('active')
})

it('tells a member when an admin ends their membership, once, and says a paid one stops charging', async () => {
  get('a').stripe_subscription_id = 'sub_a'
  expect(await cancelMembership('a')).not.toHaveProperty('error')
  expect(h.stop).toHaveBeenCalledWith('sub_a')
  expect(h.route).toHaveBeenCalledWith('space.membership', { profileId: 'p-a' }, expect.objectContaining({
    type: 'membership_ended',
    body: 'River Studio ended your Gold membership. You will not be charged again. Contact them if you have a question.',
  }))
  await cancelMembership('a')
  expect(h.route).toHaveBeenCalledTimes(1)
})

it('says something different to someone taken off the waitlist', async () => {
  members().push(row('w', 'waitlist'))
  await cancelMembership('w')
  expect(h.route).toHaveBeenCalledWith('space.membership', { profileId: 'p-w' }, expect.objectContaining({ type: 'membership_waitlist_removed' }))
})

it('stays quiet when they cancel themselves, when the caller may not, and when payments could not be stopped', async () => {
  h.admin = false
  h.me = 'stranger'
  expect(await cancelMembership('a')).toHaveProperty('error')
  h.admin = true
  h.me = 'owner'
  get('a').stripe_subscription_id = 'sub_a'
  h.stop.mockRejectedValueOnce(new Error('offline'))
  vi.spyOn(console, 'error').mockImplementationOnce(() => {})
  expect(await cancelMembership('a')).toHaveProperty('error')
  h.me = 'p-a'
  expect(await cancelMembership('a')).not.toHaveProperty('error')
  expect(h.route).not.toHaveBeenCalled()
})

it('a notice that fails never undoes the cancel', async () => {
  h.route.mockRejectedValueOnce(new Error('queue down'))
  vi.spyOn(console, 'error').mockImplementationOnce(() => {})
  expect(await cancelMembership('a')).not.toHaveProperty('error')
  expect(get('a').status).toBe('cancelled')
})
