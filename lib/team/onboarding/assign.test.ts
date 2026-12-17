import { describe, expect, it } from 'vitest'
import { readPicks, tracksForPerson, type OnboardingPerson } from './contract'
import { ONBOARDING_KEY, carriedOnboarding, cleanBuddy, isAssigned, layerRows, picksFromChoice, seatLine, seatPlan, withPicks } from './assign'

const staff: OnboardingPerson = { group: 'operations', staffRole: null, buildRoles: [], communityRole: null }
const marketer: OnboardingPerson = { ...staff, staffRole: 'marketer' }
const on = (p: OnboardingPerson, picks = readPicks(null)) => layerRows(p, picks).filter((l) => l.on).map((l) => l.code)

describe('layerRows', () => {
  it('lists the four layers and never the core', () => {
    const rows = layerRows(staff)
    expect(rows.map((r) => r.code)).toEqual(['3', '4', '5', '6'])
    expect(rows.every((r) => !r.on && !r.byRule)).toBe(true)
  })
  it('marks the layers a role opens', () => {
    expect(layerRows(marketer).filter((r) => r.byRule).map((r) => r.code)).toEqual(['4'])
  })
  it('shows a picked layer on and a removed rule layer off', () => {
    expect(on(marketer, { add: ['team-community'], remove: ['team-growth'], buddy: null })).toEqual(['3'])
  })
})

describe('picksFromChoice', () => {
  it('stores only the difference from the role rules', () => {
    expect(picksFromChoice(marketer, ['team-growth'], null)).toEqual({ add: [], remove: [], buddy: null })
    expect(picksFromChoice(marketer, ['team-community'], 'b')).toEqual({ add: ['team-community'], remove: ['team-growth'], buddy: 'b' })
  })
  it('ignores core tracks and unknown slugs', () => {
    expect(picksFromChoice(staff, ['team-start', 'nope'], null)).toEqual({ add: [], remove: [], buddy: null })
  })
  it('round trips: the ticked layers are the layers the person gets', () => {
    const ticked = ['team-community', 'team-growth']
    const picks = picksFromChoice(marketer, ticked, null)
    expect(tracksForPerson(marketer, picks).filter((s) => !['team-start', 'team-space'].includes(s))).toEqual(ticked)
  })
  it('core only for a new staff teammate with nothing ticked', () => {
    expect(tracksForPerson(staff, picksFromChoice(staff, [], null))).toEqual(['team-start', 'team-space'])
  })
})

describe('cleanBuddy', () => {
  const accounts = new Set(['a', 'b'])
  it('keeps another teammate with an account', () => expect(cleanBuddy('b', 'a', accounts)).toBe('b'))
  it('drops yourself, a stranger, a pending contact and blank', () => {
    expect(cleanBuddy('a', 'a', accounts)).toBeNull()
    expect(cleanBuddy('z', 'a', accounts)).toBeNull()
    expect(cleanBuddy('contact:1', 'a', accounts)).toBeNull()
    expect(cleanBuddy('', 'a', accounts)).toBeNull()
  })
})

describe('withPicks', () => {
  const stamp = { by: 'janitor', at: '2026-12-14T00:00:00.000Z' }
  it('keeps group, position, birth and any other onboarding key', () => {
    const ctx = { group: 'staff', position: 'Steward', birth: { x: 1 }, [ONBOARDING_KEY]: { link: { id: 'n1' } } }
    const next = withPicks(ctx, { add: ['team-money'], remove: [], buddy: 'b' }, stamp)
    expect(next).toMatchObject({ group: 'staff', position: 'Steward', birth: { x: 1 } })
    expect(next[ONBOARDING_KEY]).toEqual({ link: { id: 'n1' }, add: ['team-money'], remove: [], buddy: 'b', assignedBy: 'janitor', assignedAt: stamp.at })
    expect(readPicks(next[ONBOARDING_KEY])).toEqual({ add: ['team-money'], remove: [], buddy: 'b' })
  })
  it('marks the person assigned, and an untouched context is not', () => {
    expect(isAssigned({ group: 'staff' })).toBe(false)
    expect(isAssigned(null)).toBe(false)
    expect(isAssigned(withPicks({ group: 'staff' }, readPicks(null), stamp))).toBe(true)
  })
  it('carries the block across a context rewrite', () => {
    expect(carriedOnboarding({ group: 'staff' })).toBeNull()
    expect(carriedOnboarding(withPicks(null, readPicks(null), stamp))).toMatchObject({ assignedBy: 'janitor' })
  })
})

describe('seatPlan', () => {
  const plans = [{ slug: 'team-start', id: 'pa' }, { slug: 'team-space', id: 'pb' }, { slug: 'team-growth', id: 'p4' }]
  it('enrolls built tracks, skips unbuilt ones quietly, and never enrolls twice', () => {
    const r = seatPlan(['team-start', 'team-space', 'team-community'], plans, [{ planId: 'pa', done: false }])
    expect(r.enroll).toEqual(['pb'])
    expect(r.drop).toEqual([])
    expect(r.state).toEqual({ 'team-start': 'enrolled', 'team-space': 'ready', 'team-community': 'waiting' })
  })
  it('drops the unfinished seat of a layer they no longer have, keeps a finished one', () => {
    expect(seatPlan(['team-start'], plans, [{ planId: 'p4', done: false }]).drop).toEqual(['p4'])
    expect(seatPlan(['team-start'], plans, [{ planId: 'p4', done: true }]).drop).toEqual([])
  })
  it('never drops a core track or a track the person still has', () => {
    const seats = [{ planId: 'pa', done: false }, { planId: 'p4', done: false }]
    expect(seatPlan(['team-start', 'team-growth'], plans, seats).drop).toEqual([])
    expect(seatPlan([], plans, [{ planId: 'pa', done: false }]).drop).toEqual([])
  })
  it('enrolls nobody when no track is built', () => {
    expect(seatPlan(['team-start', 'team-space'], [], []).enroll).toEqual([])
  })
})

describe('seatLine', () => {
  it('reads plainly', () => {
    expect(seatLine({})).toBe('No tracks yet.')
    expect(seatLine({ 'team-start': 'done', 'team-space': 'enrolled', 'team-community': 'waiting' })).toBe('Enrolled in 2 of 3 tracks, 1 finished, 1 not built yet.')
    expect(seatLine({ 'team-start': 'ready' })).toBe('Enrolled in 0 of 1 tracks.')
  })
})
