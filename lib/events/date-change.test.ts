import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EmailPayload } from '@/lib/email'
import { fakeDb } from '@/test/fixtures/events-fake-db'

const fx = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  jobs: [] as { kind: string; payload: Record<string, unknown>; runAfter?: Date }[],
  muted: new Set<string>(),
  down: false,
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  ...fakeDb(fx.tables),
  auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@example.com` } } }) } },
}) }))
vi.mock('@/lib/queue/outbox', () => ({ enqueue: async (kind: string, payload: Record<string, unknown>, opts?: { runAfter?: Date }) => {
  if (fx.down) throw new Error('synthetic queue refusal')
  fx.jobs.push({ kind, payload, runAfter: opts?.runAfter })
  return { enqueued: true }
} }))
vi.mock('@/lib/billing/tickets', () => ({ refundTicket: vi.fn() }))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async (id: string) => ({ allowed: !fx.muted.has(id) }) }))
vi.mock('@/lib/suppression', () => ({ isSuppressed: async () => false }))
vi.mock('@/lib/unsubscribe-tokens', () => ({ buildUnsubscribeUrl: () => 'https://frequencylocal.com/unsubscribe/synthetic' }))
vi.mock('./event-lifecycle', () => ({ cancelAudit: async () => {} }))
import { DATE_CHANGE_WAIT_MS, EVENT_DATE_CHANGED_KIND, queueDateChangeNotice, runEventDateChanged } from './date-change'

const OLD = { starts_at: '2099-01-15T19:00:00Z', time_zone: 'America/Los_Angeles' }
const mails = () => fx.jobs.filter((j) => j.kind === 'email').map((j) => j.payload as unknown as EmailPayload)
const notices = () => fx.jobs.filter((j) => j.kind === EVENT_DATE_CHANGED_KIND)
const run = () => runEventDateChanged({ eventId: 'e1', startsAt: OLD.starts_at, timeZone: OLD.time_zone })
const event = () => fx.tables.events[0]

beforeEach(() => {
  fx.jobs = []
  fx.muted.clear()
  fx.down = false
  const member = (id: string) => ({ id, auth_user_id: id, display_name: id })
  fx.tables = {
    notification_queue: [],
    events: [{ id: 'e1', slug: 'sample', title: 'Sample Studio night', status: 'published', visibility: 'public', is_cancelled: false, ends_at: null, ...OLD, starts_at: '2099-01-22T18:00:00Z' }],
    profiles: ['going', 'waiting', 'buyer', 'declined'].map(member),
    event_rsvps: [
      { event_id: 'e1', status: 'going', profile_id: 'going' },
      { event_id: 'e1', status: 'waitlist', profile_id: 'waiting' },
      { event_id: 'e1', status: 'not_going', profile_id: 'declined' },
      { event_id: 'e1', status: 'going', profile_id: null, guest_email: 'Guest@example.com', guest_name: 'Sam' },
      { event_id: 'other', status: 'going', profile_id: 'declined' },
    ],
    event_tickets: [
      { event_id: 'e1', status: 'succeeded', buyer_profile_id: 'buyer' },
      { event_id: 'e1', status: 'succeeded', buyer_profile_id: 'going' },
      { event_id: 'e1', status: 'succeeded', buyer_profile_id: null, guest_email: 'guest@example.com' },
      { event_id: 'e1', status: 'refunded', buyer_profile_id: 'declined' },
    ],
  }
})

describe('after a save', () => {
  it('queues one notice, a few minutes out, with the date as it was', async () => {
    const from = Date.now()
    await queueDateChangeNotice('e1', OLD)
    expect(notices()).toHaveLength(1)
    expect(notices()[0].payload).toEqual({ eventId: 'e1', startsAt: OLD.starts_at, timeZone: OLD.time_zone })
    expect(notices()[0].runAfter!.getTime()).toBeGreaterThanOrEqual(from + DATE_CHANGE_WAIT_MS)
  })

  it('queues nothing when the time did not move, and something when only the zone did', async () => {
    event().starts_at = OLD.starts_at
    await queueDateChangeNotice('e1', OLD)
    expect(notices()).toHaveLength(0)
    event().time_zone = 'America/New_York'
    await queueDateChangeNotice('e1', OLD)
    expect(notices()).toHaveLength(1)
  })

  it('a second edit while one is waiting adds no second notice', async () => {
    fx.tables.notification_queue.push({ id: 'q', kind: EVENT_DATE_CHANGED_KIND, status: 'pending', 'payload->>eventId': 'e1' })
    await queueDateChangeNotice('e1', OLD)
    expect(notices()).toHaveLength(0)
  })

  it('a queue that refuses never fails the save', async () => {
    fx.down = true
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(queueDateChangeNotice('e1', OLD)).resolves.toBeUndefined()
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })
})

describe('when the notice runs', () => {
  it('tells everyone holding a place once, and nobody else', async () => {
    await run()
    expect(mails().map((m) => m.to).sort()).toEqual(['buyer@example.com', 'going@example.com', 'guest@example.com', 'waiting@example.com'])
  })

  it('says the new time, the old time and how to update the calendar', async () => {
    await run()
    for (const m of mails()) {
      for (const part of [m.html, m.text ?? '']) {
        expect(part).toMatch(/Jan(uary)? 22/)
        expect(part).toMatch(/Jan(uary)? 15/)
        expect(part).toContain('/events/sample/event.ics')
      }
    }
    const guest = mails().find((m) => m.to === 'guest@example.com')!
    expect(guest.text).toContain('Hi Sam')
    expect(guest.text).not.toContain('/settings/notifications')
  })

  it('respects a member who turned event email off', async () => {
    fx.muted.add('going')
    await run()
    expect(mails().map((m) => m.to)).not.toContain('going@example.com')
  })

  it('offers no calendar file for a private event, whose file carries no title', async () => {
    event().visibility = 'circle_only'
    await run()
    expect(mails()).toHaveLength(4)
    for (const m of mails()) expect(m.html + m.text).not.toContain('event.ics')
  })

  it.each([
    ['the old time came back', { starts_at: OLD.starts_at }],
    ['it was cancelled', { is_cancelled: true }],
    ['it was removed', { removed_at: '2026-12-21T00:00:00Z' }],
    ['it is a draft', { status: 'draft' }],
    ['it is already over', { starts_at: '2020-01-01T19:00:00Z' }],
  ])('sends nothing when %s', async (_why, patch) => {
    Object.assign(event(), patch)
    await run()
    expect(mails()).toHaveLength(0)
  })
})
