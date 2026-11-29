import { describe, expect, it } from 'vitest'
import type { SpacePlan } from '@/lib/calendar/plans'
import type { CrmTask } from '@/lib/crm/tasks-core'
import { buildNeedsYou, dueLabel, dueSection, needsYouSummary, spaceDecisions, type NeedsYouSpaceInput } from './needs-you-core'

const space = { id: 's1', slug: 'royal-temple', name: 'Royal Temple' }
const TODAY = '2026-11-29'

function plan(over: Partial<SpacePlan> & { id: string }): SpacePlan {
  return {
    spaceId: 's1',
    title: over.id,
    stage: 'plan',
    notes: null,
    links: [],
    files: [],
    targetKind: 'event',
    playbookId: null,
    ownerProfileId: null,
    createdBy: null,
    archivedAt: null,
    holdUntil: null,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    ...over,
  }
}

function task(over: Partial<CrmTask> & { id: string }): CrmTask {
  return {
    spaceId: 's1',
    contactId: null,
    assigneeProfileId: 'me',
    title: over.id,
    notes: null,
    dueAt: null,
    status: 'open',
    createdBy: null,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    planId: null,
    dealId: null,
    dueOffsetDays: null,
    ...over,
  } as CrmTask
}

const due = (day: string) => `${day}T12:00:00.000Z`

function input(over: Partial<NeedsYouSpaceInput> = {}): NeedsYouSpaceInput {
  return { space, today: TODAY, plans: [], tasks: [], ...over }
}

describe('dueSection and dueLabel', () => {
  it('sorts a day into Overdue, This week, Later or No date', () => {
    expect(dueSection('2026-11-28', TODAY)).toBe('overdue')
    expect(dueSection(TODAY, TODAY)).toBe('week')
    expect(dueSection('2026-12-05', TODAY)).toBe('week')
    expect(dueSection('2026-12-06', TODAY)).toBe('later')
    expect(dueSection(null, TODAY)).toBe('undated')
  })
  it('says Today, Tomorrow, Yesterday, a weekday this week, else the date', () => {
    expect(dueLabel(TODAY, TODAY)).toBe('Today')
    expect(dueLabel('2026-11-30', TODAY)).toBe('Tomorrow')
    expect(dueLabel('2026-11-28', TODAY)).toBe('Yesterday')
    expect(dueLabel('2026-12-02', TODAY)).toBe('Wed')
    expect(dueLabel('2026-12-20', TODAY)).toBe('Dec 20')
    expect(dueLabel('2026-11-20', TODAY)).toBe('Nov 20')
  })
})

describe('spaceDecisions', () => {
  it('lists a co-host offer, an ending and an ended Pencil, and a Production not yet public', () => {
    const rows = spaceDecisions(
      input({
        plans: [
          plan({ id: 'soon', stage: 'pencil', holdUntil: '2026-12-02' }),
          plan({ id: 'far', stage: 'pencil', holdUntil: '2026-12-20' }),
          plan({ id: 'gone', stage: 'pencil', holdUntil: '2026-11-25' }),
          plan({ id: 'live', stage: 'production' }),
          plan({ id: 'out', stage: 'production' }),
          plan({ id: 'past', stage: 'pencil' }),
        ],
        incoming: [{ id: 'sh1', planId: 'p9', status: 'pending', planTitle: 'Winter retreat', hostSpaceId: 's2', hostName: 'Oak House', createdAt: '' }],
        publishedPlanIds: ['out'],
        pencilDays: { past: ['2026-11-10', '2026-11-12'] },
      }),
    )
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(byId['invite-p9']).toMatchObject({ decision: 'invite', title: 'Winter retreat', sub: 'Oak House asked you to co-host', href: '/spaces/royal-temple/settings/calendar?desk=shared' })
    expect(byId['pencil-soon']).toMatchObject({ decision: 'pencil-ending', sub: 'Pencil ends Dec 2', href: '/spaces/royal-temple/settings/calendar?plan=soon' })
    expect(byId['pencil-far']).toBeUndefined()
    expect(byId['pencil-gone']).toMatchObject({ decision: 'pencil-ended', late: true, sub: 'Pencil ended Nov 25' })
    expect(byId['pencil-past']).toMatchObject({ decision: 'pencil-ended', late: true })
    expect(byId['publish-live']).toMatchObject({ decision: 'publish', action: 'Publish' })
    expect(byId['publish-out']).toBeUndefined()
    // NAMING: a Pencil ends; nothing on Today is a "hold".
    expect(rows.some((r) => /hold/i.test(`${r.title} ${r.sub}`))).toBe(false)
  })
})

describe('buildNeedsYou', () => {
  const tasks = [
    task({ id: 'late', dueAt: due('2026-11-27'), planId: 'p1' }),
    task({ id: 'soon', dueAt: due('2026-12-01'), dealId: 'd1' }),
    task({ id: 'later', dueAt: due('2026-12-24') }),
    task({ id: 'nodate' }),
    task({ id: 'theirs', assigneeProfileId: 'them', dueAt: due('2026-11-30') }),
    task({ id: 'free', assigneeProfileId: null, planId: 'p1', dueAt: due('2026-12-03') }),
    task({ id: 'free-deal', assigneeProfileId: null, dealId: 'd1' }),
    task({ id: 'done', status: 'done', dueAt: due('2026-11-27') }),
  ]
  const data = {
    spaces: [input({ plans: [plan({ id: 'p1', title: 'Solstice gathering' })], tasks, dealTitles: { d1: 'Acme retreat' } })],
    people: { me: { id: 'me', name: 'Maya', avatarUrl: null }, them: { id: 'them', name: 'Leo', avatarUrl: null } },
  }

  it('groups Mine in order and leaves out other people’s and done to-dos', () => {
    const model = buildNeedsYou(data, 'me', 'mine')
    const ids = Object.fromEntries(model.sections.map((s) => [s.key, s.rows.map((r) => r.id)]))
    expect(model.sections.map((s) => s.key)).toEqual(['decide', 'overdue', 'week', 'later', 'undated', 'nobody'])
    expect(ids).toEqual({ decide: [], overdue: ['late'], week: ['soon'], later: ['later'], undated: ['nodate'], nobody: ['free', 'free-deal'] })
    expect(model.summary).toBe('1 overdue · 1 due this week · 2 nobody has yet')
  })

  it('shows everyone’s to-dos under Everyone, with whose they are', () => {
    const model = buildNeedsYou(data, 'me', 'everyone')
    const week = model.sections.find((s) => s.key === 'week')!.rows
    expect(week.map((r) => r.id)).toEqual(['theirs', 'soon'])
    expect(week[0]).toMatchObject({ kind: 'todo', mine: false, assignee: { name: 'Leo' } })
  })

  it('links a Plan to-do to its Plan drawer and a deal to-do to its deal, and only a Plan to-do can be claimed', () => {
    const model = buildNeedsYou(data, 'me', 'mine')
    const all = model.sections.flatMap((s) => s.rows)
    expect(all.find((r) => r.id === 'late')).toMatchObject({ overdue: true, parent: { kind: 'plan', title: 'Solstice gathering', href: '/spaces/royal-temple/settings/calendar?plan=p1' } })
    expect(all.find((r) => r.id === 'soon')).toMatchObject({ parent: { kind: 'deal', title: 'Acme retreat', href: '/spaces/royal-temple/crm?view=pipeline' } })
    expect(all.find((r) => r.id === 'free')).toMatchObject({ claimable: true })
    expect(all.find((r) => r.id === 'free-deal')).toMatchObject({ claimable: false })
  })

  it('keeps a to-do read from two Spaces once, and is clear when nothing waits', () => {
    const twice = buildNeedsYou({ spaces: [input({ tasks: [task({ id: 'x' })] }), input({ space: { ...space, id: 's2' }, tasks: [task({ id: 'x' })] })] }, 'me')
    expect(twice.counts.total).toBe(1)
    const clear = buildNeedsYou({ spaces: [input()] }, 'me')
    expect(clear.counts.total).toBe(0)
    expect(clear.summary).toBe('')
  })
})

describe('needsYouSummary', () => {
  it('reads like the owner wrote it', () => {
    expect(needsYouSummary({ decide: 2, overdue: 3, week: 0, later: 0, undated: 0, nobody: 4 })).toBe('3 overdue · 2 waiting on you · 4 nobody has yet')
    expect(needsYouSummary({ decide: 0, overdue: 0, week: 0, later: 1, undated: 1, nobody: 0 })).toBe('2 to-dos later on')
  })
})
