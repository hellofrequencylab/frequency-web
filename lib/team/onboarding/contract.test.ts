import { describe, expect, it } from 'vitest'
import { BUDDY_NUDGE_DAYS, CORE_TRACKS, ONBOARDING_HOME, readPicks, SANDBOX_ARCHIVE_DAYS, STUCK_DAYS, TEAM_ONBOARDING_CATEGORY, TEAM_ONBOARDING_SPACE_SLUG, trackOpen, tracksForPerson, TRACKS, type TaskDef, type TrackSlug } from './contract'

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
    const layers: TrackSlug[] = ['team-l3-sales', 'team-l4-email', 'team-l5-growth']
    expect(tracksForPerson({ ...base, staffRole: 'marketer' })).toEqual([...CORE_TRACKS, ...layers])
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
  it('pins the places and clocks the plan names', () => {
    expect(TEAM_ONBOARDING_SPACE_SLUG).toBe('hq')
    expect(TEAM_ONBOARDING_CATEGORY).toBe('Team Onboarding')
    expect(ONBOARDING_HOME).toBe('/team/onboarding')
    expect(STUCK_DAYS).toBeLessThan(BUDDY_NUDGE_DAYS)
    expect(SANDBOX_ARCHIVE_DAYS).toBe(90)
  })
  it('a task names its track, feature and check', () => {
    const task: TaskDef = { key: 'C5', track: 'team-c-space', title: 'Events and series', feature: 'route:/events', tourHref: '/events', sandboxHref: '/spaces/{sandbox}/manage', build: 'One event and one weekly series', check: 'auto', proof: 'C5', version: 1, verifiedOn: '2026-12-14' }
    expect(TRACKS.some((t) => t.slug === task.track)).toBe(true)
  })
})
