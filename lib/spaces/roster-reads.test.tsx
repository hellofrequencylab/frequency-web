// Long rosters and failed reads: names come in batches, a failed read is never shown as a nameless member, and a team
// past 1,000 people is read to the end or reported as unreadable. The fake answers at most 1,000 rows, like PostgREST.
import { beforeEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  /** Return true to fail this read. */
  fail: (_table: string, _ids: string[] | null, _from: number): boolean => false,
  batches: [] as number[],
}))
vi.mock('server-only', () => ({}))
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: (f: unknown) => f }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'owner', getCallerProfile: async () => ({ id: 'owner', webRole: 'none' }) }))
const space = { id: 's', slug: 'river', name: 'River Studio', brandName: null, ownerProfileId: 'owner', type: 'space', plan: 'business' }
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => space, getVisibleSpaceBySlug: async () => space }))
vi.mock('@/lib/spaces/entitlements', () => ({
  getSpaceCapabilities: async () => ({ canEditProfile: true, role: 'editor', canManageMembers: false }),
  resolveSpaceManageAccess: async () => ({ canManage: true, staffViewing: false }),
}))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/spaces/invites', () => ({ listInvites: async () => [], listInvitationHistory: async () => null }))
vi.mock('@/lib/spaces/seats', () => ({ getSeatUsage: async () => null }))
vi.mock('@/lib/pricing/settings', () => ({ billingLive: async () => true, featureGatesLive: async () => false }))
vi.mock('@/lib/billing/stripe', () => ({ stripe: null }))
vi.mock('@/lib/collective/shared-membership', () => ({ resolveSharedMembership: async () => null }))
vi.mock('@/components/spaces/roster-manager', () => ({ RosterManager: () => null }))
vi.mock('@/components/spaces/invite-form', () => ({ InviteForm: () => null }))
vi.mock('@/components/spaces/team-access-preview', () => ({ TeamAccessPreview: () => null }))
vi.mock('@/components/cards/person-card', () => ({ PersonCard: ({ displayName }: { displayName: string }) => <i>{displayName}</i> }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let rows = h.tables[table] ?? []
      let ids: string[] | null = null
      let from = 0
      const q = {
        select: () => q, order: () => q,
        eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return q },
        in: (k: string, v: string[]) => { if (k === 'id') { ids = v; h.batches.push(v.length) } rows = rows.filter((r) => v.includes(r[k] as string)); return q },
        range: (a: number) => { from = a; return q },
        then: (done: (r: unknown) => unknown) =>
          Promise.resolve(h.fail(table, ids, from) ? { data: null, error: new Error('read') } : { data: rows.slice(from, from + 1000), error: null }).then(done),
      }
      return q
    },
  }),
}))
import { listSpaceMemberships, NAME_NOT_LOADED } from './memberships'
import { listSpaceMembers } from './membership'
import { MembersBody } from '@/app/(main)/spaces/[slug]/settings/members/members-body'

const id = (n: number) => `p${n}`
const many = (n: number, f: (i: number) => Row) => Array.from({ length: n }, (_, i) => f(i))
const body = async () => renderToStaticMarkup(await MembersBody({ slug: 'river' }))
const team = (n: number) => many(n, (i) => ({ id: `t${i}`, space_id: 's', profile_id: id(i), role: 'editor', status: 'active', invited_by: null, created_at: '2026-12-01' }))

beforeEach(() => {
  h.fail = () => false
  h.batches = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
  h.tables = {
    space_membership_tiers: [],
    space_memberships: many(1250, (i) => ({ id: `m${i}`, space_id: 's', member_profile_id: id(i), tier_id: 'gold', status: 'active', started_at: '2026-12-01' })),
    space_members: [],
    profiles: [{ id: 'owner', display_name: 'Olive', handle: 'olive', is_active: true }, ...many(1250, (i) => ({ id: id(i), display_name: i === 3 ? ' ' : `Name ${i}`, handle: `h${i}`, is_active: true }))],
  }
})

it('names every member of a roster past 1,000, a hundred at a time', async () => {
  const list = await listSpaceMemberships('s')
  expect(list).toHaveLength(1250)
  expect(list[1249].memberName).toBe('Name 1249')
  expect(list.filter((m) => m.memberName === 'A member').map((m) => m.memberProfileId)).toEqual(['p3'])
  expect(Math.max(...h.batches)).toBe(100)
})

it('marks only the people in a batch that failed twice, and says it was a failed read', async () => {
  h.fail = (table, ids) => table === 'profiles' && !!ids?.includes('p150')
  const list = await listSpaceMemberships('s')
  expect(list.filter((m) => m.memberName === NAME_NOT_LOADED)).toHaveLength(100)
  expect(list[0].memberName).toBe('Name 0')
  expect(list[1249].memberName).toBe('Name 1249')
})

it('recovers from a batch that fails once', async () => {
  let failed = false
  h.fail = (table) => table === 'profiles' && !failed && (failed = true)
  expect((await listSpaceMemberships('s')).some((m) => m.memberName === NAME_NOT_LOADED)).toBe(false)
})

it('reads a team past 1,000 to the end, and never returns half of one', async () => {
  h.tables.space_members = team(1000)
  expect(await listSpaceMembers('s')).toHaveLength(1000)
  h.tables.space_members = team(1250)
  expect(await listSpaceMembers('s')).toHaveLength(1250)
  h.fail = (table, _ids, from) => table === 'space_members' && from === 1000
  const onUnreadable = vi.fn()
  expect(await listSpaceMembers('s', { onUnreadable })).toEqual([])
  expect(onUnreadable).toHaveBeenCalledTimes(1)
})

it('the Members page shows a long team, and says when somebody could not be loaded', async () => {
  h.tables.space_members = team(150)
  let html = await body()
  expect(html).toContain('Name 149')
  expect(html).not.toContain('role="alert"')
  h.fail = (table, ids) => table === 'profiles' && !!ids?.includes('p149')
  html = await body()
  expect(html).toContain('We could not load 51 of the 151 people on this team')
  expect(html).toContain('Name 0<')
  h.fail = (table) => table === 'space_members'
  expect(await body()).toContain('We could not load the team just now')
})

it('keeps seated teammates without complete public profiles and never links to a missing handle', async () => {
  h.tables.space_members = team(3)
  h.tables.profiles![1]!.handle = null
  h.tables.profiles![2]!.display_name = ' '
  h.tables.profiles![3]!.is_active = false
  const html = await body()
  expect(html).toContain('Name 0')
  expect(html).toContain('@h1')
  expect(html).not.toContain('Name 2')
  expect(html).not.toContain('/people/null')
  expect(html).not.toContain('/people/undefined')
})
