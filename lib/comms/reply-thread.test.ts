import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const db = vi.hoisted(() => ({ rows: vi.fn(), filters: [] as unknown[][] }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from: () => ({
    select() { return this },
    eq(...a: unknown[]) { db.filters.push(a); return this },
    order(...a: unknown[]) { db.filters.push(a); return this },
    limit: db.rows,
  }),
}) }))
import { isRepeatedReply, readReplyThread, replyAttemptKey, replyMessageId, replyThreadHeaders } from './reply-thread'

const at = '2026-12-21T10:00:00.000Z'
const row = { id: 'm1', direction: 'inbound', is_internal: false, author_id: null, body: 'Parking?', external_message_id: '<guest-1@mail.test>', delivery_status: 'received', created_at: at }
const ours = { ...row, id: 'm2', direction: 'outbound', author_id: 'me', body: 'East lot.', external_message_id: '<conv.7.a@send.test>', delivery_status: 'sent' }

beforeEach(() => { db.filters.length = 0; db.rows.mockReset().mockResolvedValue({ data: [ours, row], error: null }) })

describe('reply threading', () => {
  it('answers the latest real email and lists the thread oldest first', async () => {
    const thread = await readReplyThread('conv')
    expect(replyThreadHeaders(thread)).toEqual({
      'In-Reply-To': '<conv.7.a@send.test>', References: '<guest-1@mail.test> <conv.7.a@send.test>',
    })
    expect(db.filters).toEqual([['conversation_id', 'conv'], ['is_internal', false], ['created_at', { ascending: false }]])
  })
  it('never cites notes, invented ids, unsent mail or an id that could inject a header', async () => {
    db.rows.mockResolvedValue({ data: [
      { ...ours, delivery_status: 'queued' },
      { ...ours, external_message_id: '<b@x.test>', delivery_status: 'bounced' },
      { ...row, is_internal: true, external_message_id: '<note@x.test>' },
      { ...row, external_message_id: '<synth.abc@inbound.frequencylocal.com>' },
      { ...row, external_message_id: '<a@x.test>\r\nBcc: other@x.test' },
      { ...row, external_message_id: null },
    ] })
    expect(replyThreadHeaders(await readReplyThread('conv'))).toEqual({})
  })
  it('lets the reply go out unthreaded when history cannot be read', async () => {
    db.rows.mockResolvedValue({ data: null, error: { message: 'down' } })
    const thread = await readReplyThread('conv')
    expect(thread).toBeNull()
    expect(replyThreadHeaders(thread)).toEqual({})
    expect(replyAttemptKey(thread, 'conv', 'me', 'Hi')).toBeNull()
    expect(replyMessageId('<fresh@send.test>', '7', null)).toBe('<fresh@send.test>')
  })
})

describe('one send per reply', () => {
  const now = Date.parse(at) + 60_000
  it('recognizes only the same words, from the same person, just now, that did not fail', async () => {
    const thread = await readReplyThread('conv')
    expect(isRepeatedReply(thread, 'me', 'East lot.', now)).toBe(true)
    expect(isRepeatedReply(thread, 'me', 'West lot.', now)).toBe(false)
    expect(isRepeatedReply(thread, 'teammate', 'East lot.', now)).toBe(false)
    expect(isRepeatedReply(thread, 'me', 'East lot.', now + 11 * 60_000)).toBe(false)
    expect(isRepeatedReply({ ...thread!, latest: { ...ours, delivery_status: 'bounced' } }, 'me', 'East lot.', now)).toBe(false)
    expect(isRepeatedReply({ ...thread!, latest: row }, 'me', 'Parking?', now)).toBe(false)
  })
  it('keeps one key and one Message-ID until something new lands on the thread', async () => {
    const thread = await readReplyThread('conv')
    const key = replyAttemptKey(thread, 'conv', 'me', 'Hello')
    expect(replyAttemptKey(await readReplyThread('conv'), 'conv', 'me', 'Hello')).toBe(key)
    expect(replyAttemptKey({ ...thread!, latest: row }, 'conv', 'me', 'Hello')).not.toBe(key)
    expect(replyAttemptKey(thread, 'conv', 'teammate', 'Hello')).not.toBe(key)
    expect(replyMessageId('<conv.7.one@send.test>', '7', key)).toBe(replyMessageId('<conv.7.two@send.test>', '7', key))
    expect(replyMessageId('<conv.7.one@send.test>', '7', key)).toMatch(/^<conv\.7\.[0-9a-f]{40}@send\.test>$/)
  })
})
