import { beforeEach, describe, expect, it, vi } from 'vitest'

// The platform and leader inboxes over ONE in-memory thread and outbox, as conversations-retry.test.ts
// does for a Space Inbox: what the member receives when a request repeats.
type Message = Record<string, unknown> & { id: string }
const state = vi.hoisted(() => ({ messages: [] as Message[], jobs: new Map<string, Record<string, unknown>>(), failSaves: 0, batch: 0, owner: 'me' }))
const held = vi.hoisted(() => vi.fn(async (_input: Record<string, unknown>) => true))

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/admin/guard', () => ({ requireAdmin: async () => ({ profileId: 'me', webRole: 'admin' }), requireLeadFloor: async () => ({ profileId: 'me', webRole: null }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({
  select() { return this }, eq() { return this }, order() { return this },
  maybeSingle: async () => ({ data: { display_name: 'Ada' } }),
  limit: async () => ({ data: [...state.messages].reverse(), error: null }),
}) }) }))
vi.mock('@/lib/email', () => ({ enqueueEmail: async (payload: Record<string, unknown>, opts?: { dedupeKey?: string }) => {
  const key = opts?.dedupeKey ?? 'unkeyed-' + state.jobs.size
  if (state.jobs.has(key)) return { enqueued: false }
  state.jobs.set(key, payload)
  return { enqueued: true }
} }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true, reason: 'ok' }) }))
vi.mock('@/lib/comms/reply-address', () => ({ buildConversationReplyAddress: () => 'reply@send.test', conversationSigningAvailable: () => true, CONVERSATION_SIGNING_UNAVAILABLE_COPY: '' }))
vi.mock('@/lib/comms/conversations', () => ({
  getConversationById: async () => ({ id: 'conv', ref: '7', spaceId: null, externalEmail: 'member@mail.test', subject: 'Parking', memberProfileId: null, contactId: 'contact', status: 'open', ownerProfileId: state.owner, assignedTo: null }),
  appendConversationMessage: async (input: Record<string, unknown>) => {
    if (state.failSaves > 0) { state.failSaves--; return null }
    if (state.messages.some(m => m.external_message_id === input.externalMessageId)) return { duplicate: true }
    const id = 'm' + (state.messages.length + 1)
    state.messages.push({ id, direction: input.direction, is_internal: false, author_id: input.authorId, author_kind: input.authorKind, body: input.body,
      external_message_id: input.externalMessageId, in_reply_to: input.inReplyTo, delivery_status: 'sent', created_at: new Date().toISOString() })
    return { id }
  },
  updateConversationFields: vi.fn(), recordAssignment: vi.fn(), conversationScopeRef: () => null,
  newConversationMessageId: () => `<conv.7.${crypto.randomUUID()}@send.test>`,
}))
vi.mock('@/lib/comms/outbound-batch', () => ({ conversationBatchWindowMinutes: () => state.batch, queueOutboundMessage: held }))
vi.mock('@/lib/comms/signature', () => ({ resolveSignature: async () => 'Ada' }))
vi.mock('@/lib/comms/email-brand', () => ({ resolveSpaceEmailBrand: async () => null }))
vi.mock('@/lib/comms/leader-send', () => ({ sendLeaderMessageToDownline: vi.fn() }))
vi.mock('@/lib/comms/conversation-compose', () => ({ startConversationMessage: vi.fn() }))
vi.mock('@/lib/comms/vera-conversation', () => ({ veraDraftReply: vi.fn(), veraSummarize: vi.fn(), veraSuggestTriage: vi.fn() }))
vi.mock('@/lib/crm/inbox', () => ({ matchContactByEmail: vi.fn() }))
vi.mock('@/lib/crm/contact-consent', () => ({ canEmailContact: async () => ({ allowed: true }) }))
import { sendConversationReply } from '@/app/(main)/admin/crm/conversations/actions'
import { sendLeaderReply } from '@/app/(main)/lead/inbox/actions'

const reply = { conversationId: 'conv', body: 'Use the east lot.' }
const question = (id: string) => ({ id, direction: 'inbound', is_internal: false, author_id: null, body: 'Parking?',
  external_message_id: `<${id}@mail.test>`, delivery_status: 'received', created_at: new Date().toISOString() })
beforeEach(() => { Object.assign(state, { messages: [question('q1')], failSaves: 0, batch: 0, owner: 'me' }); state.jobs.clear(); held.mockClear() })

describe.each([['platform', sendConversationReply, 'staff'], ['leader', sendLeaderReply, 'leader']] as const)('%s inbox reply', (_name, send, kind) => {
  it('threads under the email it answers', async () => {
    expect(await send(reply)).not.toHaveProperty('error')
    const [sent] = [...state.jobs.values()] as { headers: Record<string, string> }[]
    expect(sent.headers).toMatchObject({ 'In-Reply-To': '<q1@mail.test>', References: '<q1@mail.test>' })
    expect(state.messages.at(-1)).toMatchObject({ author_kind: kind, in_reply_to: '<q1@mail.test>', external_message_id: sent.headers['Message-ID'] })
  })
  it('emails once for a double click and for a later retry', async () => {
    await Promise.all([send(reply), send(reply)])
    expect(await send(reply)).not.toHaveProperty('error')
    expect(state.jobs.size).toBe(1)
    expect(state.messages).toHaveLength(2)
  })
  it('says when the thread did not save, then saves on retry without a second email', async () => {
    state.failSaves = 2
    expect(await send(reply)).toMatchObject({ error: expect.stringContaining('will not get it twice') })
    expect(await send(reply)).not.toHaveProperty('error')
    expect(state.jobs.size).toBe(1)
    expect(state.messages).toHaveLength(2)
  })
  it('sends the same words again when they answer a newer question', async () => {
    await send(reply)
    state.messages.push(question('q2'))
    await send(reply)
    expect(state.jobs.size).toBe(2)
  })
  it('gives a held reply one id, so a repeat cannot join the batch twice', async () => {
    state.batch = 5
    await Promise.all([send(reply), send(reply)])
    const ids = held.mock.calls.map(([input]) => input.externalMessageId)
    expect(ids[0]).toMatch(/^<conv\.7\.[0-9a-f]{40}@send\.test>$/)
    expect(ids[1]).toBe(ids[0])
  })
})
it('still refuses a leader who does not hold the thread', async () => {
  state.owner = 'someone-else'
  expect(await sendLeaderReply(reply)).toHaveProperty('error')
  expect(state.jobs.size).toBe(0)
})
