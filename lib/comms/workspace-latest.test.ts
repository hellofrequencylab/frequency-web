import { expect, it, vi } from 'vitest'

const read = vi.hoisted(() => ({ messages: [] as Record<string, unknown>[], filters: [] as unknown[][] }))
vi.mock('@/lib/comms/inbound', () => ({ healMissingBodies: async () => new Map(), inboundHtmlToText: (s: string) => s }))
vi.mock('@/lib/comms/inbound-attachments', () => ({ healMissingAttachments: async () => new Map(), readStoredAttachments: () => [], signAttachmentLinks: async () => [] }))
vi.mock('@/lib/email', () => ({ findReceivedEmailIdByMessageId: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  let rows = table === 'comms_messages' ? [...read.messages] : []
  const q = {
    select: () => q, eq: (...a: unknown[]) => (read.filters.push(a), q), in: () => q, is: () => q, or: (...a: unknown[]) => (read.filters.push(['or', ...a]), q), ilike: () => q, range: (...a: unknown[]) => (read.filters.push(['range', ...a]), q),
    order: (key: string, opts: { ascending: boolean }) => {
      rows.sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (opts.ascending ? 1 : -1))
      return q
    },
    limit: (n: number) => (rows = rows.slice(0, n), q),
    maybeSingle: async () => ({ data: table === 'comms_conversations' ? { id: 'thread', ref: 7, space_id: 'studio', subject: 'Hi', status: 'open' } : null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
  }
  return q
} }) }))
import { getWorkspaceThread, listWorkspaceConversations } from './workspace'

const message = (n: number) => ({ id: 'm' + n, direction: 'inbound', author_kind: 'contact', body: 'Message ' + n, is_internal: false,
  channel: 'in_app', delivery_status: 'received', created_at: new Date(1_700_000_000_000 + n * 1000).toISOString(), occurred_at: '2026-12-01T00:00:00Z' })

it('opens a very long thread on its latest messages, in reading order, and says older ones exist', async () => {
  read.messages = Array.from({ length: 620 }, (_, n) => message(n))
  const thread = await getWorkspaceThread('thread', { spaceId: 'studio' })
  expect(thread?.messages).toHaveLength(500)
  expect(thread?.messages[0].id).toBe('m120')
  expect(thread?.messages.at(-1)?.id).toBe('m619')
  expect(thread?.earlierHidden).toBe(true)
})
it('shows a short thread whole, without the notice', async () => {
  read.messages = [message(2), message(1)]
  const thread = await getWorkspaceThread('thread', { spaceId: 'studio' })
  expect(thread?.messages.map(m => m.id)).toEqual(['m1', 'm2'])
  expect(thread?.earlierHidden).toBeUndefined()
})
it('narrows the list to questions from Concierge inside the one Space, and only when asked', async () => {
  const list = (source?: 'concierge') => listWorkspaceConversations({ scope: 'all', viewerProfileId: 'me', spaceId: 'studio', source })
  read.filters = []
  await list('concierge')
  expect(read.filters).toEqual([['space_id', 'studio'], ['metadata->>relay_source', 'concierge']])
  read.filters = []
  await list()
  expect(read.filters).toEqual([['space_id', 'studio']])
})
it('finds by subject, address or person across every thread, and pages past the newest', async () => {
  read.filters = []
  await listWorkspaceConversations({ scope: 'all', viewerProfileId: 'me', spaceId: 'studio', find: 'a,b)', offset: 100, limit: 101 })
  expect(read.filters).toEqual([
    ['space_id', 'studio'],
    ['or', 'display_name.ilike.%a b%,email.ilike.%a b%'],
    ['space_id', 'studio'],
    ['or', 'subject.ilike.%a b%,external_email.ilike.%a b%'],
    ['range', 100, 200],
  ])
})
