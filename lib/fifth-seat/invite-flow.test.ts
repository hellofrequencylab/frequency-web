import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FifthSeat, SeatPerson } from './reservations'

// THE LINK, END TO END (LIVE-4601). The real invite.ts and the real reserve-flow.ts run together here, so a
// link is made, read back and stored the way the page does it. Only the edges are stand-ins: the seat
// table (a small list in memory), the session, the event log, the switch, the counter and the email.
//
// What this file proves: the first link wins, nobody is ever their own inviter, and a link whose holder
// let the seat go invites nobody.

const db = vi.hoisted(() => {
  const table = {
    seats: [] as FifthSeat[],
    people: new Map<string, SeatPerson>(),
    made: 0,
    /** A profile whose own seat read comes back empty, to stand in for a stale read. */
    staleFor: null as string | null,
    nextSeatId: () => `5ea70000-0000-4000-8000-${String(++table.made).padStart(12, '0')}`,
  }
  return table
})
const state = vi.hoisted(() => ({
  open: true,
  caller: null as null | { id: string; webRole: string },
  user: null as null | { email: string },
}))
const calls = vi.hoisted(() => ({
  track: [] as Array<[string, Record<string, unknown>, string | null | undefined]>,
  email: [] as Array<Record<string, unknown>>,
  reserve: [] as Array<{ profileId: string; invitedBy: string | null }>,
  seatReadsById: [] as string[],
}))

vi.mock('@/lib/auth', () => ({
  getCallerProfile: async () => state.caller,
  getCachedUser: async () => state.user,
}))
vi.mock('@/lib/analytics/track', () => ({
  track: async (event: string, props: Record<string, unknown> = {}, actor?: string | null) => {
    calls.track.push([event, props, actor])
    return true
  },
}))
vi.mock('./switch', () => ({ fifthSeatReserveOpen: () => state.open }))
vi.mock('./counter', () => ({
  publicSeatCount: async () => null,
  satNextTo: async () => ({ people: [], unnamed: 0 }),
  forgetPublicSeatCount: () => {},
}))
vi.mock('./notify', () => ({
  sendReservationEmail: async (input: Record<string, unknown>) => {
    calls.email.push(input)
    return { queued: true }
  },
}))
// The table behaves the way the two database functions do: a new seat stores the inviter it is handed, a
// seat that already exists keeps the one it has, and letting go keeps the row. Each test also checks what
// the flow HANDED to reserveSeat, so a rule held only by this stand-in would not pass for a rule the flow keeps.
vi.mock('./reservations', () => ({
  getSeatFor: async (profileId: string) => (db.staleFor === profileId ? null : (db.seats.find((s) => s.profileId === profileId) ?? null)),
  getSeatById: async (seatId: string) => {
    calls.seatReadsById.push(seatId)
    return db.seats.find((s) => s.id === seatId) ?? null
  },
  loadSeatPeople: async (ids: readonly string[]) => {
    const found = new Map<string, SeatPerson>()
    for (const id of ids) {
      const person = db.people.get(id)
      if (person) found.set(id, person)
    }
    return found
  },
  seatPersonCard: (p: SeatPerson) => ({ name: p.name, handle: p.handle, avatarUrl: p.avatarUrl }),
  reserveSeat: async (input: { profileId: string; invitedBy: string | null }) => {
    calls.reserve.push(input)
    const existing = db.seats.find((s) => s.profileId === input.profileId)
    if (existing) {
      const created = existing.status !== 'reserved'
      existing.status = 'reserved'
      return { ok: true, seat: existing, created }
    }
    const seat: FifthSeat = { id: db.nextSeatId(), profileId: input.profileId, status: 'reserved', invitedBy: input.invitedBy, reservedAt: '2027-01-05T00:00:00Z', notifyOkAt: null }
    db.seats.push(seat)
    return { ok: true, seat, created: true }
  },
  releaseSeat: async (profileId: string) => {
    const seat = db.seats.find((s) => s.profileId === profileId)
    if (!seat || seat.status !== 'reserved') return { released: false }
    seat.status = 'released'
    return { released: true }
  },
}))

import { inviteUrlFor, seatIdFromInviteCode } from './invite'
import { fifthSeatJoinHref, loadFifthSeatPage, releaseForViewer, reserveForViewer } from './reserve-flow'

const ALEX_SEAT = '0f8fad5b-d9cb-469f-a165-70867728950e'
const JORDAN_SEAT = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const ROBIN_SEAT = 'ab3d4f12-3456-4890-abcd-ef1234567890'

const addPerson = (id: string, name: string, over: Partial<SeatPerson> = {}) =>
  db.people.set(id, { id, name, handle: id, avatarUrl: null, joinedAt: '2026-11-02T00:00:00Z', isStaff: false, listed: true, suspended: false, ...over })
const addSeat = (id: string, profileId: string, over: Partial<FifthSeat> = {}) =>
  db.seats.push({ id, profileId, status: 'reserved', invitedBy: null, reservedAt: '2027-01-02T00:00:00Z', notifyOkAt: null, ...over })
const seatOf = (profileId: string) => db.seats.find((s) => s.profileId === profileId) ?? null
const signIn = (id: string, webRole = 'none') => {
  state.caller = { id, webRole }
}
/** What a browser sends back: the `by` value of a holder's link, read off the link exactly as it is shared. */
const codeOn = (url: string) => new URL(url).searchParams.get('by')
const linkOf = (profileId: string) => inviteUrlFor(seatOf(profileId)?.id ?? '')

beforeEach(() => {
  db.seats.length = 0
  db.people.clear()
  db.made = 0
  db.staleFor = null
  Object.assign(state, { open: true, caller: null, user: null })
  for (const list of Object.values(calls)) list.length = 0
  // Alex and Jordan each hold a seat. Robin has an account and no seat yet.
  addPerson('alex', 'Alex')
  addPerson('jordan', 'Jordan')
  addPerson('robin', 'Robin')
  addSeat(ALEX_SEAT, 'alex')
  addSeat(JORDAN_SEAT, 'jordan')
})

describe('the first link wins', () => {
  it('stores the holder of the link a person arrived on', async () => {
    signIn('robin')
    state.user = { email: 'robin@example.test' }
    const by = codeOn(linkOf('alex'))

    const page = await loadFifthSeatPage({ by })
    expect(page).toMatchObject({ access: 'open', viewer: 'member', inviteCode: by, inviter: { name: 'Alex', handle: 'alex', avatarUrl: null }, linkOpened: true })

    expect(await reserveForViewer({ by })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'robin', invitedBy: 'alex' }])
    expect(seatOf('robin')).toMatchObject({ status: 'reserved', invitedBy: 'alex' })

    // The one email carries Robin's own new link, which names Robin's seat and nobody else's.
    expect(calls.email).toHaveLength(1)
    expect(calls.email[0]).toMatchObject({ profileId: 'robin', to: 'robin@example.test', inviterName: 'Alex', inviteLive: true, inviteUrl: linkOf('robin') })
    expect(seatIdFromInviteCode(codeOn(String(calls.email[0].inviteUrl)))).toBe(seatOf('robin')?.id)
  })

  it('keeps the link through the trip to join and back', async () => {
    const by = codeOn(linkOf('alex'))

    // Signed out: the button sends them to join, and the way back carries the same link.
    const outcome = await reserveForViewer({ by })
    expect(outcome).toEqual({ status: 'signed_out', joinHref: fifthSeatJoinHref(by) })
    const joinHref = outcome.status === 'signed_out' ? outcome.joinHref : ''
    const back = new URL(joinHref, 'https://example.test').searchParams.get('next') ?? ''
    const byAfterJoin = new URL(back, 'https://example.test').searchParams.get('by')
    expect(byAfterJoin).toBe(by)
    expect(calls.reserve).toEqual([])

    // Back with an account: one tap, and Alex is stored.
    signIn('robin')
    expect(await reserveForViewer({ by: byAfterJoin })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'robin', invitedBy: 'alex' }])
    expect(seatOf('robin')).toMatchObject({ invitedBy: 'alex' })
  })

  it('keeps the first inviter when a holder opens a second link', async () => {
    addSeat(ROBIN_SEAT, 'robin', { invitedBy: 'alex' })
    signIn('robin')
    const by = codeOn(linkOf('jordan'))

    // The page names who Robin's seat stores, not whose link is open now.
    expect(await loadFifthSeatPage({ by })).toMatchObject({ viewer: 'holder', inviter: { name: 'Alex' } })
    expect(await reserveForViewer({ by })).toEqual({ status: 'reserved', created: false })
    expect(calls.reserve).toEqual([])
    expect(calls.email).toEqual([])
    expect(seatOf('robin')).toMatchObject({ invitedBy: 'alex' })
  })

  it('keeps the first inviter when a seat that was let go comes back on a second link', async () => {
    addSeat(ROBIN_SEAT, 'robin', { invitedBy: 'alex' })
    signIn('robin')
    expect(await releaseForViewer()).toEqual({ released: true })
    const by = codeOn(linkOf('jordan'))

    expect(await loadFifthSeatPage({ by })).toMatchObject({ viewer: 'member', inviter: { name: 'Alex' } })
    expect(await reserveForViewer({ by })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'robin', invitedBy: 'alex' }])
    expect(seatOf('robin')).toMatchObject({ id: ROBIN_SEAT, status: 'reserved', invitedBy: 'alex' })
  })

  it('keeps "nobody" as the first answer too: a seat made without a link never gains an inviter', async () => {
    addSeat(ROBIN_SEAT, 'robin')
    signIn('robin')
    await releaseForViewer()
    const by = codeOn(linkOf('jordan'))

    expect(await loadFifthSeatPage({ by })).toMatchObject({ viewer: 'member', inviter: null })
    expect(await reserveForViewer({ by })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'robin', invitedBy: null }])
    expect(seatOf('robin')).toMatchObject({ status: 'reserved', invitedBy: null })
  })
})

describe('nobody is their own inviter', () => {
  it('shows a holder no inviter on their own link, and does not count it as an opened link', async () => {
    signIn('alex')
    const by = codeOn(linkOf('alex'))

    expect(await loadFifthSeatPage({ by })).toMatchObject({ viewer: 'holder', inviter: null, linkOpened: false, invite: { url: linkOf('alex'), live: true } })
    expect(await reserveForViewer({ by })).toEqual({ status: 'reserved', created: false })
    expect(calls.reserve).toEqual([])
    expect(seatOf('alex')).toMatchObject({ invitedBy: null })
  })

  it('stores no inviter when a holder lets go and comes back on their own link', async () => {
    signIn('alex')
    const by = codeOn(linkOf('alex'))
    expect(await releaseForViewer()).toEqual({ released: true })

    expect(await loadFifthSeatPage({ by })).toMatchObject({ viewer: 'member', inviter: null, inviteCode: null, linkOpened: false })
    expect(await reserveForViewer({ by })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'alex', invitedBy: null }])
    expect(seatOf('alex')).toMatchObject({ id: ALEX_SEAT, status: 'reserved', invitedBy: null })
  })

  it('never hands a person over as their own inviter, even when their own seat read comes back empty', async () => {
    signIn('alex')
    db.staleFor = 'alex'
    const by = codeOn(linkOf('alex'))

    expect(await loadFifthSeatPage({ by })).toMatchObject({ inviter: null, linkOpened: false })
    await reserveForViewer({ by })
    expect(calls.reserve).toEqual([{ profileId: 'alex', invitedBy: null }])
    expect(seatOf('alex')).toMatchObject({ invitedBy: null })
  })
})

describe('a link that invites nobody', () => {
  it('is what a holder’s link becomes once they let the seat go', async () => {
    const by = codeOn(linkOf('alex'))
    signIn('alex')
    await releaseForViewer()

    signIn('robin')
    expect(await loadFifthSeatPage({ by })).toMatchObject({ access: 'open', viewer: 'member', inviter: null, inviteCode: null, linkOpened: false, joinHref: '/join?next=%2Ffifth-seat' })
    expect(await reserveForViewer({ by })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'robin', invitedBy: null }])
    expect(seatOf('robin')).toMatchObject({ invitedBy: null })
    expect(calls.track.filter(([event]) => event === 'fifthseat.reserved')).toEqual([['fifthseat.reserved', { invited: false, again: false }, 'robin']])
  })

  it('names and stores nobody when the holder is suspended', async () => {
    addPerson('alex', 'Alex', { suspended: true, listed: false })
    signIn('robin')
    const by = codeOn(linkOf('alex'))

    expect(await loadFifthSeatPage({ by })).toMatchObject({ inviter: null, inviteCode: null, linkOpened: false })
    await reserveForViewer({ by })
    expect(calls.reserve).toEqual([{ profileId: 'robin', invitedBy: null }])
  })

  it('is any value that is not one of our codes, and none of them reaches the seat table', async () => {
    signIn('robin')
    const real = codeOn(linkOf('alex')) ?? ''
    for (const by of ['alex', ALEX_SEAT, `${real.slice(0, 21)}h`, `${real}=`, '']) {
      expect(await loadFifthSeatPage({ by })).toMatchObject({ inviter: null, inviteCode: null, linkOpened: false })
    }
    expect(calls.seatReadsById).toEqual([])
  })
})

describe('while reservations are closed', () => {
  beforeEach(() => {
    state.open = false
  })

  it('a staff member’s link opens the page, and the reservation stores them', async () => {
    addPerson('alex', 'Alex', { isStaff: true })
    signIn('robin')
    state.user = { email: 'robin@example.test' }
    const by = codeOn(linkOf('alex'))

    expect(await loadFifthSeatPage({ by })).toMatchObject({ access: 'open', reservationsOpen: false, inviter: { name: 'Alex' }, linkOpened: true })
    expect(await reserveForViewer({ by })).toEqual({ status: 'reserved', created: true })
    expect(calls.reserve).toEqual([{ profileId: 'robin', invitedBy: 'alex' }])
    // Robin is not staff, so Robin's own new link waits for opening day.
    expect(calls.email[0]).toMatchObject({ inviteLive: false, inviteUrl: linkOf('robin') })
    expect(await loadFifthSeatPage({ by: null })).toMatchObject({ viewer: 'holder', invite: { url: linkOf('robin'), live: false } })
  })

  it('anyone else’s link opens nothing yet', async () => {
    signIn('robin')
    const by = codeOn(linkOf('jordan'))
    expect(await loadFifthSeatPage({ by })).toEqual({ access: 'closed' })
    expect(await reserveForViewer({ by })).toEqual({ status: 'closed' })
    expect(calls.reserve).toEqual([])
  })

  it('a staff member who let their seat go opens nothing either', async () => {
    addPerson('alex', 'Alex', { isStaff: true })
    const by = codeOn(linkOf('alex'))
    signIn('alex', 'admin')
    await releaseForViewer()

    signIn('robin')
    expect(await loadFifthSeatPage({ by })).toEqual({ access: 'closed' })
    expect(await reserveForViewer({ by })).toEqual({ status: 'closed' })
    expect(calls.reserve).toEqual([])
  })
})

describe('what a link leaves behind', () => {
  it('puts nothing but yes or no on an event: no code, no name, no link', async () => {
    signIn('robin')
    const by = codeOn(linkOf('alex'))
    await loadFifthSeatPage({ by })
    await reserveForViewer({ by })
    await releaseForViewer()

    expect(calls.track.map(([event]) => event)).toEqual(['fifthseat.reserve_started', 'fifthseat.reserved', 'fifthseat.released'])
    for (const [, props] of calls.track) {
      for (const value of Object.values(props)) expect(typeof value).toBe('boolean')
    }
  })

  it('is a plain address with one parameter, the same every time it is made', () => {
    const url = new URL(linkOf('alex'))
    expect([...url.searchParams.keys()]).toEqual(['by'])
    expect(linkOf('alex')).toBe(linkOf('alex'))
    expect(seatIdFromInviteCode(codeOn(linkOf('alex')))).toBe(ALEX_SEAT)
    expect(linkOf('alex')).not.toBe(linkOf('jordan'))
  })
})
