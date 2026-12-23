import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fixtures/events-fake-db'

// The ordinary Going press, through the real action and the real gate, on in-memory tables.
const fx = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  notices: vi.fn(async (..._a: unknown[]) => {}),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => fakeDb(fx.tables) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => fakeDb(fx.tables) }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'member-1', isPlatformStaff: async () => false, resolveCaller: async () => null }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/notifications/event-notice', () => ({ notifyEventPeople: fx.notices }))
vi.mock('@/lib/achievements', () => ({ processGamificationEvent: async () => {}, recordStreakActivity: async () => {} }))
vi.mock('@/lib/gems', () => ({ awardGems: async () => {} }))
vi.mock('@/lib/analytics/track', () => ({ track: async () => {} }))
vi.mock('@/lib/rewards/creation', () => ({ awardCreationToken: async () => {}, awardValidatedCreation: async () => {} }))
vi.mock('@/lib/crm/lead-capture', () => ({ captureEventLead: async () => {} }))
vi.mock('@/lib/email', () => ({ sendEventRsvpConfirmationEmail: async () => {} }))
vi.mock('@/lib/comms/sms', () => ({ sendSms: async () => ({ allowed: false }) }))
vi.mock('@/lib/events/waitlist-notify', () => ({ notifyPromotedSeat: async () => {} }))
vi.mock('@/lib/events/run-series', () => ({ runSiblings: async (_db: unknown, id: string) => (id === 'run-1' ? [{ id: 'run-2', slug: 'run-2' }] : []) }))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkEventGuestMeter: async () => ({ ok: true }), checkSpaceEventMeter: async () => ({ ok: true }) }))
vi.mock('@/lib/events/locked-allowance', () => ({ eventGuestLimit: async () => null, sayYesWithinGuestAllowance: async () => ({}), eventCreateLimit: async () => null, eventCreateRequestKey: () => null, createEventWithinAllowance: async () => ({}) }))
import { setRsvpStatus } from './actions'
import { RSVP_EVENT_CLOSED, RSVP_WINDOW_CLOSED } from '@/lib/events/rsvp-gate'

const event = (over: Record<string, unknown> = {}) => ({
  id: 'event-a', host_id: 'host-a', title: 'Sound bath', is_cancelled: false, starts_at: '2099-01-01T19:00:00Z', ends_at: null,
  time_zone: null, details: null, capacity: null, rsvp_requires_approval: false, ...over,
})
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)) }
const kinds = () => fx.notices.mock.calls.map((c) => [c[2], c[3]])

beforeEach(() => {
  fx.notices.mockClear()
  fx.tables = { events: [event()], event_rsvps: [] }
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('setRsvpStatus tells the host (LIVE-4810)', () => {
  it('once for a yes, and again only after a real change of mind', async () => {
    await setRsvpStatus('event-a', 'going')
    await setRsvpStatus('event-a', 'going')
    await flush()
    expect(fx.notices.mock.calls).toEqual([[['host-a'], 'member-1', 'rsvp_going', 'event-a', 'is going to "Sound bath"']])
    await setRsvpStatus('event-a', 'maybe')
    await setRsvpStatus('event-a', 'going')
    await flush()
    expect(kinds()).toHaveLength(2)
  })
  it('as a request when the host approves people', async () => {
    fx.tables.events = [event({ rsvp_requires_approval: true })]
    await setRsvpStatus('event-a', 'going')
    await flush()
    expect(kinds()).toEqual([['rsvp_request', 'event-a']])
  })
  it('once for a whole Run', async () => {
    fx.tables.events = [event({ id: 'run-1' }), event({ id: 'run-2' })]
    await setRsvpStatus('run-1', 'going')
    await flush()
    expect(fx.tables.event_rsvps).toHaveLength(2)
    expect(kinds()).toEqual([['rsvp_going', 'run-1']])
  })
  it('never for maybe, a no, or the host themself', async () => {
    await setRsvpStatus('event-a', 'maybe')
    await setRsvpStatus('event-a', 'not_going')
    fx.tables.events = [event({ host_id: 'member-1' })]
    await setRsvpStatus('event-a', 'going')
    await flush()
    expect(fx.notices).not.toHaveBeenCalled()
  })
})

describe('setRsvpStatus says why it refused (LIVE-4628)', () => {
  const wall = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 16)
  const windowShut = { rsvpWindow: { opensAt: null, closesAt: wall(-3) } }

  it('when the event was cancelled or is over', async () => {
    for (const over of [{ is_cancelled: true }, { starts_at: '2020-01-01T19:00:00Z' }]) {
      fx.tables.events = [event(over)]
      expect(await setRsvpStatus('event-a', 'going')).toEqual({ error: RSVP_EVENT_CLOSED })
    }
    expect(fx.tables.event_rsvps).toEqual([])
  })
  it('when the booking window is shut, for a new yes only', async () => {
    fx.tables.events = [event({ details: windowShut })]
    expect(await setRsvpStatus('event-a', 'going')).toEqual({ error: RSVP_WINDOW_CLOSED })
    expect(fx.tables.event_rsvps).toEqual([])
    fx.tables.event_rsvps = [{ id: 'r1', event_id: 'event-a', profile_id: 'member-1', status: 'going', approval_status: 'none' }]
    expect(await setRsvpStatus('event-a', 'going')).toEqual({ data: undefined })
    expect(await setRsvpStatus('event-a', 'going', { message: 'Bringing tea' })).toEqual({ error: RSVP_WINDOW_CLOSED })
    expect(await setRsvpStatus('event-a', 'not_going')).toEqual({ data: undefined })
    expect(fx.tables.event_rsvps[0].status).toBe('not_going')
  })
})
