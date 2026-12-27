import { describe, expect, it } from 'vitest'
import { buildResultsRows, broughtLine, resultsTotals } from './email-results-core'

describe('email results (EMAIL-153)', () => {
  const rows = buildResultsRows(
    'cedar',
    [
      { id: 'a', subject: 'Holiday hours', sentAt: '2026-12-15T16:00:00Z', recipientCount: 118 },
      { id: 'b', subject: 'December at Cedar', sentAt: '2026-12-18T16:00:00Z', recipientCount: 62 },
    ],
    [
      { campaignId: 'a', rsvps: 1, bookings: 6, joins: 0, purchases: 0 },
      { campaignId: null, rsvps: 2, bookings: 2, joins: 0, purchases: 0 },
    ],
    new Map([['a', 14], ['b', 3]]),
    new Map([['a', 4]]),
  )

  it('leads each row with what it brought, newest first, with automatic emails last', () => {
    expect(rows.map((r) => r.key)).toEqual(['b', 'a', 'automatic'])
    expect(rows[1]).toMatchObject({ brought: 7, broughtLine: '1 RSVP, 6 bookings', clicked: 14, replied: 4 })
    expect(rows[0]).toMatchObject({ brought: 0, broughtLine: '', clicked: 3, replied: 0 })
    expect(rows[2]).toMatchObject({ subject: 'Automatic emails', brought: 4, clicked: null, href: '/spaces/cedar/settings/automation' })
  })

  it('totals what emails brought, clicks and replies', () => {
    expect(resultsTotals(rows)).toEqual({ brought: 11, clicked: 17, replied: 4 })
    expect(broughtLine({ rsvps: 0, bookings: 1, joins: 2, purchases: 1 })).toBe('1 booking, 2 joins, 1 purchase')
  })
})
