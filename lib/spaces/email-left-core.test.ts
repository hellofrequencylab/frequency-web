import { describe, expect, it } from 'vitest'
import { leftKind, leftLine, leftList, leftSummary, leftTrendLine, type LeftRow } from './email-left-core'

const row = (reason: string | null, isGlobal: boolean, createdAt: string, source: string | null = null): LeftRow => ({ email: 'a@b.co', reason, isGlobal, createdAt, source })

describe('EMAIL-239 people who left', () => {
  it('names a reply that said no, a bounce and a block by what happened, not as an unsubscribe', () => {
    expect(leftKind('unsubscribe', false)).toBe('unsubscribed')
    expect(leftKind('flowweb_declined', false)).toBe('declined')
    expect(leftKind('hard_bounce', true)).toBe('bounced')
    expect(leftKind('soft_bounce_repeat', true)).toBe('bounced')
    expect(leftKind('complaint', true)).toBe('spam')
    expect(leftKind('manual', true)).toBe('blocked')
    expect(leftKind(null, true)).toBe('blocked')
    expect(leftKind(null, false)).toBe('unsubscribed')
    expect(leftLine(row('manual', true, '2026-12-15'))).toBe('Blocked by Frequency')
    expect(leftLine(row('soft_bounce_repeat', true, '2026-12-15'))).toBe('Kept bouncing')
  })

  it('sorts each person into the list they came from', () => {
    expect(leftList('import')).toBe('imported')
    expect(leftList('import_held')).toBe('imported')
    expect(leftList('flowweb')).toBe('outreach')
    expect(leftList('found_event')).toBe('outreach')
    expect(leftList('lead_website_booking')).toBe('outreach')
    expect(leftList('signup')).toBe('members')
    expect(leftList(null)).toBe('other')
  })

  it('counts by kind, list, month and week', () => {
    const now = new Date('2026-12-29T03:00:00Z')
    const s = leftSummary([
      row('unsubscribe', false, '2026-12-25T10:00:00Z', 'import'),
      row('unsubscribe', false, '2026-12-18T10:00:00Z', 'import'),
      row('unsubscribe', false, '2026-12-17T10:00:00Z', 'flowweb'),
      row('flowweb_declined', false, '2026-12-21T10:00:00Z', 'flowweb'),
      row('hard_bounce', true, '2026-11-12T10:00:00Z', 'import'),
      row('unsubscribe', false, '2026-05-01T10:00:00Z', 'import'),
    ], now)
    expect(s.total).toBe(6)
    expect(s.byKind.find((k) => k.kind === 'unsubscribed')?.count).toBe(4)
    expect(s.byList).toEqual([
      { list: 'imported', count: 4, unsubscribed: 3 },
      { list: 'outreach', count: 2, unsubscribed: 1 },
    ])
    expect(s.months.map((m) => m.label)).toEqual(['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
    expect(s.months[5]).toMatchObject({ total: 4, counts: { unsubscribed: 3, declined: 1 } })
    expect(s.months[4].total).toBe(1)
    expect(s.unsubscribedThisWeek).toBe(1)
    expect(s.unsubscribedWeekBefore).toBe(2)
    expect(leftTrendLine(s)).toBe('1 person unsubscribed this week, down from 2 the week before.')
  })

  it('says so plainly when nobody left lately', () => {
    expect(leftTrendLine(leftSummary([], new Date('2026-12-29T00:00:00Z')))).toBe('Nobody unsubscribed in the last two weeks.')
  })
})
