import { describe, expect, it } from 'vitest'
import type { SpacePlan } from '@/lib/calendar/plans'
import type { CrmTask } from '@/lib/crm/tasks-core'
import { buildNeedsYou, dueLabel, dueSection, isProjectOverdue, needsYouSummary, projectRows, spaceDecisions, tagRows, type NeedsYouSpaceInput } from './needs-you-core'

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
  it('sorts a day into its bucket: overdue, today, soon or unscheduled', () => {
    expect(dueSection('2026-11-28', TODAY)).toBe('overdue')
    expect(dueSection(TODAY, TODAY)).toBe('today')
    expect(dueSection('2026-11-30', TODAY)).toBe('soon')
    expect(dueSection('2026-12-24', TODAY)).toBe('soon')
    expect(dueSection(null, TODAY)).toBe('unscheduled')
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
    expect(byId['pencil-soon']).toMatchObject({ decision: 'pencil-ending', sub: 'Pencil ends Dec 2', href: '/spaces/royal-temple/settings/plans?plan=soon' })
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
    task({ id: 'today', dueAt: due(TODAY) }),
    task({ id: 'handed', assigneeProfileId: 'them', createdBy: 'me', dueAt: due('2026-12-02') }),
    task({ id: 'free', assigneeProfileId: null, planId: 'p1', dueAt: due('2026-12-03') }),
    task({ id: 'free-deal', assigneeProfileId: null, dealId: 'd1' }),
    task({ id: 'done', status: 'done', dueAt: due('2026-11-27') }),
  ]
  const data = {
    spaces: [input({ plans: [plan({ id: 'p1', title: 'Solstice gathering' })], tasks, dealTitles: { d1: 'Acme retreat' } })],
    people: { me: { id: 'me', name: 'Maya', avatarUrl: null }, them: { id: 'them', name: 'Leo', avatarUrl: null } },
  }

  it('groups Mine into Do now, Decide and Later: late then today, what I handed out closing Later, nobody’s to-dos only counted', () => {
    const model = buildNeedsYou(data, 'me', 'mine')
    const ids = Object.fromEntries(model.sections.map((s) => [s.key, s.rows.map((r) => r.id)]))
    expect(model.sections.map((s) => s.title)).toEqual(['Do now', 'Decide', 'Later'])
    expect(ids).toEqual({ now: ['late', 'today'], decide: [], later: ['soon', 'later', 'nodate', 'handed'] })
    expect(model.counts).toEqual({ overdue: 1, today: 1, tagged: 0, waiting: 1, unscheduled: 1, decide: 0, soon: 2, total: 6 })
    expect(model.unclaimed).toBe(2)
    expect(model.summary).toBe('1 overdue · 1 due today')
  })

  it('shows everyone’s to-dos under Everyone, with whose they are, nobody’s by their day, and nothing waits on others', () => {
    const model = buildNeedsYou(data, 'me', 'everyone')
    const soon = model.sections.find((s) => s.key === 'later')!.rows
    expect(soon.map((r) => r.id)).toEqual(['theirs', 'soon', 'handed', 'free', 'later', 'free-deal', 'nodate'])
    expect(model.sections.find((s) => s.key === 'decide')!.rows).toEqual([])
    expect(soon[0]).toMatchObject({ kind: 'todo', mine: false, assignee: { name: 'Leo' } })
    expect(model.counts.waiting).toBe(0)
  })

  it('lists only CRM follow-ups (no Plan), anyone’s, and no decisions under Follow-ups (LIVE-3442)', () => {
    const model = buildNeedsYou(data, 'me', 'followups')
    const all = model.sections.flatMap((s) => s.rows)
    expect(all.length).toBeGreaterThan(0)
    expect(all.every((r) => r.kind === 'todo' && r.parent?.kind !== 'plan')).toBe(true)
    expect(all.map((r) => r.id)).toEqual(expect.arrayContaining(['soon', 'free-deal']))
    expect(model.sections.find((s) => s.key === 'decide')!.rows).toEqual([])
  })

  it('links a Plan to-do to its Plan drawer and a deal to-do to its deal, and only a Plan to-do can be claimed', () => {
    const model = buildNeedsYou(data, 'me', 'everyone')
    const all = model.sections.flatMap((s) => s.rows)
    expect(all.find((r) => r.id === 'late')).toMatchObject({ overdue: true, parent: { kind: 'plan', title: 'Solstice gathering', href: '/spaces/royal-temple/settings/plans?plan=p1' } })
    expect(all.find((r) => r.id === 'soon')).toMatchObject({ parent: { kind: 'deal', title: 'Acme retreat', href: '/spaces/royal-temple/crm/deals/d1' } })
    expect(all.find((r) => r.id === 'free')).toMatchObject({ claimable: true })
    expect(all.find((r) => r.id === 'free-deal')).toMatchObject({ claimable: false })
  })

  it('drops to-dos on an archived project, and keeps one shared in from another Space', () => {
    const model = buildNeedsYou(
      { spaces: [input({ plans: [plan({ id: 'live', title: 'Awesome Possum' })], tasks: [task({ id: 'kept', planId: 'live' }), task({ id: 'gone', planId: 'archived' }), task({ id: 'shared', planId: 'theirs', sharedFrom: 'Other Space' })] })] },
      'me',
    )
    expect(model.sections.flatMap((s) => s.rows.map((r) => r.id)).sort()).toEqual(['kept', 'shared'])
  })

  it('keeps a to-do read from two Spaces once, and is clear when nothing waits', () => {
    const twice = buildNeedsYou({ spaces: [input({ tasks: [task({ id: 'x' })] }), input({ space: { ...space, id: 's2' }, tasks: [task({ id: 'x' })] })] }, 'me')
    expect(twice.counts.total).toBe(1)
    const clear = buildNeedsYou({ spaces: [input()] }, 'me')
    expect(clear.counts.total).toBe(0)
    expect(clear.summary).toBe('')
  })
})

describe('projects on Today', () => {
  // Stored statuses from before 20270346960000 (on_track, at_risk, blocked) still reach this reader until
  // the migration is applied, so the fixtures keep them as raw strings (LIVE-2652).
  const owned = (over: { id: string } & Record<string, unknown>) => plan({ ownerProfileId: 'me', ...over } as unknown as Partial<SpacePlan> & { id: string })

  it('flags an owner’s Active project past its due day as Overdue, never a Done or Deferred one', () => {
    expect(isProjectOverdue({ dueOn: '2026-11-28', status: 'active' }, TODAY)).toBe(true)
    expect(isProjectOverdue({ dueOn: '2026-11-28', status: 'done' }, TODAY)).toBe(false)
    expect(isProjectOverdue({ dueOn: '2026-11-28', status: 'deferred' }, TODAY)).toBe(false)
    expect(isProjectOverdue({ dueOn: TODAY, status: 'active' }, TODAY)).toBe(false)
    expect(isProjectOverdue({ dueOn: null }, TODAY)).toBe(false)
  })

  it('puts Overdue projects under Do now, Mine keeping my own (LIVE-2652: no Blocked or At risk)', () => {
    const plans = [
      owned({ id: 'late', dueOn: '2026-11-20', status: 'active' }),
      owned({ id: 'parked', dueOn: '2026-11-20', status: 'deferred' }),
      owned({ id: 'fine', status: 'active', dueOn: '2026-12-20' }),
      plan({ id: 'leos', ownerProfileId: 'them', dueOn: '2026-11-20', status: 'active' } as Partial<SpacePlan> & { id: string }),
    ]
    expect(projectRows(input({ plans }), 'me', 'mine').map((r) => r.id)).toEqual(['project-overdue-late'])
    expect(projectRows(input({ plans }), 'me', 'everyone').map((r) => r.id)).toContain('project-overdue-leos')
    const model = buildNeedsYou({ spaces: [input({ plans })] }, 'me')
    expect(model.sections.find((s) => s.key === 'now')!.rows[0]).toMatchObject({ title: 'late', sub: 'Project was due Nov 20', href: '/spaces/royal-temple/settings/plans?plan=late' })
  })
})

describe('Tagged me', () => {
  it('lists unread tags on this Space’s projects, newest first, with who tagged you', () => {
    const rows = tagRows(
      input({
        plans: [plan({ id: 'p1', title: 'Solstice gathering' })],
        tags: [
          { id: 'n1', planId: 'p1', actorId: 'them', body: 'can you  call the venue?', createdAt: '2026-11-27T10:00:00Z' },
          { id: 'n2', planId: 'p1', actorId: null, body: null, createdAt: '2026-11-29T10:00:00Z' },
          { id: 'n3', planId: 'elsewhere', actorId: 'them', body: 'x', createdAt: '2026-11-29T10:00:00Z' },
        ],
      }),
      { them: { id: 'them', name: 'Leo', avatarUrl: null } },
    )
    expect(rows.map((r) => r.id)).toEqual(['n2', 'n1'])
    expect(rows[0]).toMatchObject({ kind: 'tag', title: 'Solstice gathering', sub: 'Someone tagged you', whenLabel: 'Today', href: '/spaces/royal-temple/settings/plans?plan=p1' })
    expect(rows[1]).toMatchObject({ sub: 'Leo tagged you: can you call the venue?', whenLabel: 'Nov 27' })
  })
})

describe('needsYouSummary', () => {
  const zero = { overdue: 0, today: 0, tagged: 0, waiting: 0, unscheduled: 0, decide: 0, soon: 0 }
  it('reads like the owner wrote it', () => {
    expect(needsYouSummary({ ...zero, overdue: 3, today: 1, tagged: 1, decide: 4, waiting: 2 })).toBe('3 overdue · 1 due today · 1 tag · 4 to decide')
    expect(needsYouSummary({ ...zero, unscheduled: 1, soon: 2 })).toBe('1 not scheduled yet · 2 coming up')
  })
})
