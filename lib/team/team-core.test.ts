import { describe, expect, it } from 'vitest'
import { buildTeamBoard, matchScore, plainLine, readTeamContext, teamAstro, teamChemistry, teamPairDetail, teamPairHref } from './team-core'
import { computeBirthSky } from '@/lib/astrology/chart'
import type { NatalChart } from '@/lib/astrology/chart-data'

const person = (id: string, name: string) => ({ id, name, handle: id, avatarUrl: null, lastSeenAt: null })

function chart(sun: number, moon: number, mercury: number, venus = 0, mars = 0): NatalChart {
  const p = (lon: number) => ({ lon, sign: 'aries' as const })
  return { v: 1, precision: 'date-only', bodies: { sun: p(sun), moon: p(moon), mercury: p(mercury), venus: p(venus), mars: p(mars), jupiter: p(10), saturn: p(20) } }
}

describe('readTeamContext', () => {
  it('reads a group and a trimmed position, and falls back to collaborator', () => {
    expect(readTeamContext({ group: 'operations', position: '  COO ' })).toEqual({ group: 'operations', position: 'COO' })
    expect(readTeamContext({ group: 'crew', position: 'Host' })).toEqual({ group: 'crew', position: 'Host' })
  })
  it('reads the old keys as their renamed groups', () => {
    expect(readTeamContext({ group: 'staff' }).group).toBe('operations')
    expect(readTeamContext({ group: 'volunteer' }).group).toBe('crew')
    expect(readTeamContext({ group: 'boss' })).toEqual({ group: 'collaborator', position: '' })
    expect(readTeamContext(null)).toEqual({ group: 'collaborator', position: '' })
  })
})

describe('buildTeamBoard', () => {
  const board = buildTeamBoard({
    tags: [
      { profileId: 'b', context: { group: 'volunteer', position: 'Steward' } },
      { profileId: 'a', context: { group: 'staff', position: 'Janitor' } },
      { profileId: 'ghost', context: { group: 'staff' } },
    ],
    people: [person('a', 'Ana'), person('b', 'Bo')],
    tasks: [
      { id: 't1', title: 'Late one', dueAt: '2026-12-01', assigneeId: 'a', planId: 'p1', spaceSlug: 'hq' },
      { id: 't2', title: 'Undated', dueAt: null, assigneeId: 'a', planId: null, spaceSlug: null },
    ],
    plans: [
      { id: 'p1', title: 'Launch', status: 'active', dueOn: '2026-12-20', kind: 'general', spaceSlug: 'hq', ownerId: 'a', memberIds: ['b'] },
      { id: 'p2', title: 'Done thing', status: 'done', dueOn: null, kind: 'general', spaceSlug: 'hq', ownerId: 'a', memberIds: [] },
    ],
    spaces: [{ profileId: 'a', name: 'Frequency', slug: 'hq', role: 'admin' }],
    roles: [{ profileId: 'b', role: 'collab' }],
    today: '2026-12-13',
  })

  it('lists only tagged people with a profile, Operations first', () => {
    expect(board.cards.map((c) => c.id)).toEqual(['a', 'b'])
    expect(board.cards[0].position).toBe('Janitor')
  })

  it('counts to-dos and late ones, and links a project to-do to its drawer', () => {
    const a = board.cards[0]
    expect(a.todos).toMatchObject({ open: 2, overdue: 1 })
    expect(a.todos.next[0].href).toBe('/spaces/hq/settings/plans?plan=p1')
  })

  it('shows active projects owned or helped on, and who works with whom', () => {
    expect(board.cards[0].projects.list.map((p) => [p.id, p.owner])).toEqual([['p1', true]])
    expect(board.cards[1].projects.list.map((p) => [p.id, p.owner])).toEqual([['p1', false]])
    expect(board.cards[1].worksWith).toEqual([{ id: 'a', name: 'Ana' }])
    expect(board.cards[1].libraryRoles).toEqual(['collab'])
    expect(board.totals).toMatchObject({ people: 2, openTodos: 2, overdueTodos: 1, openProjects: 1 })
  })
})

describe('team chemistry', () => {
  it('never reads Venus or Mars (no romance pairs)', () => {
    const a = teamAstro(chart(0, 0, 0, 0, 0), null)
    const b1 = teamAstro(chart(120, 120, 120, 0, 0), null)
    const b2 = teamAstro(chart(120, 120, 120, 180, 90), null)
    expect(teamChemistry(a, b1)?.score).toBe(teamChemistry(a, b2)?.score)
  })

  it('is symmetric and falls back to Sun signs from a birth date', () => {
    const a = teamAstro(chart(0, 30, 60), null)
    const b = teamAstro(chart(120, 200, 300), null)
    expect(teamChemistry(a, b)?.score).toBe(teamChemistry(b, a)?.score)
    const s = teamChemistry(teamAstro(null, '1990-04-01'), teamAstro(null, '1990-08-01'))
    expect(s?.basis).toBe('sun')
    expect(teamChemistry(teamAstro(null, null), b)).toBeNull()
  })
})

describe('team chemistry on the full birth sky', () => {
  const at = (iso: string) => computeBirthSky({ instantMs: Date.parse(iso), lat: 40.7, lng: -74 })
  it('uses the one matcher (personalityMatch): symmetric, banded, with strengths', () => {
    const a = teamAstro(null, '1985-03-10', at('1985-03-10T09:00:00Z'))
    const b = teamAstro(null, '1991-11-22', at('1991-11-22T21:15:00Z'))
    const ab = teamChemistry(a, b)!
    const ba = teamChemistry(b, a)!
    expect(ab.basis).toBe('sky')
    expect(ab.score).toBeCloseTo(ba.score, 10)
    expect(ab.band).toBe(ba.band)
    expect(['natural fit', 'good balance', 'growth pair']).toContain(ab.band)
    expect(ab.reason.length).toBeGreaterThan(0)
  })
  it('falls back to the date-only path when one side has no sky', () => {
    const a = teamAstro(null, '1985-03-10', at('1985-03-10T09:00:00Z'))
    const c = teamChemistry(a, teamAstro(null, '1990-08-01'))
    expect(c?.basis).toBe('sun')
    expect(c?.band).toBeNull()
  })
})

describe('a teammate with no account yet', () => {
  it('is a pending card that opens their CRM contact', () => {
    const id = 'contact:11111111-2222-3333-4444-555555555555'
    const board = buildTeamBoard({
      tags: [{ profileId: id, context: { group: 'staff', position: '' } }, { profileId: 'a', context: { group: 'staff' } }],
      people: [person('a', 'Ana'), { id, name: 'Emma New', handle: null, avatarUrl: null, lastSeenAt: null }],
      tasks: [],
      plans: [],
      spaces: [],
      roles: [],
      today: '2026-12-13',
    })
    const card = board.cards.find((c) => c.id === id)
    expect(card?.pending).toBe(true)
    expect(card?.crmHref).toBe('/admin/crm/contacts/11111111-2222-3333-4444-555555555555')
    expect(board.cards.find((c) => c.id === 'a')?.pending).toBe(false)
  })
})

describe('Deals stay out of Team work', () => {
  it('counts a sales Deal and its to-dos apart, never as projects or to-dos', () => {
    const board = buildTeamBoard({
      tags: [{ profileId: 'a', context: { group: 'staff' } }],
      people: [person('a', 'Ana')],
      tasks: [
        { id: 't1', title: 'Real work', dueAt: null, assigneeId: 'a', planId: 'p1', spaceSlug: 'hq' },
        { id: 't2', title: 'Follow up', dueAt: '2026-12-01', assigneeId: 'a', planId: 'd1', spaceSlug: 'hq', onDeal: true },
      ],
      plans: [
        { id: 'p1', title: 'Launch', status: 'active', dueOn: null, kind: 'general', spaceSlug: 'hq', ownerId: 'a', memberIds: [] },
        { id: 'd1', title: 'Deal', status: 'active', dueOn: null, kind: 'client', spaceSlug: null, ownerId: 'a', memberIds: [] },
        { id: 'd2', title: 'Deal', status: 'active', dueOn: null, kind: 'client', spaceSlug: null, ownerId: 'a', memberIds: [] },
      ],
      spaces: [],
      roles: [],
      today: '2026-12-13',
    })
    const card = board.cards[0]
    expect(card.projects.open).toBe(1)
    expect(card.todos.open).toBe(1)
    expect(card.todos.overdue).toBe(0)
    expect(card.deals).toEqual({ open: 2, todos: 1 })
    expect(board.totals.openProjects).toBe(1)
  })
})

describe('match lines read plainly', () => {
  it('capitalizes and drops bare channel-number lists', () => {
    expect(plainLine("you complete each other's channels (3-60, 20-57, 34-57), so together you switch on")).toBe(
      "You complete each other's channels, so together you switch on",
    )
    expect(matchScore(0.587)).toBe(59)
    expect(matchScore(1.4)).toBe(100)
  })
})

describe('the full Work match for one pair', () => {
  const at = (iso: string) => computeBirthSky({ instantMs: Date.parse(iso), lat: 40.7, lng: -74 })
  const a = teamAstro(null, '1985-03-10', at('1985-03-10T09:00:00Z'))
  const b = teamAstro(null, '1991-11-22', at('1991-11-22T21:15:00Z'))
  it('keeps every note the card trims, by system, with the same score and band as the card', () => {
    const d = teamPairDetail(a, b)!
    const card = teamChemistry(a, b)!
    expect(d.score).toBeCloseTo(card.score, 10)
    expect(d.band).toBe(card.band)
    expect(d.systems.map((s) => s.key)).toContain('western')
    const all = d.systems.flatMap((s) => [...s.strengths, ...s.watch])
    for (const t of [...card.strengths, ...card.watch]) expect(all).toContain(t)
    expect(all.join(' ')).not.toMatch(/venus|mars/i)
  })
  it('needs both skies', () => {
    expect(teamPairDetail(a, teamAstro(null, '1990-08-01'))).toBeNull()
  })
  it('links a pair, pending contacts included', () => {
    expect(teamPairHref('a', 'contact:1')).toBe('/admin/team/match/a/contact%3A1')
  })
})
