import { describe, expect, it } from 'vitest'
import { memberComebackDue, memberComebackKey, renderMemberComeback } from './member-comeback'

// 2026-12-09 18:00 UTC = 10 AM Pacific, inside the send window.
const NOON_PT = new Date('2026-12-09T18:00:00Z')
const hoursAgo = (h: number, from = NOON_PT) => new Date(from.getTime() - h * 3_600_000).toISOString()
const none = new Set<'d1' | 'd3'>()

describe('memberComebackDue', () => {
  it('sends nothing in the first 20 hours', () => {
    expect(memberComebackDue({ joinedAt: hoursAgo(10), now: NOON_PT, sent: none, hasGoing: false })).toBeNull()
  })
  it('sends day 1 from 20 hours', () => {
    expect(memberComebackDue({ joinedAt: hoursAgo(26), now: NOON_PT, sent: none, hasGoing: false })).toBe('d1')
  })
  it('sends day 3 from 72 hours, and never a late day 1', () => {
    expect(memberComebackDue({ joinedAt: hoursAgo(80), now: NOON_PT, sent: none, hasGoing: false })).toBe('d3')
    expect(memberComebackDue({ joinedAt: hoursAgo(80), now: NOON_PT, sent: new Set(['d3']), hasGoing: false })).toBeNull()
  })
  it('stops for good on the first Going', () => {
    expect(memberComebackDue({ joinedAt: hoursAgo(26), now: NOON_PT, sent: none, hasGoing: true })).toBeNull()
  })
  it('sends nothing after a week', () => {
    expect(memberComebackDue({ joinedAt: hoursAgo(24 * 8), now: NOON_PT, sent: none, hasGoing: false })).toBeNull()
  })
  it('holds outside 8 AM to 8 PM Pacific', () => {
    const night = new Date('2026-12-09T09:00:00Z') // 1 AM Pacific
    expect(memberComebackDue({ joinedAt: hoursAgo(26, night), now: night, sent: none, hasGoing: false })).toBeNull()
  })
  it('does not repeat a sent day 1', () => {
    expect(memberComebackDue({ joinedAt: hoursAgo(26), now: NOON_PT, sent: new Set(['d1']), hasGoing: false })).toBeNull()
  })
})

describe('renderMemberComeback', () => {
  const events = [
    { id: 'e1', title: 'Beach <walk>', startsAt: '2026-12-10T09:00:00Z', timeZone: null, where: 'Moonlight Beach', url: 'https://frequencylocal.com/events/beach' },
    { id: 'e2', title: 'Sound bath', startsAt: '2026-12-11T19:00:00Z', timeZone: null, where: null, url: 'https://frequencylocal.com/events/sound' },
  ]
  it('greets by first name, escapes host text, signs from Daniel, no em dashes', () => {
    const r = renderMemberComeback({ step: 'd1', displayName: 'Sam Rivera', events, baseUrl: 'https://frequencylocal.com', unsubscribeUrl: 'https://u' })
    expect(r.bodyHtml).toContain('Hey Sam,')
    expect(r.bodyHtml).toContain('Beach &lt;walk&gt;')
    expect(r.bodyHtml).toContain('Daniel Tyack')
    expect(r.subject + r.bodyHtml + r.text).not.toContain('—')
  })
  it('keys one claim per member and step', () => {
    expect(memberComebackKey('p1', 'd3')).toBe('member_comeback:p1:d3')
  })
})
