import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeDb } from '@/test/fixtures/events-fake-db'
import { GET as personal } from '@/app/events/calendar/[token]/route'
import { GET as team } from '@/app/calendar/private/[token]/route'

const fx = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  feed: vi.fn(), tasks: vi.fn(),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  from(table: string) {
    const q = fakeDb(fx.tables).from(table)
    // Support the calendar routes' explicit IS NULL filter on fixture records.
    return Object.assign(q, { is: (column: string, value: null) => q.eq(column, value) })
  },
  rpc: fx.feed,
}) }))
vi.mock('@/lib/calendar/bookings-store', () => ({ listCalendarBookingsForSync: async () => ({ bookings: [], timeZone: 'UTC' }) }))
vi.mock('@/lib/crm/tasks', () => ({ listTasks: fx.tasks, listTasksInPlans: async () => [] }))
const memberKey = 'a'.repeat(64)
const teamKey = 'b'.repeat(32)
const read = (handler: typeof personal, token: string) => handler(new NextRequest('http://localhost/'), { params: Promise.resolve({ token }) })
beforeEach(() => {
  vi.resetAllMocks()
  fx.tables = {
    event_calendar_follows: [{ id: 'follow', token: memberKey }],
    events: [{ id: 'one', status: 'published', removed_at: null, is_cancelled: false }],
    space_calendar_private_feeds: [{ space_id: 'studio', token: teamKey, revoked_at: null }],
    spaces: [{ id: 'studio', status: 'active', time_zone: 'America/Los_Angeles' }],
  }
  fx.feed.mockResolvedValue({ data: [], error: null })
  fx.tasks.mockResolvedValue([])
})
it('distinguishes an empty private calendar from a revoked one on the next request', async () => {
  const first = await read(personal, memberKey)
  expect(first.status).toBe(200)
  expect(first.headers.get('cache-control')).toBe('private, no-store')
  expect(first.headers.get('x-robots-tag')).toContain('noindex')
  fx.tables.event_calendar_follows[0].token = 'c'.repeat(64)
  const old = await read(personal, memberKey)
  expect(old.status).toBe(404)
  expect(old.headers.get('cache-control')).toContain('no-store')
  expect(fx.feed).toHaveBeenCalledTimes(1)
})
it('drops a returned-to-draft event and venue even when the RSVP still exists', async () => {
  fx.feed.mockResolvedValue({ data: [{
    id: 'one', slug: 'one', title: 'Small workshop', location: 'Private venue', description: null,
    starts_at: '2027-07-11T18:00:00Z', ends_at: null, time_zone: 'America/Los_Angeles', is_cancelled: false,
  }] })
  const active = await (await read(personal, memberKey)).text()
  expect(active).toContain('Private venue')
  expect(active).toContain('DTSTART:20270712T010000Z')
  fx.tables.events[0].status = 'draft'
  expect(await (await read(personal, memberKey)).text()).not.toContain('BEGIN:VEVENT')
})
it('denies a revoked team feed and a suspended Space before reading tasks', async () => {
  expect((await read(team, teamKey)).status).toBe(200)
  fx.tables.spaces[0].status = 'suspended'
  expect((await read(team, teamKey)).status).toBe(404)
  fx.tables.spaces[0].status = 'active'
  fx.tables.space_calendar_private_feeds[0].revoked_at = '2026-12-29'
  expect((await read(team, teamKey)).status).toBe(404)
  expect(fx.tasks).toHaveBeenCalledTimes(1)
})
