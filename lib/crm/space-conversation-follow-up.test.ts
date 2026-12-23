import { beforeEach, describe, expect, it, vi } from 'vitest'
import { conversationPath, dealFollowUpThreads, openFollowUpDeals, saveConversationFollowUp } from './space-conversation-follow-up'

type Row = Record<string, unknown>
const state = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, fault: '' }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from(table: string) {
      let rows = state.tables[table]
      const error = state.fault === table ? 'DB unavailable' : null
      const query = {
        select() { return query },
        eq(field: string, value: unknown) { rows = rows.filter(r => r[field] === value); return query },
        is(field: string, value: unknown) { return query.eq(field, value) },
        in(field: string, values: unknown[]) { rows = rows.filter(r => values.includes(r[field])); return query },
        order() { return { data: rows, error } },
        maybeSingle() { return { data: rows[0] ?? null, error } },
        limit(n: number) { return { data: rows.slice(0, n), error } },
        insert(row: Row) { rows.push(row); return { error } },
      }
      return query
    },
  }),
}))
const scope = {
  spaceId: 'space', slug: 'here', contactId: 'person', viewerProfileId: 'me',
  conversationId: '00000000-0000-4000-8000-000000000037', ref: '37',
}
const open = { id: 'ours', space_id: 'space', status: 'open', closed_at: null, contact_id: 'person', title: 'June retreat' }
const input = { dealId: 'ours', days: 2 }
beforeEach(() => {
  state.fault = ''
  state.tables = {
    contacts: [{ id: 'person', space_id: 'space' }],
    crm_deals: [open, { ...open, id: 'wrong', space_id: 'other' }, { ...open, id: 'else', contact_id: 'other' },
      { ...open, id: 'closed', status: 'won' }, { ...open, id: 'closed-date', closed_at: '2026-05-02' }],
    comms_conversations: [{ id: scope.conversationId, ref: 37, space_id: 'space', contact_id: 'person' }],
    crm_tasks: [],
  }
})

describe('Space conversation follow-ups', () => {
  it('saves an assigned Space to-do, links the original thread on the deal, and reuses it on retry', async () => {
    expect(await openFollowUpDeals('space', 'person')).toEqual([open])
    expect(await saveConversationFollowUp(scope, input)).toEqual({ data: { existing: false } })
    const tasks = state.tables.crm_tasks
    expect(tasks[0]).toMatchObject({
      space_id: 'space', contact_id: 'person', assignee_profile_id: 'me', created_by: 'me', deal_id: 'ours',
      notes: conversationPath('here', scope.conversationId), title: 'Follow up on conversation #37', status: 'open',
    })
    expect(await saveConversationFollowUp(scope, input)).toEqual({ data: { existing: true } })
    expect(tasks).toHaveLength(1)
    expect(await dealFollowUpThreads({ ...scope, dealId: 'ours' })).toEqual([{ href: tasks[0].notes, ref: 37 }])
    tasks[0].status = 'done'
    expect(await saveConversationFollowUp(scope, input)).toEqual({ data: { existing: false } })
    expect(tasks).toHaveLength(2)
  })
  it.each(['wrong', 'else', 'closed', 'closed-date', '', 'unknown'])('refuses an invalid deal %s', async dealId => {
    expect(await saveConversationFollowUp(scope, { ...input, dealId })).toHaveProperty('error')
    expect(state.tables.crm_tasks).toHaveLength(0)
  })
  it('keeps contact-only follow-ups inside the Space and refuses missing contacts or dates', async () => {
    expect(await saveConversationFollowUp(scope, { dealId: null, days: 1 })).toHaveProperty('data')
    expect(state.tables.crm_tasks[0].deal_id).toBeNull()
    expect(await saveConversationFollowUp(scope, { dealId: null, days: 0 })).toHaveProperty('error')
    state.tables.contacts[0].space_id = 'other'
    expect(await saveConversationFollowUp(scope, input)).toHaveProperty('error')
    expect(state.tables.crm_tasks).toHaveLength(1)
  })
  it('is due on the day the choice names in the Space, even late in the afternoon', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-23T01:16:56Z') }) // Dec 22, 5:16 PM in California
    try {
      await saveConversationFollowUp({ ...scope, timeZone: 'America/Los_Angeles' }, input)
      expect(state.tables.crm_tasks[0].due_at).toBe('2026-12-24T12:00:00.000Z')
    } finally {
      vi.useRealTimers()
    }
  })
  it('does not create duplicates if checking for an open task fails', async () => {
    state.fault = 'crm_tasks'
    expect(await saveConversationFollowUp(scope, input)).toHaveProperty('error')
    expect(state.tables.crm_tasks).toHaveLength(0)
  })
  it('rejects edited external links and threads no longer attached to this contact or Space', async () => {
    await saveConversationFollowUp(scope, input)
    const request = { ...scope, dealId: 'ours' }
    state.tables.comms_conversations[0].space_id = 'outside'
    expect(await dealFollowUpThreads(request)).toEqual([])
    state.tables.comms_conversations[0].space_id = 'space'
    state.tables.comms_conversations[0].contact_id = 'changed'
    expect(await dealFollowUpThreads(request)).toEqual([])
    state.tables.comms_conversations[0].contact_id = 'person'
    state.tables.crm_tasks[0].notes = 'https://example.org/?id=' + scope.conversationId
    expect(await dealFollowUpThreads(request)).toEqual([])
  })
})
