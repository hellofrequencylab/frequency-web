import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { fakeDb } from '@/test/fixtures/events-fake-db'
import { leaveSeat } from './leave-seat'
import { setRsvp } from './rsvp-depth'

// The branch logic, in memory. The same statements are raced on a real Postgres in
// test/local-db/events_seat_races.py, which is where "exactly one" is actually decided.

type Client = SupabaseClient<Database>
const seat = (status: string, approval = 'none') => ({ id: 'r1', event_id: 'e1', profile_id: 'p1', status, approval_status: approval, plus_ones: 2 })
const GOING = { status: 'going', approval_status: 'none' }

describe('leaveSeat', () => {
  it('two calls that both read "going" free the seat once', async () => {
    const db = fakeDb({ event_rsvps: [seat('going')] }) as unknown as Client
    const first = await leaveSeat(db, 'r1', GOING, { status: 'not_going', plus_ones: 0 })
    const second = await leaveSeat(db, 'r1', GOING, { status: 'not_going', plus_ones: 0 })
    expect([first.freed, second.freed]).toEqual([true, false])
    expect(second.error).toBeNull()
  })

  it('someone promoted while they were leaving still leaves, and their seat counts as freed', async () => {
    const tables = { event_rsvps: [seat('waitlist')] }
    let promoted = false
    const db = fakeDb(tables, {
      beforeUpdate: () => {
        if (!promoted) tables.event_rsvps[0].status = 'going'
        promoted = true
      },
    }) as unknown as Client
    const left = await leaveSeat(db, 'r1', { status: 'waitlist', approval_status: 'none' }, { status: 'not_going' })
    expect(left).toEqual({ freed: true, error: null })
    expect(tables.event_rsvps[0].status).toBe('not_going')
  })

  it('leaving the waitlist, or withdrawing a pending request, frees nothing', async () => {
    const waiting = fakeDb({ event_rsvps: [seat('waitlist')] }) as unknown as Client
    expect((await leaveSeat(waiting, 'r1', { status: 'waitlist', approval_status: 'none' }, { status: 'not_going' })).freed).toBe(false)
    const asking = fakeDb({ event_rsvps: [seat('going', 'pending')] }) as unknown as Client
    expect((await leaveSeat(asking, 'r1', { status: 'going', approval_status: 'pending' }, { status: 'not_going' })).freed).toBe(false)
  })
})

describe('setRsvp: one row per person, without an upsert the index refuses', () => {
  it('a first answer inserts and the same answer again updates that row', async () => {
    const tables: Record<string, Record<string, unknown>[]> = { event_rsvps: [] }
    const db = fakeDb(tables) as unknown as Client
    const ask = { eventId: 'e1', profileId: 'p1', status: 'going' as const, approvalStatus: 'pending' as const }
    const a = await setRsvp(db, ask)
    const b = await setRsvp(db, { ...ask, plusOneNames: [' Sam ', ''] })
    expect(a?.id).toBe(b?.id)
    expect(tables.event_rsvps).toHaveLength(1)
    expect(tables.event_rsvps[0]).toMatchObject({ approval_status: 'pending', plus_ones: 1, plus_one_names: ['Sam'] })
  })

  it('never writes an approval onto an existing row', async () => {
    const tables = { event_rsvps: [seat('going', 'pending')] }
    await setRsvp(fakeDb(tables) as unknown as Client, { eventId: 'e1', profileId: 'p1', status: 'going', approvalStatus: 'approved' })
    expect(tables.event_rsvps[0].approval_status).toBe('pending')
  })
})
