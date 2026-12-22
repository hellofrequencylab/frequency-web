import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FifthSeat, SeatPerson } from './reservations'

const state = vi.hoisted(() => ({
  seats: new Map<string, FifthSeat>(),
  people: new Map<string, SeatPerson>(),
  seatReadFails: false,
  peopleReadFails: false,
}))
const calls = vi.hoisted(() => ({ seatReads: [] as string[], peopleReads: [] as string[][] }))

vi.mock('./reservations', () => ({
  getSeatById: async (seatId: string) => {
    calls.seatReads.push(seatId)
    if (state.seatReadFails) throw new Error('fifth_seats read failed: connection lost')
    return state.seats.get(seatId) ?? null
  },
  loadSeatPeople: async (ids: readonly string[]) => {
    calls.peopleReads.push([...ids])
    if (state.peopleReadFails) throw new Error('profiles read failed: connection lost')
    const found = new Map<string, SeatPerson>()
    for (const id of ids) {
      const person = state.people.get(id)
      if (person) found.set(id, person)
    }
    return found
  },
}))

import { SITE_URL } from '@/lib/site'
import { FIFTH_SEAT_PATH } from './core'
import { inviteCodeFor, invitePathFor, inviteUrlFor, resolveInvite, seatIdFromInviteCode, type ResolvedInvite } from './invite'

// Seat ids and the codes this file expects for them, written out by hand. A code is printed on links people
// have already sent, so the spelling for a seat must never drift: these pairs fail loudly if it does.
const ALEX_SEAT = '0f8fad5b-d9cb-469f-a165-70867728950e'
const ALEX_CODE = 'D4-tW9nLRp-hZXCGdyiVDg'
const JORDAN_SEAT = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const JORDAN_CODE = 'fJ5meXQlQN6US-B_wfkK5w'
const KNOWN: ReadonlyArray<[seatId: string, code: string]> = [
  ['00000000-0000-0000-0000-000000000000', 'AAAAAAAAAAAAAAAAAAAAAA'],
  ['ffffffff-ffff-ffff-ffff-ffffffffffff', '_____________________w'],
  [ALEX_SEAT, ALEX_CODE],
  [JORDAN_SEAT, JORDAN_CODE],
]

const seat = (over: Partial<FifthSeat> = {}): FifthSeat => ({
  id: ALEX_SEAT,
  profileId: 'alex',
  status: 'reserved',
  invitedBy: null,
  reservedAt: '2027-01-05T00:00:00Z',
  notifyOkAt: null,
  ...over,
})
const person = (over: Partial<SeatPerson> = {}): SeatPerson => ({
  id: 'alex',
  name: 'Alex',
  handle: 'alex',
  avatarUrl: null,
  joinedAt: '2026-11-02T00:00:00Z',
  isStaff: false,
  listed: true,
  suspended: false,
  ...over,
})
const put = (s: FifthSeat, p: SeatPerson | null) => {
  state.seats.set(s.id, s)
  if (p) state.people.set(p.id, p)
}

beforeEach(() => {
  state.seats.clear()
  state.people.clear()
  state.seatReadFails = false
  state.peopleReadFails = false
  calls.seatReads.length = 0
  calls.peopleReads.length = 0
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('the code on a personal link', () => {
  it('is the seat id in 22 characters of base64url, and stays the same for a seat', () => {
    for (const [seatId, code] of KNOWN) {
      expect(inviteCodeFor(seatId)).toBe(code)
      expect(seatIdFromInviteCode(code)).toBe(seatId)
    }
  })

  it('round-trips every seat id the database can make, with nothing to escape on a URL', () => {
    for (let i = 0; i < 500; i++) {
      const seatId = randomUUID()
      const code = inviteCodeFor(seatId)
      expect(code).toMatch(/^[A-Za-z0-9_-]{22}$/)
      expect(encodeURIComponent(code)).toBe(code)
      expect(seatIdFromInviteCode(code)).toBe(seatId)
    }
  })

  it('reads a seat id written in capitals as the same seat', () => {
    expect(inviteCodeFor(ALEX_SEAT.toUpperCase())).toBe(ALEX_CODE)
  })

  it('shows nothing of the seat id in the clear', () => {
    for (const group of ALEX_SEAT.split('-')) expect(ALEX_CODE).not.toContain(group)
  })

  it('gives an empty code, and says so in the log, for an id the database could not have made', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const bad of ['seat-me', '', 'alex', ALEX_SEAT.replace(/-/g, ''), `${ALEX_SEAT} `, `{${ALEX_SEAT}}`]) {
      expect(inviteCodeFor(bad)).toBe('')
    }
    expect(logged).toHaveBeenCalledTimes(6)
    // An empty code names nobody when it comes back.
    expect(seatIdFromInviteCode('')).toBeNull()
  })

  it('builds a link that carries the code and nothing else', () => {
    expect(invitePathFor(ALEX_SEAT)).toBe(`${FIFTH_SEAT_PATH}?by=${ALEX_CODE}`)
    expect(inviteUrlFor(ALEX_SEAT)).toBe(`${SITE_URL}${FIFTH_SEAT_PATH}?by=${ALEX_CODE}`)
    const url = new URL(inviteUrlFor(JORDAN_SEAT))
    expect(url.pathname).toBe(FIFTH_SEAT_PATH)
    expect([...url.searchParams.keys()]).toEqual(['by'])
    expect(url.searchParams.get('by')).toBe(JORDAN_CODE)
    expect(url.hash).toBe('')
  })
})

describe('reading a code back', () => {
  const NOT_OURS: ReadonlyArray<{ what: string; value: unknown }> = [
    { what: 'nothing at all', value: null },
    { what: 'an absent parameter', value: undefined },
    { what: 'an empty parameter', value: '' },
    { what: 'one character short', value: ALEX_CODE.slice(0, 21) },
    { what: 'one character long', value: `${ALEX_CODE}A` },
    { what: 'padding', value: `${ALEX_CODE}==` },
    { what: 'the plus sign of ordinary base64', value: ALEX_CODE.replace(/-/g, '+') },
    { what: 'the slash of ordinary base64', value: JORDAN_CODE.replace(/_/g, '/') },
    { what: 'a space in place of a character', value: ` ${ALEX_CODE.slice(1)}` },
    { what: 'a space in front of a whole code', value: ` ${ALEX_CODE}` },
    { what: 'a line break in place of a character', value: `${ALEX_CODE.slice(0, 21)}\n` },
    { what: 'a line break after a whole code', value: `${ALEX_CODE}\n` },
    { what: 'a percent escape', value: `${ALEX_CODE.slice(0, 19)}%2D` },
    { what: 'a dot', value: `${ALEX_CODE.slice(0, 21)}.` },
    { what: 'letters from another alphabet', value: 'Ａ'.repeat(22) },
    { what: 'a second spelling of the same bytes', value: `${ALEX_CODE.slice(0, 21)}h` },
    { what: '22 characters that are no spelling we write', value: '0'.repeat(22) },
    { what: 'the seat id itself', value: ALEX_SEAT },
    { what: 'the seat id without its hyphens', value: ALEX_SEAT.replace(/-/g, '') },
    { what: 'a handle', value: 'alex' },
    { what: 'an address', value: 'alex@example.test' },
    { what: 'a number', value: 42 },
    { what: 'an object', value: { by: ALEX_CODE } },
    { what: 'an object that prints as a code', value: { toString: () => ALEX_CODE } },
    { what: 'a parameter sent twice', value: [ALEX_CODE, JORDAN_CODE] },
    { what: 'a parameter sent once as a list', value: [ALEX_CODE] },
  ]

  it.each(NOT_OURS)('treats $what as no code, without throwing', ({ value }) => {
    expect(seatIdFromInviteCode(value as string | null | undefined)).toBeNull()
  })

  it('accepts only the one spelling of a seat: the other fifteen that decode to the same bytes are refused', () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    const head = ALEX_CODE.slice(0, 21)
    const accepted = [...alphabet].filter((last) => seatIdFromInviteCode(head + last) !== null)
    expect(accepted).toEqual(['A', 'Q', 'g', 'w'])
    // Each of the four names a different seat, so no two links ever name the same one.
    expect(new Set(accepted.map((last) => seatIdFromInviteCode(head + last))).size).toBe(4)
    expect(seatIdFromInviteCode(head + 'g')).toBe(ALEX_SEAT)
  })
})

describe('whose link is this', () => {
  it('is the holder of a seat that holds a place in line', async () => {
    const alex = person()
    put(seat(), alex)
    const expected: ResolvedInvite = { code: ALEX_CODE, seatId: ALEX_SEAT, inviterId: 'alex', inviter: alex }
    expect(await resolveInvite(ALEX_CODE)).toEqual(expected)
    expect(calls.seatReads).toEqual([ALEX_SEAT])
    expect(calls.peopleReads).toEqual([['alex']])
  })

  it('still answers for a seat in the paid status, and keeps what the page needs to know about the holder', async () => {
    const jordan = person({ id: 'jordan', name: 'Jordan', handle: 'jordan', isStaff: true, listed: false })
    put(seat({ id: JORDAN_SEAT, profileId: 'jordan', status: 'paid' }), jordan)
    // A holder who keeps their profile out of the directory still shared this link themselves.
    expect(await resolveInvite(JORDAN_CODE)).toMatchObject({ inviterId: 'jordan', inviter: { isStaff: true, listed: false } })
  })

  it('is nobody when the code names no seat', async () => {
    expect(await resolveInvite(ALEX_CODE)).toBeNull()
    expect(calls.seatReads).toEqual([ALEX_SEAT])
    expect(calls.peopleReads).toEqual([])
  })

  it.each(['released', 'refunded'] as const)('is nobody when the seat is %s', async (status) => {
    put(seat({ status }), person())
    expect(await resolveInvite(ALEX_CODE)).toBeNull()
    expect(calls.peopleReads).toEqual([])
  })

  it('is nobody when the holder’s profile is gone', async () => {
    put(seat(), null)
    expect(await resolveInvite(ALEX_CODE)).toBeNull()
  })

  it('is nobody when the holder is suspended', async () => {
    put(seat(), person({ suspended: true, listed: false }))
    expect(await resolveInvite(ALEX_CODE)).toBeNull()
  })

  it('never asks the seat table about something that is not a code', async () => {
    put(seat(), person())
    for (const value of [null, undefined, '', 'alex', ALEX_SEAT, `${ALEX_CODE.slice(0, 21)}h`, ` ${ALEX_CODE}`]) {
      expect(await resolveInvite(value)).toBeNull()
    }
    expect(calls.seatReads).toEqual([])
  })

  it('lets a failed read throw instead of calling it no invitation', async () => {
    put(seat(), person())
    state.seatReadFails = true
    await expect(resolveInvite(ALEX_CODE)).rejects.toThrow('fifth_seats read failed')
    state.seatReadFails = false
    state.peopleReadFails = true
    await expect(resolveInvite(ALEX_CODE)).rejects.toThrow('profiles read failed')
  })
})
