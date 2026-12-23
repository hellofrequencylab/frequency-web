import { beforeEach, expect, it, vi } from 'vitest'
import type { CallerProfile } from '@/lib/auth'

// The Chapters entry links to the Network page visitors see, only while they can open it.
const h = vi.hoisted(() => ({ space: {} as Record<string, unknown>, visibility: 'network', access: true }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => h.space, getSpaceVisibility: async () => h.visibility }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => null }))
vi.mock('@/lib/spaces/managed', () => ({ listManagedSpaces: async () => [] }))
vi.mock('@/lib/spaces/entitlements', () => ({ resolveSpaceManageAccess: async () => ({ canManage: true }), getSpaceCapabilities: async () => ({ role: 'admin', canManageMembers: true, canEditProfile: true }) }))
vi.mock('@/lib/spaces/functions', () => ({ usableSpaceFunctions: () => ['profile', 'members'] }))
vi.mock('@/lib/spaces/function-access', () => ({ featureKeyForFunction: () => null, spaceFunctionAccessLive: async () => true }))
vi.mock('@/lib/spaces/operated', () => ({ isSpaceTeamMember: async () => false }))
vi.mock('@/lib/spaces/automation-access', () => ({ spaceAutomationAllowed: async () => false }))
vi.mock('@/lib/concierge/published-questions', () => ({ conciergeAvailable: () => false }))
vi.mock('@/lib/member-cards/store', () => ({ memberCardsEnabled: () => false }))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => false }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkToolsAccess: async () => (h.access ? { isOwner: true } : null) }))
vi.mock('@/lib/admin/modules/space-menu', () => ({ resolveSpaceMenu: () => [{ id: 'space.chapters', deepLink: (s: string) => `/spaces/${s}/settings/chapters` }] }))
import { loadSpaceApps } from './space-launcher'

const labels = async () => (await loadSpaceApps('dawn', 's1', { id: 'me', webRole: 'member' } as unknown as CallerProfile))
  ?.entries.find((row) => row.id === 'network')?.links?.map((link) => link.href)

beforeEach(() => {
  h.space = { id: 's1', slug: 'dawn', type: 'business', plan: 'network', status: 'active', networkConnected: true, ownerProfileId: 'me', preferences: {} }
  h.visibility = 'network'; h.access = true
})

it('links to the public page while the Network is open to visitors', async () => {
  expect(await labels()).toEqual(['/spaces/dawn/settings/chapters', '/spaces/dawn/network'])
})
it('keeps only the settings when visitors would find nothing there', async () => {
  h.space.networkConnected = false
  expect(await labels()).toEqual(['/spaces/dawn/settings/chapters'])
  h.space.networkConnected = true; h.visibility = 'private'
  expect(await labels()).toEqual(['/spaces/dawn/settings/chapters'])
})
it('offers neither to someone who cannot run the chapters', async () => {
  h.access = false
  expect(await labels()).toBeUndefined()
})
