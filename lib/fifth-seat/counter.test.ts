import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersonClass } from '@/lib/metrics/core'
import { COUNTER_FLOOR } from './core'
import type { ClassedSeat, FifthSeat, SeatPerson } from './reservations'

// The record is mocked, the rules are not: holdsSeat, tallySeats and COUNTER_FLOOR are the real ones from
// ./core, so these tests fail if the counter stops reading them.
const state = vi.hoisted(() => ({
  classed: { seats: [] as ClassedSeat[], signInsRead: true },
  readFails: false,
  /** When set, a read of the seats waits on it before it answers with what it saw when it was asked. */
  slowRead: null as Promise<void> | null,
  invited: new Map<string, FifthSeat[]>(),
  people: new Map<string, SeatPerson>(),
}))
const calls = vi.hoisted(() => ({ classed: 0, invitedBy: [] as string[], people: [] as string[][] }))

vi.mock('./reservations', () => ({
  listClassedSeats: async () => {
    calls.classed += 1
    if (state.readFails) throw new Error('profiles read failed')
    const seen = state.classed
    if (state.slowRead) await state.slowRead
    return seen
  },
  listSeatsInvitedBy: async (profileId: string) => {
    calls.invitedBy.push(profileId)
    return state.invited.get(profileId) ?? []
  },
  loadSeatPeople: async (ids: readonly string[]) => {
    calls.people.push([...ids])
    return new Map(ids.flatMap((id) => (state.people.has(id) ? [[id, state.people.get(id)!] as const] : [])))
  },
  seatPersonCard: (person: SeatPerson) => ({ name: person.name, handle: person.handle, avatarUrl: person.avatarUrl }),
}))

const FIVE_MINUTES = 5 * 60_000
const HALF_A_MINUTE = 30_000

const seat = (profileId: string, over: Partial<FifthSeat> = {}): FifthSeat => ({
  id: `seat-${profileId}`,
  profileId,
  status: 'reserved',
  invitedBy: null,
  reservedAt: '2027-01-05T00:00:00Z',
  notifyOkAt: null,
  ...over,
})

/** `count` seats held by people of one class, each by a different person. */
const classed = (count: number, personClass: PersonClass | null, status: FifthSeat['status'] = 'reserved'): ClassedSeat[] =>
  Array.from({ length: count }, (_, i) => ({ ...seat(`${personClass ?? 'unclassified'}-${status}-${i}`, { status }), personClass }))

const person = (id: string, name: string, over: Partial<SeatPerson> = {}): SeatPerson => ({
  id,
  name,
  handle: name.toLowerCase(),
  avatarUrl: null,
  joinedAt: null,
  isStaff: false,
  listed: true,
  suspended: false,
  ...over,
})

// The count is kept in the module's memory, so every test starts from a module that has read nothing.
let counter: typeof import('./counter')
let logged: ReturnType<typeof vi.spyOn>

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-10T12:00:00Z'))
  Object.assign(state, { classed: { seats: [], signInsRead: true }, readFails: false, slowRead: null, invited: new Map(), people: new Map() })
  Object.assign(calls, { classed: 0, invitedBy: [], people: [] })
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.resetModules()
  counter = await import('./counter')
})

afterEach(() => {
  logged.mockRestore()
  vi.useRealTimers()
})

describe('the floor', () => {
  it('shows nothing at 49 and the number at 50', () => {
    expect(counter.counterValue(49)).toBeNull()
    expect(counter.counterValue(50)).toBe(50)
  })

  it('reads the floor from the one place it is written', () => {
    expect(counter.counterValue(COUNTER_FLOOR - 1)).toBeNull()
    expect(counter.counterValue(COUNTER_FLOOR)).toBe(COUNTER_FLOOR)
    expect(counter.counterValue(0)).toBeNull()
    expect(counter.counterValue(1204)).toBe(1204)
  })

  it('shows nothing for anything that is not a count of people', () => {
    for (const notACount of [-1, -50, 49.5, 50.5, Number.NaN, Number.POSITIVE_INFINITY, '50', null, undefined]) {
      expect(counter.counterValue(notACount as number)).toBeNull()
    }
  })
})

describe('the public count', () => {
  it('counts real people only: 50 real holders beside staff, test, system and unconfirmed ones is 50', async () => {
    state.classed.seats = [
      ...classed(50, 'real'),
      ...classed(7, 'staff'),
      ...classed(9, 'test'),
      ...classed(2, 'system'),
      ...classed(13, 'unconfirmed'),
      ...classed(3, null),
    ]
    expect(await counter.publicSeatCount()).toBe(50)
  })

  it('shows nothing at 49 real people, however many others reserved', async () => {
    state.classed.seats = [...classed(49, 'real'), ...classed(20, 'staff'), ...classed(30, 'test'), ...classed(40, 'unconfirmed'), ...classed(5, null)]
    expect(await counter.publicSeatCount()).toBeNull()
  })

  it('counts a seat only while it holds a place in line', async () => {
    state.classed.seats = [...classed(49, 'real'), ...classed(10, 'real', 'released'), ...classed(4, 'real', 'refunded')]
    expect(await counter.publicSeatCount()).toBeNull()
  })

  it('counts a paid seat beside a reserved one', async () => {
    state.classed.seats = [...classed(48, 'real'), ...classed(3, 'real', 'paid'), ...classed(10, 'real', 'released')]
    expect(await counter.publicSeatCount()).toBe(51)
  })

  it('shows nothing when the sign-in records could not be read, and says so in the log', async () => {
    state.classed = { seats: classed(80, 'real'), signInsRead: false }
    expect(await counter.publicSeatCount()).toBeNull()
    expect(logged).toHaveBeenCalledTimes(1)
    expect(String(logged.mock.calls[0]?.[0])).toContain('[fifth-seat] public count hidden')
  })

  it('shows nothing when the read throws, without breaking the page, and says so in the log', async () => {
    state.readFails = true
    await expect(counter.publicSeatCount()).resolves.toBeNull()
    expect(logged).toHaveBeenCalledTimes(1)
    expect(logged.mock.calls[0]).toEqual(['[fifth-seat] public count unavailable', 'profiles read failed'])
  })

  it('keeps the answer for five minutes, so many page views cost one read', async () => {
    state.classed.seats = classed(60, 'real')
    expect(await counter.publicSeatCount()).toBe(60)
    state.classed.seats = classed(75, 'real')
    vi.advanceTimersByTime(FIVE_MINUTES - 1)
    expect(await counter.publicSeatCount()).toBe(60)
    expect(await counter.publicSeatCount()).toBe(60)
    expect(calls.classed).toBe(1)
    vi.advanceTimersByTime(1)
    expect(await counter.publicSeatCount()).toBe(75)
    expect(calls.classed).toBe(2)
  })

  it('keeps "nothing yet" for the same five minutes: a count below the floor is a good read', async () => {
    state.classed.seats = classed(49, 'real')
    expect(await counter.publicSeatCount()).toBeNull()
    state.classed.seats = classed(50, 'real')
    vi.advanceTimersByTime(FIVE_MINUTES - 1)
    expect(await counter.publicSeatCount()).toBeNull()
    expect(calls.classed).toBe(1)
    vi.advanceTimersByTime(1)
    expect(await counter.publicSeatCount()).toBe(50)
  })

  it('keeps a failed read for half a minute only, then reads again', async () => {
    state.readFails = true
    expect(await counter.publicSeatCount()).toBeNull()
    state.readFails = false
    state.classed.seats = classed(60, 'real')
    vi.advanceTimersByTime(HALF_A_MINUTE - 1)
    expect(await counter.publicSeatCount()).toBeNull()
    expect(calls.classed).toBe(1)
    vi.advanceTimersByTime(1)
    expect(await counter.publicSeatCount()).toBe(60)
    expect(calls.classed).toBe(2)
  })

  it('reads again half a minute after the sign-in records could not be read', async () => {
    state.classed = { seats: classed(60, 'real'), signInsRead: false }
    expect(await counter.publicSeatCount()).toBeNull()
    state.classed = { seats: classed(60, 'real'), signInsRead: true }
    vi.advanceTimersByTime(HALF_A_MINUTE - 1)
    expect(await counter.publicSeatCount()).toBeNull()
    vi.advanceTimersByTime(1)
    expect(await counter.publicSeatCount()).toBe(60)
    expect(calls.classed).toBe(2)
  })

  it('reads again at once after a seat is made or let go on this server, without waiting out the five minutes', async () => {
    state.classed = { seats: classed(60, 'real'), signInsRead: true }
    expect(await counter.publicSeatCount()).toBe(60)
    state.classed = { seats: classed(61, 'real'), signInsRead: true }
    expect(await counter.publicSeatCount()).toBe(60)
    counter.forgetPublicSeatCount()
    expect(await counter.publicSeatCount()).toBe(61)
    expect(await counter.publicSeatCount()).toBe(61)
    expect(calls.classed).toBe(2)
  })

  it('keeps nothing from a read that was already out when a seat changed', async () => {
    state.classed = { seats: classed(60, 'real'), signInsRead: true }
    let finish = () => {}
    state.slowRead = new Promise<void>((resolve) => {
      finish = resolve
    })
    const early = counter.publicSeatCount()
    // A seat is made while that read is still out.
    state.classed = { seats: classed(61, 'real'), signInsRead: true }
    counter.forgetPublicSeatCount()
    state.slowRead = null
    finish()
    // The early read answers with what it saw, and that answer is not kept.
    expect(await early).toBe(60)
    expect(await counter.publicSeatCount()).toBe(61)
    expect(calls.classed).toBe(2)
  })

  it('shows nothing again, rather than an old number, when a later read fails', async () => {
    state.classed.seats = classed(60, 'real')
    expect(await counter.publicSeatCount()).toBe(60)
    state.readFails = true
    vi.advanceTimersByTime(FIVE_MINUTES)
    expect(await counter.publicSeatCount()).toBeNull()
  })
})

describe('who sat next to you', () => {
  beforeEach(() => {
    state.people = new Map([
      ['alex', person('alex', 'Alex')],
      ['jordan', person('jordan', 'Jordan', { avatarUrl: 'https://example.test/jordan.jpg' })],
      ['sam', person('sam', 'Sam')],
      ['robin', person('robin', 'Robin')],
    ])
  })

  it('shows only people who came through the viewer’s own link: it asks for the viewer’s id and no other', async () => {
    state.invited = new Map([
      ['me', [seat('alex', { invitedBy: 'me' }), seat('jordan', { invitedBy: 'me' })]],
      ['someone-else', [seat('sam', { invitedBy: 'someone-else' })]],
    ])
    const next = await counter.satNextTo('me')
    expect(next).toEqual({
      people: [
        { name: 'Alex', handle: 'alex', avatarUrl: null },
        { name: 'Jordan', handle: 'jordan', avatarUrl: 'https://example.test/jordan.jpg' },
      ],
      unnamed: 0,
    })
    expect(calls.invitedBy).toEqual(['me'])
    expect(calls.people).toEqual([['alex', 'jordan']])
    expect(JSON.stringify(next)).not.toContain('Sam')
  })

  it('keeps the order of the line: first in line first', async () => {
    state.invited = new Map([['me', [seat('robin'), seat('alex'), seat('sam')]]])
    expect((await counter.satNextTo('me')).people.map((p) => p.name)).toEqual(['Robin', 'Alex', 'Sam'])
  })

  it('leaves out a seat that was let go, and keeps a paid one', async () => {
    state.invited = new Map([
      ['me', [seat('alex', { status: 'released' }), seat('jordan', { status: 'paid' }), seat('sam', { status: 'refunded' }), seat('robin')]],
    ])
    const next = await counter.satNextTo('me')
    expect(next.people.map((p) => p.name)).toEqual(['Jordan', 'Robin'])
    expect(next.unnamed).toBe(0)
    expect(calls.people).toEqual([['jordan', 'robin']])
  })

  it('counts a person who keeps their profile out of the directory, and never names them', async () => {
    state.people.set('sam', person('sam', 'Sam', { listed: false }))
    state.people.set('robin', person('robin', 'Robin', { listed: false }))
    state.invited = new Map([['me', [seat('alex'), seat('sam'), seat('robin')]]])
    const next = await counter.satNextTo('me')
    expect(next).toEqual({ people: [{ name: 'Alex', handle: 'alex', avatarUrl: null }], unnamed: 2 })
    expect(JSON.stringify(next)).not.toMatch(/sam|robin/i)
  })

  it('neither names nor counts a suspended account, or one that is gone', async () => {
    state.people.set('sam', person('sam', 'Sam', { suspended: true, listed: false }))
    state.people.set('robin', person('robin', 'Robin', { suspended: true }))
    state.invited = new Map([['me', [seat('alex'), seat('sam'), seat('robin'), seat('deleted-account')]]])
    expect(await counter.satNextTo('me')).toEqual({ people: [{ name: 'Alex', handle: 'alex', avatarUrl: null }], unnamed: 0 })
  })

  it('hands the page a name, a handle and a picture, and nothing else about a person', async () => {
    state.people.set('alex', person('alex', 'Alex', { isStaff: true, joinedAt: '2026-11-02T00:00:00Z' }))
    state.invited = new Map([['me', [seat('alex')]]])
    const next = await counter.satNextTo('me')
    expect(Object.keys(next.people[0]!)).toEqual(['name', 'handle', 'avatarUrl'])
    expect(JSON.stringify(next)).not.toMatch(/"(id|profileId|invitedBy|isStaff|listed|suspended|joinedAt)"/)
  })

  it('answers an empty list for a holder nobody has reserved through yet', async () => {
    expect(await counter.satNextTo('me')).toEqual({ people: [], unnamed: 0 })
    expect(calls.invitedBy).toEqual(['me'])
  })
})
