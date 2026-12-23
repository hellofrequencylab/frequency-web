import { beforeEach, expect, it, vi } from 'vitest'
import { loadDealConversation } from './deal-conversation-actions'

const state = vi.hoisted(() => ({ space: 'a', inbox: true, canEdit: true, read: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'member' }) }))
vi.mock('@/lib/crm/stages', () => ({ resolveStageManagerAccess: async () => ({ spaceId: 'a' }) }))
vi.mock('@/lib/crm/deal-email', () => ({ readDealEmailStart: async () => ({ contactId: 'guest', email: 'guest@example.test' }) }))
vi.mock('@/lib/crm/deal-conversation', () => ({ readDealConversation: state.read }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: state.space, type: 'business', status: 'active' }),
}))
vi.mock('@/lib/spaces/entitlements', () => ({
  getSpaceCapabilities: async (_space: unknown, _id: string, options?: { freshMembership: boolean }) =>
    ({ role: 'editor', canEditProfile: options?.freshMembership && state.canEdit }),
}))
vi.mock('@/lib/spaces/function-access', () => ({
  spaceFunctionAccessLive: async (_space: unknown, key: string) => key === 'inbox' && state.inbox,
}))

const load = () => loadDealConversation('studio', '00000000-0000-4000-8000-000000000001')
beforeEach(() => {
  state.space = 'a'
  state.inbox = state.canEdit = true
  state.read.mockReset().mockResolvedValue({ messages: [], latestConversationId: 'thread' })
})

it('does not disclose project messages to CRM-only operators, stale members or a different Space', async () => {
  state.inbox = false
  expect(await load()).toHaveProperty('error')
  state.inbox = true
  state.canEdit = false
  expect(await load()).toHaveProperty('error')
  state.canEdit = true
  state.space = 'b'
  expect(await load()).toHaveProperty('error')
  expect(state.read).not.toHaveBeenCalled()
})

it('links the matching project conversation for an operator with both permissions', async () => {
  expect(await load()).toMatchObject({ data: { inboxHref: '/spaces/studio/crm/conversations?id=thread' } })
  expect(state.read).toHaveBeenCalledWith('a', expect.objectContaining({ contactId: 'guest' }))
})
