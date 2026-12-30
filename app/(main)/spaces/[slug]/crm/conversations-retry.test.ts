import { beforeEach, expect, it, vi } from 'vitest'

// The reply action over ONE in-memory thread and outbox: what reaches the guest when a request repeats.
type Message = Record<string, unknown> & { id: string }
const state = vi.hoisted(() => ({ messages: [] as Message[], jobs: new Map<string, Record<string, unknown>>(), failSaves: 0, inquiry: false, actor: 'me', readFailed: false }))

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: state.actor, webRole: null }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({
  select() { return this }, eq() { return this }, order() { return this },
  limit: async () => state.readFailed ? { data: null, error: { message: 'offline' } } : { data: [...state.messages].reverse(), error: null },
}) }) }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => ({ id: 'space', slug: 'studio', status: 'active', type: 'business', name: 'Studio', brandName: 'Studio', ownerProfileId: 'me' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ resolveSpaceManageAccess: async () => ({ canManage: true }), getSpaceCapabilities: async () => ({ role: 'admin', canEditProfile: true }) }))
vi.mock('@/lib/spaces/function-access', () => ({ spaceFunctionAccessLive: async () => true }))
vi.mock('@/lib/email', () => ({ enqueueEmail: async (payload: Record<string, unknown>, opts?: { dedupeKey?: string }) => {
  const key = opts?.dedupeKey ?? 'unkeyed-' + state.jobs.size
  if (state.jobs.has(key)) return { enqueued: false }
  state.jobs.set(key, payload)
  return { enqueued: true }
} }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/crm/contact-consent', () => ({ canEmailContact: async () => ({ allowed: true }) }))
vi.mock('@/lib/comms/contact-preferences', () => ({ isContactTopicMuted: async () => false }))
vi.mock('@/lib/comms/reply-address', () => ({ conversationSigningAvailable: () => true, CONVERSATION_SIGNING_UNAVAILABLE_COPY: '' }))
vi.mock('@/lib/comms/tenant-reply-alias', () => ({ buildSpaceConversationReplyAddress: async () => 'reply@send.test', spaceReplyAliasReady: () => true }))
vi.mock('@/lib/comms/conversations', () => ({
  getConversationById: async () => ({ id: 'conv', ref: '7', spaceId: 'space', externalEmail: 'guest@mail.test', subject: 'Parking', memberProfileId: null, contactId: 'contact', status: 'open', ...(state.inquiry ? { relayInquiry: true } : {}) }),
  appendConversationMessage: async (input: Record<string, unknown>) => {
    if (state.failSaves > 0) { state.failSaves--; return null }
    if (state.messages.some(m => m.external_message_id && m.external_message_id === input.externalMessageId)) return { duplicate: true }
    const id = 'm' + (state.messages.length + 1)
    state.messages.push({ id, direction: input.direction, is_internal: !!input.isInternal, author_id: input.authorId, body: input.body,
      external_message_id: input.externalMessageId, in_reply_to: input.inReplyTo, metadata: input.metadata, delivery_status: 'sent', created_at: new Date().toISOString() })
    return { id }
  },
  updateConversationFields: vi.fn(), recordAssignment: vi.fn(), conversationScopeRef: () => null,
  newConversationMessageId: () => `<conv.7.${crypto.randomUUID()}@send.test>`,
}))
vi.mock('@/lib/comms/outbound-batch', () => ({ conversationBatchWindowMinutes: () => 0, queueOutboundMessage: vi.fn() }))
vi.mock('@/lib/comms/conversation-compose', () => ({ resolveSpaceConversationSender: async () => ({ from: 'Studio <s@send.test>', identityId: null }), brandSenderUnavailable: () => '', startConversationMessage: vi.fn() }))
vi.mock('@/lib/comms/email-brand', () => ({ resolveSpaceEmailBrand: async () => null }))
vi.mock('@/lib/comms/workspace', () => ({ listSpaceAssignableAgents: vi.fn() }))
vi.mock('@/lib/comms/vera-conversation', () => ({ veraDraftReply: vi.fn(), veraSummarize: vi.fn(), veraSuggestTriage: vi.fn() }))
vi.mock('@/lib/spaces/content-data', () => ({ getSpaceFaqs: async () => [{ id: 'f', question: 'Parking?', answer: 'Use the east lot.' }] }))
import { sendSpaceConversationReplyAction as send } from './conversations-actions'

const reply = { conversationId: 'conv', body: 'Use the east lot.' }
const question = (id: string) => ({ id, direction: 'inbound', is_internal: false, author_id: null, body: 'Parking?',
  external_message_id: `<${id}@mail.test>`, delivery_status: 'received', created_at: new Date().toISOString() })
beforeEach(() => { state.messages = [question('guest-1')]; state.jobs.clear(); state.failSaves = 0; state.inquiry = false; state.actor = 'me'; state.readFailed = false })

it('threads the reply under the guest email and records what it answered', async () => {
  expect(await send('studio', reply)).not.toHaveProperty('error')
  const [sent] = [...state.jobs.values()] as { headers: Record<string, string> }[]
  expect(sent.headers).toMatchObject({ 'In-Reply-To': '<guest-1@mail.test>', References: '<guest-1@mail.test>' })
  expect(state.messages.at(-1)).toMatchObject({ in_reply_to: '<guest-1@mail.test>', external_message_id: sent.headers['Message-ID'] })
})
it('emails once for a double click and for a retry after a lost answer', async () => {
  const both = await Promise.all([send('studio', reply), send('studio', reply)])
  expect(both.every(r => !('error' in r))).toBe(true)
  expect(await send('studio', reply)).not.toHaveProperty('error')
  expect(state.jobs.size).toBe(1)
  expect(state.messages).toHaveLength(2)
})
it('says so when the thread did not save, then saves on retry without a second email', async () => {
  state.failSaves = 2
  expect(await send('studio', reply)).toHaveProperty('error', expect.stringContaining('will not get it twice'))
  expect(state.messages).toHaveLength(1)
  expect(await send('studio', reply)).not.toHaveProperty('error')
  expect(state.jobs.size).toBe(1)
  expect(state.messages).toHaveLength(2)
})
it('sends the same words again when they answer a newer question, and different words at once', async () => {
  await send('studio', reply)
  state.messages.push(question('guest-2'))
  await send('studio', reply)
  await send('studio', { ...reply, body: 'Gate code to follow.' })
  expect(state.jobs.size).toBe(3)
})
it('tells someone who asked through Concierge that a person replied, and adds nothing to other threads', async () => {
  await send('studio', reply)
  state.inquiry = true
  await send('studio', { ...reply, body: 'Come at nine.' })
  const [ordinary, inquiry] = [...state.jobs.values()] as { text: string }[]
  expect(ordinary.text).not.toContain('A person at')
  expect(inquiry.text).toContain('A person at Studio wrote this reply.')
  expect(state.messages.at(-1)?.metadata).toEqual({ answered_by: 'person' })
  expect(state.messages.at(-1)?.body).toBe('Come at nine.')
})

it('queues a single branded reply for simultaneous operators and a later retry from either seat', async () => {
  const first = send('studio', reply)
  state.actor = 'teammate'
  const results = await Promise.all([first, send('studio', reply)])
  expect(results.every(r => !('error' in r))).toBe(true)
  expect(state.messages).toHaveLength(2)
  const author = state.messages.at(-1)?.author_id
  expect(['me', 'teammate']).toContain(author)
  state.actor = author === 'me' ? 'teammate' : 'me'
  expect(await send('studio', reply)).not.toHaveProperty('error')
  expect(state.messages.at(-1)?.author_id).toBe(author)
  expect(state.jobs.size).toBe(1)
  state.messages.push(question('guest-2'))
  expect(await send('studio', reply)).not.toHaveProperty('error')
  expect(state.jobs.size).toBe(2)
  expect(state.messages.at(-1)?.author_id).toBe(state.actor)
})

it('allows a teammate to recover a lost thread save without a second job', async () => {
  state.failSaves = 2
  expect(await send('studio', reply)).toHaveProperty('error')
  state.actor = 'teammate'
  expect(await send('studio', reply)).not.toHaveProperty('error')
  expect(state.jobs.size).toBe(1)
  const [sent] = [...state.jobs.values()] as { headers: Record<string, string> }[]
  expect(state.messages.at(-1)?.external_message_id).toBe(sent.headers['Message-ID'])
})

it('stops on unreadable history instead of issuing a reply without a deduplication key', async () => {
  state.readFailed = true
  expect(await send('studio', reply)).toHaveProperty('error', expect.stringContaining('Nothing was sent'))
  expect(state.jobs.size).toBe(0)
  expect(state.messages).toHaveLength(1)
  state.readFailed = false
  expect(await send('studio', reply)).not.toHaveProperty('error')
  expect(state.jobs.size).toBe(1)
})
