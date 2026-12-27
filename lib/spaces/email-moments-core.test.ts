import { describe, expect, it } from 'vitest'
import { buildEventMoments, notNowPatch, readNotNow, MOMENTS_NOT_NOW_KEY } from './email-moments-core'

const now = Date.parse('2027-01-10T16:00:00Z')
const ev = (id: string, days: number, capacity: number | null, cancelled = false) => ({
  id, title: `Event ${id}`, startsAt: new Date(now + days * 86_400_000).toISOString(), capacity, cancelled,
})

describe('Moments (EMAIL-158)', () => {
  it('offers hosted events in the next 14 days that still have room, soonest first', () => {
    const m = buildEventMoments([ev('b', 8, 20), ev('a', 1, null), ev('far', 20, 10), ev('past', -1, 10)], { b: 14, a: 3 }, [], now)
    expect(m.map((x) => x.title)).toEqual(['Event a, tomorrow', 'Event b, in 8 days'])
    expect(m[1].detail).toBe('6 seats left')
    expect(m[0].detail).toBe('3 going so far')
    expect(m[1].ask).toContain('Event b')
  })

  it('leaves out full, cancelled and Not now events, and offers at most three', () => {
    expect(buildEventMoments([ev('full', 3, 5)], { full: 5 }, [], now)).toEqual([])
    expect(buildEventMoments([ev('x', 3, 5, true)], {}, [], now)).toEqual([])
    expect(buildEventMoments([ev('n', 3, null)], {}, ['event:n'], now)).toEqual([])
    expect(buildEventMoments([ev('1', 1, null), ev('2', 2, null), ev('3', 3, null), ev('4', 4, null)], {}, [], now)).toHaveLength(3)
  })

  it('remembers Not now and its undo on one preferences key', () => {
    expect(readNotNow(null)).toEqual([])
    expect(readNotNow({ [MOMENTS_NOT_NOW_KEY]: ['event:a', 7, ''] })).toEqual(['event:a'])
    expect(notNowPatch(['event:a'], 'event:b', true)).toEqual({ [MOMENTS_NOT_NOW_KEY]: ['event:a', 'event:b'] })
    expect(notNowPatch(['event:a', 'event:b'], 'event:a', false)).toEqual({ [MOMENTS_NOT_NOW_KEY]: ['event:b'] })
  })
})
