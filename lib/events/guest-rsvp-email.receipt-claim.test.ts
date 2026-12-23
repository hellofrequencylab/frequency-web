import { beforeEach, describe, expect, it, vi } from 'vitest'

// The guest receipt sends once per submit. The claim itself is decided by Postgres
// (claim_guest_receipt, test/local-db/events_guest_rejoin.py races it); this file proves the sender
// obeys the answer, mints nothing when it loses, and still sends before the migration exists.

vi.mock('server-only', () => ({}))

const sent: unknown[] = []
const mints: string[] = []
let claim: { data: unknown; error: { message: string; code?: string } | null } = { data: true, error: null }

vi.mock('@/lib/email', () => ({
  sendGuestRsvpConfirmationEmail: vi.fn(async (p: unknown) => { sent.push(p) }),
  sendEventRsvpConfirmationEmail: vi.fn(),
}))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: vi.fn() }))
vi.mock('@/components/events/add-to-calendar', () => ({ buildGoogleCalendarUrl: () => 'https://calendar.example.test' }))
vi.mock('@/lib/events/guest-seat', () => ({
  mintGuestSeatUrl: vi.fn(async (_db: unknown, id: string) => { mints.push(id); return `https://app.example.test/seat/${id}` }),
}))

const EVENT = {
  title: 'Sample Studio night', slug: 'sample-night', starts_at: '2027-01-10T19:00:00Z', ends_at: null,
  location: 'Sample Studio', description: null, is_cancelled: false, time_zone: 'America/Los_Angeles',
  hide_address: false, venue_name: null, street: null, city: null, region: null,
  scope_id: null, scope_type: null, host: { display_name: 'Local Member' },
}
const SEAT = { id: 'rsvp-1', status: 'going', guest_name: 'Sample Guest', approval_status: 'none' }

function chain(result: unknown) {
  const c: Record<string, unknown> = {}
  for (const k of ['select', 'eq']) c[k] = () => c
  c.maybeSingle = async () => ({ data: result, error: null })
  return c
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => chain(table === 'events' ? EVENT : table === 'event_rsvps' ? SEAT : null),
    rpc: vi.fn(async (fn: string) => (fn === 'claim_guest_receipt' ? claim : { data: null, error: null })),
  }),
}))

const { sendGuestRsvpReceipt } = await import('./guest-rsvp-email')

beforeEach(() => {
  sent.length = 0
  mints.length = 0
  claim = { data: true, error: null }
})

describe('the guest receipt claim', () => {
  it('sends the receipt when this call wins the claim', async () => {
    await sendGuestRsvpReceipt('event-1', 'guest@example.test')
    expect(sent).toHaveLength(1)
    expect(mints).toEqual(['rsvp-1'])
  })

  it('a second submit that loses the claim sends nothing and mints no new link', async () => {
    await sendGuestRsvpReceipt('event-1', 'guest@example.test')
    claim = { data: false, error: null }
    await sendGuestRsvpReceipt('event-1', 'guest@example.test')
    expect(sent).toHaveLength(1)
    expect(mints).toEqual(['rsvp-1'])
  })

  it('still sends where the claim function does not exist yet', async () => {
    claim = { data: null, error: { message: 'function claim_guest_receipt does not exist', code: 'PGRST202' } }
    await sendGuestRsvpReceipt('event-1', 'guest@example.test')
    expect(sent).toHaveLength(1)
  })
})
