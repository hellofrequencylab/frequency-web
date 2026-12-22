import { describe, expect, it } from 'vitest'
import { classifyPerson } from '@/lib/metrics/core'
import {
  COUNTER_FLOOR,
  FIFTH_SEAT_PATH,
  FIFTH_SEAT_STATUSES,
  RESERVE_TEST_TARGET,
  canMoveSeat,
  canReserve,
  countsTowardTest,
  holdsSeat,
  inviteLinkIsLive,
  isFifthSeatEventKind,
  isFifthSeatStatus,
  pageAccess,
  resolveInviter,
  tallySeats,
  type SeatTally,
} from './core'

const ME = 'profile-me'
const ALEX = 'profile-alex'
const SAM = 'profile-sam'

describe('one seat per person', () => {
  it('lets a signed-in person with no seat reserve', () => {
    expect(canReserve({ viewerId: ME, existing: null })).toEqual({ ok: true, mode: 'new' })
  })

  it('makes nothing new for a person who already holds a seat', () => {
    expect(canReserve({ viewerId: ME, existing: 'reserved' })).toEqual({ ok: false, reason: 'already_holds' })
    expect(canReserve({ viewerId: ME, existing: 'paid' })).toEqual({ ok: false, reason: 'already_holds' })
  })

  it('brings a released seat back as the same seat', () => {
    expect(canReserve({ viewerId: ME, existing: 'released' })).toEqual({ ok: true, mode: 'again' })
  })

  it('refuses a signed-out visitor and a refunded seat', () => {
    expect(canReserve({ viewerId: null, existing: null })).toEqual({ ok: false, reason: 'signed_out' })
    expect(canReserve({ viewerId: ME, existing: 'refunded' })).toEqual({ ok: false, reason: 'refunded' })
  })
})

describe('the inviter', () => {
  it('stores the holder of the link a new person arrived on', () => {
    expect(resolveInviter({ viewerId: ME, seat: null, offered: ALEX })).toBe(ALEX)
  })

  it('never points at oneself', () => {
    expect(resolveInviter({ viewerId: ME, seat: null, offered: ME })).toBeNull()
    expect(resolveInviter({ viewerId: ME, seat: { invitedBy: ME }, offered: null })).toBeNull()
  })

  it('keeps the first link: a later one never replaces it', () => {
    expect(resolveInviter({ viewerId: ME, seat: { invitedBy: ALEX }, offered: SAM })).toBe(ALEX)
  })

  it('leaves a seat made without a link without an inviter, whatever link is opened later', () => {
    expect(resolveInviter({ viewerId: ME, seat: { invitedBy: null }, offered: SAM })).toBeNull()
  })

  it('stores nobody when there is no link', () => {
    expect(resolveInviter({ viewerId: ME, seat: null, offered: null })).toBeNull()
  })
})

describe('who counts toward a test', () => {
  const real = classifyPerson({ isSystem: false, webRole: 'none', superStaff: false, testAddress: false, emailConfirmed: true })
  const staff = classifyPerson({ isSystem: false, webRole: 'admin', superStaff: false, testAddress: false, emailConfirmed: true })
  const test = classifyPerson({ isSystem: false, webRole: 'none', superStaff: false, testAddress: true, emailConfirmed: true })
  const unconfirmed = classifyPerson({ isSystem: false, webRole: 'none', superStaff: false, testAddress: false, emailConfirmed: false })
  const system = classifyPerson({ isSystem: true, webRole: 'none', superStaff: false, testAddress: false, emailConfirmed: true })

  it('reads the classes the metrics module gives', () => {
    expect([real, staff, test, unconfirmed, system]).toEqual(['real', 'staff', 'test', 'unconfirmed', 'system'])
  })

  it('counts a confirmed real person and nobody else', () => {
    expect(countsTowardTest(real)).toBe(true)
    for (const other of [staff, test, unconfirmed, system, null, undefined]) expect(countsTowardTest(other)).toBe(false)
  })

  it('shows staff, test and unconfirmed reservations beside the count, never inside it', () => {
    const classes = new Map([
      ['p-real', real],
      ['p-staff', staff],
      ['p-test', test],
      ['p-unconfirmed', unconfirmed],
    ])
    const tally = tallySeats(
      [
        { profileId: 'p-real', status: 'reserved' },
        { profileId: 'p-staff', status: 'reserved' },
        { profileId: 'p-test', status: 'reserved' },
        { profileId: 'p-unconfirmed', status: 'reserved' },
      ],
      (id) => classes.get(id),
    )
    expect(tally).toEqual({ real: 1, staff: 1, test: 1, system: 0, unconfirmed: 1, unknown: 0 })
  })

  it('leaves out a seat that was let go, and never counts a holder it cannot classify', () => {
    const tally = tallySeats(
      [
        { profileId: 'p-gone', status: 'released' },
        { profileId: 'p-refunded', status: 'refunded' },
        { profileId: 'p-mystery', status: 'reserved' },
        { profileId: 'p-paid', status: 'paid' },
      ],
      (id) => (id === 'p-mystery' ? undefined : 'real'),
    )
    expect(tally).toEqual({ real: 1, staff: 0, test: 0, system: 0, unconfirmed: 0, unknown: 1 })
  })

  it('answers every column, at zero, when nobody has reserved', () => {
    const nobody: SeatTally = { real: 0, staff: 0, test: 0, system: 0, unconfirmed: 0, unknown: 0 }
    expect(tallySeats([], () => 'real')).toEqual(nobody)
  })
})

describe('status', () => {
  it('knows the four statuses and the six log lines', () => {
    expect(FIFTH_SEAT_STATUSES).toEqual(['reserved', 'released', 'paid', 'refunded'])
    expect(isFifthSeatStatus('reserved')).toBe(true)
    expect(isFifthSeatStatus('gold')).toBe(false)
    expect(isFifthSeatEventKind('exported')).toBe(true)
    expect(isFifthSeatEventKind('deleted')).toBe(false)
  })

  it('moves only along the allowed steps', () => {
    expect(canMoveSeat('reserved', 'released')).toBe(true)
    expect(canMoveSeat('released', 'reserved')).toBe(true)
    expect(canMoveSeat('reserved', 'paid')).toBe(true)
    expect(canMoveSeat('paid', 'refunded')).toBe(true)
    expect(canMoveSeat('paid', 'released')).toBe(false)
    expect(canMoveSeat('released', 'paid')).toBe(false)
    for (const next of FIFTH_SEAT_STATUSES) expect(canMoveSeat('refunded', next)).toBe(false)
  })

  it('holds a place in line only while reserved or paid', () => {
    expect(FIFTH_SEAT_STATUSES.filter(holdsSeat)).toEqual(['reserved', 'paid'])
  })
})

describe('who the page answers', () => {
  const nobody = { open: false, viewerIsStaff: false, inviterIsStaff: false, viewerHasSeat: false }

  it('is a 404 for everyone else while reservations are closed', () => {
    expect(pageAccess(nobody)).toBe('closed')
  })

  it('opens while closed for staff, for a staff member’s guest, and for a person with a seat on record', () => {
    expect(pageAccess({ ...nobody, viewerIsStaff: true })).toBe('open')
    expect(pageAccess({ ...nobody, inviterIsStaff: true })).toBe('open')
    expect(pageAccess({ ...nobody, viewerHasSeat: true })).toBe('open')
  })

  it('opens for everyone once the switch is on', () => {
    expect(pageAccess({ ...nobody, open: true })).toBe('open')
  })

  it('makes a personal link work for others only once open, except a staff link', () => {
    expect(inviteLinkIsLive({ open: false, holderIsStaff: false })).toBe(false)
    expect(inviteLinkIsLive({ open: false, holderIsStaff: true })).toBe(true)
    expect(inviteLinkIsLive({ open: true, holderIsStaff: false })).toBe(true)
  })
})

describe('the two numbers', () => {
  it('pins the test line and the floor the counter waits for', () => {
    expect(RESERVE_TEST_TARGET).toBe(300)
    expect(COUNTER_FLOOR).toBe(50)
  })
})

describe('the address', () => {
  it('pins the one path every personal link and every email points at', () => {
    expect(FIFTH_SEAT_PATH).toBe('/fifth-seat')
  })
})
