import { describe, expect, it } from 'vitest'
import { isTrackedEvent } from '@/lib/analytics/events'
import type { PersonClass } from '@/lib/metrics/core'
import { RESERVE_TEST_TARGET, type SeatTally } from './core'
import type { ClassedSeat, SeatEventCount } from './reservations'
import { MAX_FILLED_DAYS, RESERVED_EVENT, RESERVE_STARTED_EVENT, recentSeats, startedAndFinished, tallyFifthSeats } from './tally'

const DAY_MS = 24 * 60 * 60 * 1000
/** Noon in Pacific time on December 1. */
const NOON = '2026-12-01T20:00:00Z'
const NOW = new Date(NOON)

/** One seat. Every holder is an invented person: `seat('alex', 'real')` is profile-alex holding seat-alex. */
function seat(holder: string, personClass: PersonClass | null, over: Partial<ClassedSeat> = {}): ClassedSeat {
  return {
    id: `seat-${holder}`,
    profileId: `profile-${holder}`,
    status: 'reserved',
    invitedBy: null,
    reservedAt: NOON,
    notifyOkAt: null,
    personClass,
    ...over,
  }
}

const cameOn = (holder: string) => ({ invitedBy: `profile-${holder}` })
const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0)

describe('the number that counts', () => {
  it('a real, a staff, a test and an unconfirmed reservation show a count of 1', () => {
    const tally = tallyFifthSeats([seat('alex', 'real'), seat('jordan', 'staff'), seat('sam', 'test'), seat('riley', 'unconfirmed')], NOW)
    const byClass: SeatTally = { real: 1, staff: 1, test: 1, system: 0, unconfirmed: 1, unknown: 0 }
    expect(tally.real).toBe(1)
    expect(tally.byClass).toEqual(byClass)
    // The other three are shown beside the number, never inside it.
    expect(tally.beside).toBe(3)
    expect(tally.held).toBe(4)
    expect(tally.progress).toEqual({ target: RESERVE_TEST_TARGET, percent: 0, remaining: RESERVE_TEST_TARGET - 1, met: false })
    expect(tally.letGo).toEqual({ all: 0, real: 0 })
  })

  it('does not count a real seat that was let go, and shows it in let go', () => {
    const tally = tallyFifthSeats(
      [seat('alex', 'real'), seat('jordan', 'real', { status: 'released' }), seat('sam', 'staff', { status: 'released' })],
      NOW,
    )
    expect(tally.real).toBe(1)
    expect(tally.held).toBe(1)
    expect(tally.letGo).toEqual({ all: 2, real: 1 })
    expect(sum(tally.byDay.map((row) => row.reserved))).toBe(1)
    expect(sum(tally.byInviter.map((row) => row.seats))).toBe(1)
  })

  it('shows a holder with no class on record as unknown and does not count them', () => {
    const tally = tallyFifthSeats([seat('alex', null)], NOW)
    expect(tally.real).toBe(0)
    expect(tally.byClass.unknown).toBe(1)
    expect(tally.beside).toBe(1)
    expect(tally.byDay).toEqual([])
    expect(tally.byInviter).toEqual([{ inviterId: null, seats: 0 }])
  })

  it('counts a paid seat, and leaves a refunded one out of the count and out of let go', () => {
    const tally = tallyFifthSeats([seat('alex', 'real', { status: 'paid' }), seat('jordan', 'real', { status: 'refunded' })], NOW)
    expect(tally.real).toBe(1)
    expect(tally.held).toBe(1)
    expect(tally.letGo).toEqual({ all: 0, real: 0 })
  })

  it('reads 100 percent only once the line is reached', () => {
    const people = (count: number) => Array.from({ length: count }, (_, i) => seat(`person-${i}`, 'real'))
    expect(tallyFifthSeats(people(RESERVE_TEST_TARGET - 1), NOW).progress).toEqual({ target: RESERVE_TEST_TARGET, percent: 99, remaining: 1, met: false })
    expect(tallyFifthSeats(people(RESERVE_TEST_TARGET), NOW).progress).toEqual({ target: RESERVE_TEST_TARGET, percent: 100, remaining: 0, met: true })
    expect(tallyFifthSeats(people(RESERVE_TEST_TARGET + 5), NOW).progress).toEqual({ target: RESERVE_TEST_TARGET, percent: 100, remaining: 0, met: true })
  })

  it('has nothing to show for no seats at all', () => {
    const tally = tallyFifthSeats([], NOW)
    expect(tally.real).toBe(0)
    expect(tally.held).toBe(0)
    expect(tally.byDay).toEqual([])
    expect(tally.inviters).toEqual({ count: 0, middle: null })
  })
})

describe('by day', () => {
  it('puts a reservation made late in the evening Pacific time on that day, not the next UTC day', () => {
    // 11:30 at night on December 21 in Pacific time is already December 22 in UTC.
    const winter = tallyFifthSeats([seat('alex', 'real', { reservedAt: '2026-12-22T07:30:00Z' })], new Date('2026-12-22T07:45:00Z'))
    expect(winter.byDay).toEqual([{ day: '2026-12-21', reserved: 1, total: 1 }])

    // In summer the Pacific day ends an hour earlier in UTC: one second before midnight, then midnight.
    const summer = tallyFifthSeats(
      [seat('jordan', 'real', { reservedAt: '2026-07-02T06:59:59Z' }), seat('sam', 'real', { reservedAt: '2026-07-02T07:00:00Z' })],
      new Date('2026-07-02T07:00:00Z'),
    )
    expect(summer.byDay).toEqual([
      { day: '2026-07-01', reserved: 1, total: 1 },
      { day: '2026-07-02', reserved: 1, total: 2 },
    ])
  })

  it('lists every day from the first reservation through today, with a zero on a quiet day and a running total', () => {
    const tally = tallyFifthSeats(
      [
        seat('alex', 'real', { reservedAt: '2026-12-01T20:00:00Z' }),
        seat('jordan', 'real', { reservedAt: '2026-12-02T03:00:00Z' }),
        seat('sam', 'staff', { reservedAt: '2026-12-02T20:00:00Z' }),
        seat('riley', 'real', { status: 'released', reservedAt: '2026-12-02T21:00:00Z' }),
        seat('casey', 'real', { reservedAt: '2026-12-03T20:00:00Z' }),
      ],
      // Late in the evening of December 5 in Pacific time.
      new Date('2026-12-06T07:59:00Z'),
    )
    expect(tally.everyDayListed).toBe(true)
    expect(tally.byDay).toEqual([
      { day: '2026-12-01', reserved: 2, total: 2 },
      { day: '2026-12-02', reserved: 0, total: 2 },
      { day: '2026-12-03', reserved: 1, total: 3 },
      { day: '2026-12-04', reserved: 0, total: 3 },
      { day: '2026-12-05', reserved: 0, total: 3 },
    ])
    expect(tally.byDay.at(-1)?.total).toBe(tally.real)
  })

  it('leaves quiet days out once the table would run past its limit, and says so', () => {
    const seats = [seat('alex', 'real', { reservedAt: NOON }), seat('jordan', 'real', { reservedAt: new Date(NOW.getTime() + 2 * DAY_MS).toISOString() })]

    const atLimit = tallyFifthSeats(seats, new Date(NOW.getTime() + (MAX_FILLED_DAYS - 1) * DAY_MS))
    expect(atLimit.everyDayListed).toBe(true)
    expect(atLimit.byDay).toHaveLength(MAX_FILLED_DAYS)

    const pastLimit = tallyFifthSeats(seats, new Date(NOW.getTime() + MAX_FILLED_DAYS * DAY_MS))
    expect(pastLimit.everyDayListed).toBe(false)
    expect(pastLimit.byDay).toEqual([
      { day: '2026-12-01', reserved: 1, total: 1 },
      { day: '2026-12-03', reserved: 1, total: 2 },
    ])
  })

  it('stops on a reserved time it cannot read rather than leave a day one short', () => {
    expect(() => tallyFifthSeats([seat('alex', 'real', { reservedAt: 'not a time' })], NOW)).toThrow(/cannot be read/)
  })
})

describe('by inviter', () => {
  it('counts only real seats that hold a place, by whose link they came on, with one row for no link', () => {
    const tally = tallyFifthSeats(
      [
        seat('alex', 'real'),
        seat('jordan', 'real', cameOn('alex')),
        seat('sam', 'real', cameOn('alex')),
        // Came on the same link, and neither is counted: one is staff, one let the seat go.
        seat('riley', 'staff', cameOn('alex')),
        seat('casey', 'real', { ...cameOn('alex'), status: 'released' }),
        seat('morgan', 'real', cameOn('jordan')),
        seat('quinn', 'real'),
      ],
      NOW,
    )
    expect(tally.real).toBe(5)
    // Largest first. On a tie a person goes before the "no link" row.
    expect(tally.byInviter).toEqual([
      { inviterId: 'profile-alex', seats: 2 },
      { inviterId: null, seats: 2 },
      { inviterId: 'profile-jordan', seats: 1 },
    ])
    expect(sum(tally.byInviter.map((row) => row.seats))).toBe(tally.real)
    expect(tally.inviters).toEqual({ count: 2, middle: 1.5 })
  })

  it('keeps the no link row at zero when every counted person came on a link', () => {
    const tally = tallyFifthSeats([seat('riley', 'staff'), seat('alex', 'real', cameOn('riley'))], NOW)
    expect(tally.byInviter).toEqual([
      { inviterId: 'profile-riley', seats: 1 },
      { inviterId: null, seats: 0 },
    ])
    expect(tally.inviters).toEqual({ count: 1, middle: 1 })
  })

  it('settles a tie the same way whatever order the seats arrive in', () => {
    const seats = [
      seat('sam', 'real', { ...cameOn('jordan'), reservedAt: '2026-12-01T18:00:00Z' }),
      seat('riley', 'real', { ...cameOn('alex'), reservedAt: '2026-12-01T19:00:00Z' }),
      // Two links whose first reservation came at the same moment fall back to the id.
      seat('casey', 'real', { ...cameOn('taylor'), reservedAt: '2026-12-01T20:00:00Z' }),
      seat('quinn', 'real', { ...cameOn('morgan'), reservedAt: '2026-12-01T20:00:00Z' }),
    ]
    const expected = [
      { inviterId: 'profile-jordan', seats: 1 },
      { inviterId: 'profile-alex', seats: 1 },
      { inviterId: 'profile-morgan', seats: 1 },
      { inviterId: 'profile-taylor', seats: 1 },
      { inviterId: null, seats: 0 },
    ]
    expect(tallyFifthSeats(seats, NOW).byInviter).toEqual(expected)
    expect(tallyFifthSeats([...seats].reverse(), NOW).byInviter).toEqual(expected)
  })

  it('takes the middle value over the links that brought someone, not over the no link row', () => {
    const tally = tallyFifthSeats(
      [
        seat('a', 'real', cameOn('alex')),
        seat('b', 'real', cameOn('alex')),
        seat('c', 'real', cameOn('alex')),
        seat('d', 'real', cameOn('jordan')),
        seat('e', 'real', cameOn('sam')),
        seat('f', 'real'),
        seat('g', 'real'),
        seat('h', 'real'),
        seat('i', 'real'),
      ],
      NOW,
    )
    expect(tally.byInviter[0]).toEqual({ inviterId: null, seats: 4 })
    expect(tally.inviters).toEqual({ count: 3, middle: 1 })
  })
})

describe('the newest seats', () => {
  it('lists the newest first, whatever the status, and says how many are not shown', () => {
    const seats = [
      seat('alex', 'real', { reservedAt: '2026-12-01T18:00:00Z' }),
      seat('jordan', 'staff', { reservedAt: '2026-12-01T19:00:00Z', status: 'released' }),
      seat('sam', null, { reservedAt: '2026-12-01T20:00:00Z' }),
    ]
    const recent = recentSeats(seats, 2)
    expect(recent.shown.map((row) => row.id)).toEqual(['seat-sam', 'seat-jordan'])
    expect(recent.notShown).toBe(1)
    expect(recentSeats(seats, 100)).toEqual({ shown: [seats[2], seats[1], seats[0]], notShown: 0 })
    expect(recentSeats([], 100)).toEqual({ shown: [], notShown: 0 })
  })
})

describe('started and finished', () => {
  it('reads presses, people who pressed and people who got a seat from the event counts', () => {
    const counts = new Map<string, SeatEventCount>([
      [RESERVE_STARTED_EVENT, { events: 12, people: 7 }],
      [RESERVED_EVENT, { events: 6, people: 5 }],
      ['fifthseat.viewed', { events: 90, people: 40 }],
    ])
    expect(startedAndFinished(counts)).toEqual({ presses: 12, peoplePressed: 7, peopleReserved: 5, reservationsSaved: 6 })
  })

  it('reads zero for an event nobody recorded in the window', () => {
    expect(startedAndFinished(new Map())).toEqual({ presses: 0, peoplePressed: 0, peopleReserved: 0, reservationsSaved: 0 })
  })

  it('reads two events the analytics list still knows by these names', () => {
    expect(isTrackedEvent(RESERVE_STARTED_EVENT)).toBe(true)
    expect(isTrackedEvent(RESERVED_EVENT)).toBe(true)
  })
})
