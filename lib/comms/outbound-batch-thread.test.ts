import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ append: vi.fn(), enqueue: vi.fn(async () => ({ enqueued: true })), history: [] as Record<string, unknown>[] }))
const queued = { id: 'q1', conversation_id: 'conv', body: 'East lot.', body_html: null, occurred_at: '2026-01-01T00:00:00Z', metadata: { batch_from: 'Studio <s@send.test>' } }
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from() {
  let history = false
  let update = false
  const q = {
    select: (cols: string) => { history = cols.includes('delivery_status'); return q },
    eq: () => q, is: () => q, or: () => q, in: () => q, order: () => q, limit: () => q,
    update: () => { update = true; return q },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: history ? mocks.history : update ? [{ id: 'q1' }] : [queued], error: null }).then(resolve),
  }
  return q
} }) }))
vi.mock('@/lib/email', () => ({ enqueueEmail: mocks.enqueue }))
vi.mock('@/lib/crm/contact-consent', () => ({ canEmailContact: async () => ({ allowed: true }) }))
vi.mock('@/lib/comms/tenant-reply-alias', () => ({ buildSpaceConversationReplyAddress: async () => 'reply@send.test' }))
vi.mock('@/lib/comms/email-brand', () => ({ resolveSpaceEmailBrand: async () => null, resolveEmailOrigin: async () => null }))
vi.mock('@/lib/spaces/email-identity-registry', () => ({ resolveSpaceEmailIdentity: vi.fn() }))
vi.mock('@/lib/comms/conversations', () => ({
  getConversationById: async () => ({ id: 'conv', ref: '7', subject: 'Parking', externalEmail: 'guest@mail.test', spaceId: 'space', memberProfileId: null }),
  appendConversationMessage: mocks.append, newConversationMessageId: () => '<conv.7.x@send.test>',
}))
import { flushConversationBatches, queueOutboundMessage } from './outbound-batch'

beforeEach(() => { mocks.append.mockReset(); mocks.enqueue.mockClear(); mocks.history = [] })

it('threads a held burst under the guest email, not under its own unsent rows', async () => {
  mocks.history = [
    { ...queued, direction: 'outbound', is_internal: false, delivery_status: 'queued', external_message_id: '<conv.7.held@send.test>' },
    { id: 'g', direction: 'inbound', is_internal: false, delivery_status: 'received', external_message_id: '<guest@mail.test>' },
  ]
  expect(await flushConversationBatches()).toMatchObject({ emails: 1 })
  expect(mocks.enqueue).toHaveBeenCalledWith(expect.objectContaining({
    headers: { 'In-Reply-To': '<guest@mail.test>', References: '<guest@mail.test>', 'Message-ID': '<conv.7.x@send.test>' },
  }), expect.anything())
})
it('accepts a repeat of an already queued reply, but still reports a failed save', async () => {
  const input = { conversationId: 'conv', from: 'a', to: 'b', body: 'Hi', html: 'Hi', authorKind: 'staff' as const, externalMessageId: '<conv.7.k@send.test>' }
  mocks.append.mockResolvedValueOnce({ duplicate: true })
  expect(await queueOutboundMessage(input)).toBe(true)
  mocks.append.mockResolvedValueOnce(null)
  expect(await queueOutboundMessage(input)).toBe(false)
})
