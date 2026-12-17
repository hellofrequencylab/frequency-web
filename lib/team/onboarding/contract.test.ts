import { describe, expect, it } from 'vitest'
import { BUDDY_NUDGE_DAYS, CORE_TRACKS, ONBOARDING_HOME, readPicks, SANDBOX_ARCHIVE_DAYS, STUCK_DAYS, TEAM_ONBOARDING_CATEGORY, TEAM_ONBOARDING_SPACE_SLUG, trackOpen, tracksForPerson, TRACKS, type TaskDef, type TrackSlug } from './contract'

const base = { group: 'operations' as const, staffRole: null, buildRoles: [], communityRole: null }

describe('team onboarding contract', () => {
  it('has 6 tracks, two of them core', () => {
    expect(TRACKS).toHaveLength(6)
    expect(CORE_TRACKS).toEqual(['team-start', 'team-space'])
  })
  it('gives a staffer with no role only the core', () => {
    expect(tracksForPerson(base)).toEqual(CORE_TRACKS)
  })
  it('opens the growth layer by staff role', () => {
    const layers: TrackSlug[] = ['team-growth']
    expect(tracksForPerson({ ...base, staffRole: 'marketer' })).toEqual([...CORE_TRACKS, ...layers])
  })
  it('gives the Crew the community layer and owners every layer', () => {
    expect(tracksForPerson({ ...base, group: 'crew' })).toContain('team-community')
    expect(tracksForPerson({ ...base, staffRole: 'owner' })).toHaveLength(6)
  })
  it('applies picks but never removes core', () => {
    const picks = readPicks({ add: ['team-money', 'nope'], remove: ['team-start'], buddy: 'p1' })
    expect(picks.add).toEqual(['team-money'])
    expect(tracksForPerson(base, picks)).toEqual([...CORE_TRACKS, 'team-money'])
  })
  it('opens level 2 after core and level 3 after one layer', () => {
    expect(trackOpen('team-growth', ['team-start'])).toBe(false)
    expect(trackOpen('team-growth', [...CORE_TRACKS])).toBe(true)
    expect(trackOpen('team-platform', [...CORE_TRACKS])).toBe(false)
    expect(trackOpen('team-platform', [...CORE_TRACKS, 'team-growth'])).toBe(true)
  })
  it('pins the places and clocks the plan names', () => {
    expect(TEAM_ONBOARDING_SPACE_SLUG).toBe('hq')
    expect(TEAM_ONBOARDING_CATEGORY).toBe('Team Onboarding')
    expect(ONBOARDING_HOME).toBe('/team/onboarding')
    expect(STUCK_DAYS).toBeLessThan(BUDDY_NUDGE_DAYS)
    expect(SANDBOX_ARCHIVE_DAYS).toBe(90)
  })
  it('a task names its feature and check', () => {
    const task: TaskDef = { key: 'C5', title: 'Events and series', feature: 'route:/events', tourHref: '/events', sandboxHref: '/spaces/{sandbox}/manage', build: 'One event and one weekly series', check: 'auto', proof: 'C5', version: 1, verifiedOn: '2026-12-14' }
    expect(task.proof).toBe(task.key)
  })
})
