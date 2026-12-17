import { describe, it, expect } from 'vitest'
import type { BirthSky } from '@/lib/astrology/sky-data'
import type { TeamAstro, TeamBoard, TeamCard } from './team-core'
import { checkInNeeds, checkInPrompt, frictionWatch, readCheckIn, roleFit, suggestBuddy } from './team-rhythm'

const SKY = {"v": 2, "precision": "timed", "instantMs": 639791100000, "personality": {"sun": 20.837, "moon": 210.228, "mercury": 39.963, "venus": 334.779, "mars": 322.572, "jupiter": 93.939, "saturn": 294.871, "uranus": 279.584, "neptune": 284.566, "pluto": 227.103, "northNode": 314.089}, "design": {"sun": 292.837, "moon": 139.209, "mercury": 283.298, "venus": 301.954, "mars": 258.344, "jupiter": 93.628, "saturn": 287.055, "uranus": 276.484, "neptune": 282.483, "pluto": 227.103, "northNode": 316.535}, "angles": {"asc": 166.789, "mc": 73.876}} as BirthSky
const shift = (sky: BirthSky, by: number): BirthSky => {
  const move = (o: Record<string, number> | undefined) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, (v + by) % 360]))
  return { ...sky, personality: move(sky.personality), design: move(sky.design), angles: move(sky.angles) } as BirthSky
}
const card = (id: string, name: string, over: Partial<TeamCard> = {}): TeamCard => ({
  id, pending: false, name, handle: null, avatarUrl: null, lastSeenAt: null, group: 'operations', position: '', crmHref: '',
  todos: { open: 0, overdue: 0, next: [] }, projects: { open: 0, overdue: 0, list: [] }, deals: { open: 0, todos: 0 },
  spaces: [], libraryRoles: [], worksWith: [], astro: null, chemistry: [], humanDesign: null, ...over,
})
const at = (sky: BirthSky, birthDate: string): TeamAstro => ({ chart: null, sun: null, sky, birthDate })

describe('checkInPrompt', () => {
  it('tunes the questions to the Human Design authority of a timed chart', () => {
    const p = checkInPrompt(SKY)
    expect(p.from).toMatch(/authority$/)
    expect(p.heavy.length).toBeGreaterThan(0)
  })
  it('falls back to plain questions without a birth time', () => {
    expect(checkInPrompt({ ...SKY, precision: 'date-only' } as BirthSky).from).toBeNull()
    expect(checkInPrompt(null).heavy).toBe('What felt heavy this week?')
  })
})

describe('readCheckIn and checkInNeeds', () => {
  it('keeps energy 1 to 5 and trims the texts', () => {
    expect(readCheckIn({ energy: '0' })).toBeNull()
    expect(readCheckIn({ energy: '3', heavy: '  a\n b ', need: 'x'.repeat(900) })).toEqual({ energy: 3, heavy: 'a b', need: 'x'.repeat(500) })
  })
  it('flags low energy first, then asks for help, and skips everyone else', () => {
    const cards = [card('a', 'Ann Lee'), card('b', 'Bo Ray'), card('c', 'Cy Fox')]
    const needs = checkInNeeds(cards, [
      { profileId: 'b', weekStart: 'w', energy: 4, heavy: '', need: 'A hand with the venue' },
      { profileId: 'a', weekStart: 'w', energy: 1, heavy: '', need: '' },
      { profileId: 'c', weekStart: 'w', energy: 5, heavy: '', need: '' },
    ])
    expect(needs.map((n) => n.id)).toEqual(['a', 'b'])
    expect(needs[0].text).toBe('Ann checked in running on empty this week.')
    expect(needs[1].text).toBe('Bo asked: "A hand with the venue"')
  })
})

describe('suggestBuddy', () => {
  const astro = new Map([['new', at(SKY, '1990-04-10')], ['a', at(shift(SKY, 120), '1990-08-08')], ['b', at(shift(SKY, 60), '1990-06-09')], ['full', at(shift(SKY, 120), '1990-08-08')]])
  it('picks a charted teammate with an account and room, never a full plate or the person', () => {
    const cards = [card('new', 'New Person'), card('a', 'Ann Lee'), card('b', 'Bo Ray'), card('full', 'Full Plate', { todos: { open: 30, overdue: 0, next: [] } }), card('contact:x', 'No Account', { pending: true })]
    const b = suggestBuddy('new', cards, astro)!
    expect(['a', 'b']).toContain(b.id)
  })
  it('is null when the new person has no chart', () => {
    expect(suggestBuddy('nobody', [card('a', 'Ann Lee')], astro)).toBeNull()
  })
})

describe('frictionWatch', () => {
  const late = { id: 'p1', title: 'Gala', dueDay: null, overdue: true, owner: true, href: null }
  const pair = (score: number): TeamBoard['pairs'][number] => ({ a: 'a', b: 'b', aName: 'Ann', bName: 'Bo', score, reason: '', band: 'growth pair', strengths: [], watch: ['Ann rushes where Bo waits.'] })
  const cards = [card('a', 'Ann Lee', { projects: { open: 1, overdue: 1, list: [late], ids: ['p1'] } }), card('b', 'Bo Ray', { projects: { open: 1, overdue: 0, list: [], ids: ['p1'] } })]
  it('names a growth pair sharing a late project', () => {
    const f = frictionWatch(cards, [pair(0.4)])
    expect(f).toHaveLength(1)
    expect(f[0].text).toBe('Ann and Bo share a project with late work, and their charts pull different ways. Ann rushes where Bo waits. A 15-minute sync helps.')
  })
  it('stays quiet for an easy pair or no shared late work', () => {
    expect(frictionWatch(cards, [pair(0.7)])).toEqual([])
    expect(frictionWatch([cards[0], card('b', 'Bo Ray')], [pair(0.4)])).toEqual([])
  })
})

describe('roleFit', () => {
  it('names two seats with what in the chart points there', () => {
    const r = roleFit(SKY)!
    expect(r).toHaveLength(2)
    expect(r[0].key).toBe('steward')
    expect(r[0].why).toContain('a Projector')
  })
  it('reads the Sun for a date-only chart and is null without one', () => {
    const r = roleFit({ ...SKY, precision: 'date-only', angles: undefined } as BirthSky)!
    expect(r[0].why[0]).toMatch(/^Sun in /)
    expect(roleFit(null)).toBeNull()
  })
})
