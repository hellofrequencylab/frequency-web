import { expect, it, vi } from 'vitest'
import { getSpaceCapabilities } from './entitlements'

const { membership } = vi.hoisted(() => ({ membership: vi.fn() }))
vi.mock('./membership', async importOriginal => ({
  ...await importOriginal<typeof import('./membership')>(),
  getSpaceMembership: membership,
  readSpaceMembershipFresh: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ isPlatformStaff: async () => false, getMyProfileId: async () => 'local-member' }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))

vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => ({
    id, slug: id, type: 'business', status: 'active',
    ownerProfileId: id === 'sample-studio' ? 'owner-a' : 'owner-b',
  }),
  patchSpacePreferences: vi.fn(async () => true),
}))
vi.mock('@/lib/sites/site-cache', () => ({ refreshSite: vi.fn() }))

it('isolates the two owners and rechecks the same operator after suspension', async () => {
  const a = { id: 'sample-studio', ownerProfileId: 'owner-a' }
  const b = { id: 'sample-studio-west', ownerProfileId: 'owner-b' }
  let status = 'active'
  membership.mockImplementation(async (spaceId, actor) =>
    spaceId === a.id && actor === 'local-member' ? { status, role: 'editor' } : null)
  for (const [space, other] of [[a, b], [b, a]]) {
    expect((await getSpaceCapabilities(space, space.ownerProfileId)).canManageMembers).toBe(true)
    expect((await getSpaceCapabilities(space, other.ownerProfileId)).canManageMembers).toBe(false)
  }
  const decision = async (space: typeof a) => (await getSpaceCapabilities(space, 'local-member')).canEditProfile
  expect(await decision(a)).toBe(true)
  expect(await decision(b)).toBe(false)
  status = 'suspended'
  expect(await decision(a)).toBe(false)
  expect(await decision(b)).toBe(false)
})

it('refuses a stale editor submission after suspension without changing the saved policy', async () => {
  const { setBookingPolicy } = await import('./booking-actions')
  const { getCurrentTeamAccess } = await import('./team-access')
  const { readSpaceMembershipFresh } = await import('./membership')
  const { patchSpacePreferences } = await import('./store')
  const active = { status: 'active', role: 'editor' } as const
  membership.mockResolvedValue(active) // prior render remains cached, even after revocation
  vi.mocked(readSpaceMembershipFresh).mockImplementation(async id =>
    id === 'sample-studio' ? { ...active, spaceId: id, profileId: 'local-member' } as Awaited<ReturnType<typeof readSpaceMembershipFresh>> : null)
  expect((await getCurrentTeamAccess('sample-studio', 'availability'))?.canEditProfile).toBe(true)
  expect(await setBookingPolicy('sample-studio', 'Original policy')).toHaveProperty('data')
  expect(await setBookingPolicy('sample-studio-west', 'Wrong Space')).toHaveProperty('error')
  vi.mocked(readSpaceMembershipFresh).mockResolvedValue(null)
  expect(await getCurrentTeamAccess('sample-studio', 'availability')).toBeNull()
  expect(await setBookingPolicy('sample-studio', 'Stale policy')).toHaveProperty('error')
  expect(patchSpacePreferences).toHaveBeenCalledTimes(1)
  expect(patchSpacePreferences).toHaveBeenCalledWith('sample-studio', expect.objectContaining({ bookingPolicy: 'Original policy' }))
})
