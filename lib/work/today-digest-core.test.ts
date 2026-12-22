import { describe, expect, it } from 'vitest'
import type { SpacePlan } from '@/lib/calendar/plans'
import type { CrmTask } from '@/lib/crm/tasks-core'
import { buildNeedsYou } from './needs-you-core'
import { answeredRequestLine, buildTodayDigest, digestLead, pickDigestRecipients, requestAnswer } from './today-digest-core'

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
    expect(d.lead).toBe('Morning. You have 1 overdue, 1 due today, 1 tag and 2 new project notes.')
    expect(d.count).toBe(3)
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

describe('who a digest run sends to', () => {
  const person = (i: number, hasDigest: boolean, alreadySent = false) => ({ profileId: `p${i}`, hasDigest, alreadySent })

  it('does not spend the cap on quiet teammates, so someone past it still gets a digest', () => {
    // 300 quiet people ahead of the one with something due: the old head-of-the-list slice never reached them.
    const list = [...Array.from({ length: 300 }, (_, i) => person(i, false)), person(300, true)]
    expect(pickDigestRecipients(list, 300)).toEqual({ send: ['p300'], quiet: 300, deferred: 0 })
  })

  it('skips people who already have today\'s, and counts the ones that did not fit', () => {
    const list = [person(0, true, true), person(1, true), person(2, true), person(3, true)]
    expect(pickDigestRecipients(list, 2)).toEqual({ send: ['p1', 'p2'], quiet: 1, deferred: 1 })
  })
})

// LIVE-3994: the person who filed a Feature request hears the answer in the next morning digest.
describe('answered requests in the digest', () => {
  const SINCE = Date.parse('2026-12-21T12:00:00Z')
  const row = { id: 'r1', title: 'Dark mode', createdBy: 'me', ownerProfileId: 'them', acceptedAt: null, archivedAt: null, status: 'active' }

  it('reads accepted, not now and won\u2019t do from the row, only when it happened since the last digest', () => {
    expect(requestAnswer({ ...row, acceptedAt: '2026-12-22T09:00:00Z' }, SINCE)).toBe('accepted')
    expect(requestAnswer({ ...row, acceptedAt: '2026-12-22T09:00:00Z', status: 'deferred' }, SINCE)).toBe('deferred')
    expect(requestAnswer({ ...row, archivedAt: '2026-12-22T09:00:00Z' }, SINCE)).toBe('declined')
    expect(requestAnswer({ ...row, acceptedAt: '2026-12-20T09:00:00Z' }, SINCE)).toBeNull()
    expect(requestAnswer(row, SINCE)).toBeNull()
  })

  it('words each answer plainly', () => {
    const base = { planId: 'r1', title: 'Dark mode', href: '/x' }
    expect(answeredRequestLine({ ...base, answer: 'accepted', ownerName: 'Leo' })).toBe('Accepted. Leo owns it.')
    expect(answeredRequestLine({ ...base, answer: 'deferred', ownerName: null })).toBe('Not now. It is put away as Deferred.')
    expect(answeredRequestLine({ ...base, answer: 'declined', ownerName: null })).toBe("Won't do. It was archived.")
  })

  it('sends a digest for an answer alone, with a Your requests section', () => {
    const quiet = model([task({ id: 'later', dueAt: '2026-12-20T12:00:00Z' })])
    const d = buildTodayDigest(quiet, {
      quietNotes: 0,
      baseUrl: BASE,
      todayUrl: `${BASE}/today`,
      answeredRequests: [{ planId: 'r1', title: 'Dark mode', answer: 'accepted', ownerName: 'Leo', href: '/spaces/royal-temple/settings/plans?plan=r1' }],
    })
    expect(d).not.toBeNull()
    expect(d!.lead).toBe('Morning. You have 1 answer to your request.')
    expect(d!.subject).toBe('Today: an answer to your request')
    expect(d!.text).toContain('YOUR REQUESTS')
    expect(d!.text).toContain('- Dark mode (Accepted. Leo owns it.)')
    expect(d!.html).toContain(`${BASE}/spaces/royal-temple/settings/plans?plan=r1`)
  })
})
