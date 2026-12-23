import { expect, it, vi } from 'vitest'
import { relatedThreads, relayNextStep } from './relay-history'
import { responseTotals } from '@/lib/comms/campaign-responses'
import { referenceForReply } from './relay-faq'
import type { ConversationThreadMessage } from '@/lib/comms/workspace'

const fixture = vi.hoisted(() => ({ records: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from: () => ({
    select() { return this }, eq() { return this }, neq() { return this }, order() { return this },
    limit: fixture.records,
  }),
}) }))

it('only links other threads for the exact same Space and contact without message bodies', async () => {
  const row = { id: 'related', space_id: 'studio', contact_id: 'alex', subject: 'Door', channel: 'email',
    last_activity_at: '2026-12-01', body: 'private notes' }
  fixture.records.mockResolvedValue({ data: [row, { ...row, id: 'current' }, { ...row, contact_id: 'sam' },
    { ...row, space_id: 'different' }] })
  expect(await relatedThreads('studio', 'alex', 'current')).toEqual([{ id: 'related', subject: 'Door', channel: 'email', at: '2026-12-01' }])
  fixture.records.mockRejectedValue(new Error('no service'))
  expect(await relatedThreads('studio', 'alex', 'current')).toBeNull()
})
it('keeps notes out of recommendations and prioritizes delivery failures over another send', () => {
  const sent: ConversationThreadMessage = {
    id: 'sent', direction: 'outbound', authorKind: 'agent', authorName: 'Owner', body: 'Directions',
    bodyHtml: null, quotedTrail: null, isInternal: false, channel: 'email', deliveryStatus: 'failed',
    occurredAt: '2026-12-01T10:00:00Z', attachments: [],
  }
  const messages: ConversationThreadMessage[] = [
    sent, { ...sent, id: 'note', direction: 'internal', isInternal: true, deliveryStatus: 'sent' },
  ]
  const thread = { status: 'open', assignedTo: null, messages }
  expect(relayNextStep(thread, false)).toContain('delivery issue')
  expect(relayNextStep({ ...thread, messages: [] }, false)).toContain('assignee')
  expect(relayNextStep({ ...thread, messages: [] }, true)).toContain('active follow-up')
  expect(relayNextStep({ ...thread, messages: [] }, null)).toContain('Refresh')
})
it('distinguishes account escalation, knowledge gaps and conflicting answers', () => {
  const faq = { id: 'a', question: 'How do refunds work?', answer: 'Ask reception.' }
  const match = (body: string) => referenceForReply([{ direction: 'inbound', isInternal: false, body }],
    [faq, { ...faq, id: 'b' }], '/manage')
  expect(match('How do refunds work?')?.reason).toBe('ambiguous')
  expect(match('Where is my refund?')).toMatchObject({ reason: 'personal', source: null })
  expect(match('Bike racks?')?.reason).toBe('missing')
})
it('only attributes unique replies to matching, earlier successful sends in this Space', () => {
  const send = { space_id: 'studio', contact_id: 'sam', campaign_id: 'c', created_at: '2026-12-10', status: 'sent' }
  const reply = { space_id: 'studio', contact_id: 'sam', scope_id: 'c', last_inbound_at: '2026-12-11' }
  const responses = responseTotals('studio', ['c', 'old', 'missing'], [send,
    { ...send, campaign_id: 'old', created_at: '2026-12-12' },
    { ...send, contact_id: 'lee', status: 'failed' }], [reply, reply, { ...reply, scope_id: 'old' },
    { ...reply, contact_id: 'lee' }, { ...reply, space_id: 'different' }])
  expect([...responses]).toEqual([['c', 1], ['old', 0]])
})
