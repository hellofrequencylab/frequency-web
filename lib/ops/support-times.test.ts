import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FIRST_REPLY_TARGET_HOURS, ageWords, buildSupportTimes, firstReplies, median, type TicketTimes } from './support-times-core'

// The rules, then the loader against a fake of the two support tables. The first set of tickets is
// production on 2026-12-14: six tickets, all resolved or closed, two of them closed with no reply.

type Row = Record<string, unknown>
const db: { tickets: Row[] | Error; messages: Row[] | Error; filters: [string, string, unknown][] } = { tickets: [], messages: [], filters: [] }

function query(table: string) {
  const chain: Record<string, unknown> = {}
  for (const m of ['select', 'order', 'limit']) chain[m] = () => chain
  for (const m of ['eq', 'in']) chain[m] = (k: string, v: unknown) => (db.filters.push([table, k, v]), chain)
  chain.or = (f: string) => (db.filters.push([table, 'or', f]), chain)
  chain.then = (resolve: (v: unknown) => unknown) => {
    const source = table === 'support_tickets' ? db.tickets : db.messages
    return Promise.resolve(source instanceof Error ? { data: null, error: { message: source.message } } : { data: source, error: null }).then(resolve)
  }
  return chain
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => query(table) }) }))

import { loadSupportTimes, loadSupportTimesSummary } from './support-times'

const NOW = new Date('2026-12-14T17:21:00Z')

const PRODUCTION: TicketTimes[] = [
  { id: 't5', ref: 1005, status: 'closed', createdAt: '2026-12-01T17:13:40Z', resolvedAt: '2026-12-10T15:08:59Z', firstReplyAt: null },
  { id: 't4', ref: 1004, status: 'closed', createdAt: '2026-10-29T13:54:47Z', resolvedAt: '2026-12-11T01:41:50Z', firstReplyAt: null },
  { id: 't3', ref: 1003, status: 'closed', createdAt: '2026-08-21T17:50:59Z', resolvedAt: '2026-09-08T20:35:46Z', firstReplyAt: '2026-08-21T19:28:06Z' },
  { id: 't2', ref: 1002, status: 'closed', createdAt: '2026-08-20T23:39:22Z', resolvedAt: '2026-08-22T16:50:35Z', firstReplyAt: '2026-08-21T02:24:40Z' },
  { id: 't1', ref: 1001, status: 'resolved', createdAt: '2026-08-20T20:02:51Z', resolvedAt: '2026-08-20T22:22:30Z', firstReplyAt: '2026-08-20T22:22:45Z' },
  { id: 't0', ref: 1000, status: 'resolved', createdAt: '2026-07-15T02:48:05Z', resolvedAt: '2026-07-15T04:34:08Z', firstReplyAt: '2026-07-15T04:06:39Z' },
]

describe('the first reply', () => {
  it('is the earliest staff message the member can see: not an internal note, not Vera', () => {
    const first = firstReplies([
      { ticketId: 'a', authorKind: 'member', isInternal: false, createdAt: '2026-12-01T10:00:00Z' },
      { ticketId: 'a', authorKind: 'vera', isInternal: false, createdAt: '2026-12-01T10:00:05Z' },
      { ticketId: 'a', authorKind: 'staff', isInternal: true, createdAt: '2026-12-01T10:30:00Z' },
      { ticketId: 'a', authorKind: 'staff', isInternal: false, createdAt: '2026-12-01T14:00:00Z' },
      { ticketId: 'a', authorKind: 'staff', isInternal: false, createdAt: '2026-12-01T12:00:00Z' },
      { ticketId: 'b', authorKind: 'staff', isInternal: true, createdAt: '2026-12-01T12:00:00Z' },
    ])
    expect(first.get('a')).toBe('2026-12-01T12:00:00Z')
    expect(first.has('b')).toBe(false)
  })

  it('has no median over nothing, never a zero', () => {
    expect(median([])).toBeNull()
    expect(median([3])).toBe(3)
    expect(median([1, 9, 2])).toBe(2)
    expect(median([1, 2, 3, 10])).toBe(2.5)
  })
})

describe('the response-time block', () => {
  it('shows production today: nothing open, no reply to time in 90 days, two closed without one', () => {
    const times = buildSupportTimes(PRODUCTION, NOW)
    expect(times.open).toBe(0)
    expect(times.oldestOpen).toBeNull()
    expect(times.overdue).toEqual([])
    expect(times.last30).toMatchObject({ created: 1, replied: 0, medianFirstReplyHours: null, slowestFirstReplyHours: null, closedWithoutReply: 1, resolved: 2 })
    expect(times.last90).toMatchObject({ created: 2, replied: 0, medianFirstReplyHours: null, closedWithoutReply: 2, resolved: 2 })
    // 1005 took about 9 days and 1004 about 42: the middle is about 26 days.
    expect(ageWords(times.last30.medianResolveHours!)).toBe('26 days')
    expect(times.targetHours).toBe(24)
  })

  it('times the first reply from when the ticket was filed, and names the slowest', () => {
    const tickets: TicketTimes[] = [
      { id: 'a', ref: 1, status: 'waiting', createdAt: '2026-12-10T10:00:00Z', resolvedAt: null, firstReplyAt: '2026-12-10T12:00:00Z' },
      { id: 'b', ref: 2, status: 'resolved', createdAt: '2026-12-11T10:00:00Z', resolvedAt: '2026-12-12T10:00:00Z', firstReplyAt: '2026-12-11T16:00:00Z' },
      { id: 'c', ref: 3, status: 'closed', createdAt: '2026-12-12T10:00:00Z', resolvedAt: '2026-12-13T16:00:00Z', firstReplyAt: '2026-12-13T16:00:00Z' },
    ]
    const times = buildSupportTimes(tickets, NOW)
    expect(times.last30).toMatchObject({ created: 3, replied: 3, medianFirstReplyHours: 6, slowestFirstReplyHours: 30, closedWithoutReply: 0, resolved: 2, medianResolveHours: 27 })
  })

  it('counts an open ticket with no reply past the target, and finds the oldest open one', () => {
    const tickets: TicketTimes[] = [
      { id: 'new', ref: 10, status: 'open', createdAt: '2026-12-14T05:21:00Z', resolvedAt: null, firstReplyAt: null },
      { id: 'late', ref: 11, status: 'in_progress', createdAt: '2026-12-12T17:21:00Z', resolvedAt: null, firstReplyAt: null },
      { id: 'answered', ref: 12, status: 'waiting', createdAt: '2026-12-01T17:21:00Z', resolvedAt: null, firstReplyAt: '2026-12-01T18:21:00Z' },
    ]
    const times = buildSupportTimes(tickets, NOW)
    expect(times.open).toBe(3)
    expect(times.oldestOpen).toEqual({ id: 'answered', ref: 12, hours: 312 })
    expect(times.awaitingFirstReply).toBe(2)
    // 12 hours is inside the 24 hour target; 48 hours is past it; a ticket that was answered is not waiting.
    expect(times.overdue).toEqual([{ id: 'late', ref: 11, hours: 48 }])
    expect(FIRST_REPLY_TARGET_HOURS).toBe(24)
  })

  it('says a length of time in words', () => {
    expect(ageWords(0.4)).toBe('under an hour')
    expect(ageWords(1.2)).toBe('1 hour')
    expect(ageWords(30)).toBe('30 hours')
    expect(ageWords(72)).toBe('3 days')
  })
})

describe('the loader', () => {
  beforeEach(() => {
    db.filters = []
    db.tickets = [
      { id: 'late', ref: 11, status: 'open', created_at: '2026-12-12T17:21:00Z', resolved_at: null },
      { id: 'done', ref: 12, status: 'resolved', created_at: '2026-12-10T10:00:00Z', resolved_at: '2026-12-10T20:00:00Z' },
    ]
    db.messages = [{ ticket_id: 'done', author_kind: 'staff', is_internal: false, created_at: '2026-12-10T13:00:00Z' }]
  })

  it('derives the first reply from the thread and returns the summary a dashboard card reads', async () => {
    expect(await loadSupportTimesSummary(NOW)).toEqual({ open: 1, oldestOpenHours: 48, medianFirstReplyHours30d: 3, overdueFirstReply: 1, targetHours: 24, available: true, href: '/admin/support' })
    // Open tickets of any age are read, not only the last 90 days; only public staff messages are asked for.
    expect(db.filters.find(([t, k]) => t === 'support_tickets' && k === 'or')![2]).toMatch(/^status\.in\.\(open,in_progress,waiting\),created_at\.gte\..+,resolved_at\.gte\./)
    expect(db.filters).toContainEqual(['support_ticket_messages', 'author_kind', 'staff'])
    expect(db.filters).toContainEqual(['support_ticket_messages', 'is_internal', false])
  })

  it('says not available, with no number, when the tickets cannot be read', async () => {
    db.tickets = new Error('down')
    expect(await loadSupportTimes(NOW)).toBeNull()
    expect(await loadSupportTimesSummary(NOW)).toEqual({ open: null, oldestOpenHours: null, medianFirstReplyHours30d: null, overdueFirstReply: null, targetHours: 24, available: false, href: '/admin/support' })
  })

  it('does not show a short count when a read comes back full', async () => {
    db.tickets = Array.from({ length: 1000 }, (_, i) => ({ id: `t${i}`, ref: i, status: 'closed', created_at: '2026-12-01T00:00:00Z', resolved_at: '2026-12-02T00:00:00Z' }))
    expect((await loadSupportTimesSummary(NOW)).available).toBe(false)
  })
})
