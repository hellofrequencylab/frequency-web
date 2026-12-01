import { describe, expect, it } from 'vitest'
import type { SpacePlan } from '@/lib/calendar/plans'
import type { CrmTask } from '@/lib/crm/tasks-core'
import { buildNeedsYou } from './needs-you-core'
import { buildTodayDigest, digestLead } from './today-digest-core'

const space = { id: 's1', slug: 'royal-temple', name: 'Royal Temple' }
const TODAY = '2026-12-01'
const BASE = 'https://frequencylocal.com'

function task(over: Partial<CrmTask> & { id: string }): CrmTask {
  return {
    spaceId: 's1', contactId: null, assigneeProfileId: 'me', title: over.id, notes: null, dueAt: null, status: 'open',
    createdBy: null, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', planId: 'p1', dealId: null, dueOffsetDays: null,
    ...over,
  } as CrmTask
}

const plan = {
  id: 'p1', spaceId: 's1', title: 'Solstice gathering', stage: 'plan', notes: null, links: [], files: [], targetKind: 'event', playbookId: null,
  ownerProfileId: 'me', createdBy: null, archivedAt: null, holdUntil: null, createdAt: '', updatedAt: '',
} as SpacePlan

function model(tasks: CrmTask[], tags: Parameters<typeof buildNeedsYou>[0]['spaces'][number]['tags'] = []) {
  return buildNeedsYou(
    { spaces: [{ space, today: TODAY, plans: [plan], tasks, tags }], people: { them: { id: 'them', name: 'Leo', avatarUrl: null } } },
    'me',
    'mine',
  )
}

describe('the morning digest', () => {
  it('says nothing when nothing needs you today and no note came in', () => {
    const quiet = model([task({ id: 'later', dueAt: '2026-12-20T12:00:00Z' })])
    expect(buildTodayDigest(quiet, { quietNotes: 0, baseUrl: BASE, todayUrl: `${BASE}/today` })).toBeNull()
  })

  it('leads with what needs you, in plain words, and links each row to its project', () => {
    const m = model(
      [task({ id: 'Call the venue', dueAt: '2026-11-29T12:00:00Z' }), task({ id: 'Print flyers', dueAt: `${TODAY}T12:00:00Z` }), task({ id: 'Book sound', assigneeProfileId: 'them', createdBy: 'me' })],
      [{ id: 'n1', planId: 'p1', actorId: 'them', body: 'can you check the date?', createdAt: `${TODAY}T08:00:00Z` }],
    )
    const d = buildTodayDigest(m, { quietNotes: 2, baseUrl: BASE, todayUrl: `${BASE}/spaces/royal-temple/settings/today` })!
    expect(d.subject).toBe('Today: 1 overdue, 1 due today, 1 tag')
    expect(d.lead).toBe('Morning. You have 1 overdue, 1 due today, 1 tag, 1 waiting on others and 2 new project notes.')
    expect(d.count).toBe(4)
    expect(d.html).toContain(`${BASE}/spaces/royal-temple/settings/plans?plan=p1`)
    expect(d.text).toContain('- Call the venue (Solstice gathering · was due Nov 29)')
    expect(d.text).toContain('Leo tagged you: can you check the date?')
    expect(d.text).toContain('2 notes came in on your projects since yesterday.')
    // CONTENT-VOICE: no dashes in the copy.
    expect(`${d.subject} ${d.lead}`).not.toMatch(/[—–]/)
  })

  it('reads one item without a list', () => {
    const zero = { overdue: 0, today: 0, tagged: 0, waiting: 0, unscheduled: 0, decide: 0, soon: 0, total: 0 }
    expect(digestLead({ ...zero, today: 1 }, 0)).toBe('Morning. You have 1 due today.')
    expect(digestLead(zero, 0)).toBe('')
  })
})
