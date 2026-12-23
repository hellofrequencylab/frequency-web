import { beforeEach, expect, it, vi } from 'vitest'
import { todoDetails } from '@/lib/calendar/todo-details'
import { conversationPath, followUpSource, withFollowUpSource } from './follow-up-source'
import { conversationFollowUps, finishConversationFollowUp, saveConversationFollowUp } from './space-conversation-follow-up'
import { threadContext } from './thread-context'

type Row = Record<string, unknown>
const state = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>, reads: [] as string[], collisions: 0, competingEdit: false,
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from(table: string) {
      state.reads.push(table)
      // Each read sees a snapshot. Inserts arbitrate at the shared primary key.
      let rows = [...state.db[table]]
      let patch: Row | undefined
      const query = {
        select() { return query },
        eq(key: string, v: unknown) { rows = rows.filter(r => r[key] === v); return query },
        is(key: string, v: unknown) { return query.eq(key, v) },
        in(key: string, vs: unknown[]) { rows = rows.filter(r => vs.includes(r[key])); return query },
        get data() { return rows },
        error: null,
        order() { return query },
        limit(n: number) { return { data: rows.slice(0, n), error: null } },
        maybeSingle() {
          if (patch && rows[0]) Object.assign(rows[0], patch)
          return { data: rows[0] ?? null, error: null }
        },
        insert(row: Row) {
          if (state.db[table].some(r => row.id === r.id)) {
            state.collisions++
            return { error: { code: '23505' } }
          }
          state.db[table].unshift({ plan_id: null, updated_at: 'v1', ...row })
          return { error: null }
        },
        update(value: Row) {
          if (state.competingEdit) rows[0].updated_at = 'v2'
          patch = value
          return query
        },
      }
      return query
    },
  }),
}))

const scope = {
  spaceId: 'space', slug: 'studio', contactId: 'person', conversationId: '00000000-0000-4000-8000-000000000037',
  viewerProfileId: 'me', ref: '37',
}
const input = { dealId: null, days: 2, previousId: null }
const linked = { space_id: 'space', contact_id: 'person' }
const source = conversationPath(scope.slug, scope.conversationId)
const save = (owner = 'me') => saveConversationFollowUp({ ...scope, assigneeId: owner }, input)
const finish = (viewerProfileId = 'me', updatedAt = 'v1') => finishConversationFollowUp(
  { ...scope, viewerProfileId }, { taskId: String(state.db.crm_tasks[0].id), updatedAt },
)

beforeEach(() => {
  state.collisions = 0
  state.competingEdit = false
  state.reads = []
  state.db = {
    contacts: [{ id: 'person', space_id: 'space', consent_state: 'unsubscribed' }],
    crm_tasks: [],
    campaigns: [], outreach_sends: [],
  }
})

it('uses one primary key across concurrent retries without overwriting the first assignment', async () => {
  const replies = await Promise.all([save('pat'), save('pat'), save('sam')])
  expect(state.collisions).toBe(2)
  expect(replies).toEqual([{ data: { existing: false } }, { data: { existing: true } }, { error: expect.stringMatching(/teammate/) }])
  expect(state.db.crm_tasks).toHaveLength(1)
  expect(state.db.crm_tasks[0]).toMatchObject({ created_by: 'me', assignee_profile_id: 'pat', notes: source })
})

it('keeps a snoozed follow-up assigned and rejects stale or unauthorized completion', async () => {
  await save('pat')
  const row = state.db.crm_tasks[0]
  row.status = 'snoozed'
  expect(await save('pat')).toEqual({ data: { existing: true } })
  expect(await finish('pat')).toHaveProperty('error')
  row.status = 'doing'
  expect(await finish()).toHaveProperty('error')
  expect(await finish('pat', 'v0')).toHaveProperty('error')
  state.competingEdit = true
  expect(await finish('pat')).toHaveProperty('error')
  expect(row.status).toBe('doing')
})

it('accepts completion once and requires the last completed ID for an explicit new follow-up', async () => {
  await save()
  const row = state.db.crm_tasks[0]
  expect(await finish()).toHaveProperty('data')
  expect(await finish()).toHaveProperty('data')
  expect(row.status).toBe('done')
  expect(await save()).toHaveProperty('error')
  expect(await saveConversationFollowUp(scope, { ...input, previousId: String(row.id) })).toHaveProperty('data')
  expect(state.db.crm_tasks[0].id).not.toEqual(row.id)
  expect(state.db.crm_tasks).toHaveLength(2)
})

it.each(['space_id', 'contact_id', 'notes', 'plan_id'])('refuses to close a task after a %s change', async field => {
  await save()
  const row = state.db.crm_tasks[0]
  row[field] = 'elsewhere'
  expect(await conversationFollowUps(scope)).toEqual([])
  expect(await finish()).toHaveProperty('error')
  expect(row.status).toBe('open')
})

it('keeps only the canonical conversation when a description changes', () => {
  const newNotes = withFollowUpSource(source, source.replace('studio', 'foreign') + '\nTalk tomorrow')
  expect(todoDetails(newNotes)).toEqual({
    lines: [[{ text: 'Talk tomorrow' }]], links: [{ label: 'Open conversation', href: source }],
  })
  expect(followUpSource('//' + source)).toBeNull()
  expect(followUpSource(source + '&url=external')).toBeNull()
  expect(followUpSource('copied\n' + source)).toBeNull()
})

it('keeps email data behind a separate permission and labels missing consent explicitly', async () => {
  expect(await threadContext('space', 'person', null, false)).toEqual({ consent: 'Opted out of marketing.' })
  expect(state.reads).toEqual(['contacts'])
  state.db.contacts[0].consent_state = null
  expect(await threadContext('space', 'person', null, false)).toEqual({ consent: 'No marketing opt-in on file.' })
  expect(await threadContext('elsewhere', 'person', null, true)).toBeNull()
})

it('distinguishes an explicit campaign reference from other confirmed sends and isolates the Space', async () => {
  const recent = { ...linked, campaign_id: 'recent', created_at: '2026-12-10', status: 'sent' }
  state.db.outreach_sends = [
    recent, { ...recent, campaign_id: 'linked', created_at: '2026-12-08', status: 'delivered' },
    { ...recent, campaign_id: 'draft', status: 'queued' },
    { ...recent, campaign_id: 'other', contact_id: 'someone' },
    { ...recent, campaign_id: 'wrong-space', space_id: 'other' },
    { ...recent, campaign_id: 'foreign' },
  ]
  state.db.campaigns = state.db.outreach_sends.map(({ campaign_id: id }) =>
    ({ id, subject: id, space_id: id === 'foreign' ? 'other' : 'space' }))
  const context = await threadContext('space', 'person', 'linked', true)
  expect(context?.campaigns).toEqual([
    { id: 'linked', subject: 'linked', at: '2026-12-08', related: true },
    { id: 'recent', subject: 'recent', at: '2026-12-10', related: false },
  ])
  state.db.outreach_sends[1].status = 'failed'
  expect((await threadContext('space', 'person', 'linked', true))?.campaigns)
    .toEqual([{ id: 'recent', subject: 'recent', at: '2026-12-10', related: false }])
})
