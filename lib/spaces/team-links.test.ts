import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MembersBody } from '@/app/(main)/spaces/[slug]/settings/members/members-body'
import membersPage from '@/app/(main)/spaces/[slug]/settings/members/page'
import collaboratorsPage from '@/app/(main)/spaces/[slug]/settings/collaborators/page'

let status: string | null
let usageUnavailable = false
let actor: string
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), notFound: () => { throw new Error('not found') } }))
vi.mock('@/lib/auth', () => ({
  getCallerProfile: async () => ({ id: actor, webRole: 'none' }),
  isPlatformStaff: async () => false,
}))
vi.mock('./store', () => ({
  getVisibleSpaceBySlug: async (slug: string) => ({
    slug, id: slug, status: 'active', type: 'business', name: 'Sample Studio',
    ownerProfileId: slug === 'sample-studio' ? 'owner-a' : 'owner-b',
  }),
}))
vi.mock('./membership', async importOriginal => ({
  ...await importOriginal<typeof import('./membership')>(),
  listSpaceMembers: async () => [
    { profileId: 'editor', role: 'editor', status: 'suspended' },
    { profileId: 'collaborator', role: 'viewer', status: 'active' },
  ],
  getSpaceMembership: async (id: string, profile: string) =>
    id === 'sample-studio' && profile === 'local-member' && status ? { role: 'admin', status } : null,
}))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/spaces/function-access', () => ({ spaceCanHostCollaborators: async () => true }))
vi.mock('@/lib/spaces/collaborator-host-gate', () => ({ resolveCollaboratorHostWall: async () => 'Business' }))
vi.mock('@/lib/spaces/console-back', () => ({ consoleBack: () => '/' }))
vi.mock('@/components/templates/console-templates', () => ({ ConsoleFocusTemplate: () => null }))
vi.mock('@/lib/spaces/seats', () => ({
  getSeatUsage: async () => ({ used: 1, licensed: 2, full: false, unavailable: usageUnavailable }),
}))
const history = vi.hoisted(() => vi.fn(async (spaceId: string) => [
  { id: spaceId + '-past', email: 'invite@example.test', role: 'editor', state: 'expired', createdAt: '2026-12-01T12:00:00Z' },
]))
vi.mock('@/lib/spaces/invites', () => ({ listInvites: async () => [], listInvitationHistory: history }))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => true }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    const query = {
      select: () => query,
      in: () => query,
      eq: async () => ({
        data: ['owner-a', 'editor', 'collaborator'].map(id => ({ id, handle: id, display_name: id })),
      }),
    }
    return { from: () => query }
  },
}))
vi.mock('@/lib/spaces/roster-actions', () => ({}))
vi.mock('@/components/spaces/invite-form', () => ({ InviteForm: () => null }))
vi.mock('@/components/pricing/meter-upsell', () => ({ MeterUpsell: () => null }))
vi.mock('@/components/cards/person-card', () => ({ PersonCard: () => null }))
vi.mock('@/components/spaces/feature-locked-notice', () => ({ FeatureLockedNotice: () => null }))
vi.mock('@/components/spaces/staff-preview-banner', () => ({ StaffPreviewBanner: () => null }))
vi.mock('@/app/(main)/spaces/[slug]/settings/collaborators/collaborators-body', () => ({ CollaboratorsBody: () => null }))
vi.mock('@/app/(main)/spaces/[slug]/settings/collaborators/shared-collaborator-calendar', () => ({ SharedCollaboratorCalendar: () => null }))
vi.mock('@/app/(main)/spaces/[slug]/settings/collaborators/venue-holds-section', () => ({ VenueHoldsSection: () => null }))

describe('Team management direct links', () => {
  it('shows the manager seat usage, role and suspension controls only in the authorized Space', async () => {
    actor = 'owner-a'
    const render = async () => renderToStaticMarkup(await MembersBody({ slug: 'sample-studio' }))
    const content = await render()
    expect(history).toHaveBeenCalledWith('sample-studio')
    expect(content).toContain('Invitation history')
    expect(content).toContain('invite@example.test')
    expect(content).toContain('expired')
    expect(content).toContain('operator seats used')
    expect(content).toContain('Suspended')
    expect(content).toContain('Reactivate editor')
    expect(content).toContain('Editor')
    expect(content).toContain('Collaborator')
    expect(content).toContain('Owner')
    usageUnavailable = true
    expect(await render()).toContain('Seat usage is unavailable.')
    usageUnavailable = false
    history.mockClear()
    actor = 'owner-b'
    expect(await render()).toBe('')
    expect(history).not.toHaveBeenCalled()
  })

  for (const [name, page] of [['members', membersPage], ['collaborators', collaboratorsPage]] as const) {
    it(name + ' checks the current Space on every open', async () => {
      const open = (slug: string) => page({ params: Promise.resolve({ slug }) })
      actor = 'local-member'
      status = 'active'
      expect(await open('sample-studio')).toBeTruthy()
      await expect(open('sample-studio-west')).rejects.toThrow('not found')
      status = 'suspended'
      await expect(open('sample-studio')).rejects.toThrow('not found')
      status = null
      await expect(open('sample-studio')).rejects.toThrow('not found')
      actor = 'owner-b'
      expect(await open('sample-studio-west')).toBeTruthy()
      await expect(open('sample-studio')).rejects.toThrow('not found')
    })
  }
})
