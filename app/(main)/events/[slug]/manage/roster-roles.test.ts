import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fixtures/events-fake-db'

// WHO MAY RUN THE ROSTER, through the REAL gate (host-gate, cohosts) and the REAL writes
// (rsvp-depth, attendance) over in-memory tables. Two events in two Spaces, each with its own host.

const fx = vi.hoisted(() => ({
  me: null as string | null,
  staff: false,
  tables: {} as Record<string, Record<string, unknown>[]>,
  approvedNotice: vi.fn(async (_eventId: string, _rsvpId: string) => {}),
}))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => fakeDb(fx.tables) }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => fx.me, isPlatformStaff: async () => fx.staff }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/events/guest-rsvp-email', () => ({ sendRsvpApprovedNotice: fx.approvedNotice }))
vi.mock('@/lib/events/guest-ticket-email', () => ({ sendGuestTicketReceipt: async () => {} }))
vi.mock('@/lib/events/member-ticket-email', () => ({ sendMemberTicketReceipt: async () => {} }))
vi.mock('@/lib/events/crm-access', () => ({ loadEventCrmAccess: async () => ({ canMessage: false }) }))

import { approveEventRsvpFromManage } from './actions'
import { setSeatAttendedFromManage } from './attendance-actions'

const row = (id: string) => fx.tables.event_rsvps.find((r) => r.id === id)!
const approve = () => approveEventRsvpFromManage('event-a', 'a', 'asking')
const mark = () => setSeatAttendedFromManage('event-a', 'a', { kind: 'rsvp', id: 'seated' }, true)

beforeEach(() => {
  fx.staff = false
  fx.approvedNotice.mockClear()
  fx.tables = {
    events: [
      { id: 'event-a', host_id: 'host-a', host_space_id: 'space-a' },
      { id: 'event-b', host_id: 'host-b', host_space_id: 'space-b' },
    ],
    event_cohosts: [
      { id: 'c1', event_id: 'event-a', profile_id: 'cohost-a', status: 'accepted' },
      { id: 'c2', event_id: 'event-a', profile_id: 'invited-a', status: 'invited' },
      { id: 'c3', event_id: 'event-b', profile_id: 'cohost-b', status: 'accepted' },
    ],
    event_rsvps: [
      { id: 'asking', event_id: 'event-a', profile_id: null, guest_email: 'guest@example.test', status: 'going', approval_status: 'pending' },
      { id: 'seated', event_id: 'event-a', profile_id: 'member-1', status: 'going', approval_status: 'none', attended_at: null },
    ],
  }
})

describe('roster management by role', () => {
  it.each(['host-a', 'cohost-a'])('%s approves a request and marks attendance', async (who) => {
    fx.me = who
    await approve()
    expect(row('asking').approval_status).toBe('approved')
    expect((await mark()).ok).toBe(true)
    expect(row('seated').attended_by).toBe(who)
  })

  it.each([
    ['the host of another Space', 'host-b'],
    ['a cohost of another Space', 'cohost-b'],
    ['a cohost who never accepted', 'invited-a'],
    ['a member with a seat', 'member-1'],
    ['nobody signed in', null],
  ])('%s is refused and writes nothing', async (_label, who) => {
    fx.me = who
    await approve()
    expect(await mark()).toEqual({ ok: false, error: 'forbidden' })
    expect(row('asking').approval_status).toBe('pending')
    expect(row('seated').attended_at).toBeNull()
    expect(fx.approvedNotice).not.toHaveBeenCalled()
  })

  it('a cohost who is removed, and a host who hands the event on, lose it on the next call', async () => {
    fx.tables.event_cohosts = fx.tables.event_cohosts.filter((r) => r.profile_id !== 'cohost-a')
    fx.tables.events[0].host_id = 'host-new'
    for (const who of ['cohost-a', 'host-a']) {
      fx.me = who
      await approve()
      expect(await mark()).toEqual({ ok: false, error: 'forbidden' })
    }
    expect(row('asking').approval_status).toBe('pending')
  })

  it("a host cannot reach another event's row by naming it under their own event", async () => {
    fx.me = 'host-b'
    await approveEventRsvpFromManage('event-b', 'b', 'asking')
    expect(row('asking').approval_status).toBe('pending')
    expect(fx.approvedNotice).not.toHaveBeenCalled()
  })

  it('two hosts approving the same request is one admission and one notice', async () => {
    fx.me = 'host-a'
    await approve()
    fx.me = 'cohost-a'
    await approve()
    expect(fx.approvedNotice).toHaveBeenCalledTimes(1)
  })
})
