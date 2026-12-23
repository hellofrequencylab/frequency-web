import { describe, expect, it } from 'vitest'
import { draftToGraph, publishRows, stopKey } from './draft'
import { projectForPlayer, visitedPins } from './player'

const stops = [1, 2, 3].map((n) => ({ place: `Place ${n}`, clue: `Clue ${n}`, placementReady: true, ...(n === 2 ? { hint: 'Near the water' } : {}) }))
const draft = { title: 'T', hook: 'H', area: 'A', audience: 'Everyone', stops, routeTestedAtRevision: 1, permissionConfirmed: true }
const graph = draftToGraph(draft)
const content = publishRows(draft).missions
const base = { graph, content, now: '2026-11-10T00:00:00Z', huntState: 'published' as const, revision: 7 }

describe('projectForPlayer', () => {
  it('shows the first clue only, with no place name, and hides everything later', () => {
    const p = projectForPlayer({ ...base, credits: [] })
    expect(p.stops[0]).toMatchObject({ state: 'eligible', clue: 'Clue 1' })
    expect(p.stops[0]).not.toHaveProperty('place')
    expect(p.stops[1]).toEqual({ key: stopKey(1), position: 2, state: 'locked', teaser: 'Near the water' })
    expect(p.stops[2]).toEqual({ key: stopKey(2), position: 3, state: 'locked' })
    expect(JSON.stringify(p)).not.toContain('Clue 2')
    expect(JSON.stringify(p)).not.toContain('Place 2')
    expect(p.nextKey).toBe('stop-1')
    expect(p.canClaim).toBe(true)
  })
  it('reveals the place of a visited stop and opens the next clue', () => {
    const p = projectForPlayer({ ...base, credits: [{ mission_key: 'stop-1' }] })
    expect(p.stops[0]).toMatchObject({ state: 'credited', place: 'Place 1', clue: 'Clue 1' })
    expect(p.stops[1]).toMatchObject({ state: 'eligible', clue: 'Clue 2' })
    expect(p.progress).toEqual({ done: 1, total: 3, finished: false })
  })
  it('finishes after the last stop and offers nothing more to claim', () => {
    const p = projectForPlayer({ ...base, credits: [{ mission_key: 'stop-1' }, { mission_key: 'stop-2' }, { mission_key: 'stop-3' }] })
    expect(p.progress.finished).toBe(true)
    expect(p.nextKey).toBeNull()
    expect(p.canClaim).toBe(false)
  })
  it('keeps naming a skipped stop after a Passport is finished (FH-050S)', () => {
    // A 2 of 3 Passport: finished after two stops, with one stop the player has not visited.
    const passport = { ...draft, finishCount: 2 }
    const p = projectForPlayer({ ...base, graph: draftToGraph(passport), content: publishRows(passport).missions, credits: [{ mission_key: 'stop-1' }, { mission_key: 'stop-2' }] })
    expect(p.progress).toEqual({ done: 2, total: 3, finished: true })
    expect(p.nextKey).toBe('stop-3')
    expect(p.canClaim).toBe(true)
  })
  it('gives the same answer for the same input on any device and carries the revision', () => {
    const a = projectForPlayer({ ...base, credits: [{ mission_key: 'stop-1' }] })
    const b = projectForPlayer({ ...base, credits: [{ mission_key: 'stop-1' }] })
    expect(a).toEqual(b)
    expect(a.revision).toBe(7)
  })
  it('stops claiming when paused or closed but keeps the progress', () => {
    const paused = projectForPlayer({ ...base, huntState: 'paused', credits: [{ mission_key: 'stop-1' }] })
    expect(paused.canClaim).toBe(false)
    expect(paused.banner).toBe('paused')
    expect(paused.nextKey).toBeNull()
    expect(paused.progress.done).toBe(1)
    expect(paused.stops[0]).toMatchObject({ state: 'credited', place: 'Place 1' })
    expect(projectForPlayer({ ...base, huntState: 'closed', credits: [] }).banner).toBe('closed')
  })
})

// Owner decision, 21 December 2026: when a partner venue withdraws, the Trail stays finishable.
describe('projectForPlayer when a venue has left', () => {
  const two = { ...draft, stops: stops.slice(0, 2) }
  const without = (...closed: string[]) => {
    const g = draftToGraph(two)
    return { ...base, content: publishRows(two).missions, graph: { ...g, missions: g.missions.map((m) => ({ ...m, placements: [{ placement_key: `p-${m.mission_key}`, venue: `v-${m.mission_key}`, ...(closed.includes(m.mission_key) ? { closed: true } : {}) }] })) } }
  }
  it('reads open while every venue is in', () => {
    const p = projectForPlayer({ ...without(), credits: [] })
    expect(p.route).toBe('open')
    expect(p.progress).toEqual({ done: 0, total: 2, finished: false })
  })
  it('says the route is shorter, keeps the next stop playable and finishes on the stop that is left', () => {
    const before = projectForPlayer({ ...without('stop-2'), credits: [] })
    expect(before.route).toBe('shortened')
    expect(before.nextKey).toBe('stop-1')
    expect(before.stops[1]).toMatchObject({ key: 'stop-2', position: 2, state: 'closed', placeClosed: true })
    expect(before.stops[1]).not.toHaveProperty('place')
    const after = projectForPlayer({ ...without('stop-2'), credits: [{ mission_key: 'stop-1' }] })
    expect(after.progress).toEqual({ done: 1, total: 2, finished: true })
    expect(after.route).toBe('shortened')
    expect(JSON.stringify(after)).not.toContain('Place 2')
  })
  it('shows a visited stop as visited after its venue left, with its place', () => {
    const p = projectForPlayer({ ...without('stop-1'), credits: [{ mission_key: 'stop-1' }] })
    expect(p.stops[0]).toMatchObject({ state: 'credited', place: 'Place 1' })
    expect(p.route).toBe('open')
    expect(p.nextKey).toBe('stop-2')
  })
  it('reads ended when no stop is left: nothing to confirm, the progress kept, not finished', () => {
    const p = projectForPlayer({ ...without('stop-1', 'stop-2'), credits: [{ mission_key: 'stop-1' }] })
    expect(p.route).toBe('ended')
    expect(p.progress).toEqual({ done: 1, total: 2, finished: false })
    expect(p.nextKey).toBeNull()
    expect(p.canClaim).toBe(false)
  })
})

describe('visitedPins (FH-016T)', () => {
  // A hostile source: it hands back a point for every stop, visited or not.
  const everyPoint = [1, 2, 3].map((n) => ({ missionKey: `stop-${n}`, lat: 33 + n / 100, lng: -117 - n / 100, approximate: n === 1 }))
  it('releases a pin only for a stop the projection already shows as visited', () => {
    const view = projectForPlayer({ ...base, credits: [{ mission_key: 'stop-1' }] })
    const pins = visitedPins(view.stops, everyPoint)
    expect(pins).toEqual([{ id: 'stop-1', lat: 33.01, lng: -117.01, title: 'Stop 1: Place 1', badge: 'Approximate area.', approximate: true }])
    const sent = JSON.stringify(pins)
    expect(sent).not.toMatch(/stop-[23]|Place [23]|Clue|33\.0[23]|117\.0[23]/)
  })
  it('gives no pins before the first visit, and none for a visited stop with no point', () => {
    expect(visitedPins(projectForPlayer({ ...base, credits: [] }).stops, everyPoint)).toEqual([])
    const view = projectForPlayer({ ...base, credits: [{ mission_key: 'stop-1' }, { mission_key: 'stop-2' }] })
    expect(visitedPins(view.stops, [everyPoint[2]])).toEqual([])
    expect(visitedPins(view.stops, [everyPoint[1], everyPoint[1]]).map((pin) => pin.id)).toEqual(['stop-2'])
  })
})
