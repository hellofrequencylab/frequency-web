import { describe, it, expect } from 'vitest'
import type { BirthSky } from '@/lib/astrology/sky-data'
import type { TeamAstro, TeamCard } from './team-core'
import { projectChemistry, chemistryOutOf } from './project-chemistry'

const SKY = {"v": 2, "precision": "timed", "instantMs": 639791100000, "personality": {"sun": 20.837, "moon": 210.228, "mercury": 39.963, "venus": 334.779, "mars": 322.572, "jupiter": 93.939, "saturn": 294.871, "uranus": 279.584, "neptune": 284.566, "pluto": 227.103, "northNode": 314.089}, "design": {"sun": 292.837, "moon": 139.209, "mercury": 283.298, "venus": 301.954, "mars": 258.344, "jupiter": 93.628, "saturn": 287.055, "uranus": 276.484, "neptune": 282.483, "pluto": 227.103, "northNode": 316.535}, "angles": {"asc": 166.789, "mc": 73.876}} as BirthSky
// A second sky, shifted, so pairs have something to compare.
const shift = (sky: BirthSky, by: number): BirthSky => {
  const move = (o: Record<string, number> | undefined) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, (v + by) % 360]))
  return { ...sky, instantMs: sky.instantMs + by * 86_400_000, personality: move(sky.personality), design: move(sky.design), angles: move(sky.angles) } as BirthSky
}
const card = (id: string, name: string, over: Partial<TeamCard> = {}): TeamCard => ({
  id, pending: false, name, handle: null, avatarUrl: null, lastSeenAt: null, group: 'operations', position: '', crmHref: '',
  todos: { open: 0, overdue: 0, next: [] }, projects: { open: 0, overdue: 0, list: [] }, deals: { open: 0, todos: 0 },
  spaces: [], libraryRoles: [], worksWith: [], astro: null, chemistry: [], humanDesign: null, ...over,
})
const astro = new Map<string, TeamAstro>([
  ['a', { chart: null, sun: null, sky: SKY, birthDate: '1990-04-10' }],
  ['b', { chart: null, sun: null, sky: shift(SKY, 120), birthDate: '1990-08-08' }],
  ['c', { chart: null, sun: null, sky: shift(SKY, 60), birthDate: '1990-06-09' }],
  ['d', { chart: null, sun: null, sky: shift(SKY, 200), birthDate: '1990-10-27' }],
])
const board = { cards: [card('a', 'Ann Lee'), card('b', 'Bo Ray'), card('c', 'Cy Fox', { todos: { open: 20, overdue: 0, next: [] } }), card('d', 'Di Moe'), card('e', 'Ed No Chart')] }

describe('projectChemistry', () => {
  it('is null when nobody on the project is on the Team', () => {
    expect(projectChemistry(board, astro, ['zz', null])).toBeNull()
  })

  it('lists the teammates on the project with a how-to-ask line from their chart', () => {
    const p = projectChemistry(board, astro, ['a', 'b', null, 'outsider'])!
    expect(p.people.map((x) => x.id)).toEqual(['a', 'b'])
    expect(p.people[0].ask).toMatch(/Invite them in/)
    expect(p.people[0].askFrom).toBe('Projector')
    expect(p.people[0].href).toBe('/admin/team/person/a')
    expect(Object.keys(p.asks).sort()).toEqual(['a', 'b', 'c', 'd'])
  })

  it('reads the project wiring only from two or more charted people', () => {
    expect(projectChemistry(board, astro, ['a'])!.wiring).toEqual([])
    const p = projectChemistry(board, astro, ['a', 'b'])!
    expect(p.wiring.length).toBeGreaterThan(0)
    expect(p.wiring[0]).toMatch(/^This project has/)
  })

  it('names the strongest pair on the project', () => {
    const p = projectChemistry(board, astro, ['a', 'b', 'd'])!
    expect(p.best).not.toBeNull()
    expect(chemistryOutOf(p.best!.score)).toMatch(/^\d+ of 100$/)
  })

  it('suggests at most two partners off the project, charted only, full plates last', () => {
    const p = projectChemistry(board, astro, ['a'])!
    expect(p.partners.length).toBe(2)
    expect(p.partners.map((x) => x.id)).not.toContain('a')
    expect(p.partners.map((x) => x.id)).not.toContain('e')
    expect(p.partners.map((x) => x.id)).not.toContain('c')
    expect(p.partners[0].line).toMatch(/^With Ann: /)
  })

  it('for a Space (S1) links to member profiles and never talks about load', () => {
    const p = projectChemistry(board, astro, ['a', 'b'], { personHref: (id) => `/people/${id}`, pairHref: (a) => `/people/${a}`, showLoad: false })!
    expect(p.people.every((x) => x.href.startsWith('/people/'))).toBe(true)
    expect(p.best?.href.startsWith('/people/')).toBe(true)
    expect(p.partners.every((x) => !/has room|carrying a lot/.test(x.line))).toBe(true)
  })
})
