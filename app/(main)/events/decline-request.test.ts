import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fixtures/events-fake-db'

// LIVE-4626: a host can turn a request down, kindly, and the person may ask again.
const fx = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  caps: new Set<string>(),
  bells: vi.fn(async (..._a: unknown[]) => {}),
  mails: [] as Record<string, unknown>[],
  mailAllowed: true,
}))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ ...fakeDb(fx.tables), auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@example.test` } } }) } } }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'host-1' }))
vi.mock('@/lib/core/load-capabilities', () => ({ getEventCapabilities: async () => fx.caps }))
vi.mock('@/lib/notifications/event-notice', () => ({ notifyEventPeople: fx.bells }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: fx.mailAllowed }) }))
vi.mock('@/lib/email', () => ({
  sendEventRequestDeclinedEmail: async (p: Record<string, unknown>) => { fx.mails.push(p) },
  sendGuestRsvpConfirmationEmail: async () => {}, sendEventRsvpConfirmationEmail: async () => {},
}))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: async () => undefined }))
import { declineEventRsvp } from './admin-actions'
import { setRsvp } from '@/lib/events/rsvp-depth'

const seat = (over: Record<string, unknown> = {}) => ({ id: 'r1', event_id: 'event-1', profile_id: 'maya', guest_email: null, guest_name: null, status: 'going', approval_status: 'pending', plus_ones: 1, plus_one_names: ['Sam'], ...over })

beforeEach(() => {
  fx.caps = new Set(['event.editSettings'])
  fx.bells.mockClear()
  fx.mails = []
  fx.mailAllowed = true
  fx.tables = {
    events: [{ id: 'event-1', title: 'Sound bath', slug: 'sound-bath', starts_at: '2099-01-01T19:00:00Z', ends_at: null, time_zone: null, is_cancelled: false }],
    event_rsvps: [seat()],
    profiles: [{ id: 'maya', display_name: 'Maya', auth_user_id: 'maya' }],
  }
})

describe('declineEventRsvp', () => {
  it('declines once, tells the member once, and leaves them free to ask again', async () => {
    expect(await declineEventRsvp('event-1', 'sound-bath', 'r1')).toEqual({ ok: true })
    expect(await declineEventRsvp('event-1', 'sound-bath', 'r1')).toHaveProperty('error')
    expect(fx.tables.event_rsvps[0]).toMatchObject({ status: 'not_going', approval_status: 'none', plus_ones: 0 })
    expect(fx.bells).toHaveBeenCalledTimes(1)
    expect(fx.mails).toMatchObject([{ to: 'maya@example.test', recipientProfileId: 'maya' }])
    await setRsvp(fakeDb(fx.tables) as never, { eventId: 'event-1', profileId: 'maya', status: 'going', approvalStatus: 'pending' })
    expect(await declineEventRsvp('event-1', 'sound-bath', 'r1')).toEqual({ ok: true })
  })
  it('emails a guest, who has no bell', async () => {
    fx.tables.event_rsvps = [seat({ profile_id: null, guest_email: 'guest@example.test', guest_name: 'Lee' })]
    await declineEventRsvp('event-1', 'sound-bath', 'r1')
    expect(fx.mails).toMatchObject([{ to: 'guest@example.test', recipientName: 'Lee', recipientProfileId: null }])
    expect(fx.bells).not.toHaveBeenCalled()
  })
  it('never undoes a yes that landed first, and honours the email switch', async () => {
    fx.tables.event_rsvps = [seat({ approval_status: 'approved' })]
    expect(await declineEventRsvp('event-1', 'sound-bath', 'r1')).toHaveProperty('error')
    expect(fx.tables.event_rsvps[0].status).toBe('going')
    fx.tables.event_rsvps = [seat()]
    fx.mailAllowed = false
    await declineEventRsvp('event-1', 'sound-bath', 'r1')
    expect(fx.mails).toEqual([])
  })
  it('says nothing to somebody who had already withdrawn', async () => {
    fx.tables.event_rsvps = [seat({ status: 'not_going' })]
    expect(await declineEventRsvp('event-1', 'sound-bath', 'r1')).toEqual({ ok: true })
    expect(fx.bells).not.toHaveBeenCalled()
    expect(fx.mails).toEqual([])
  })
  it('refuses anyone who does not run the event, and a row from another event', async () => {
    expect(await declineEventRsvp('event-2', 'other', 'r1')).toHaveProperty('error')
    fx.caps = new Set()
    expect(await declineEventRsvp('event-1', 'sound-bath', 'r1')).toEqual({ error: 'Unauthorized' })
    expect(fx.tables.event_rsvps[0].approval_status).toBe('pending')
  })
})
