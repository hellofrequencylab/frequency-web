import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fixtures/events-fake-db'

// LIVE-4627: raising the size moves people up, in order, until full. The real promotion runs on in-memory
// tables; `beforeUpdate` stands in for the capacity trigger's part when a newcomer gets there first.
type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  told: [] as string[],
  planLimit: Infinity,
  later: null as null | (() => Promise<void>),
}))
const going = (id = 'event-a') => fx.tables.event_rsvps.filter((r) => r.event_id === id && r.status === 'going')
vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({ after: (run: () => Promise<void>) => { fx.later = run } }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => fakeDb(fx.tables) }))
vi.mock('@/lib/events/waitlist-notify', () => ({ notifyPromotedSeat: async (seat: { rsvpId: string }) => { fx.told.push(seat.rsvpId) } }))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkEventGuestMeter: async (id: string) => ({ ok: going(id).length < fx.planLimit }) }))
import { capacityRose, fillFromWaitlist, fillWaitlistsLater } from './waitlist-fill'

const db = () => fakeDb(fx.tables) as never
const event = (over: Row = {}): Row => ({ id: 'event-a', parent_event_id: null, is_cancelled: false, starts_at: '2099-01-01T19:00:00Z', ends_at: null, time_zone: null, details: null, capacity: 3, join_mode: 'rsvp', price_cents: null, ...over })
const waiting = (n: number, over: Row = {}): Row => ({ id: `w${n}`, event_id: 'event-a', profile_id: `p${n}`, guest_email: null, status: 'waitlist', approval_status: 'none', waitlisted_at: `${n}`, created_at: `${n}`, ...over })

beforeEach(() => {
  fx.told = []
  fx.planLimit = Infinity
  fx.later = null
  fx.tables = {
    events: [event()],
    event_ticket_types: [],
    event_rsvps: [waiting(3), waiting(1), waiting(2), { ...waiting(0), id: 'g0', status: 'going' }],
  }
})

describe('fillFromWaitlist', () => {
  it('moves people up in queue order until full, and tells each one once', async () => {
    expect(await fillFromWaitlist(db(), 'event-a')).toBe(2)
    expect(fx.told).toEqual(['w1', 'w2'])
    expect(going()).toHaveLength(3)
    expect(await fillFromWaitlist(db(), 'event-a')).toBe(0)
  })
  it('two runs at once share the seats and never tell anyone twice', async () => {
    fx.tables.events = [event({ capacity: null })]
    await Promise.all([fillFromWaitlist(db(), 'event-a'), fillFromWaitlist(db(), 'event-a')])
    expect([...fx.told].sort()).toEqual(['w1', 'w2', 'w3'])
  })
  it('stops when newcomers fill the room first', async () => {
    fx.tables.event_rsvps.push({ ...waiting(8), id: 'n1', status: 'going' }, { ...waiting(9), id: 'n2', status: 'going' })
    expect(await fillFromWaitlist(db(), 'event-a')).toBe(0)
    expect(fx.told).toEqual([])
  })
  it('skips a request the host has not answered, and stops at the plan limit', async () => {
    fx.tables.event_rsvps = [waiting(1, { approval_status: 'pending' }), waiting(2), waiting(3)]
    fx.planLimit = 1
    expect(await fillFromWaitlist(db(), 'event-a')).toBe(1)
    expect(fx.told).toEqual(['w2'])
  })
  it('gives nothing away on a cancelled, finished or ticketed event', async () => {
    for (const over of [{ is_cancelled: true }, { starts_at: '2020-01-01T19:00:00Z' }, { join_mode: 'auto', price_cents: 2000 }]) {
      fx.tables.events = [event(over)]
      expect(await fillFromWaitlist(db(), 'event-a')).toBe(0)
    }
    fx.tables.events = [event({ join_mode: 'auto' })]
    fx.tables.event_ticket_types = [{ id: 't1', event_id: 'event-a', active: true }]
    expect(await fillFromWaitlist(db(), 'event-a')).toBe(0)
  })
})

describe('a raise', () => {
  it('is more seats, or no limit where there was one', () => {
    expect([capacityRose(5, 6), capacityRose(5, null), capacityRose(5, 5), capacityRose(5, 4), capacityRose(null, 9), capacityRose(undefined, 9)])
      .toEqual([true, true, false, false, false, false])
  })
  it('reaches the other dates of a series, after they have the new size', async () => {
    fx.tables.events = [event({ capacity: 1 }), event({ id: 'date-2', parent_event_id: 'event-a', capacity: 0 })]
    fx.tables.event_rsvps = [waiting(1), waiting(2, { event_id: 'date-2' })]
    const written = Promise.resolve().then(() => { fx.tables.events[1].capacity = 1 })
    fillWaitlistsLater(db(), 'event-a', { anchorId: 'event-a', written })
    await fx.later?.()
    expect(fx.told).toEqual(['w1', 'w2'])
  })
})
