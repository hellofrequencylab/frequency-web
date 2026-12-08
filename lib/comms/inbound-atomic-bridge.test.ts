import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ atomic: vi.fn(), append: vi.fn(), mirror: vi.fn(), enqueue: vi.fn(), conversation: vi.fn(), brand: vi.fn(),
  prior: vi.fn(), held: vi.fn(), capture: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: mocks.capture }))
vi.mock('@/lib/comms/email-brand', () => ({ resolveSpaceEmailBrand: mocks.brand, resolveEmailOrigin: async () => null }))
vi.mock('@/lib/comms/atomic-email-intent', async (orig) => ({ LegacyBridgeReceiptError: (await orig<typeof import('./atomic-email-intent')>()).LegacyBridgeReceiptError, atomicBridgeEnabled: () => true, atomicBridgeMessageId: () => '<stable-fixture@frequencylocal.com>', enqueueAtomicConversationEmail: mocks.atomic }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/comms/conversations', () => ({ getConversationByRef: mocks.conversation, appendConversationMessage: mocks.append, mirrorConversationMessage: mocks.mirror, conversationScopeRef: () => null }))
vi.mock('@/lib/email', () => ({ enqueueEmail: mocks.enqueue }))
// comms_messages answers the SCAN-1572 reconcile reads: by Message-ID (prior) and by hold key (held).
function commsMessages() {
  const chain = { filters: [] as string[], select: () => chain, limit: () => chain,
    eq: (col: string) => { chain.filters.push(col); return chain },
    maybeSingle: async () => (chain.filters.includes('external_message_id') ? mocks.prior() : mocks.held()) }
  return chain
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from: (t: string) => t === 'comms_messages' ? commsMessages() : ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { display_name: 'Actor', auth_user_id: 'auth' } }) }) }) }),
  auth: { admin: { getUserById: async () => ({ data: { user: { email: 'actor@example.test' } } }) } },
}) }))
import { routeInboundReply, type ParsedInboundMessage } from './inbound'
import { LegacyBridgeReceiptError } from './atomic-email-intent'
import { buildConversationReplyAddress } from './reply-address'
function incoming(): ParsedInboundMessage {
  return { from: 'actor@example.test', recipients: [buildConversationReplyAddress('1001', 'house')], subject: 'Reply', text: 'Body', messageId: '<receipt>', inReplyTo: null, referencesIds: null, autoSubmitted: null, precedence: null }
}
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv('CONVERSATION_TOKEN_SECRET', 'test-conversation-secret-please-32-bytes')
  mocks.conversation.mockResolvedValue({ id: 'conv', ref: '1001', kind: 'crm', channel: 'email', assignedTo: 'actor', ownerProfileId: 'actor', externalEmail: 'member@example.test', subject: 'Fixture', status: 'open', spaceId: 'space', contactId: 'contact', memberProfileId: null })
  mocks.atomic.mockResolvedValue({ intentId: 'intent', messageId: 'message', jobId: 'job', duplicate: false })
  mocks.brand.mockResolvedValue(null)
  vi.stubEnv('EMAIL_CONVERSATION_FROM', 'people@people.test')
})
describe('actual atomic house reply route', () => {
  it('records successful atomic commit with no legacy append/enqueue', async () => {
    expect((await routeInboundReply(incoming())).status).toBe('recorded_outbound')
    expect(mocks.atomic).toHaveBeenCalledTimes(1)
    expect(mocks.append).not.toHaveBeenCalled(); expect(mocks.enqueue).not.toHaveBeenCalled()
  })
  it('mirrors the committed reply onto the CRM timeline, keyed on the RPC message id (EMAIL-002)', async () => {
    await routeInboundReply(incoming())
    expect(mocks.mirror).toHaveBeenCalledTimes(1)
    expect(mocks.mirror).toHaveBeenCalledWith('message', expect.objectContaining({
      direction: 'outbound', body: 'Body',
      mirror: expect.objectContaining({ ownerProfileId: 'actor', subjectKind: 'contact', subjectId: 'contact', spaceId: 'space' }),
    }))
  })
  it('transaction failure asks webhook for retry rather than acknowledging recorded', async () => {
    mocks.atomic.mockRejectedValue(new Error('injected transaction failure'))
    expect((await routeInboundReply(incoming())).status).toBe('error')
    expect(mocks.append).not.toHaveBeenCalled(); expect(mocks.enqueue).not.toHaveBeenCalled()
  })
  it('receipt replay acknowledges duplicate without legacy write', async () => {
    mocks.atomic.mockResolvedValue({ intentId: 'intent', messageId: 'message', jobId: 'job', duplicate: true })
    expect((await routeInboundReply(incoming())).status).toBe('duplicate')
    expect(mocks.append).not.toHaveBeenCalled(); expect(mocks.mirror).not.toHaveBeenCalled()
  })
  it('valid house token from a different sender cannot authorize outbound', async () => {
    expect((await routeInboundReply({ ...incoming(), from: 'stranger@example.test' })).status).toBe('error')
    expect(mocks.atomic).not.toHaveBeenCalled()
  })
  // Owner ruling 2026-10-12 (LIVE-898 follow-up): the bridged reply a Space sends wears the Space's brand
  // and its Reply-To is masked with the agent's display name; the alias stays underneath.
  it("a Space's bridged reply wears the Space brand and masks the member Reply-To with the agent name", async () => {
    mocks.brand.mockResolvedValue({ name: 'Riverside Makers', logoUrl: null, accent: null, url: 'https://x.test/spaces/riverside' })
    expect((await routeInboundReply(incoming())).status).toBe('recorded_outbound')
    expect(mocks.brand).toHaveBeenCalledWith('space')
    const payload = mocks.atomic.mock.calls[0][0].payload as Record<string, string>
    expect(payload.from).toBe('Actor via Frequency <people@people.test>')
    expect(payload.replyTo).toMatch(/^Actor via Frequency <[^<>]+@[^<>]+>$/)
    expect(payload.html).toContain('Riverside Makers'); expect(payload.html).toContain('Sent with Frequency')
    expect(payload.text).toContain('Sent with Frequency')
  })
  it('a platform thread (no brand) keeps the bare bridge body and still masks the Reply-To', async () => {
    expect((await routeInboundReply(incoming())).status).toBe('recorded_outbound')
    const payload = mocks.atomic.mock.calls[0][0].payload as Record<string, string>
    expect(payload.replyTo).toMatch(/^Actor via Frequency <[^<>]+@[^<>]+>$/)
    expect(payload.text).toBe('Body'); expect(payload.html).not.toContain('Sent with Frequency')
  })
  // SCAN-1572: production 2026-12-04, a reply held and sent by hand on 2026-12-03 was redelivered once the
  // alias fix let its sender through. The SQL refused it (right: never resend blind) but the route answered
  // 5xx, so the provider retried into the same refusal and nothing told a person.
  describe('a receipt an older path already recorded (SCAN-1572)', () => {
    beforeEach(() => {
      mocks.atomic.mockRejectedValue(new LegacyBridgeReceiptError())
      mocks.held.mockResolvedValue({ data: null, error: null })
      mocks.append.mockResolvedValue({ id: 'note' })
    })
    it('already on this thread: acks without resending or retrying, and reports the fail-safe', async () => {
      mocks.prior.mockResolvedValue({ data: { conversation_id: 'conv' }, error: null })
      expect((await routeInboundReply(incoming())).status).toBe('legacy_receipt')
      expect(mocks.append).not.toHaveBeenCalled(); expect(mocks.enqueue).not.toHaveBeenCalled()
      expect(mocks.capture).toHaveBeenCalledWith(expect.stringContaining('legacy receipt'), expect.objectContaining({ level: 'warning' }))
    })
    it('on another thread: leaves one internal note on this thread for a person, then acks', async () => {
      mocks.prior.mockResolvedValue({ data: { conversation_id: 'elsewhere' }, error: null })
      expect((await routeInboundReply(incoming())).status).toBe('held_legacy_receipt')
      expect(mocks.append).toHaveBeenCalledTimes(1)
      expect(mocks.append.mock.calls[0][0]).toMatchObject({ conversationId: 'conv', direction: 'internal', isInternal: true })
      expect(mocks.append.mock.calls[0][0].externalMessageId).toBeUndefined()
      expect(mocks.enqueue).not.toHaveBeenCalled()
      expect(mocks.capture).toHaveBeenCalledWith(expect.stringContaining('held'), expect.objectContaining({ level: 'error' }))
    })
    it('a redelivery after the note adds no second note', async () => {
      mocks.prior.mockResolvedValue({ data: { conversation_id: 'elsewhere' }, error: null })
      mocks.held.mockResolvedValue({ data: { id: 'note' }, error: null })
      expect((await routeInboundReply(incoming())).status).toBe('held_legacy_receipt')
      expect(mocks.append).not.toHaveBeenCalled()
    })
    it('a read fault asks for redelivery instead of dropping the reply', async () => {
      mocks.prior.mockResolvedValue({ data: null, error: { message: 'blip' } })
      expect((await routeInboundReply(incoming())).status).toBe('error')
    })
    it('a note that cannot be written asks for redelivery', async () => {
      mocks.prior.mockResolvedValue({ data: { conversation_id: 'elsewhere' }, error: null })
      mocks.append.mockResolvedValue(null)
      expect((await routeInboundReply(incoming())).status).toBe('error')
    })
  })
})
