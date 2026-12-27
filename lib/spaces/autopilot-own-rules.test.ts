import { describe, expect, it } from 'vitest'
import { OWN_DAILY_CAP, localDayStart, ownWait, tooManyBounces, yesTally } from '@/lib/spaces/autopilot-own-rules'

const LA = 'America/Los_Angeles'

describe('ownWait (EMAIL-140)', () => {
  it('sends in the day when under the cap', () => {
    // 2027-01-12 18:00Z = 10:00 AM in Los Angeles
    expect(ownWait({ now: new Date('2027-01-12T18:00:00Z'), timeZone: LA, sentToday: 3 })).toBeNull()
  })

  it('waits for 7 AM the next morning after 8 PM', () => {
    // 2027-01-13 05:00Z = 9:00 PM Jan 12 in Los Angeles
    const at = ownWait({ now: new Date('2027-01-13T05:00:00Z'), timeZone: LA, sentToday: 0 })
    expect(at?.toISOString()).toBe('2027-01-13T15:00:00.000Z')
  })

  it('waits for 7 AM the same morning before 7 AM', () => {
    // 2027-01-12 12:00Z = 4:00 AM in Los Angeles
    const at = ownWait({ now: new Date('2027-01-12T12:00:00Z'), timeZone: LA, sentToday: 0 })
    expect(at?.toISOString()).toBe('2027-01-12T15:00:00.000Z')
  })

  it('waits for tomorrow once 25 went out today', () => {
    const at = ownWait({ now: new Date('2027-01-12T18:00:00Z'), timeZone: LA, sentToday: OWN_DAILY_CAP })
    expect(at?.toISOString()).toBe('2027-01-13T15:00:00.000Z')
  })

  it('adds the spread to a held send', () => {
    const at = ownWait({ now: new Date('2027-01-12T12:00:00Z'), timeZone: LA, sentToday: 0, jitterMs: 60_000 })
    expect(at?.toISOString()).toBe('2027-01-12T15:01:00.000Z')
  })
})

describe('localDayStart', () => {
  it('is midnight in the Space zone', () => {
    expect(localDayStart(new Date('2027-01-12T18:00:00Z'), LA).toISOString()).toBe('2027-01-12T08:00:00.000Z')
  })
})

describe('tooManyBounces', () => {
  const bad = new Set(['a', 'b', 'c', 'd'])
  it('stops at 4 of the last 20', () => {
    expect(tooManyBounces(['a', 'b', 'c', 'd', 'e'], (e) => bad.has(e))).toBe(true)
  })
  it('keeps going at 3', () => {
    expect(tooManyBounces(['a', 'b', 'c', 'e'], (e) => bad.has(e))).toBe(false)
  })
  it('only looks at the last 20', () => {
    const recent = [...Array(20).fill('ok'), 'a', 'b', 'c', 'd']
    expect(tooManyBounces(recent, (e) => bad.has(e))).toBe(false)
  })
})

describe('yesTally', () => {
  it('counts yes and skip answers', () => {
    expect(yesTally([{ answered: 'yes' }, { answered: 'skip' }, { answered: 'yes' }, {}, null])).toEqual({ yes: 2, answered: 3 })
  })
})
