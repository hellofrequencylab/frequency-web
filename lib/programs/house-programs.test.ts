import { describe, expect, it } from 'vitest'
import { retiredStarterForward, HOUSE_PROGRAMS, houseProgramByChannel, houseProgramByStarter, programForCircle, starterHref, chapterBadge } from './house-programs'

describe('house programs', () => {
  it('names the house Programs, each with every part set', () => {
    expect(HOUSE_PROGRAMS.map((p) => p.name)).toEqual(['Mindless', 'MoFlow', 'Meld', 'Wildheart', 'Hearts on Fire', 'Celestial Table'])
    for (const p of HOUSE_PROGRAMS) {
      expect(p.channelSlug && p.spaceSlug && p.homeCircleSlug && p.starterSlug).toBeTruthy()
    }
  })

  it('a home Circle is the home, by slug or by the Program Space', () => {
    expect(programForCircle({ slug: 'wildheart-primary-circle' })).toMatchObject({ role: 'home', program: { name: 'Wildheart' } })
    expect(programForCircle({ slug: 'anything', spaceSlug: 'meld' })).toMatchObject({ role: 'home', program: { name: 'Meld' } })
    expect(programForCircle({ slug: 'celestial-table', spaceSlug: 'celestial-table' })).toMatchObject({ role: 'home', program: { name: 'Celestial Table' } })
  })

  it("a member's Circle started from a Program Starter is a Circle of that Program", () => {
    expect(programForCircle({ slug: 'mindless-x1', spaceSlug: 'frequency', originStarterSlug: 'still' })).toMatchObject({
      role: 'circle',
      program: { name: 'Mindless' },
    })
  })

  it('one rule: a Circle carrying the Program as a Channel runs it, and a published one is its Chapter', () => {
    expect(programForCircle({ slug: 'walk-club', channelSlugs: ['movement', 'moflow'], status: 'active' })).toMatchObject({
      role: 'circle',
      chapter: true,
      program: { name: 'MoFlow' },
    })
    expect(programForCircle({ slug: 'walk-club', channelSlugs: ['moflow'], status: 'draft' })).toMatchObject({ chapter: false })
    // The home never wears its own Chapter badge, even carrying the Program Channel.
    expect(programForCircle({ slug: 'moflow-encinitas', channelSlugs: ['moflow'], status: 'active' })).toMatchObject({ role: 'home', chapter: false })
    expect(chapterBadge(houseProgramByChannel('mindless')!)).toBe('Mindless Chapter')
  })

  it('any other Circle has no Program', () => {
    expect(programForCircle({ slug: 'book-club', spaceSlug: 'frequency', originStarterSlug: 'the-reading-room' })).toBeNull()
  })

  it('looks up by Starter and by Program row, and links to the Starter', () => {
    expect(houseProgramByStarter('pickup')?.name).toBe('MoFlow')
    expect(houseProgramByChannel('meld-community-cowork')?.name).toBe('Meld')
    expect(starterHref(houseProgramByChannel('hearts-on-fire')!)).toBe('/circles/starter/hearts-on-fire')
  })

  it('forwards the retired Starter slugs to the Starter each Program uses now', () => {
    expect(retiredStarterForward('meld-community-cowork')).toBe('meld')
    expect(retiredStarterForward('mindless')).toBe('still')
    expect(retiredStarterForward('still')).toBeNull()
  })
})
