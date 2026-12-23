import { expect, it, vi } from 'vitest'
import { readDealConversation } from './deal-conversation'

const getThread = vi.hoisted(() => vi.fn())
vi.mock('@/lib/comms/workspace', () => ({
  workspaceConversationIdsFor: async () => ['moved', 'shared', 'ours'],
  getWorkspaceThread: getThread,
}))

it('compares both Space and contact before selecting the default reply thread for a deal', async () => {
  const message = { id: 'visible', direction: 'inbound', body: 'Hello' }
  const thread = { spaceId: 'here', contactId: 'person', messages: [message] }
  getThread.mockImplementation(async (id: string) => {
    if (id === 'moved') return { ...thread, id, spaceId: 'another' }
    if (id === 'shared') return { ...thread, id, contactId: 'other' }
    return { ...thread, id, messages: [message, { ...message, isInternal: true, body: 'Private' }] }
  })
  const deal = await readDealConversation('here', { contactId: 'person', email: 'shared@example.test' })
  expect(getThread).toHaveBeenCalledWith('moved', { spaceId: 'here' })
  expect(deal.latestConversationId).toBe('ours')
  expect(deal.messages).toEqual([expect.objectContaining({ conversationId: 'ours', body: 'Hello' })])
})

it('leaves the reply target empty when no candidates survive', async () => {
  getThread.mockResolvedValue(null)
  expect(await readDealConversation('here', { contactId: 'person', email: null }))
    .toEqual({ latestConversationId: null, messages: [] })
})

it('refuses to identify a thread from a shared address or missing contact alone', async () => {
  getThread.mockResolvedValue({ id: 'no-id', spaceId: 'here', contactId: null, messages: [] })
  for (const contactId of ['person', null]) {
    expect(await readDealConversation('here', { contactId, email: 'shared@example.test' }))
      .toEqual({ latestConversationId: null, messages: [] })
  }
})
