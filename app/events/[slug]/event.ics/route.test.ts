import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeDb } from '@/test/fixtures/events-fake-db'

const fx = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => fakeDb(fx.tables) }))
import { GET } from './route'

const download = async () =>
  (await GET(new NextRequest('http://localhost/events/sample/event.ics'), { params: Promise.resolve({ slug: 'sample' }) })).text()

beforeEach(() => {
  fx.tables = {
    events: [{
      id: 'event-1', slug: 'sample', title: 'Sample Studio night', status: 'published', visibility: 'public',
      starts_at: '2027-01-15T19:00:00Z', ends_at: '2027-01-15T21:00:00Z', time_zone: 'America/Los_Angeles',
      is_cancelled: false, recurrence_type: 'none', parent_event_id: null, hide_address: false,
    }],
  }
})

describe('the calendar file follows the event', () => {
  it('a moved date keeps the UID and carries the new start and end', async () => {
    const before = await download()
    expect(before).toContain('DTSTART:20270116T030000Z')
    Object.assign(fx.tables.events[0], { starts_at: '2027-01-22T18:00:00Z', ends_at: '2027-01-22T20:00:00Z' })
    const after = await download()
    expect(after).toContain('DTSTART:20270123T020000Z')
    expect(after).toContain('DTEND:20270123T040000Z')
    expect(after).not.toContain('20270116T030000Z')
    expect(after.match(/UID:.*/)?.[0]).toBe(before.match(/UID:.*/)?.[0])
  })

  it('a cancelled event says so', async () => {
    expect(await download()).not.toContain('STATUS:CANCELLED')
    fx.tables.events[0].is_cancelled = true
    expect(await download()).toContain('STATUS:CANCELLED')
  })

  it('one moved and one cancelled date of a series: the new date is in the file, both old slots are out', async () => {
    vi.useFakeTimers({ now: new Date('2027-01-10T00:00:00Z'), toFake: ['Date'] })
    try {
      const anchor = fx.tables.events[0]
      Object.assign(anchor, { recurrence_type: 'weekly', recurrence_until: '2027-02-06T00:00:00Z' })
      const date = (id: string, starts_at: string, extra = {}) => ({
        ...anchor, id, slug: id, starts_at, ends_at: null, recurrence_type: 'none', recurrence_until: null, parent_event_id: 'event-1', ...extra,
      })
      fx.tables.events.push(
        date('moved', '2027-01-23T17:00:00Z'),
        date('off', '2027-01-29T19:00:00Z', { is_cancelled: true }),
        date('kept', '2027-02-05T19:00:00Z'),
      )
      const file = await download()
      expect(file.match(/^EXDATE.*$/gm)).toEqual([
        expect.stringContaining('20270122T190000'), expect.stringContaining('20270129T190000')])
      expect(file.match(/^UID:.*$/gm)?.map((l) => l.trim())).toEqual(['UID:event-1@frequency', 'UID:moved@frequency'])
      expect(file).toContain('DTSTART:20270124T010000Z')
      // The moved date became private: its slot stays out and nothing about it is printed.
      fx.tables.events[1].visibility = 'circle_only'
      const later = await download()
      expect(later).not.toContain('UID:moved')
      expect(later.match(/^EXDATE.*$/gm)).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a removed event has no file, like its page', async () => {
    fx.tables.events[0].removed_at = '2027-01-01T00:00:00Z'
    expect(await download()).toBe('Event not found')
  })
})

it('excludes non-public occurrences and preserves local time across the spring clock change', async () => {
  vi.useFakeTimers({ now: new Date('2027-03-01T00:00:00Z'), toFake: ['Date'] })
  try {
    const anchor = fx.tables.events[0]
    Object.assign(anchor, { starts_at: '2027-03-07T19:00:00Z', ends_at: null, recurrence_type: 'weekly', recurrence_until: '2027-04-12T00:00:00Z' })
    const date = (day: string, extra: Record<string, string> = {}) => ({
      ...anchor, id: day, slug: day, starts_at: day + 'T19:00:00Z', recurrence_type: 'none', recurrence_until: null, parent_event_id: 'event-1', ...extra,
    })
    fx.tables.events.push(date('2027-03-14'), date('2027-03-21', { status: 'draft' }),
      date('2027-03-28', { visibility: 'circle_only' }), date('2027-04-04', { visibility: 'unlisted' }),
      date('2027-04-05', { title: 'Secret meeting', visibility: 'unlisted', location: 'A private home' }))
    const file = await download()
    expect(file).toContain('DTSTART;TZID=America/Los_Angeles:20270307T190000')
    expect(file).not.toContain('Secret meeting')
    expect(file).not.toContain('A private home')
    const dates = file.match(/^EXDATE.*$/gm) ?? []
    expect(dates).toEqual(['20270321', '20270328', '20270404', '20270411'].map(day => expect.stringContaining(day + 'T190000')))
  } finally { vi.useRealTimers() }
})

it('masks the event if its publication state is unavailable', async () => {
  Object.assign(fx.tables.events[0], { status: null, location: 'Private address', description: 'Private description' })
  const file = await download()
  expect(file).toContain('SUMMARY:Private event')
  expect(file).not.toContain('Private address')
  expect(file).not.toContain('Sample Studio night')
})
