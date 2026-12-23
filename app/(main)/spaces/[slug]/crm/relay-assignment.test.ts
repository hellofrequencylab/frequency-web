import { beforeEach, expect, it, vi } from 'vitest'

const guard = vi.hoisted(() => ({
  manager: true, inbox: true, teammateInbox: true, member: true, canEdit: true, access: true, space: 'ours', contact: 'customer',
  save: vi.fn(), finish: vi.fn(), refresh: vi.fn(), consent: vi.fn(), append: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: guard.refresh }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner' }) }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: 'ours', slug: 'studio', status: 'active', type: 'business', name: 'Workshop', ownerProfileId: 'owner' }),
}))
vi.mock('@/lib/spaces/types', () => ({ isConsoleSpaceType: () => true }))
vi.mock('@/lib/spaces/entitlements', () => ({
  resolveSpaceManageAccess: async () => ({ canManage: guard.manager }),
  getSpaceCapabilities: async (_space: unknown, id: string) => id === 'owner'
    ? { role: 'admin', canEditProfile: true } : { role: 'editor', canEditProfile: guard.canEdit },
}))
vi.mock('@/lib/spaces/function-access', () => ({
  spaceFunctionAccessLive: async (_space: unknown, feature: string, role: string) => feature === 'inbox' ? guard.inbox && (role === 'admin' || guard.teammateInbox) : feature === 'crm' && (role === 'admin' || guard.access),
}))
vi.mock('@/lib/crm/space-conversation-follow-up', () => ({
  saveConversationFollowUp: guard.save, finishConversationFollowUp: guard.finish,
}))
vi.mock('@/lib/comms/conversations', () => ({
  getConversationById: async () => ({
    id: 'thread', ref: '37', spaceId: guard.space, contactId: guard.contact, externalEmail: 'contact@example.test',
  }),
  appendConversationMessage: guard.append,
}))
vi.mock('@/lib/comms/workspace', () => ({
  listSpaceAssignableAgents: async (space: string) => guard.member && space === 'ours' ? [{ id: 'teammate', name: 'Sam' }] : [],
}))
vi.mock('@/lib/email', () => ({}))
vi.mock('@/lib/comms/tenant-reply-alias', () => ({ spaceReplyAliasReady: () => true }))
vi.mock('@/lib/crm/contact-consent', () => ({ canEmailContact: guard.consent }))
vi.mock('@/lib/ai/vera', () => ({}))
vi.mock('@/lib/messages/offer-times-read', () => ({}))
vi.mock('@/lib/spaces/drip-enroll', () => ({}))
vi.mock('@/lib/comms/vera-conversation', () => ({}))
import { setSpaceConversationTriageAction, addSpaceConversationFollowUp, completeSpaceConversationFollowUp, sendSpaceConversationReplyAction } from './conversations-actions'

beforeEach(() => {
  guard.teammateInbox = guard.inbox = guard.manager = guard.member = guard.canEdit = guard.access = true
  guard.space = 'ours'
  guard.contact = 'customer'
  guard.save.mockReset().mockResolvedValue({ data: { existing: false } })
  guard.finish.mockReset().mockResolvedValue({ data: undefined })
  guard.refresh.mockReset()
  guard.consent.mockReset().mockResolvedValue({ allowed: false })
  guard.append.mockReset().mockResolvedValue({ id: 'note' })
})
const request = (assigneeId = 'teammate') => addSpaceConversationFollowUp('studio', 'thread', 'customer',
  { dealId: 'deal', days: 1, assigneeId, previousId: null })
const finish = () => completeSpaceConversationFollowUp('studio', 'thread', 'customer', { taskId: 'one', updatedAt: 'v1' })

it('honors an opted-out external address before reply delivery while keeping notes private', async () => {
  const input = { conversationId: 'thread', body: 'Do not email' }
  expect(await sendSpaceConversationReplyAction('studio', input)).toHaveProperty('error')
  expect(guard.consent).toHaveBeenCalledWith('contact@example.test', 'transactional', 'ours')
  expect(guard.append).not.toHaveBeenCalled()
  expect(await sendSpaceConversationReplyAction('studio', { ...input, isInternal: true })).toHaveProperty('data')
  expect(guard.consent).toHaveBeenCalledTimes(1)
  expect(guard.append).toHaveBeenCalledWith(expect.objectContaining({ isInternal: true, direction: 'internal' }))
})

it.each(['manager', 'inbox', 'member', 'canEdit', 'access'] as const)('rechecks %s before handing off', async key => {
  guard[key] = false
  expect(await request()).toHaveProperty('error')
  expect(guard.save).not.toHaveBeenCalled()
  expect(guard.refresh).not.toHaveBeenCalled()
})

it('refuses a client-supplied assignee outside the roster', async () => {
  expect(await request('visitor')).toHaveProperty('error')
  expect(guard.save).not.toHaveBeenCalled()
})

it.each(['space', 'contact'] as const)('rejects a thread with a changed %s at completion too', async key => {
  guard[key] = 'changed'
  expect(await finish()).toHaveProperty('error')
  expect(guard.finish).not.toHaveBeenCalled()
  expect(guard.refresh).not.toHaveBeenCalled()
})

it('separates the signed-in creator from the owner and refreshes downstream screens', async () => {
  await request()
  expect(guard.save).toHaveBeenCalledWith(expect.objectContaining({
    viewerProfileId: 'owner', assigneeId: 'teammate', contactId: 'customer', spaceId: 'ours', conversationId: 'thread',
  }), expect.objectContaining({ previousId: null }))
  await finish()
  expect(guard.finish).toHaveBeenCalledWith(expect.objectContaining({
    viewerProfileId: 'owner', contactId: 'customer', spaceId: 'ours', conversationId: 'thread',
  }), { taskId: 'one', updatedAt: 'v1' })
  for (const path of ['settings/today', 'settings/todos', 'settings/calendar', 'crm', 'crm/deals/deal', 'crm/conversations']) {
    expect(guard.refresh).toHaveBeenCalledWith('/spaces/studio/' + path)
  }
})

it('rejects both a trade and a follow-up after an active teammate loses Inbox access', async () => {
  guard.teammateInbox = false
  expect(await setSpaceConversationTriageAction('studio', { conversationId: 'thread', assignedTo: 'teammate' }))
    .toHaveProperty('error')
  expect(await request()).toHaveProperty('error')
  expect(guard.save).not.toHaveBeenCalled()
  expect(guard.append).not.toHaveBeenCalled()
})
