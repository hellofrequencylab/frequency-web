import { beforeEach, describe, expect, it, vi } from 'vitest'

// The seat itself (LIVE-4599): the two writes and the one-seat reads in lib/fifth-seat/reservations.ts,
// against a stand-in for the database. The long reads have their own file (whole-reads.test.ts) and so do
// the frozen reads (saved-reads.test.ts). What these prove: a write goes through the database function
// that saves a seat and its log line together, with the ids the caller resolved and nothing else; a
// refused write is answered, never thrown at the page; and a row this code cannot read is no seat.

vi.mock('server-only', () => ({}))

type Row = Record<string, string | null>
const db = vi.hoisted(() => ({
  seats: [] as Array<Record<string, string | null>>,
  /** What the database functions answer, in order. Each call uses one up. */
  answers: [] as Array<{ data: unknown; error: { code?: string; message: string } | null }>,
  calls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  /** Set to make every table read fail the way the database would. */
  readFails: null as null | { message: string },
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (name: string) => {
      if (name !== 'fifth_seats') throw new Error(`unexpected table ${name}`)
      const filters: Array<(row: Row) => boolean> = []
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          filters.push((row) => row[column] === value)
          return query
        },
        maybeSingle: async () => {
          if (db.readFails) return { data: null, error: db.readFails }
          const hit = db.seats.find((row) => filters.every((keep) => keep(row)))
          return { data: hit ? { ...hit } : null, error: null }
        },
      }
      return query
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      db.calls.push({ fn, args })
      const answer = db.answers.shift()
      if (!answer) throw new Error(`the stand-in has no answer left for ${fn}`)
      return answer
    },
  }),
}))

vi.mock('@/lib/metrics/people', () => ({ loadPeopleClasses: async () => ({ byProfile: new Map(), signInsRead: true }) }))

import { countSeatEvents, getSeatById, getSeatFor, releaseSeat, reserveSeat, seatPersonCard, type FifthSeat, type SeatEventCount, type SeatPerson } from './reservations'

const SEAT = '00000000-0000-4000-8000-000000000001'
const ME = 'profile-me'
const ALEX = 'profile-alex'
const AT = '2027-01-04T18:30:00.000001+00:00'

function seatRow(over: Partial<Row> = {}): Row {
  return { id: SEAT, profile_id: ME, status: 'reserved', invited_by: null, reserved_at: AT, notify_ok_at: AT, ...over }
}
const MY_SEAT: FifthSeat = { id: SEAT, profileId: ME, status: 'reserved', invitedBy: null, reservedAt: AT, notifyOkAt: AT }
const saved = (created: boolean) => ({ data: { seat_id: SEAT, created }, error: null })
const refused = (code: string) => ({ data: null, error: { code, message: 'refused by the stand-in' } })

beforeEach(() => {
  db.seats = []
  db.answers = []
  db.calls.length = 0
  db.readFails = null
  vi.restoreAllMocks()
})

describe('one seat, read by its holder or by its id', () => {
  it('finds the seat in the shape the rest of the code reads', async () => {
    db.seats = [seatRow({ invited_by: ALEX })]
    const expected: FifthSeat = { ...MY_SEAT, invitedBy: ALEX }
    expect(await getSeatFor(ME)).toEqual(expected)
    expect(await getSeatById(SEAT)).toEqual(expected)
  })

  it('answers null for a person with no seat and for an id that names no seat', async () => {
    db.seats = [seatRow()]
    expect(await getSeatFor(ALEX)).toBeNull()
    expect(await getSeatById('00000000-0000-4000-8000-000000000002')).toBeNull()
  })

  it('reads a seat that was let go as a seat: the status says what it is', async () => {
    db.seats = [seatRow({ status: 'released' })]
    expect(await getSeatFor(ME)).toEqual({ ...MY_SEAT, status: 'released' })
  })

  it('treats a row whose status this code does not know as no seat', async () => {
    db.seats = [seatRow({ status: 'waitlisted' })]
    expect(await getSeatFor(ME)).toBeNull()
    expect(await getSeatById(SEAT)).toBeNull()
  })

  it('throws when the read fails, so a failed read is never taken for an empty seat', async () => {
    db.readFails = { message: 'connection reset' }
    await expect(getSeatFor(ME)).rejects.toThrow(/fifth_seats read failed: connection reset/)
    await expect(getSeatById(SEAT)).rejects.toThrow(/fifth_seats read failed: connection reset/)
  })
})

describe('reserving', () => {
  it('saves through the one database function, naming the holder alone when nobody invited them', async () => {
    db.seats = [seatRow()]
    db.answers = [saved(true)]
    expect(await reserveSeat({ profileId: ME, invitedBy: null })).toEqual({ ok: true, seat: MY_SEAT, created: true })
    expect(db.calls).toEqual([{ fn: 'fifth_seat_reserve', args: { p_profile_id: ME } }])
  })

  it('passes the inviter when there is one, and hands back the seat as the database kept it', async () => {
    db.seats = [seatRow({ invited_by: ALEX })]
    db.answers = [saved(true)]
    expect(await reserveSeat({ profileId: ME, invitedBy: ALEX })).toEqual({ ok: true, seat: { ...MY_SEAT, invitedBy: ALEX }, created: true })
    expect(db.calls).toEqual([{ fn: 'fifth_seat_reserve', args: { p_profile_id: ME, p_invited_by: ALEX } }])
  })

  it('says nothing was created for a person who already held a seat, so nothing is sent twice', async () => {
    db.seats = [seatRow()]
    db.answers = [saved(false)]
    expect(await reserveSeat({ profileId: ME, invitedBy: ALEX })).toEqual({ ok: true, seat: MY_SEAT, created: false })
  })

  it('keeps the seat when the inviter went away between the page and the tap: it asks again with no inviter', async () => {
    db.seats = [seatRow()]
    db.answers = [refused('23503'), saved(true)]
    expect(await reserveSeat({ profileId: ME, invitedBy: ALEX })).toEqual({ ok: true, seat: MY_SEAT, created: true })
    expect(db.calls).toEqual([
      { fn: 'fifth_seat_reserve', args: { p_profile_id: ME, p_invited_by: ALEX } },
      { fn: 'fifth_seat_reserve', args: { p_profile_id: ME } },
    ])
  })

  it('answers a refused write instead of throwing it at the page, and asks once', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    db.answers = [refused('42501')]
    expect(await reserveSeat({ profileId: ME, invitedBy: ALEX })).toEqual({ ok: false })
    expect(db.calls).toHaveLength(1)
    expect(logged).toHaveBeenCalledTimes(1)
  })

  it('does not ask again for a missing account when there was no inviter to drop', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    db.answers = [refused('23503')]
    expect(await reserveSeat({ profileId: ME, invitedBy: null })).toEqual({ ok: false })
    expect(db.calls).toHaveLength(1)
    expect(logged).toHaveBeenCalledTimes(1)
  })

  it('is not ok when the database names a seat that cannot be read back, or names none', async () => {
    db.answers = [saved(true), { data: null, error: null }, { data: ['not', 'a', 'record'], error: null }]
    expect(await reserveSeat({ profileId: ME, invitedBy: null })).toEqual({ ok: false })
    expect(await reserveSeat({ profileId: ME, invitedBy: null })).toEqual({ ok: false })
    expect(await reserveSeat({ profileId: ME, invitedBy: null })).toEqual({ ok: false })
  })
})

describe('letting a seat go', () => {
  it('goes through the one database function and says a seat was let go', async () => {
    db.answers = [{ data: { seat_id: SEAT, released: true }, error: null }]
    expect(await releaseSeat(ME)).toEqual({ released: true })
    expect(db.calls).toEqual([{ fn: 'fifth_seat_release', args: { p_profile_id: ME } }])
  })

  it('says false when there was nothing to let go', async () => {
    db.answers = [{ data: { seat_id: null, released: false }, error: null }]
    expect(await releaseSeat(ME)).toEqual({ released: false })
  })

  it('says false, and throws nothing, when the write is refused', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    db.answers = [refused('42501')]
    expect(await releaseSeat(ME)).toEqual({ released: false })
    expect(logged).toHaveBeenCalledTimes(1)
  })
})

describe('how often each Fifth Seat event was recorded', () => {
  it('keeps the Fifth Seat events only, as numbers, over the days it was asked for', async () => {
    db.answers = [
      {
        data: [
          { event_type: 'fifthseat.reserve_started', events: 30, actors: 21 },
          // A count can arrive as text when it is a bigint.
          { event_type: 'fifthseat.reserved', events: '12', actors: '9' },
          { event_type: 'rsvp.created', events: 4, actors: 4 },
        ],
        error: null,
      },
    ]
    const expected = new Map<string, SeatEventCount>([
      ['fifthseat.reserve_started', { events: 30, people: 21 }],
      ['fifthseat.reserved', { events: 12, people: 9 }],
    ])
    expect(await countSeatEvents(30)).toEqual(expected)
    expect(db.calls).toEqual([{ fn: 'engagement_event_counts', args: { _days: 30 } }])
  })

  it('answers an empty count when nothing was recorded', async () => {
    db.answers = [{ data: null, error: null }]
    expect(await countSeatEvents(7)).toEqual(new Map())
  })

  it('reports the missing activity function separately from an empty activity log', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      db.answers = [{ data: null, error: { code: 'PGRST202', message: 'function missing' } }]
      expect(await countSeatEvents(7)).toBeNull()
      expect(warning).toHaveBeenCalledWith('[fifth-seat] Activity counts unavailable', 'PGRST202')
    } finally {
      warning.mockRestore()
    }
  })

  it('keeps permission denials on the error path', async () => {
    db.answers = [{ data: null, error: { code: '42501', message: 'permission denied' } }]
    await expect(countSeatEvents(7)).rejects.toThrow('permission denied')
  })

  it('throws when the counts cannot be read, so a failed read is never shown as zero', async () => {
    db.answers = [{ data: null, error: { message: 'statement timeout' } }]
    await expect(countSeatEvents(30)).rejects.toThrow(/engagement_event_counts failed: statement timeout/)
  })
})

describe('what of a person a page may show', () => {
  it('hands a page the name, the handle and the picture, and nothing else', () => {
    const person: SeatPerson = {
      id: ALEX,
      name: 'Alex Example',
      handle: 'alex',
      avatarUrl: null,
      joinedAt: '2027-01-02T00:00:00+00:00',
      isStaff: true,
      listed: false,
      suspended: false,
    }
    const card = seatPersonCard(person)
    expect(card).toEqual({ name: 'Alex Example', handle: 'alex', avatarUrl: null })
    expect(Object.keys(card).sort()).toEqual(['avatarUrl', 'handle', 'name'])
  })
})
