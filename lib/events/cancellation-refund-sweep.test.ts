import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4623 / LIVE-4624. Every paid ticket on a cancelled event ends up with a refund job, however many there are and
// whatever failed on the way; and a reinstated event is told to the people who were told it was off. MONEY CODE.
interface Ticket { id: string; event_id: string; status: string; amount_cents: number; qty: number; buyer_profile_id: string | null; guest_email: string | null; refunded_at: string | null }
const m = vi.hoisted(() => ({
  tickets: [] as Ticket[],
  rsvps: [] as { id: string; profile_id: string | null; guest_email: string | null; guest_name: string | null; status: string }[],
  event: {} as Record<string, unknown>,
  jobs: [] as { payload: { ticketId: string }; status: string }[],
  failing: new Set<string>(),
  cancelled: [] as { to: string; refunded?: boolean }[],
  back: [] as { to: string; refunded: boolean }[],
}))
vi.mock('@/lib/queue/outbox', () => ({
  enqueue: async (_kind: string, payload: { ticketId: string }) => { m.jobs.push({ payload, status: 'pending' }); return { enqueued: true } },
}))
vi.mock('@/lib/billing/tickets', () => ({ refundTicket: async () => ({ ok: true }) }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/email', () => ({
  sendEventCancelledEmail: async (p: { to: string; refunded: boolean }) => { m.cancelled.push({ to: p.to, refunded: p.refunded }) },
  sendGuestEventCancelledEmail: async (p: { to: string; refunded?: boolean }) => { m.cancelled.push({ to: p.to, refunded: p.refunded }) },
  sendEventReinstatedEmail: async (p: { to: string; refunded: boolean }) => { m.back.push({ to: p.to, refunded: p.refunded }) },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@example.test` } } }) } },
  from: (table: string) => {
    type Row = Record<string, unknown>
    let patch: Row | null = null
    let cap = 1000 // the server's own ceiling, asked for or not
    const tests: ((r: Row) => boolean)[] = []
    const where = (t: (r: Row) => boolean) => { tests.push(t); return q }
    const rows = (): Row[] => {
      if (table === 'event_tickets') return m.tickets.map((t) => ({ ...t, events: m.event }))
      if (table === 'event_rsvps') return m.rsvps as unknown as Row[]
      if (table === 'notification_queue') return m.jobs.map((j) => ({ ...j, 'payload->>ticketId': j.payload.ticketId, kind: 'ticket_refund' }))
      if (table === 'profiles') return []
      return [m.event]
    }
    const run = () => {
      if (m.failing.has(table)) return { data: null, error: { message: 'down' } }
      const hit = rows().filter((r) => tests.every((t) => t(r)))
      if (patch) for (const r of hit) Object.assign(r, patch)
      return { data: hit.slice(0, cap), error: null }
    }
    let one = ''
    const q: Record<string, unknown> = {
      select: () => q,
      update: (v: Row) => { patch = v; return q },
      eq: (c: string, v: unknown) => {
        if (c === 'events.is_cancelled') return where(() => m.event.is_cancelled === v)
        if (table === 'profiles') { one = String(v); return q }
        return where((r) => r[c] === undefined || r[c] === v)
      },
      in: (c: string, v: unknown[]) => where((r) => v.includes(r[c])),
      is: () => q, not: () => q,
      gt: (c: string, v: number | string) => where((r) => (r[c] as number | string) > v),
      order: (c: string) => { void c; return q },
      limit: (n: number) => { cap = Math.min(1000, n); return q },
      maybeSingle: async () => (table === 'profiles' ? { data: { display_name: one, auth_user_id: one }, error: null } : { data: run().data?.[0] ? { ...run().data![0] } : null, error: run().error }),
      then: (done: (v: unknown) => unknown) => Promise.resolve(run()).then(done),
    }
    return q
  },
}) }))
import { countTicketsToRefund, queueMissingTicketRefunds, refundAndNotifyForCancelledEvent, reinstateCancelledEvent } from './cancellation'

const HOUR = 3_600_000
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const ticket = (n: number, over: Partial<Ticket> = {}): Ticket => ({
  id: `t${String(n).padStart(5, '0')}`, event_id: 'ev', status: 'succeeded', amount_cents: 2500, qty: 1, buyer_profile_id: null, guest_email: null, refunded_at: null, ...over,
})
const queuedFor = () => m.jobs.map((j) => j.payload.ticketId)

beforeEach(() => {
  m.tickets = []; m.rsvps = []; m.jobs = []; m.failing = new Set(); m.cancelled = []; m.back = []
  m.event = { id: 'ev', title: 'Sound bath', slug: 'sound-bath', starts_at: new Date(Date.now() + 90 * HOUR).toISOString(), ends_at: null, time_zone: 'America/Denver', is_cancelled: true, cancelled_at: ago(HOUR) }
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

describe('a cancel with many tickets', () => {
  it('queues a refund for every one, past the 1,000 row ceiling', async () => {
    m.tickets = Array.from({ length: 2300 }, (_, i) => ticket(i))
    await refundAndNotifyForCancelledEvent('ev')
    expect(new Set(queuedFor()).size).toBe(2300)
    expect(queuedFor()).toHaveLength(2300)
  })
  it('tells a comp holder it is off, with no refund queued or promised', async () => {
    m.tickets = [ticket(1, { amount_cents: 0, buyer_profile_id: 'gift' })]
    m.rsvps = [{ id: 'r1', profile_id: 'gift', guest_email: null, guest_name: null, status: 'going' }]
    await refundAndNotifyForCancelledEvent('ev')
    expect(queuedFor()).toEqual([])
    expect(m.cancelled).toEqual([{ to: 'gift@example.test', refunded: false }])
  })
})

describe('queueMissingTicketRefunds', () => {
  it('picks up a cancel whose ticket read failed, once', async () => {
    m.tickets = [ticket(1), ticket(2)]
    m.failing.add('event_tickets')
    await refundAndNotifyForCancelledEvent('ev')
    expect(queuedFor()).toEqual([])
    m.failing.clear()
    expect(await queueMissingTicketRefunds({ limit: 100 })).toEqual({ queued: 2, failed: 0 })
    expect(await queueMissingTicketRefunds({ limit: 100 })).toEqual({ queued: 0, failed: 0 })
    expect(queuedFor()).toEqual(['t00001', 't00002'])
  })
  it('leaves alone a ticket that already has a job, even one that ran out of tries', async () => {
    m.tickets = [ticket(1)]
    m.jobs = [{ payload: { ticketId: 't00001' }, status: 'failed' }]
    expect(await queueMissingTicketRefunds({ limit: 100 })).toEqual({ queued: 0, failed: 0 })
  })
  it('leaves an old cancel, or one with no date, for a person', async () => {
    m.event.cancelled_at = ago(8 * 24 * HOUR)
    expect((await queueMissingTicketRefunds({ limit: 100 })).queued).toBe(0)
    m.event.cancelled_at = null
    expect((await queueMissingTicketRefunds({ limit: 100 })).queued).toBe(0)
  })
  it('never touches a live event, a comp, a refunded ticket, or a cancel still queueing its own', async () => {
    m.tickets = [ticket(1, { amount_cents: 0 }), ticket(2, { status: 'refunded' })]
    expect((await queueMissingTicketRefunds({ limit: 100 })).queued).toBe(0)
    m.tickets = [ticket(3)]
    m.event.cancelled_at = ago(60_000)
    expect((await queueMissingTicketRefunds({ limit: 100 })).queued).toBe(0)
    m.event = { ...m.event, cancelled_at: null, is_cancelled: false }
    expect((await queueMissingTicketRefunds({ limit: 100 })).queued).toBe(0)
  })
  it('stops at its limit and finishes on the next pass', async () => {
    m.tickets = [ticket(1), ticket(2), ticket(3)]
    expect((await queueMissingTicketRefunds({ limit: 2 })).queued).toBe(2)
    expect((await queueMissingTicketRefunds({ limit: 2 })).queued).toBe(1)
  })
  it('queues nothing when it cannot tell which tickets already have one', async () => {
    m.tickets = [ticket(1)]
    m.failing.add('notification_queue')
    await expect(queueMissingTicketRefunds({ limit: 100 })).rejects.toThrow()
    expect(queuedFor()).toEqual([])
  })
})

describe('countTicketsToRefund', () => {
  it('counts seats paid for, and is null when it cannot', async () => {
    m.tickets = [ticket(1, { qty: 3 }), ticket(2), ticket(3, { amount_cents: 0 })]
    expect(await countTicketsToRefund(['ev'])).toBe(4)
    m.failing.add('event_tickets')
    expect(await countTicketsToRefund(['ev'])).toBeNull()
  })
})

describe('reinstateCancelledEvent', () => {
  it('tells everyone who was told, and says who needs a new ticket', async () => {
    m.tickets = [
      ticket(1, { buyer_profile_id: 'refunded', status: 'refunded', refunded_at: ago(60_000) }),
      ticket(2, { buyer_profile_id: 'queued' }),
      ticket(3, { guest_email: 'kept@example.test' }),
      ticket(4, { buyer_profile_id: 'long-gone', status: 'refunded', refunded_at: ago(900 * HOUR) }),
    ]
    m.jobs = [{ payload: { ticketId: 't00002' }, status: 'pending' }]
    m.rsvps = [
      { id: 'r1', profile_id: 'free', guest_email: null, guest_name: null, status: 'going' },
      { id: 'r2', profile_id: 'queued', guest_email: null, guest_name: null, status: 'going' },
      { id: 'r3', profile_id: 'left', guest_email: null, guest_name: null, status: 'not_going' },
    ]
    expect(await reinstateCancelledEvent('ev')).toEqual({})
    expect(m.event).toMatchObject({ is_cancelled: false, cancelled_at: null })
    expect([...m.back].sort((a, b) => a.to.localeCompare(b.to))).toEqual([
      { to: 'free@example.test', refunded: false },
      { to: 'kept@example.test', refunded: false },
      { to: 'queued@example.test', refunded: true },
      { to: 'refunded@example.test', refunded: true },
    ])
    expect(m.jobs).toHaveLength(1)
  })
  it('tells nobody twice, and nobody about an event that is over', async () => {
    m.rsvps = [{ id: 'r1', profile_id: 'free', guest_email: null, guest_name: null, status: 'going' }]
    await reinstateCancelledEvent('ev')
    await reinstateCancelledEvent('ev')
    expect(m.back).toHaveLength(1)
    m.event = { ...m.event, is_cancelled: true, starts_at: ago(90 * HOUR) }
    await reinstateCancelledEvent('ev')
    expect(m.back).toHaveLength(1)
  })
  it('reports a write that failed', async () => {
    m.failing.add('events')
    expect(await reinstateCancelledEvent('ev')).toHaveProperty('error')
    expect(m.back).toEqual([])
  })
})
