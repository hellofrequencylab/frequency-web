import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fakeDb } from '@/test/fixtures/events-fake-db'

const fx = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>, enqueue: vi.fn(), allowed: true,
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => fakeDb(fx.tables) }))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: fx.enqueue }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: fx.allowed }) }))
vi.mock('./host-space', () => ({ resolveHostingSpaceIdFromRow: async (ev: { host_space_id: string }) =>
  ev.host_space_id === 'root' ? null : ev.host_space_id }))
import { guestHostNotice } from './host-rsvp-notice'

const email = 'visitor@example.org'
const run = () => guestHostNotice('event', email)
beforeEach(() => {
  fx.enqueue.mockClear()
  fx.allowed = true
  fx.tables = {
    events: [{ id: 'event', title: 'Tea', host_id: 'host', host_space_id: 'studio', space_id: 'venue',
      visibility: 'public', status: 'published', removed_at: null, starts_at: '2099-05-10T14:00:00Z' }],
    event_rsvps: [{ id: 'seat', event_id: 'event', status: 'going', approval_status: 'none', guest_email: email,
      created_at: new Date().toISOString(), profile_id: null, from_ticket_id: null, guest_claimed_by: null }],
    spaces: [{ id: 'studio', type: 'business', status: 'active', owner_profile_id: 'owner' }],
  }
})

describe('guest RSVP bell', () => {
  it('uses a stable key on both doors and keeps guest details out of the queue', async () => {
    await Promise.all([run(), run()])
    expect(fx.enqueue).toHaveBeenCalledTimes(2)
    for (const [kind, payload, opts] of fx.enqueue.mock.calls) {
      expect(kind).toBe('inapp')
      expect(payload).toMatchObject({ actorId: null, profileId: 'host', type: 'rsvp_going', referenceId: 'event',
        dedupeKey: 'guest-rsvp:seat:host', body: 'A guest is going to "Tea"' })
      expect(opts.dedupeKey).toBe(payload.dedupeKey)
      expect(JSON.stringify(payload)).not.toContain(email)
    }
  })
  it('routes requests to the hosting Space when a person host is missing', async () => {
    fx.tables.events[0].host_id = null
    fx.tables.event_rsvps[0].approval_status = 'pending'
    await run()
    expect(fx.enqueue.mock.calls[0][1]).toMatchObject({ profileId: 'owner', type: 'rsvp_request' })
  })
  it('respects event preferences', async () => {
    fx.allowed = false
    await run()
    expect(fx.enqueue).not.toHaveBeenCalled()
  })
  it.each([{ status: 'waitlist' }, { status: 'not_going' }, { approval_status: 'denied' }, { guest_claimed_by: 'x' },
    { event_id: 'other' }, { guest_email: 'other@example.org' }, { created_at: '2020-01-10' }, { from_ticket_id: 'ticket' }])('ignores an ineligible seat %o', async patch => {
    Object.assign(fx.tables.event_rsvps[0], patch)
    await run()
    expect(fx.enqueue).not.toHaveBeenCalled()
  })
  it.each([{ host_id: null, host_space_id: null }, { host_id: null, host_space_id: 'root' },
    { is_cancelled: true }, { visibility: 'private' }, { status: 'draft' }])('ignores an ineligible event %o', async patch => {
    Object.assign(fx.tables.events[0], patch)
    await run()
    expect(fx.enqueue).not.toHaveBeenCalled()
  })
})
