import { beforeEach, expect, it, vi } from 'vitest'

// Who can follow a deal back to the conversation it came from: an operator with Inbox and Sales Flow, never one with Sales Flow alone.
const state = vi.hoisted(() => ({ features: ['crm', 'inbox'], named: [] as { href: string; ref: number }[], person: vi.fn() }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found') } }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'me' }) }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => ({ id: 'space', slug: 'studio', name: 'Studio', type: 'business' }) }))
vi.mock('@/lib/spaces/types', () => ({ isConsoleSpaceType: () => true, spaceManageHref: () => '/manage' }))
vi.mock('@/lib/spaces/entitlements', () => ({
  getSpaceCapabilities: async () => ({ role: 'admin', canEditProfile: true }),
  resolveSpaceManageAccess: async () => ({ canManage: true }), spaceHasEntitlement: () => true,
}))
vi.mock('@/lib/spaces/function-access', () => ({ spaceFunctionAccessLive: async (_s: unknown, feature: string) => state.features.includes(feature) }))
vi.mock('@/lib/crm/space-conversation-follow-up', () => ({
  conversationPath: (slug: string, id: string) => `/spaces/${slug}/crm/conversations?id=${id}`, dealFollowUpThreads: async () => state.named,
}))
vi.mock('@/lib/crm/relay-history', () => ({ personThreads: state.person }))
vi.mock('@/lib/spaces/membership', () => ({ listSpaceTeam: async () => [] }))
vi.mock('@/lib/crm/pipeline', () => ({ getDeal: async () => ({ id: 'd', contact_id: 'guest', profile_id: null }), getStages: async () => [], getActivities: async () => [] }))
vi.mock('@/lib/crm/interactions', () => ({ listInteractionsForPerson: async () => [] }))
vi.mock('@/lib/crm/timeline', () => ({ buildTimeline: () => [] }))
vi.mock('@/app/(main)/admin/crm/pipeline/[id]/deal-detail', () => ({ DealDetail: () => null }))
vi.mock('@/components/templates/console-templates', () => ({ ConsoleDashboardTemplate: () => null }))
vi.mock('@/components/ui/empty-state', () => ({ EmptyState: () => null }))
vi.mock('../../stage-actions', () => ({ moveSpaceDeal: vi.fn() }))
vi.mock('../../deal-actions', () => Object.fromEntries(['updateSpaceDeal', 'deleteSpaceDeal', 'addSpaceDealActivity', 'toggleSpaceDealTask',
  'deleteSpaceDealActivity', 'loadSpaceClientPlan', 'openSpaceClientPlan', 'saveSpaceClientPlanRoles'].map(k => [k, vi.fn()])))
import Page from './page'

const open = async () => (await Page({ params: Promise.resolve({ slug: 'studio', id: '00000000-0000-4000-8000-000000000001' }) })) as unknown as { props: Record<string, unknown> }
beforeEach(() => {
  state.features = ['crm', 'inbox']
  state.named = []
  state.person.mockReset().mockResolvedValue([{ id: 'question', ref: 12 }])
})

it('leads a deal that began as a question back to that question before any follow-up exists', async () => {
  expect((await open()).props.followUpThreads).toEqual([{ href: '/spaces/studio/crm/conversations?id=question', ref: 12 }])
  expect(state.person).toHaveBeenCalledWith('space', 'guest')
})
it('lists a thread once when a follow-up already names it', async () => {
  state.named = [{ href: '/spaces/studio/crm/conversations?id=question', ref: 12 }]
  expect((await open()).props.followUpThreads).toHaveLength(1)
})
it('shows a Sales Flow operator the deal without any Inbox link, and an Inbox operator no deal at all', async () => {
  state.features = ['crm']
  expect((await open()).props.followUpThreads).toEqual([])
  expect(state.person).not.toHaveBeenCalled()
  state.features = ['inbox']
  expect((await open()).props.deal).toBeUndefined()
})
