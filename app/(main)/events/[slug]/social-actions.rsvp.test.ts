import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fixtures/events-fake-db'

// "Request to join" and the named-guests sheet, through the real action, gate and writes. The two
// clients are kept apart so the test can see WHICH one wrote: the database's seat rules (no free
// seat on a paid event, no self-approval) only bind a member's own session.

const fx = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  sessionWrites: 0,
  adminWrites: [] as string[],
  notify: vi.fn(async () => {}),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => fakeDb(fx.tables, { beforeUpdate: (t) => fx.adminWrites.push(t) }),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => fakeDb(fx.tables, { beforeUpdate: () => { fx.sessionWrites++ } }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'member-1', isPlatformStaff: async () => false }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/notifications/event-notice', () => ({ notifyEventPeople: async () => {} }))
vi.mock('@/lib/events/crm-access', () => ({ loadEventCrmAccess: async () => ({}), eventCrmLockedError: () => '' }))
vi.mock('@/lib/events/dispatch', () => ({ composeEventDispatch: async () => ({}) }))
vi.mock('@/lib/events/guest-rsvp-email', () => ({ sendRsvpApprovedNotice: async () => {} }))
vi.mock('@/lib/events/waitlist-notify', () => ({ notifyPromotedSeat: fx.notify }))
vi.mock('@/lib/messages/direct-conversation', () => ({ findOrCreateDirectConversation: async () => 'c' }))
vi.mock('@/lib/messages/dm-notify', () => ({ notifyDirectMessage: async () => {} }))
vi.mock('@/lib/blocking', () => ({ isBlockedBetween: async () => false }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))

import { setEventRsvpDepth } from './social-actions'

const mine = () => fx.tables.event_rsvps.find((r) => r.profile_id === 'member-1')
const answer = (status: 'going' | 'not_going') => setEventRsvpDepth('event-a', 'a', { status })

beforeEach(() => {
  fx.sessionWrites = 0
  fx.adminWrites.length = 0
  fx.notify.mockClear()
  fx.tables = {
    events: [{ id: 'event-a', host_id: 'host-a', is_cancelled: false, starts_at: '2099-01-01T19:00:00Z', ends_at: null, time_zone: null, details: null, capacity: 1, rsvp_requires_approval: true }],
    event_rsvps: [],
  }
})

describe('setEventRsvpDepth', () => {
  it('a request to join is saved once as pending, on the member session, however often it is sent', async () => {
    expect(await answer('going')).toEqual({ ok: true })
    expect(await answer('going')).toEqual({ ok: true })
    expect(fx.tables.event_rsvps).toHaveLength(1)
    expect(mine()).toMatchObject({ status: 'going', approval_status: 'pending' })
    expect(fx.sessionWrites).toBeGreaterThan(0)
    expect(fx.adminWrites).toEqual([])
  })

  it('moving from maybe to going on an approval event asks the host', async () => {
    fx.tables.event_rsvps.push({ id: 'r1', event_id: 'event-a', profile_id: 'member-1', status: 'maybe', approval_status: 'none', plus_ones: 0 })
    await answer('going')
    expect(mine()?.approval_status).toBe('pending')
  })

  it('leaving a confirmed seat gives it to the next person once, with one notice', async () => {
    fx.tables.event_rsvps.push(
      { id: 'r1', event_id: 'event-a', profile_id: 'member-1', status: 'going', approval_status: 'approved', plus_ones: 0 },
      { id: 'r2', event_id: 'event-a', profile_id: 'member-2', guest_email: null, status: 'waitlist', approval_status: 'none', waitlisted_at: '1' },
      { id: 'r3', event_id: 'event-a', profile_id: 'member-3', guest_email: null, status: 'waitlist', approval_status: 'none', waitlisted_at: '2' },
    )
    await answer('not_going')
    await answer('not_going')
    expect(fx.tables.event_rsvps.map((r) => r.status)).toEqual(['not_going', 'going', 'waitlist'])
    expect(fx.notify).toHaveBeenCalledTimes(1)
  })
})
