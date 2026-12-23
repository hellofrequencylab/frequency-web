import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fixtures/events-fake-db'

// LIVE-4810: "Request to join" reaches the host, once per real change.
const fx = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  notices: vi.fn(async (..._a: unknown[]) => {}),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => fakeDb(fx.tables) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => fakeDb(fx.tables) }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'member-1', isPlatformStaff: async () => false }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/notifications/event-notice', () => ({ notifyEventPeople: fx.notices }))
vi.mock('@/lib/events/crm-access', () => ({ loadEventCrmAccess: async () => ({}), eventCrmLockedError: () => '' }))
vi.mock('@/lib/events/dispatch', () => ({ composeEventDispatch: async () => ({}) }))
vi.mock('@/lib/events/guest-rsvp-email', () => ({ sendRsvpApprovedNotice: async () => {} }))
vi.mock('@/lib/events/waitlist-notify', () => ({ notifyPromotedSeat: async () => {} }))
vi.mock('@/lib/messages/direct-conversation', () => ({ findOrCreateDirectConversation: async () => 'c' }))
vi.mock('@/lib/messages/dm-notify', () => ({ notifyDirectMessage: async () => {} }))
vi.mock('@/lib/blocking', () => ({ isBlockedBetween: async () => false }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))
import { setEventRsvpDepth } from './social-actions'

const event = (over = {}) => ({ id: 'event-a', host_id: 'host-a', title: 'Sound bath', is_cancelled: false, starts_at: '2099-01-01T19:00:00Z', ends_at: null, time_zone: null, details: null, capacity: null, rsvp_requires_approval: true, ...over })
const join = (names: string[] = []) => setEventRsvpDepth('event-a', 'a', { status: 'going', plusOneNames: names })

beforeEach(() => {
  fx.notices.mockClear()
  fx.tables = { events: [event()], event_rsvps: [] }
})

describe('the host notice on setEventRsvpDepth', () => {
  it('tells the host about a request once, however often it is sent or edited', async () => {
    await join()
    await join()
    await join(['Sam'])
    expect(fx.notices.mock.calls).toEqual([[['host-a'], 'member-1', 'rsvp_request', 'event-a', 'asked to join "Sound bath"']])
  })
  it('tells the host about a yes when no approval is needed', async () => {
    fx.tables.events = [event({ rsvp_requires_approval: false })]
    await join()
    expect(fx.notices.mock.calls.map((c) => c[2])).toEqual(['rsvp_going'])
  })
  it('says nothing for a no, or for an answer that was refused', async () => {
    await setEventRsvpDepth('event-a', 'a', { status: 'not_going' })
    fx.tables = { events: [event({ is_cancelled: true })], event_rsvps: [] }
    expect(await join()).toEqual({ ok: false })
    expect(fx.notices).not.toHaveBeenCalled()
  })
})
