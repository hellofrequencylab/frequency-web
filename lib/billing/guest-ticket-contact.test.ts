import { describe, it, expect, vi, beforeEach } from 'vitest'
vi.mock('@/lib/analytics/leads', () => ({ recordVerifiedLeadCapture: vi.fn(async () => {}) }))
vi.mock('@/lib/events/host-space', () => ({
  resolveHostingSpaceId: vi.fn(async () => 'sp-hof'),
  resolveHostingSpaceIdFromRow: vi.fn(async (row: { host_space_id?: string | null } | null) => row?.host_space_id ?? null),
}))

import type Stripe from 'stripe'

// LIVE-2595. A guest who paid for a ticket was filed only as a signup lead, never in the selling Space's contacts,
// so House of Fates' one paying ticket buyer did not appear in Toni's CRM and the contact's Purchases could not
// show them. The Space's CRM keys every account-less contact on (space_id, email), so the guest lands there too,
// once, with consent left 'unknown' (buying a ticket is not asking for marketing mail).

interface Call {
  table: string
  op: 'select' | 'insert' | 'update' | 'rpc'
  payload?: unknown
  filters: [string, string, unknown][]
}

const state = vi.hoisted(() => {
  const calls: Call[] = []
  /** Rows the settle RPC reports flipping, one entry per call (a redelivery flips none). */
  let settleQueue: unknown[][] = []
  /** What a read-back of event_tickets by session id finds. */
  let ticketLookup: unknown = null
  let capturedLead: unknown = null
  let existingContacts: unknown[] = []
  return {
    setExistingContacts(rows: unknown[]) { existingContacts = rows },
    calls,
    setSettleQueue(q: unknown[][]) {
      settleQueue = q
    },
    setCapturedLead(data: unknown) { capturedLead = data },
    setTicketLookup(row: unknown) {
      ticketLookup = row
    },
    run(call: Call) {
      calls.push(call)
      if (call.op === 'rpc') {
        if (call.table === 'rpc:capture_signup_lead') return { data: capturedLead, error: null }
        if (call.table === 'rpc:settle_ticket_atomic') {
          return { data: settleQueue.length ? settleQueue.shift() : [], error: null }
        }
        // The seat RPC answers with a seat (owner report 2026-09-16). A null answer would make the
        // settle path report "a settled ticket seated nobody" in every test here, which is a fake
        // shaped so the code under test cannot pass.
        if (call.table === 'rpc:record_ticket_seat') {
          return { data: [{ rsvp_id: 'r-1', minted: true, seat_status: 'going' }], error: null }
        }
        return { data: null, error: null }
      }
      if (call.table === 'event_tickets' && call.op === 'select') return { data: ticketLookup, error: null }
      if (call.table === 'events' && call.op === 'select') return { data: { host_space_id: 'sp-hof', space_id: 'sp-hof' }, error: null }
      if (call.table === 'contacts' && call.op === 'select') return { data: existingContacts, error: null }
      return { data: null, error: null }
    },
    reset() {
      calls.length = 0
      settleQueue = []
      ticketLookup = null
      capturedLead = null
    },
  }
})

const ledger = vi.hoisted(() => ({
  recordFinancialTransaction: vi.fn(async (_input: Record<string, unknown>) => ({ recorded: true })),
}))
const mail = vi.hoisted(() => ({
  sendGuestTicketReceipt: vi.fn(async (_opts: Record<string, unknown>) => {}),
}))
const memberMail = vi.hoisted(() => ({
  sendMemberTicketReceipt: vi.fn(async (_opts: Record<string, unknown>) => {}),
}))
const saleNotice = vi.hoisted(() => ({
  notifyTicketSaleHost: vi.fn(async (_sale: Record<string, unknown>) => {}),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const call: Call = { table, op: 'select', filters: [] }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const b: any = {
        select: () => b,
        insert: (v: unknown) => {
          call.op = 'insert'
          call.payload = v
          return b
        },
        update: (v: unknown) => {
          call.op = 'update'
          call.payload = v
          return b
        },
        eq: (k: string, v: unknown) => {
          call.filters.push(['eq', k, v])
          return b
        },
        ilike: (k: string, v: unknown) => {
          call.filters.push(['ilike', k, v])
          return b
        },
        in: (k: string, v: unknown) => {
          call.filters.push(['in', k, v])
          return b
        },
        limit: () => b,
        maybeSingle: () => b,
        then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
          Promise.resolve(state.run(call)).then(resolve, reject),
      }
      return b
    },
    rpc: (name: string, args: unknown) =>
      Promise.resolve(state.run({ table: `rpc:${name}`, op: 'rpc', payload: args, filters: [] })),
  }),
}))
vi.mock('@/lib/finance/record', () => ledger)
vi.mock('@/lib/events/guest-ticket-email', () => mail)
vi.mock('@/lib/events/member-ticket-email', () => memberMail)
// The HOST's sale notice (LIVE-345). Stubbed as a spy rather than a no-op so this file can hold the
// property it already owns for every other per-settle side effect: exactly one per flipped row, and
// none at all on a redelivery. Its CONTENT is owned by ./ticket-sale-notify.test.ts.
vi.mock('./ticket-sale-notify', () => saleNotice)

import { recordTicketFromSession } from './tickets'

const GUEST_ROW = { id: 't-guest', event_id: 'ev1', ticket_type_id: 'tier1', qty: 1, entity_id: 'ent-1', platform_fee_cents: 0, buyer_profile_id: null, currency: 'usd' }

function guestSession(): Stripe.Checkout.Session {
  return {
    id: 'cs_guest', payment_status: 'paid', payment_intent: 'pi_guest', amount_total: 4400, currency: 'usd',
    customer_details: { name: 'Jo Rivers' },
    metadata: { kind: 'ticket', guest_email: '  Jo@Example.COM ' },
  } as unknown as Stripe.Checkout.Session
}

const contactInserts = () => state.calls.filter((c) => c.table === 'contacts' && c.op === 'insert')

describe('a guest ticket buyer lands in the selling Space contacts', () => {
  beforeEach(() => {
    state.reset()
    state.setExistingContacts([])
  })

  it('files a new contact on the Space, by address, with consent unknown', async () => {
    state.setSettleQueue([[GUEST_ROW]])
    await recordTicketFromSession(guestSession())
    expect(contactInserts()).toHaveLength(1)
    expect(contactInserts()[0].payload).toMatchObject({ space_id: 'sp-hof', email: 'jo@example.com', display_name: 'Jo Rivers', consent_state: 'unknown', source: 'event_ticket' })
    expect(contactInserts()[0].payload).not.toHaveProperty('profile_id')
  })

  it('leaves an existing contact with that address alone', async () => {
    state.setExistingContacts([{ id: 'c-1' }])
    state.setSettleQueue([[GUEST_ROW]])
    await recordTicketFromSession(guestSession())
    expect(contactInserts()).toHaveLength(0)
  })
})
