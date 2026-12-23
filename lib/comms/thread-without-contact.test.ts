import { beforeEach, describe, expect, it, vi } from 'vitest'

// Threads with no contact behind them: a visitor past the contact allowance (LIVE-4683) and a person the Space
// deleted (LIVE-4684).

type Row = Record<string, unknown>
const db = vi.hoisted(() => ({ conv: null as Record<string, unknown> | null, messages: [] as Record<string, unknown>[], inserts: [] as [string, Record<string, unknown>][] }))
const land = vi.hoisted(() => vi.fn(async () => ({ status: 'recorded', conversationId: 'new-thread', ref: '99' })))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/comms/inbound-attachments', () => ({ healMissingAttachments: async () => new Map(), readStoredAttachments: () => [], signAttachmentLinks: async () => [], captureInboundAttachments: async () => [], forwardableAttachments: async () => [] }))
vi.mock('@/lib/email', () => ({ enqueueEmail: vi.fn(), fetchReceivedEmail: vi.fn(), findReceivedEmailIdByMessageId: async () => null }))
vi.mock('./space-inbox-address', () => ({ resolveSpaceInboxRoute: async () => ({ kind: 'none' }), quarantineSpaceInboxMessage: vi.fn(), recordSpaceInboxMessage: land }))
vi.mock('./tenant-reply-alias', () => ({ quarantineTenantReplyAlias: vi.fn(), resolveTenantReplyAlias: async () => ({ kind: 'none' }), buildSpaceConversationReplyAddress: async () => null }))
vi.mock('@/lib/crm/contact-allowance', () => ({ canAddSpaceContact: async () => false }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  const rows = () => table === 'comms_messages' ? db.messages : table === 'comms_conversations' && db.conv ? [db.conv] : []
  const q: Record<string, unknown> = {
    insert: (row: Row) => (db.inserts.push([table, row]), q),
    maybeSingle: async () => ({ data: table === 'comms_conversations' ? db.conv : null, error: null }),
    single: async () => ({ data: { id: 'made', ref: 5 }, error: null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(resolve),
  }
  for (const k of ['select', 'eq', 'neq', 'in', 'is', 'or', 'not', 'update', 'order', 'limit', 'range', 'ilike']) q[k] = () => q
  return q
} }) }))
import { getWorkspaceThread, listWorkspaceConversations } from './workspace'
import { appendConversationMessage, getConversationById, openOrGetConversation } from './conversations'
import { recordConversationReply } from './inbound'

const thread = (extra: Row): Row => ({ id: 'thread', ref: 7, space_id: 'studio', subject: 'Contact form question', status: 'open', kind: 'crm',
  external_email: null, contact_id: null, member_profile_id: null, owner_profile_id: 'owner', assigned_to: null, metadata: {}, ...extra })
const line = (extra: Row): Row => ({ id: 'm1', conversation_id: 'thread', direction: 'inbound', author_kind: 'contact', body: 'Parking?', is_internal: false, channel: 'in_app',
  delivery_status: 'received', created_at: '2026-12-22T00:00:00Z', metadata: {}, ...extra })
const list = async () => (await listWorkspaceConversations({ scope: 'all', viewerProfileId: 'me', spaceId: 'studio' }))[0]
beforeEach(() => { db.conv = null; db.messages = []; db.inserts = []; land.mockClear() })

describe('a visitor with no contact', () => {
  it('shows by the name they typed and the address to answer', async () => {
    db.conv = thread({ external_email: 'g@example.test', metadata: { visitor_name: 'Gia' } })
    db.messages = [line({ metadata: { sender_unlinked: true } })]
    expect(await list()).toMatchObject({ counterpartName: 'Gia', counterpartEmail: 'g@example.test' })
    expect((await getWorkspaceThread('thread', { spaceId: 'studio' }))?.messages[0].authorName).toBe('Gia')
  })
  it('can write again by email: the message says it has no sender record', async () => {
    db.conv = thread({ external_email: 'g@example.test' })
    const conv = (await getConversationById('thread'))!
    const parsed = { from: 'g@example.test', recipients: [], subject: null, text: 'Thanks', messageId: 'x1', inReplyTo: null, referencesIds: null, autoSubmitted: null, precedence: null }
    expect(await recordConversationReply(conv, parsed)).toMatchObject({ status: 'recorded', conversationId: 'thread' })
    expect(db.inserts.find(([t]) => t === 'comms_messages')?.[1]).toMatchObject({ author_kind: 'contact', author_contact_id: null, metadata: { sender_unlinked: true } })
  })
  it('is kept when they write to the Space’s own address and there is no room for a contact', async () => {
    const { recordSpaceInboxMessage } = await vi.importActual<typeof import('./space-inbox-address')>('./space-inbox-address')
    const route = { kind: 'ready' as const, spaceId: 'studio', ownerProfileId: 'owner', brandName: 'Studio', address: 'hello@studio.test' }
    expect(await recordSpaceInboxMessage(route, { from: 'g@example.test', subject: 'Hi', text: 'Open Sunday?', messageId: null, inReplyTo: null, referencesIds: null })).toMatchObject({ status: 'recorded' })
    expect(db.inserts.map(([t]) => t)).toEqual(['comms_conversations', 'comms_messages', 'notifications'])
    expect(db.inserts[1][1]).toMatchObject({ body: 'Open Sunday?', metadata: { sender_unlinked: true } })
  })
  it('marks only a sender who has no record', async () => {
    await appendConversationMessage({ conversationId: 'thread', direction: 'inbound', authorKind: 'contact', authorContactId: 'c1', body: 'Hi' })
    expect(db.inserts[0][1]).not.toHaveProperty('metadata')
  })
  it('opens a thread on the address alone only when asked to, and never by joining another', async () => {
    const base = { kind: 'crm' as const, externalEmail: 'G@example.test', ownerProfileId: 'owner', subject: 'Hi', spaceId: 'studio' }
    expect(await openOrGetConversation(base)).toBeNull()
    expect(await openOrGetConversation({ ...base, addressOnly: true })).toBeNull()
    expect(db.inserts).toEqual([])
    expect(await openOrGetConversation({ ...base, addressOnly: true, forceNew: true })).toMatchObject({ created: true })
    expect(db.inserts[0][1]).toMatchObject({ external_email: 'g@example.test', contact_id: null, subject_id: null })
  })
})

describe('a person the Space deleted', () => {
  it('shows as Deleted contact in the list, the thread and on each message', async () => {
    db.conv = thread({ metadata: { contact_deleted: true, visitor_name: 'Jane' } })
    db.messages = [line({ metadata: { contact_deleted: true } })]
    expect(await list()).toMatchObject({ counterpartName: 'Deleted contact', counterpartEmail: null, snippet: 'Parking?' })
    expect(await getWorkspaceThread('thread', { spaceId: 'studio' })).toMatchObject({ counterpartName: 'Deleted contact', messages: [{ authorName: 'Deleted contact', body: 'Parking?' }] })
  })
  it('is not given the name of the other person on a shared thread', async () => {
    db.conv = thread({ external_email: 'sam@example.test', metadata: { visitor_name: 'Sam' } })
    db.messages = [line({ metadata: { contact_deleted: true } })]
    expect((await getWorkspaceThread('thread', { spaceId: 'studio' }))?.messages[0].authorName).toBe('Deleted contact')
  })
  it('starts a new thread when they answer an old email, and the old one gets nothing', async () => {
    db.conv = thread({ status: 'closed', metadata: { contact_deleted: true } })
    const conv = (await getConversationById('thread'))!
    const parsed = { from: 'jane@example.test', recipients: [], subject: 'Re: Hi', text: 'Me again', messageId: 'x2', inReplyTo: '<old>', referencesIds: ['<old>'], autoSubmitted: null, precedence: null }
    expect(await recordConversationReply(conv, parsed)).toMatchObject({ status: 'recorded', conversationId: 'new-thread' })
    expect(land).toHaveBeenCalledWith(expect.objectContaining({ spaceId: 'studio', ownerProfileId: 'owner' }),
      expect.objectContaining({ from: 'jane@example.test', text: 'Me again', messageId: 'x2', inReplyTo: null, referencesIds: null }))
    expect(db.inserts).toEqual([])
  })
})
