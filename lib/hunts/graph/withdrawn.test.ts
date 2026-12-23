// A stop whose place has left the Trail (every placement closed, no credit yet) is counted out: the
// Trail stays finishable on the stops that are still open (owner decision, 21 December 2026).
import { describe, expect, it } from 'vitest'
import { evaluate } from './evaluate'
import { routeStanding } from './withdrawn'
import type { HuntGraph, Mission } from './types'

const NOW = '2026-12-21T12:00:00Z'
const stop = (key: string, venue: string, needs: string[] = [], closed = false): Mission => ({
  mission_key: key,
  placements: [{ placement_key: `p-${key}`, venue, ...(closed ? { closed: true } : {}) }],
  rule_groups: needs.length ? [{ logic: 'all', members: needs }] : [],
})
/** A Trail: stops in order, the finish is the last one (lib/hunts/draft.ts). */
const trail = (closed: string[], n = 2): HuntGraph => {
  const keys = Array.from({ length: n }, (_, i) => `stop-${i + 1}`)
  return {
    missions: keys.map((k, i) => stop(k, `venue-${i + 1}`, i === 0 ? [] : [keys[i - 1]], closed.includes(k))),
    finish: { rule_groups: [{ logic: 'all', members: [keys[n - 1]] }] },
  }
}
/** A Passport: any `min` of the stops, in any order. */
const passport = (min: number, closed: string[], n = 4): HuntGraph => {
  const keys = Array.from({ length: n }, (_, i) => `stop-${i + 1}`)
  return { missions: keys.map((k, i) => stop(k, `venue-${i + 1}`, [], closed.includes(k))), finish: { rule_groups: [{ logic: 'count', min_count: min, members: keys }] } }
}
const credits = (...keys: string[]) => keys.map((mission_key) => ({ mission_key }))

describe('a two-stop Trail whose partner venue withdrew', () => {
  it('is finished on the remaining stop when the last stop left', () => {
    const g = trail(['stop-2'])
    expect(evaluate(g, [], NOW).finished).toBe(false)
    const ev = evaluate(g, credits('stop-1'), NOW)
    expect(ev.finished).toBe(true)
    expect(ev.status).toEqual({ 'stop-1': 'credited', 'stop-2': 'closed' })
    expect(ev.eligible).toEqual([])
  })
  it('opens the next stop when the first stop left, and finishes on it', () => {
    const g = trail(['stop-1'])
    const before = evaluate(g, [], NOW)
    expect(before.status).toEqual({ 'stop-1': 'closed', 'stop-2': 'eligible' })
    expect(before.finished).toBe(false)
    expect(evaluate(g, credits('stop-2'), NOW).finished).toBe(true)
  })
  it('keeps the credit a member earned at the stop that later left', () => {
    const g = trail(['stop-2'])
    // Stop 2 was confirmed before its venue left (a staff credit out of order).
    const ev = evaluate(g, credits('stop-2'), NOW)
    expect(ev.credited).toEqual(['stop-2'])
    expect(ev.status['stop-2']).toBe('credited')
    expect(ev.finished).toBe(true) // the strict rule: the last stop is credited
    const both = evaluate(g, credits('stop-1', 'stop-2'), NOW)
    expect(both.credited).toEqual(['stop-1', 'stop-2'])
    expect(both.finished).toBe(true)
  })
  it('is unchanged while every venue is open', () => {
    const g = trail([])
    expect(evaluate(g, credits('stop-1'), NOW).finished).toBe(false)
    expect(evaluate(g, credits('stop-1', 'stop-2'), NOW).finished).toBe(true)
  })
})

describe('a longer Trail', () => {
  it('skips a middle stop that left: the stop after it opens once the one before it is done', () => {
    const g = trail(['stop-2'], 3)
    expect(evaluate(g, [], NOW).status).toEqual({ 'stop-1': 'eligible', 'stop-2': 'closed', 'stop-3': 'locked' })
    const mid = evaluate(g, credits('stop-1'), NOW)
    expect(mid.status['stop-3']).toBe('eligible')
    expect(mid.finished).toBe(false)
    expect(evaluate(g, credits('stop-1', 'stop-3'), NOW).finished).toBe(true)
  })
  it('never skips a stop that is still open', () => {
    const g = trail(['stop-3'], 3)
    expect(evaluate(g, credits('stop-1'), NOW).finished).toBe(false)
    expect(evaluate(g, credits('stop-1', 'stop-2'), NOW).finished).toBe(true)
  })
})

describe('a Trail with no stop left', () => {
  it('is not finished by a member who had one of two stops when both venues left', () => {
    const g = trail(['stop-1', 'stop-2'])
    expect(evaluate(g, credits('stop-1'), NOW).finished).toBe(false)
    expect(evaluate(g, [], NOW).finished).toBe(false)
    expect(routeStanding(g, ['stop-1'])).toEqual({ state: 'ended', withdrawn: ['stop-2'], open: 0 })
  })
  it('still reads finished for a member who confirmed every stop before the venues left', () => {
    expect(evaluate(trail(['stop-1', 'stop-2']), credits('stop-1', 'stop-2'), NOW).finished).toBe(true)
  })
})

describe('a Passport', () => {
  it('asks for no more stops than are still open or already confirmed', () => {
    // 3 of 4, two venues left: two stops remain, so two finish it.
    const g = passport(3, ['stop-3', 'stop-4'])
    expect(evaluate(g, credits('stop-1'), NOW).finished).toBe(false)
    expect(evaluate(g, credits('stop-1', 'stop-2'), NOW).finished).toBe(true)
  })
  it('counts a credit earned at a venue that later left', () => {
    // The member holds stop 4 from before it left: three can still count, and all three are needed.
    const g = passport(3, ['stop-3', 'stop-4'])
    expect(evaluate(g, credits('stop-4', 'stop-1'), NOW).finished).toBe(false)
    expect(evaluate(g, credits('stop-4', 'stop-1', 'stop-2'), NOW).finished).toBe(true)
  })
  it('keeps its threshold while enough venues are open', () => {
    const g = passport(2, ['stop-4'])
    expect(evaluate(g, credits('stop-1'), NOW).finished).toBe(false)
    expect(evaluate(g, credits('stop-1', 'stop-2'), NOW).finished).toBe(true)
  })
})

describe('routeStanding', () => {
  it('names the stops that left and how many are open', () => {
    expect(routeStanding(trail([]), [])).toEqual({ state: 'open', withdrawn: [], open: 2 })
    expect(routeStanding(trail(['stop-2']), [])).toEqual({ state: 'shortened', withdrawn: ['stop-2'], open: 1 })
  })
  it('does not call a stop withdrawn for the member who already confirmed it', () => {
    expect(routeStanding(trail(['stop-2']), ['stop-2'])).toEqual({ state: 'open', withdrawn: [], open: 1 })
  })
  it('leaves the finale, which is no stop, out of the count', () => {
    const g = trail(['stop-1', 'stop-2'])
    g.missions.push({ mission_key: 'finale', kind: 'event', rule_groups: [] })
    expect(routeStanding(g, []).state).toBe('ended')
  })
})
