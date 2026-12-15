import { describe, expect, it } from 'vitest'
import { orderWaitingOn, stepOrderOf, teamTrackOpensAll } from './step-order'
import type { JourneyTree } from './tree'

const lesson = (id: string, done = false, required = true) => ({ id, type: 'lesson', title: id, required, estMinutes: null, practiceId: null, done })
const tree = (weeks: ReturnType<typeof lesson>[][]) =>
  ({ phases: weeks.map((ls, i) => ({ id: `w${i}`, title: `Week ${i + 1}`, modules: [{ id: `m${i}`, title: '', lessons: ls }] })) }) as unknown as JourneyTree

describe('step order', () => {
  it('is free by default and in order only when the host turns it on', () => {
    expect(stepOrderOf({})).toBe('free')
    expect(stepOrderOf({ sequential: false })).toBe('free')
    expect(stepOrderOf({ sequential: true })).toBe('in_order')
  })

  it('keeps team onboarding free and open whatever the switch says', () => {
    const team = { sequential: true, category: 'Team Onboarding' }
    expect(stepOrderOf(team)).toBe('free')
    expect(teamTrackOpensAll(team)).toBe(true)
    expect(teamTrackOpensAll({ category: 'Creator Lab' })).toBe(false)
  })

  it('opens nothing ahead of the first required step still to do, across weeks', () => {
    const t = tree([[lesson('a', true), lesson('b'), lesson('c')], [lesson('d')]])
    const w = orderWaitingOn(t, 'in_order')
    expect([...w.keys()]).toEqual(['c', 'd'])
    expect(w.get('d')).toBe('b')
  })

  it('lets optional steps be skipped and leaves done steps open', () => {
    const t = tree([[lesson('a', false, false), lesson('b', true), lesson('c'), lesson('d', true)]])
    const w = orderWaitingOn(t, 'in_order')
    expect(w.has('b')).toBe(false)
    expect(w.has('d')).toBe(false)
    expect(w.has('c')).toBe(false)
  })

  it('waits on nothing in free order', () => {
    expect(orderWaitingOn(tree([[lesson('a'), lesson('b')]]), 'free').size).toBe(0)
  })
})
