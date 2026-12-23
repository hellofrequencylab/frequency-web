import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpaceRole, SpaceMemberStatus } from './membership-core'
import { getCurrentTeamAccess } from './team-access'
import { bulkRosterOp, setMemberRole, suspendMember } from './roster'

type Member = { role: SpaceRole; status: SpaceMemberStatus }
const a = 'sample-studio'
const b = 'sample-studio-west'
const person = 'local-member'
let actor: string | null
const seats = new Map<string, Member>()
const key = (id: string, profile: string) => id + '/' + profile
const read = (id: string, profile: string) => seats.get(key(id, profile))
const space = (id: string) => ({
  id, ownerProfileId: id === a ? 'owner-a' : 'owner-b', status: 'active',
  featureRoles: { events: 'admin' },
})
vi.mock('@/lib/profiles/account-email', () => ({ profileAccountEmail: async () => 'local-member@example.test' }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    const query = { eq: () => query, error: null }
    return { from: () => ({ update: () => query }) }
  },
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => actor, isPlatformStaff: async () => false }))
vi.mock('./store', () => ({ getSpaceById: async (id: string) => space(id) }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('./seats', () => ({ operatorRoleConsumesSeat: () => true, checkSeatForOperatorInvite: async () => ({ allowed: true }) }))
vi.mock('./membership', async importOriginal => ({
  ...await importOriginal<typeof import('./membership')>(),
  // An open request may already have cached the manager. A fresh lookup sees the real state.
  getSpaceMembership: async () => ({ role: 'admin', status: 'active' }),
  readSpaceMembershipFresh: async (id: string, profile: string) => read(id, profile) ?? null,
  updateSpaceMemberRole: async (id: string, profile: string, role: SpaceRole) => {
    const row = read(id, profile)
    if (!row) return false
    row.role = role
    return true
  },
  setSpaceMemberStatus: async (id: string, profile: string, status: SpaceMemberStatus) => {
    const row = read(id, profile)
    if (!row) return false
    row.status = status
    return true
  },
}))

beforeEach(() => {
  actor = person
  seats.clear()
  seats.set(key(a, person), { role: 'admin', status: 'active' })
  seats.set(key(a, 'peer'), { role: 'editor', status: 'active' })
  seats.set(key(b, person), { role: 'viewer', status: 'active' })
})
describe('direct Team authority on two independent Spaces', () => {
  it('limits a direct owner to their own Space and denies signed-out access', async () => {
    for (const [owner, mine, other] of [['owner-a', a, b], ['owner-b', b, a]]) {
      actor = owner
      expect(await getCurrentTeamAccess(mine)).toMatchObject({ actor, isOwner: true, canManageMembers: true })
      expect(await getCurrentTeamAccess(other)).toBeNull()
    }
    actor = null
    expect(await getCurrentTeamAccess(a)).toBeNull()
  })

  it('rechecks the same feature after demotion, suspension, and removal without erasing another seat', async () => {
    const access = () => getCurrentTeamAccess(a, 'availability')
    expect((await access())?.canEditProfile).toBe(true)
    expect(await getCurrentTeamAccess(b, 'availability')).toBeNull()
    actor = 'owner-a'
    expect(await setMemberRole(a, person, 'editor')).not.toHaveProperty('error')
    actor = person
    expect(await getCurrentTeamAccess(a, 'events')).toBeNull()
    expect((await access())?.canManageMembers).toBe(false)
    expect(await setMemberRole(a, 'peer', 'admin')).toHaveProperty('error')
    actor = 'owner-a'
    expect(await suspendMember(a, person)).not.toHaveProperty('error')
    actor = person
    expect(await access()).toBeNull()
    expect(await setMemberRole(a, 'peer', 'admin')).toHaveProperty('error')
    seats.delete(key(a, person))
    expect(await access()).toBeNull()
    expect(read(a, 'peer')?.role).toBe('editor')
    expect((await getCurrentTeamAccess(b))?.role).toBe('viewer')
  })

  it('stops bulk edits after an admin suspends their own seat', async () => {
    expect(await bulkRosterOp(a, [person, 'peer'], { kind: 'suspend' }))
      .toMatchObject({ data: { changed: 1, skipped: 1 } })
    expect(read(a, person)?.status).toBe('suspended')
    expect(read(a, 'peer')?.status).toBe('active')
  })
})
