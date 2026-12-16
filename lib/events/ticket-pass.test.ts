import { describe, it, expect, vi } from 'vitest'
import { doorPriceCents, doorVerdict, signTicketPass, ticketPassPath, tokenFromScan, verifyTicketPass, type DoorSeat } from './ticket-pass'

vi.stubEnv('TICKET_PASS_SECRET', 'test-only-ticket-pass-secret')

const ID = '3f2b8c1e-9a4d-4c7e-8b1a-2d5e6f708192'

describe('ticket pass token', () => {
  it('round-trips a seat', () => {
    const t = signTicketPass('rsvp', ID)!
    expect(verifyTicketPass(t)).toEqual({ kind: 'rsvp', id: ID })
    const tt = signTicketPass('ticket', ID)!
    expect(verifyTicketPass(tt)).toEqual({ kind: 'ticket', id: ID })
    expect(t).not.toBe(tt)
  })

  it('refuses an edited kind, id or signature', () => {
    const t = signTicketPass('rsvp', ID)!
    expect(verifyTicketPass(`t${t.slice(1)}`)).toBeNull()
    expect(verifyTicketPass(t.replace('3f2b', '3f2c'))).toBeNull()
    expect(verifyTicketPass(`${t.slice(0, -1)}${t.endsWith('A') ? 'B' : 'A'}`)).toBeNull()
    expect(verifyTicketPass('nonsense')).toBeNull()
    expect(verifyTicketPass(null)).toBeNull()
  })

  it('refuses a non-uuid id', () => {
    expect(signTicketPass('rsvp', 'not-a-uuid')).toBeNull()
  })

  it('reads the token out of a scanned URL, a path or the bare token', () => {
    const t = signTicketPass('ticket', ID)!
    const path = ticketPassPath('full-moon-circle', t)
    expect(tokenFromScan(`https://frequencylocal.com${path}`)).toBe(t)
    expect(tokenFromScan(`https://preview.example.app${path}?x=1`)).toBe(t)
    expect(tokenFromScan(path)).toBe(t)
    expect(tokenFromScan(` ${t} `)).toBe(t)
    expect(tokenFromScan('https://frequencylocal.com/events/x')).toBeNull()
    expect(tokenFromScan('')).toBeNull()
  })
})

const going: DoorSeat = {
  kind: 'rsvp',
  status: 'going',
  approvalStatus: 'none',
  refunded: false,
  attendedAt: null,
  paidOnline: false,
  admits: 1,
}

describe('doorVerdict', () => {
  it('lets a free going seat in', () => {
    expect(doorVerdict(going, 0)).toEqual({ kind: 'admit' })
  })

  it('shows what an unpaid seat owes, for everyone on it', () => {
    expect(doorVerdict({ ...going, admits: 3 }, 2200)).toEqual({ kind: 'owes', cents: 6600 })
  })

  it('lets a seat paid online in on a priced event', () => {
    expect(doorVerdict({ ...going, paidOnline: true }, 2200)).toEqual({ kind: 'admit' })
  })

  it('says when a seat is already in, before anything about money', () => {
    expect(doorVerdict({ ...going, attendedAt: '2026-12-20T03:02:00Z' }, 2200)).toEqual({ kind: 'already_in', at: '2026-12-20T03:02:00Z' })
  })

  it('refuses requests, the waitlist and given-back seats', () => {
    expect(doorVerdict({ ...going, approvalStatus: 'pending' }, 0)).toEqual({ kind: 'pending' })
    expect(doorVerdict({ ...going, status: 'waitlist' }, 0)).toEqual({ kind: 'waitlist' })
    expect(doorVerdict({ ...going, status: 'not_going' }, 0)).toEqual({ kind: 'not_valid' })
  })

  it('refuses a refunded or unsettled ticket and admits a settled one', () => {
    const ticket: DoorSeat = { ...going, kind: 'ticket', status: 'succeeded', approvalStatus: null, paidOnline: true }
    expect(doorVerdict(ticket, 2200)).toEqual({ kind: 'admit' })
    expect(doorVerdict({ ...ticket, refunded: true }, 2200)).toEqual({ kind: 'not_valid' })
    expect(doorVerdict({ ...ticket, status: 'pending' }, 2200)).toEqual({ kind: 'not_valid' })
  })
})

describe('doorPriceCents', () => {
  const tier = { pricingMode: 'fixed', priceCents: 2200, memberOnly: false, spaceMembersOnly: false, active: true }
  it('uses the first open general fixed tier', () => {
    expect(doorPriceCents(1000, [{ ...tier, memberOnly: true, priceCents: 500 }, tier])).toBe(2200)
  })
  it('has no fixed door price for a pay-what-you-can tier', () => {
    expect(doorPriceCents(1000, [{ ...tier, pricingMode: 'pwyc' }])).toBe(0)
  })
  it('falls back to the flat price, and to free', () => {
    expect(doorPriceCents(1500, [])).toBe(1500)
    expect(doorPriceCents(null, [])).toBe(0)
  })
})
