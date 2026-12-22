import { beforeEach, describe, expect, it, vi } from 'vitest'

// Reading a whole table (LIVE-4599): the long reads in lib/fifth-seat/reservations.ts, against a stand-in
// that answers the way the database's REST door does. It filters, orders, counts what matched and then
// hands back at most `cap` rows, whatever a request asked for. What these prove: a read is whole and in
// order, it cannot be shifted by a row that moves or goes while it runs, and it never ends on a guess.

vi.mock('server-only', () => ({}))

type Row = Record<string, string | null>
const door = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, string | null>>>,
  /** The most rows one request gets back. The real default is 1,000. */
  cap: 1000,
  /** False makes the door stop saying how many rows matched. */
  counts: true,
  requests: [] as string[],
  /** Runs before each request is answered, with how many came before it: a change made mid-read. */
  between: null as null | ((before: number) => void),
  fail: null as null | { message: string },
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (name: string) => {
      const filters: Array<(row: Row) => boolean> = []
      const orders: string[] = []
      let limit = Infinity
      let wantsCount = false
      const query = {
        select: (_columns: string, options?: { count?: string }) => {
          wantsCount = options?.count === 'exact'
          return query
        },
        eq: (column: string, value: string) => {
          filters.push((row) => row[column] === value)
          return query
        },
        in: (column: string, values: string[]) => {
          filters.push((row) => values.includes(row[column] ?? ''))
          return query
        },
        // The one shape the record sends: rows after (time, id) in the order (time, id).
        or: (filter: string) => {
          const match = /^(\w+)\.gt\."([^"]+)",and\(\1\.eq\."\2",id\.gt\.([0-9a-z-]+)\)$/.exec(filter)
          if (!match) throw new Error(`the stand-in does not read this filter: ${filter}`)
          const [, column, at, id] = match
          filters.push((row) => (row[column] ?? '') > at || (row[column] === at && (row.id ?? '') > id))
          return query
        },
        order: (column: string) => {
          orders.push(column)
          return query
        },
        limit: (count: number) => {
          limit = count
          return query
        },
        then: (resolve: (answer: unknown) => void) => {
          door.between?.(door.requests.length)
          door.requests.push(name)
          if (door.fail) return resolve({ data: null, count: null, error: door.fail })
          const matched = (door.tables[name] ?? []).filter((row) => filters.every((keep) => keep(row)))
          matched.sort((a, b) => {
            for (const column of orders) {
              const left = a[column] ?? ''
              const right = b[column] ?? ''
              if (left !== right) return left < right ? -1 : 1
            }
            return 0
          })
          resolve({ data: matched.slice(0, Math.min(limit, door.cap)).map((row) => ({ ...row })), count: wantsCount && door.counts ? matched.length : null, error: null })
        },
      }
      return query
    },
  }),
}))

/** What the people read answers: the class of each holder, and whether the sign-in records could be read. */
const people = vi.hoisted(() => ({ byProfile: new Map<string, string>(), signInsRead: true }))
vi.mock('@/lib/metrics/people', () => ({ loadPeopleClasses: async () => ({ byProfile: people.byProfile, signInsRead: people.signInsRead }) }))

import { listClassedSeats, listSeatEvents, listSeatsInvitedBy, loadSeatPeople, type ClassedSeat, type FifthSeatEvent } from './reservations'

// Fixed-width text, so the stand-in can order times and ids as plain text the way the database orders them.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const at = (n: number) => `2027-01-04T00:00:00.${String(n).padStart(6, '0')}+00:00`

function seatRow(n: number, over: Partial<Row> = {}): Row {
  return { id: id(n), profile_id: id(900000 + n), status: 'reserved', invited_by: null, reserved_at: at(n), notify_ok_at: at(n), ...over }
}
function line(n: number, over: Partial<Row> = {}): Row {
  return { id: id(n), seat_id: id(500000 + n), kind: 'reserved', actor_profile_id: null, created_at: at(n), ...over }
}
const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1)

beforeEach(() => {
  door.tables = {}
  door.cap = 1000
  door.counts = true
  door.requests.length = 0
  door.between = null
  door.fail = null
  people.byProfile = new Map()
  people.signInsRead = true
})

describe('the whole log', () => {
  it('reads every line in order across pages, and asks no more often than it needs to', async () => {
    door.tables.fifth_seat_events = range(2500).map((n) => line(n)).reverse()
    const lines = await listSeatEvents()
    expect(lines.map((entry) => entry.id)).toEqual(range(2500).map(id))
    expect(door.requests).toHaveLength(3)
  })

  it('hands back each line in the shape a read at a cut-off replays', async () => {
    door.tables.fifth_seat_events = [line(1, { actor_profile_id: id(900001) }), line(2, { kind: 'released' })]
    const expected: FifthSeatEvent[] = [
      { id: id(1), seatId: id(500001), kind: 'reserved', actorProfileId: id(900001), createdAt: at(1) },
      { id: id(2), seatId: id(500002), kind: 'released', actorProfileId: null, createdAt: at(2) },
    ]
    expect(await listSeatEvents()).toEqual(expected)
  })

  it('answers a short log in one request', async () => {
    door.tables.fifth_seat_events = range(7).map((n) => line(n))
    expect(await listSeatEvents()).toHaveLength(7)
    expect(door.requests).toHaveLength(1)
  })

  it('neither skips nor repeats a line when a page ends inside a run of lines stamped at the same instant', async () => {
    // Lines 900 to 1,400 share one instant, so the first page of 1,000 ends in the middle of them.
    door.tables.fifth_seat_events = range(2000).map((n) => line(n, { created_at: n >= 900 && n <= 1400 ? at(900) : at(n) }))
    const ids = (await listSeatEvents()).map((entry) => entry.id)
    expect(ids).toHaveLength(2000)
    expect(new Set(ids).size).toBe(2000)
    expect(ids.slice(899, 1400)).toEqual(range(2000).slice(899, 1400).map(id))
  })

  it('is still whole when the server hands back fewer rows than a page asks for', async () => {
    door.cap = 300
    door.tables.fifth_seat_events = range(2500).map((n) => line(n))
    expect((await listSeatEvents()).map((entry) => entry.id)).toEqual(range(2500).map(id))
  })

  it('is still whole when the server does not say how many rows matched: only an empty page ends it', async () => {
    door.counts = false
    door.cap = 300
    door.tables.fifth_seat_events = range(700).map((n) => line(n))
    expect(await listSeatEvents()).toHaveLength(700)
    // Three pages of rows, then the empty one that says so.
    expect(door.requests).toHaveLength(4)
  })

  it('refuses a read that is too long, and never returns a part of it', async () => {
    door.cap = 10
    door.tables.fifth_seat_events = range(401).map((n) => line(n))
    await expect(listSeatEvents()).rejects.toThrow(/fifth_seat_events read needs more than 40 pages/)
  })

  it('reads exactly as many lines as its pages can carry', async () => {
    door.cap = 10
    door.tables.fifth_seat_events = range(400).map((n) => line(n))
    expect(await listSeatEvents()).toHaveLength(400)
  })

  it('throws when a page fails, whichever page it is', async () => {
    door.tables.fifth_seat_events = range(2500).map((n) => line(n))
    door.between = (before) => {
      if (before === 1) door.fail = { message: 'connection lost' }
    }
    await expect(listSeatEvents()).rejects.toThrow(/fifth_seat_events read failed: connection lost/)
  })

  it('leaves out a line whose kind it does not know, and goes on', async () => {
    door.tables.fifth_seat_events = [line(1), line(2, { kind: 'teleported' }), line(3, { kind: 'released' })]
    expect((await listSeatEvents()).map((entry) => entry.kind)).toEqual(['reserved', 'released'])
  })
})

describe('every seat', () => {
  it('reads every seat, first in line first', async () => {
    door.tables.fifth_seats = range(2300).map((n) => seatRow(n)).reverse()
    const { seats } = await listClassedSeats()
    expect(seats.map((seat) => seat.id)).toEqual(range(2300).map(id))
  })

  it('gives each seat the class of its holder, null when none is on record, and says when the sign-in records were not read', async () => {
    door.tables.fifth_seats = [seatRow(1), seatRow(2, { invited_by: id(900001) })]
    people.byProfile.set(id(900001), 'real')
    people.signInsRead = false
    const expected: ClassedSeat[] = [
      { id: id(1), profileId: id(900001), status: 'reserved', invitedBy: null, reservedAt: at(1), notifyOkAt: at(1), personClass: 'real' },
      { id: id(2), profileId: id(900002), status: 'reserved', invitedBy: id(900001), reservedAt: at(2), notifyOkAt: at(2), personClass: null },
    ]
    expect(await listClassedSeats()).toEqual({ seats: expected, signInsRead: false })
  })

  it('skips nobody when an account is removed while the read runs', async () => {
    door.tables.fifth_seats = range(2300).map((n) => seatRow(n))
    // After the first page is read, a seat from that page goes. Read by row number, the second page would
    // start one row late and seat 1,001 would be skipped without a sign.
    door.between = (before) => {
      if (before === 1) door.tables.fifth_seats = door.tables.fifth_seats.filter((row) => row.id !== id(5))
    }
    const ids = (await listClassedSeats()).seats.map((seat) => seat.id)
    expect(ids).toContain(id(1001))
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toHaveLength(2300)
  })

  it('meets a seat that comes back mid-read once, as it is now, at its new place in line', async () => {
    door.tables.fifth_seats = range(2300).map((n) => seatRow(n, n === 7 ? { status: 'released' } : {}))
    // After the first page, seat 7 comes back: reserved again, with a new place at the end of the line.
    door.between = (before) => {
      if (before === 1) {
        door.tables.fifth_seats = door.tables.fifth_seats.map((row) => (row.id === id(7) ? { ...row, status: 'reserved', reserved_at: at(999999) } : row))
      }
    }
    const { seats } = await listClassedSeats()
    const sevens = seats.filter((seat) => seat.id === id(7))
    expect(sevens).toHaveLength(1)
    expect(sevens[0]).toMatchObject({ status: 'reserved', reservedAt: at(999999) })
    expect(seats[seats.length - 1].id).toBe(id(7))
    expect(seats).toHaveLength(2300)
    expect(seats.map((seat) => seat.id)).toContain(id(1001))
  })

  it('refuses a read that is too long', async () => {
    door.cap = 5
    door.tables.fifth_seats = range(201).map((n) => seatRow(n))
    await expect(listClassedSeats()).rejects.toThrow(/fifth_seats read needs more than 40 pages/)
  })
})

describe('a read that fits in one request', () => {
  it('names every person asked for, across more ids than one request carries', async () => {
    door.tables.profiles = range(450).map((n) => ({
      id: id(n), display_name: `Person ${n}`, handle: `p${n}`, avatar_url: null, created_at: at(n), web_role: 'member', directory_visible: 'true', ghost_mode: null, suspended_at: null,
    }))
    const people = await loadSeatPeople(range(450).map(id))
    expect(people.size).toBe(450)
    expect(door.requests).toHaveLength(3)
  })

  it('refuses a short answer about people instead of quietly naming fewer of them', async () => {
    door.cap = 50
    door.tables.profiles = range(120).map((n) => ({
      id: id(n), display_name: `Person ${n}`, handle: `p${n}`, avatar_url: null, created_at: at(n), web_role: 'member', directory_visible: 'true', ghost_mode: null, suspended_at: null,
    }))
    await expect(loadSeatPeople(range(120).map(id))).rejects.toThrow(/profiles read came back short: 50 of 120 rows/)
  })

  it('lists who arrived on a link, and refuses a short answer there too', async () => {
    door.tables.fifth_seats = range(30).map((n) => seatRow(n, { invited_by: n % 2 ? id(77) : null }))
    expect(await listSeatsInvitedBy(id(77))).toHaveLength(15)
    door.cap = 4
    await expect(listSeatsInvitedBy(id(77))).rejects.toThrow(/fifth_seats read came back short: 4 of 15 rows/)
  })
})
