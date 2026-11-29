import { describe, it, expect, vi, beforeEach } from 'vitest'

// BOOK-020: the follow-up after a session. The handler sends one email (thanks, book again, review) for a
// finished, confirmed, attended booking, inside the lifecycle cap and the person's consent, and nothing else.

type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
function builder(table: string) {
  const filters: Record<string, unknown> = {}
  const api = {
    select: () => api,
    eq(col: string, val: unknown) {
      filters[col] = val
      return api
    },
    order: () => api,
    limit: () => api,
    async maybeSingle() {
      const rows = (tables[table] ?? []).filter((r) => Object.entries(filters).every(([k, v]) => r[k] === v))
      return { data: rows[0] ?? null, error: null }
    },
  }
  return api
}
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => builder(t),
    auth: { admin: { getUserById: async () => ({ data: { user: { email: 'member@example.test' } } }) } },
  }),
}))

const jobs: { kind: string; payload: Record<string, unknown>; opts?: { runAfter?: Date; dedupeKey?: string } }[] = []
vi.mock('@/lib/queue/outbox', () => ({
  enqueue: async (kind: string, payload: Record<string, unknown>, opts?: { runAfter?: Date; dedupeKey?: string }) => {
    jobs.push({ kind, payload, opts })
    return { enqueued: true }
  },
  enqueueMany: async () => undefined,
}))
vi.mock('@/lib/suppression', () => ({ isSuppressed: async () => false }))
vi.mock('@/lib/notifications/router', () => ({ routeNotification: async () => ({ sent: true }) }))
vi.mock('@/lib/sites/site-booking', () => ({ siteBookUrl: async () => 'https://river.test/book' }))

let reservation: 'reserved' | 'capped' | 'duplicate' | 'error' = 'reserved'
const reserved: { kind: string; dedupeKey: string; recipient: string }[] = []
const released: string[] = []
vi.mock('@/lib/lifecycle/cap-io', () => ({
  reserveLifecycleSend: async (_a: unknown, input: { kind: string; dedupeKey: string; recipient: string }) => {
    reserved.push(input)
    return reservation
  },
  releaseLifecycleSend: async (_a: unknown, key: string) => { released.push(key) },
}))
let memberAllowed = true
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: memberAllowed }) }))
let contactAllowed = true
vi.mock('@/lib/crm/contact-consent', () => ({ canEmailContact: async () => ({ allowed: contactAllowed }) }))
vi.mock('@/lib/unsubscribe-tokens', () => ({
  buildSpaceUnsubscribeUrl: ({ email }: { email: string }) => `https://frequencylocal.com/unsubscribe?s=space-1&e=${email}&t=x`,
}))
const timeline: { summary: string; idempotencyKey: string }[] = []
vi.mock('@/lib/crm/interactions', () => ({
  recordSpaceMemberActivity: async (input: { summary: string; idempotencyKey: string }) => { timeline.push(input) },
}))

import { BOOKING_FOLLOW_UP_KIND, runBookingFollowUp, scheduleBookingFollowUp } from './booking-notify'
import { FOLLOW_UP_DELAY_MS } from './booking-follow-up'

const HOUR = 3_600_000
const ended = (hoursAgo: number) => new Date(Date.now() - hoursAgo * HOUR).toISOString()
const emails = () => jobs.filter((j) => j.kind === 'email').map((j) => j.payload as { to: string; subject: string; html: string; text: string; headers?: Record<string, string> })

function seed(over: Row = {}, prefs: unknown = {}) {
  tables.space_bookings = [{ id: 'b1', space_id: 'space-1', member_profile_id: 'member-1', guest_name: null, guest_email: null, service_type_id: 'svc-1', starts_at: ended(4), ends_at: ended(3), status: 'confirmed', ...over }]
  tables.spaces = [{ id: 'space-1', name: 'River Studio', brand_name: null, slug: 'river', domain: null, owner_profile_id: 'owner-1', preferences: prefs }]
}

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k]
  jobs.length = 0
  reserved.length = 0
  released.length = 0
  timeline.length = 0
  reservation = 'reserved'
  memberAllowed = true
  contactAllowed = true
  tables.profiles = [{ id: 'member-1', display_name: 'Ana', auth_user_id: 'auth-1' }]
  tables.space_service_types = [{ id: 'svc-1', name: 'Deep tissue' }]
})

describe('scheduleBookingFollowUp', () => {
  it('queues one job per booking for two hours after the session ends', async () => {
    const endsAt = new Date(Date.now() + 5 * HOUR).toISOString()
    await scheduleBookingFollowUp('b1', endsAt)
    expect(jobs).toHaveLength(1)
    expect(jobs[0].kind).toBe(BOOKING_FOLLOW_UP_KIND)
    expect(jobs[0].opts?.runAfter?.getTime()).toBe(Date.parse(endsAt) + FOLLOW_UP_DELAY_MS)
    expect(jobs[0].opts?.dedupeKey).toBe('booking_follow_up:b1')
  })
})

describe('runBookingFollowUp', () => {
  it('thanks a member, links the same service and the reviews, and logs it on their timeline', async () => {
    seed({}, { bookingFollowUp: { enabled: true, note: 'Drink water today.' } })
    await runBookingFollowUp({ bookingId: 'b1' })
    const [mail] = emails()
    expect(mail.to).toBe('member@example.test')
    expect(mail.subject).toBe('Thanks for coming to River Studio')
    expect(mail.html).toContain('Deep tissue')
    expect(mail.html).toContain('Drink water today.')
    expect(mail.html).toContain('/spaces/river/book?service=svc-1')
    expect(mail.html).toContain('/spaces/river/reviews')
    expect(mail.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(mail.text).not.toMatch(/[–—]/)
    expect(reserved).toEqual([expect.objectContaining({ kind: 'booking_follow_up', dedupeKey: 'booking_follow_up:b1', recipient: 'member@example.test' })])
    expect(timeline).toHaveLength(1)
  })

  it('mails a guest at their own address with the website book link', async () => {
    seed({ member_profile_id: null, guest_name: 'Sam', guest_email: 'sam@example.test' })
    await runBookingFollowUp({ bookingId: 'b1' })
    const [mail] = emails()
    expect(mail.to).toBe('sam@example.test')
    expect(mail.html).toContain('https://river.test/book?service=svc-1')
  })

  it.each([
    ['a cancelled booking', () => seed({ status: 'cancelled' })],
    ['a session that has not ended', () => seed({ ends_at: new Date(Date.now() + HOUR).toISOString() })],
    ['a session that ended days ago', () => seed({ ends_at: ended(24 * 4) })],
    ['a Space that switched the follow-up off', () => seed({}, { bookingFollowUp: { enabled: false } })],
    ['a no-show', () => { seed(); tables.contact_interactions = [{ id: 'i1', space_id: 'space-1', idempotency_key: 'booking_no_show:b1' }] }],
  ])('sends nothing and reserves nothing for %s', async (_name, arrange) => {
    arrange()
    await runBookingFollowUp({ bookingId: 'b1' })
    expect(emails()).toHaveLength(0)
    expect(reserved).toHaveLength(0)
  })

  it('respects an unsubscribe and a member mute before the cap is touched', async () => {
    seed()
    contactAllowed = false
    await runBookingFollowUp({ bookingId: 'b1' })
    contactAllowed = true
    memberAllowed = false
    await runBookingFollowUp({ bookingId: 'b1' })
    expect(emails()).toHaveLength(0)
    expect(reserved).toHaveLength(0)
  })

  it('drops a follow-up the daily or weekly cap holds, and one already sent', async () => {
    seed()
    reservation = 'capped'
    await runBookingFollowUp({ bookingId: 'b1' })
    reservation = 'duplicate'
    await runBookingFollowUp({ bookingId: 'b1' })
    expect(emails()).toHaveLength(0)
    expect(timeline).toHaveLength(0)
  })

  it('throws so the queue retries when the cap cannot be read', async () => {
    seed()
    reservation = 'error'
    await expect(runBookingFollowUp({ bookingId: 'b1' })).rejects.toThrow()
    expect(emails()).toHaveLength(0)
  })
})
