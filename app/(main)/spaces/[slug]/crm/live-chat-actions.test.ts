import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4723: a Space owner who opened a site message in Relay was sent to the Feed, because the live panel
// called an action only Frequency staff may use. A Space now has its own pair, behind its own gate.
const s = vi.hoisted(() => ({ canManage: true, inbox: true, channel: 'in_app', blocked: false, append: vi.fn(), history: vi.fn(), update: vi.fn() }))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'owner-1', webRole: null }) }))
vi.mock('@/lib/blocking', () => ({ isBlockedBetween: async () => s.blocked }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { channel: s.channel } }) }) }) }) }),
}))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async (slug: string) => ({ id: slug === 'west' ? 'space-2' : 'space-1', slug, status: 'active', type: 'business', name: 'Riverside', ownerProfileId: 'owner-1' }),
}))
vi.mock('@/lib/spaces/entitlements', () => ({
  resolveSpaceManageAccess: async () => ({ canManage: s.canManage }),
  getSpaceCapabilities: async () => ({ role: 'owner', canEditProfile: true }),
}))
vi.mock('@/lib/spaces/function-access', () => ({ spaceFunctionAccessLive: async () => s.inbox }))
vi.mock('@/lib/comms/chat-token', () => ({ makeChatToken: (ref: string) => `token-${ref}` }))
vi.mock('@/lib/comms/support-chat', () => ({ loadSupportChatHistory: s.history }))
vi.mock('@/lib/comms/conversations', () => ({
  getConversationById: async () => ({ id: 'conv-1', ref: '104', spaceId: 'space-1', subject: 'Scarf', memberProfileId: 'sam', contactId: null, status: 'open' }),
  appendConversationMessage: s.append,
  updateConversationFields: s.update,
  conversationScopeRef: () => null,
}))

import { loadSpaceLiveChatAction, sendSpaceLiveChatReplyAction } from './conversations-actions'

const load = (slug = 'riverside') => loadSpaceLiveChatAction(slug, { conversationId: 'conv-1' })
const send = (slug = 'riverside', body = ' At the desk. ') => sendSpaceLiveChatReplyAction(slug, { conversationId: 'conv-1', body })

beforeEach(() => {
  Object.assign(s, { canManage: true, inbox: true, channel: 'in_app', blocked: false })
  s.append.mockReset().mockResolvedValue({ id: 'm1' })
  s.history.mockReset().mockResolvedValue([{ id: 'm0', author: 'visitor', body: 'My scarf?', at: 'now' }])
  s.update.mockReset()
})

describe('a Space answers its own site messages', () => {
  it('reads the messages', async () => {
    expect(await load()).toMatchObject({ data: { messages: [{ body: 'My scarf?' }] } })
    expect(s.history).toHaveBeenCalledWith({ ref: '104', token: 'token-104' })
  })

  it('stores the reply for the person, then waits on them', async () => {
    expect(await send()).toMatchObject({ data: { id: 'm1', author: 'staff', body: 'At the desk.' } })
    expect(s.append).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: 'conv-1', direction: 'outbound', channel: 'in_app', authorId: 'owner-1',
      mirror: expect.objectContaining({ subjectId: 'sam', spaceId: 'space-1' }),
    }))
    expect(s.update).toHaveBeenCalledWith('conv-1', { status: 'waiting' })
  })

  it.each([
    ['another Space', () => {}, 'west'],
    ['someone who does not manage it', () => { s.canManage = false }, 'riverside'],
    ['a role without Inbox', () => { s.inbox = false }, 'riverside'],
    ['an email thread', () => { s.channel = 'email' }, 'riverside'],
  ])('refuses %s, for reading and for sending', async (_who, set, slug) => {
    set()
    expect(await load(slug)).toHaveProperty('error')
    expect(await send(slug)).toHaveProperty('error')
    expect(s.history).not.toHaveBeenCalled()
    expect(s.append).not.toHaveBeenCalled()
  })

  it('sends nothing across a block, or with nothing written', async () => {
    expect(await send('riverside', '   ')).toHaveProperty('error')
    s.blocked = true
    expect(await send()).toHaveProperty('error')
    expect(s.append).not.toHaveBeenCalled()
  })
})
