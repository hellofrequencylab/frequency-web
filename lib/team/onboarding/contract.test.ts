import { describe, expect, it } from 'vitest'
import { CORE_TRACKS, readPicks, trackOpen, tracksForPerson, TRACKS } from './contract'

const base = { group: 'staff' as const, staffRole: null, buildRoles: [], communityRole: null }

describe('team onboarding contract', () => {
  it('has 12 tracks, three of them core', () => {
    expect(TRACKS).toHaveLength(12)
    expect(CORE_TRACKS).toEqual(['team-a-welcome', 'team-b-member', 'team-c-space'])
  })
  it('gives a staffer with no role only the core', () => {
    expect(tracksForPerson(base)).toEqual(CORE_TRACKS)
  })
  it('opens marketing layers by staff role', () => {
    expect(tracksForPerson({ ...base, staffRole: 'marketer' })).toEqual([...CORE_TRACKS, 'team-l3-sales', 'team-l4-email', 'team-l5-growth'])
  })
  it('gives volunteers the hosting layer and owners every layer', () => {
    expect(tracksForPerson({ ...base, group: 'volunteer' })).toContain('team-l1-hosting')
    expect(tracksForPerson({ ...base, staffRole: 'owner' })).toHaveLength(12)
  })
  it('applies picks but never removes core', () => {
    const picks = readPicks({ add: ['team-l6-money', 'nope'], remove: ['team-a-welcome'], buddy: 'p1' })
    expect(picks.add).toEqual(['team-l6-money'])
    expect(tracksForPerson(base, picks)).toEqual([...CORE_TRACKS, 'team-l6-money'])
  })
  it('opens level 2 after core and level 3 after one layer', () => {
    expect(trackOpen('team-l3-sales', ['team-a-welcome'])).toBe(false)
    expect(trackOpen('team-l3-sales', [...CORE_TRACKS])).toBe(true)
    expect(trackOpen('team-l8-platform', [...CORE_TRACKS])).toBe(false)
    expect(trackOpen('team-l8-platform', [...CORE_TRACKS, 'team-l3-sales'])).toBe(true)
  })
})
