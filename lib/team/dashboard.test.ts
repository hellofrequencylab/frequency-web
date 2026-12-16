import { describe, it, expect } from 'vitest'
import type { BirthSky } from '@/lib/astrology/sky-data'
import type { TeamAstro, TeamBoard, TeamCard } from './team-core'
import { connectionMap, readShown, supportThisWeek, teamBalance, teamView, teamWiring, toggleShown } from './dashboard'

const SKY = {"v": 2, "precision": "timed", "instantMs": 639791100000, "personality": {"sun": 20.837, "moon": 210.228, "mercury": 39.963, "venus": 334.779, "mars": 322.572, "jupiter": 93.939, "saturn": 294.871, "uranus": 279.584, "neptune": 284.566, "pluto": 227.103, "northNode": 314.089}, "design": {"sun": 292.837, "moon": 139.209, "mercury": 283.298, "venus": 301.954, "mars": 258.344, "jupiter": 93.628, "saturn": 287.055, "uranus": 276.484, "neptune": 282.483, "pluto": 227.383, "northNode": 316.535}, "angles": {"asc": 166.789, "mc": 73.876}} as BirthSky
const card = (id: string, name: string, over: Partial<TeamCard> = {}): TeamCard => ({
  id, pending: false, name, handle: null, avatarUrl: null, lastSeenAt: null, group: 'operations', position: '', crmHref: '',
  todos: { open: 0, overdue: 0, next: [] }, projects: { open: 0, overdue: 0, list: [] }, deals: { open: 0, todos: 0 },
  spaces: [], libraryRoles: [], worksWith: [], astro: null, chemistry: [], humanDesign: null, ...over,
})
const pair = (a: string, b: string, score: number, band: TeamBoard['pairs'][number]['band']) => ({ a, b, aName: a, bName: b, score, reason: '', band, strengths: [], watch: [] })

describe('connectionMap', () => {
  const cards = [card('a', 'Ann Lee'), card('b', 'Bo Ray'), card('c', 'Cy Fox')]
  const m = connectionMap(cards, [pair('a', 'b', 0.8, 'natural fit'), pair('b', 'c', 0.4, 'growth pair'), pair('a', 'zz', 0.9, null)])
  it('puts the first person at the top and everyone on the ring', () => {
    expect(m.nodes[0].x).toBe(m.size / 2)
    expect(m.nodes[0].y).toBeLessThan(m.size / 2)
    expect(m.nodes).toHaveLength(3)
  })
  it('draws only pairs on the board, stronger thicker and on top', () => {
    expect(m.edges.map((e) => e.a + e.b)).toEqual(['bc', 'ab'])
    expect(m.edges[1].width).toBeGreaterThan(m.edges[0].width)
  })
})

describe('teamWiring and supportThisWeek', () => {
  const astro = new Map<string, TeamAstro>([['a', { chart: null, sun: null, sky: SKY, birthDate: '1990-04-10' }]])
  it('counts Human Design types and the element mix from charted teammates only', () => {
    const w = teamWiring([card('a', 'Ann Lee'), card('b', 'Bo Ray')], astro)
    expect(w.charted).toBe(1)
    expect(w.types).toEqual([{ type: 'Projector', role: 'guides who see the whole', names: ['Ann'] }])
    expect(w.elements.reduce((n, e) => n + e.count, 0)).toBe(4)
    expect(w.lines.some((l) => /No Generators/.test(l))).toBe(true)
  })
  it('flags birthdays, overdue work, heavy loads, missing charts and accounts, birthdays first', () => {
    const items = supportThisWeek(
      [card('a', 'Ann Lee', { todos: { open: 20, overdue: 2, next: [] } }), card('b', 'Bo Ray'), card('contact:1', 'Cy Fox', { pending: true })],
      astro,
      '2026-04-03',
    )
    expect(items.map((i) => i.kind)).toEqual(['birthday', 'overdue', 'load', 'chart', 'account'])
    expect(items[0].text).toBe("Ann's birthday is in 7 days.")
    expect(items[2].text).toMatch(/trim the list/)
  })
})

describe('operations-first view', () => {
  const board = {
    cards: [
      card('d', 'Daniel Tyack', { todos: { open: 6, overdue: 1, next: [] }, projects: { open: 2, overdue: 0, list: [], ids: ['p1', 'p2'] } }),
      card('e', 'Emily Rajcic', { todos: { open: 2, overdue: 0, next: [] }, projects: { open: 2, overdue: 0, list: [], ids: ['p1', 'p3'] } }),
      card('t', 'Toni', { group: 'crew', todos: { open: 1, overdue: 0, next: [] } }),
    ],
    pairs: [pair('d', 'e', 0.7, 'natural fit'), pair('d', 't', 0.5, 'good balance')],
    totals: { people: 3, openTodos: 9, overdueTodos: 1, openProjects: 3, byGroup: { operations: 2, crew: 1, collaborator: 0 } },
  } as unknown as TeamBoard

  it('starts on Operations and reads old links', () => {
    expect(readShown(undefined)).toEqual(['operations'])
    expect(readShown('collaborator,crew')).toEqual(['crew', 'collaborator'])
    expect(readShown(undefined, 'volunteer')).toEqual(['crew'])
    expect(readShown('nope')).toEqual(['operations'])
  })

  it('adds and takes out a group, never leaving none', () => {
    expect(toggleShown(['operations'], 'crew')).toBe('operations,crew')
    expect(toggleShown(['operations', 'crew'], 'operations')).toBe('crew')
    expect(toggleShown(['operations'], 'operations')).toBe('operations')
  })

  it('narrows cards, pairs and totals to the shown groups, counting shared projects once', () => {
    const v = teamView(board, ['operations'])
    expect(v.cards.map((c) => c.id)).toEqual(['d', 'e'])
    expect(v.pairs).toHaveLength(1)
    expect(v.totals).toMatchObject({ people: 2, openTodos: 8, overdueTodos: 1, openProjects: 3 })
  })

  it('puts two people side by side as equals', () => {
    const m = connectionMap(board.cards.slice(0, 2), board.pairs)
    expect(m.side).toBe(true)
    expect(m.nodes[0].y).toBe(m.nodes[1].y)
    expect(m.nodes[0].x + m.nodes[1].x).toBe(m.size)
  })

  it('shows each person\'s share of the load', () => {
    expect(teamBalance(board.cards.slice(0, 2)).map((b) => [b.name, b.share])).toEqual([['Daniel', 0.7], ['Emily', 0.3]])
  })
})
