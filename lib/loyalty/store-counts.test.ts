import { beforeEach, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const m = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, owner: true }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner', webRole: 'none' }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: m.owner }) }))
// Applies the filters and the order, and never answers with more than 1,000 rows, as PostgREST does.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => {
  let rows = m.tables[table] ?? []
  let limit = 1000
  const keep = (f: (r: Row) => boolean) => { rows = rows.filter(f); return q }
  const q = {
    select: () => q,
    eq: (k: string, v: unknown) => keep(r => r[k] === v), neq: (k: string, v: unknown) => keep(r => r[k] !== v),
    is: (k: string) => keep(r => r[k] == null), in: (k: string, vs: unknown[]) => keep(r => vs.includes(r[k])),
    gt: (k: string, v: string) => keep(r => String(r[k]) > v), gte: (k: string, v: string) => keep(r => r[k] != null && String(r[k]) >= v),
    order: (k: string) => { rows = [...rows].sort((a, b) => String(a[k]) < String(b[k]) ? -1 : 1); return q },
    limit: (n: number) => { limit = Math.min(n, 1000); return q },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows.slice(0, limit), error: null }).then(resolve),
  }
  return q
} }) }))
import { listMyLoyaltyCards, listRegulars, loyaltyOwnerCounts } from './store'

const today = new Date().toISOString().slice(0, 10)
const id = (n: number) => String(n).padStart(6, '0')
beforeEach(() => {
  m.owner = true
  m.tables = {
    loyalty_stamps: Array.from({ length: 1500 }, (_, n) => ({ id: id(n), space_id: 's', profile_id: `p${n}`, kind: 'visit', visit_day: today, reward_id: null })),
    loyalty_rewards: Array.from({ length: 1200 }, (_, n) => ({ id: id(n), space_id: 's', reward_value_cents: 100, redeemed_at: new Date().toISOString() })),
    loyalty_hunt_stops: [{ hunt_id: 'h', space_id: 's', status: 'accepted' }, { hunt_id: 'h', space_id: 'next', status: 'accepted' }],
    loyalty_hunts: [{ id: 'h', status: 'live' }], spaces: [{ id: 's', slug: 's', name: 'Lake', brand_name: null }],
    space_loyalty_programs: [], profiles: [],
  }
})

it('counts every member, reward and neighbor visit past the first thousand', async () => {
  m.tables.loyalty_stamps.push(...Array.from({ length: 1400 }, (_, n) => ({ id: id(5000 + n), space_id: 'next', profile_id: `p${n}`, kind: 'visit', visit_day: today, reward_id: null })))
  expect(await loyaltyOwnerCounts('s')).toEqual({ newThisMonth: 1500, returningThisMonth: 0, handedOutThisMonth: 1200, handedOutCostCents: 120_000, sentByNeighbors: 1400 })
})
it('finds a regular whose visits fall after the first thousand stamps, and only for the owner', async () => {
  m.tables.loyalty_stamps.push(...[1, 2, 3].map(n => ({ id: id(9000 + n), space_id: 's', profile_id: 'ann', kind: 'visit', visit_day: today, reward_id: null })))
  expect(await listRegulars('s')).toEqual([{ profileId: 'ann', name: 'A member', visits: 3 }])
  m.owner = false
  expect(await listRegulars('s')).toEqual([])
})
it('a member keeps a reward still to use behind hundreds already used', async () => {
  const mine = (n: number, used: boolean) => ({ id: id(20_000 + n), space_id: 's', profile_id: 'me', code: 'A', reward_title: 'Tea', reward_value_cents: 1, earned_at: id(n), redeemed_at: used ? 'x' : null })
  m.tables.loyalty_rewards = [...Array.from({ length: 300 }, (_, n) => mine(n, true)), mine(301, false)]
  m.tables.loyalty_stamps = Array.from({ length: 1100 }, (_, n) => ({ id: id(n), space_id: 's', profile_id: 'me', kind: 'visit', visit_day: today, reward_id: null }))
  expect(await listMyLoyaltyCards('me')).toMatchObject([{ stamps: 1100, openRewards: [{}] }])
})
