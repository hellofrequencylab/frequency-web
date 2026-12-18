import { describe, expect, it } from 'vitest'
import { addDays, changeLine, classifyPerson, compare, countInWindows, funnelSteps, isTestDomain, METRICS, rollingWeeks, sumDays, weekBuckets } from './core'

const person = (over: Partial<Parameters<typeof classifyPerson>[0]> = {}) => classifyPerson({
  isSystem: false, webRole: 'member', superStaff: false, testAddress: false, emailConfirmed: true, ...over,
})

describe('the metric catalog', () => {
  it('names the five scoreboard numbers once each, in dashboard order', () => {
    expect(METRICS.map((m) => m.key)).toEqual(['visitors', 'new_members', 'rsvps', 'active_hosts', 'mrr'])
  })
  it('gives every number a sentence, a source, what it leaves out and a door', () => {
    for (const m of METRICS) {
      expect(m.sentence.length).toBeGreaterThan(10)
      expect(m.source.length).toBeGreaterThan(3)
      expect(m.leavesOut.length).toBeGreaterThan(3)
      expect(m.href.startsWith('/admin')).toBe(true)
    }
  })
})

describe('classifyPerson', () => {
  it('counts a confirmed member as real', () => expect(person()).toBe('real'))
  it('leaves out the sign-up bot (never confirmed)', () => expect(person({ emailConfirmed: false })).toBe('unconfirmed'))
  it('keeps a person whose sign-in record is unknown', () => expect(person({ emailConfirmed: null })).toBe('real'))
  it('leaves out staff before anything else but system', () => {
    expect(person({ webRole: 'janitor', testAddress: true, emailConfirmed: false })).toBe('staff')
    expect(person({ webRole: 'admin' })).toBe('staff')
    expect(person({ superStaff: true })).toBe('staff')
    expect(person({ isSystem: true, webRole: 'janitor' })).toBe('system')
  })
  it('leaves out our own test addresses', () => expect(person({ testAddress: true })).toBe('test'))
})

describe('isTestDomain', () => {
  it('knows made-up domains', () => {
    expect(isTestDomain('seed@example.test')).toBe(true)
    expect(isTestDomain('a@example.com')).toBe(true)
    expect(isTestDomain('a@sandbox.invalid')).toBe(true)
  })
  it('leaves real domains alone', () => {
    expect(isTestDomain('someone@gmail.com')).toBe(false)
    expect(isTestDomain(null)).toBe(false)
  })
})

describe('Pacific windows', () => {
  // Fri Dec 18 2026, 6:50 AM Pacific.
  const now = new Date('2026-12-18T14:50:00Z')

  it('compares the last 7 whole days with the 7 before', () => {
    const { current, previous } = rollingWeeks(now)
    expect(current.startDay).toBe('2026-12-11')
    expect(current.from).toBe('2026-12-11T08:00:00.000Z')
    expect(current.to).toBe('2026-12-18T08:00:00.000Z')
    expect(previous.startDay).toBe('2026-12-04')
    expect(previous.to).toBe(current.from)
  })

  it('uses the Pacific day, not the UTC day, just after midnight UTC', () => {
    // 4 PM Pacific on Dec 17 is already Dec 18 in UTC.
    expect(rollingWeeks(new Date('2026-12-18T00:30:00Z')).current.startDay).toBe('2026-12-10')
  })

  it('buckets 12 Monday-start weeks, the last one in progress', () => {
    const weeks = weekBuckets(now)
    expect(weeks).toHaveLength(12)
    expect(weeks.at(-1)?.startDay).toBe('2026-12-14')
    expect(weeks.at(-1)?.label).toBe('Dec 14')
    expect(weeks[0].startDay).toBe('2026-09-28')
  })

  it('keeps weeks 7 days long across the November clock change', () => {
    const weeks = weekBuckets(new Date('2026-11-10T20:00:00Z'), 2)
    expect(weeks[0].startDay).toBe('2026-11-02')
    expect(weeks[0].from).toBe('2026-11-02T08:00:00.000Z')
    expect(Date.parse(weeks[0].to) - Date.parse(weeks[0].from)).toBe(7 * 86_400_000)
  })

  it('counts each instant in its window and skips junk', () => {
    const { current, previous } = rollingWeeks(now)
    expect(countInWindows(['2026-12-11T08:00:00Z', '2026-12-18T07:59:59Z', '2026-12-18T08:00:00Z', '2026-12-05T12:00:00Z', null, 'nope'], [current, previous])).toEqual([2, 1])
  })

  it('sums the 7 days of a window from a per-day map', () => {
    const { current } = rollingWeeks(now)
    const byDay = new Map([['2026-12-10', 100], ['2026-12-11', 3], ['2026-12-17', 4], ['2026-12-18', 50]])
    expect(sumDays(byDay, current)).toBe(7)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('compare', () => {
  it('shows a percentage only when both sides are 10 or more', () => {
    expect(compare(24, 12).percent).toBe(100)
    expect(compare(7, 10).percent).toBeNull()
    expect(changeLine(compare(7, 10))).toBe('-3 on the 7 days before')
    expect(changeLine(compare(30, 20))).toBe('+50% on the 7 days before')
    expect(changeLine(compare(4, 4))).toBe('Same as the 7 days before')
  })
  it('carries a target when there is no history', () => {
    const c = compare(3, null, 20)
    expect(c.direction).toBeNull()
    expect(c.target).toBe(20)
    expect(changeLine(c)).toBeNull()
  })
})

describe('funnelSteps', () => {
  it('keeps a percentage only when the step before has 10 or more', () => {
    const steps = funnelSteps([
      { key: 'visited', label: 'Visited', count: 400 },
      { key: 'joined', label: 'Joined', count: 20 },
      { key: 'first', label: 'First step', count: 4 },
      { key: 'back', label: 'Came back', count: 2 },
    ])
    expect(steps.map((s) => s.keptPercent)).toEqual([null, 5, 20, null])
    expect(steps[0].width).toBe(1)
    expect(steps[1].width).toBeCloseTo(0.05)
  })
  it('leaves a step that did not answer unknown, never zero', () => {
    const steps = funnelSteps([{ key: 'visited', label: 'Visited', count: null }, { key: 'joined', label: 'Joined', count: 12 }])
    expect(steps[0].keptPercent).toBeNull()
    expect(steps[1].keptPercent).toBeNull()
    expect(steps[1].width).toBe(1)
  })
})
