import { describe, expect, it } from 'vitest'
import { runCopy } from './run-copy'

const s = (startsAt: string) => ({ slug: 'x', title: 'x', startsAt, endsAt: null, timeZone: 'America/Los_Angeles' })
const run = ['2027-01-07T18:00:00Z', '2027-01-14T18:00:00Z', '2027-01-21T18:00:00Z', '2027-01-28T18:00:00Z'].map(s)

describe('runCopy (SCAN-1377)', () => {
  it('says when the run starts while it is all ahead', () => {
    expect(runCopy(run, 4)).toMatchObject({ starts: 'Starts Thursday, January 7', range: 'Thursdays, January 7 to 28', title: 'The January Run', underway: false })
    expect(runCopy(run, 4).dates[0]).toEqual({ month: 'JAN', day: '7' })
  })
  it('stops saying it starts once it has begun', () => {
    expect(runCopy(run.slice(1), 4)).toMatchObject({ starts: 'Next meeting Thursday, January 14', range: 'Thursdays, now to January 28', underway: true })
  })
  it('falls back to week 1 on your own when nothing is on the calendar', () => {
    expect(runCopy([], 4)).toMatchObject({ range: null, title: 'The next Run', dates: [] })
  })
  it('names both months when a run crosses one', () => {
    const cross = ['2027-03-18T17:00:00Z', '2027-03-25T17:00:00Z', '2027-04-01T17:00:00Z', '2027-04-08T17:00:00Z'].map(s)
    expect(runCopy(cross, 4).range).toBe('Thursdays, March 18 to April 8')
  })
})
