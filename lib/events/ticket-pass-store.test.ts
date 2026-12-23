import { beforeEach, describe, expect, it, vi } from 'vitest'

// One person, two passes. A small in-memory table store stands in for the database (mocked); the write
// itself is raced on real PostgreSQL in test/local-db/checkin_admission.py.
type Row = Record<string, unknown>
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, rpc: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: db.rpc,
    from(table: string) {
      let rows: Row[] = db.tables[table] ?? []
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return q },
        is: (k: string) => { rows = rows.filter((r) => r[k] == null); return q },
        order: (k: string) => { rows = [...rows].sort((a, b) => String(a[k]).localeCompare(String(b[k]))); return q },
        limit: (n: number) => { rows = rows.slice(0, n); return q },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (f: (v: unknown) => unknown) => Promise.resolve(f({ data: rows, error: null })),
      }
      return q
    },
  }),
}))
import { doorVerdict, signTicketPass } from './ticket-pass'
import { loadTicketPass, markSeatAtDoor } from './ticket-pass-store'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const AT = '2026-12-21T19:00:00Z'
const ticket = (n: number, extra: Row = {}) => ({ id: id(n), event_id: id(1), buyer_profile_id: id(2), guest_email: null, status: 'succeeded', refunded_at: null, qty: 1, attended_at: null, created_at: `2026-12-0${n % 10}`, ...extra })
const rsvp = (extra: Row = {}) => ({ id: id(20), event_id: id(1), profile_id: id(2), guest_email: null, status: 'going', approval_status: 'none', plus_ones: 0, attended_at: null, from_ticket_id: null, ...extra })
const load = (kind: 'rsvp' | 'ticket', n: number) => loadTicketPass(signTicketPass(kind, id(n))!)

beforeEach(() => {
  vi.stubEnv('TICKET_PASS_SECRET', 'test-only')
  db.rpc.mockReset()
  db.tables = { events: [{ id: id(1), slug: 's', title: 'Open Studio', price_cents: 0 }], profiles: [{ id: id(2), display_name: 'Mia Local' }], event_tickets: [ticket(11), ticket(12)], event_rsvps: [rsvp()] }
})

describe('two passes for one person', () => {
  it('reads an RSVP pass as the ticket that person bought', async () => {
    expect(await load('rsvp', 20)).toMatchObject({ seatId: id(11), seat: { kind: 'ticket' } })
    db.tables.event_tickets = [ticket(11, { attended_at: AT })]
    expect((await load('rsvp', 20))?.seat.attendedAt).toBe(AT)
  })
  it("a guest-list mark shows on that person's ticket and not on a friend's", async () => {
    db.tables.event_rsvps = [rsvp({ attended_at: AT })]
    expect((await load('ticket', 11))?.seat.attendedAt).toBe(AT)
    expect((await load('ticket', 12))?.seat.attendedAt).toBeNull()
  })
  it('refuses a ticket on hold in a chargeback, on either pass, and lets it back in once won', async () => {
    db.tables.event_tickets = [ticket(11, { disputed_at: AT })]
    for (const pass of [await load('ticket', 11), await load('rsvp', 20)]) expect(doorVerdict(pass!.seat, 0)).toEqual({ kind: 'not_valid' })
    db.tables.event_tickets = [ticket(11, { disputed_at: null })]
    expect(doorVerdict((await load('ticket', 11))!.seat, 0)).toEqual({ kind: 'admit' })
  })
  it('keeps an RSVP with no ticket, or only a cancelled one, as its own seat', async () => {
    db.tables.event_tickets = [ticket(11, { status: 'refunded', refunded_at: AT })]
    expect(await load('rsvp', 20)).toMatchObject({ seatId: id(20), seat: { kind: 'rsvp', paidOnline: false } })
  })
})

it('reports an admission only when the database says this call admitted', async () => {
  const mark = () => markSeatAtDoor(id(1), 'ticket', id(11), id(3))
  for (const [data, want] of [[{ outcome: 'admitted' }, true], [{ outcome: 'duplicate' }, false], [{ outcome: 'refused' }, false], [null, false]] as const) {
    db.rpc.mockResolvedValueOnce({ data, error: null })
    expect(await mark()).toBe(want)
  }
  vi.spyOn(console, 'error').mockImplementation(() => {})
  db.rpc.mockResolvedValueOnce({ data: null, error: { code: '40P01', message: 'deadlock' } })
  expect(await mark()).toBe(false)
})
