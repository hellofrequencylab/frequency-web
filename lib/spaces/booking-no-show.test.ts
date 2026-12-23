// LIVE-4803. A no-show mark can be taken back, and a website guest can carry one. The real booking store and the real
// timeline writer run over in-memory rows, so what is marked is what the owner's list and the follow-up read.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  me: 'owner' as string | null,
  admin: true,
  failWrites: false,
  touched: new Set<string>(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => h.me, getCallerProfile: async () => (h.me ? { id: h.me, webRole: 'none' } : null) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => ({ id, slug: 'river', name: 'River Studio', ownerProfileId: 'owner' }), patchSpacePreferences: vi.fn() }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ isAdmin: h.admin, canEditProfile: true }) }))
vi.mock('@/lib/env/string', async (orig) => ({ ...(await orig<object>()), envFlag: () => true }))
vi.mock('@/lib/queue/outbox', () => ({
  enqueue: async (kind: string, payload: Row, opts: { dedupeKey: string }) => { (h.tables.notification_queue ??= []).push({ kind, payload, dedupe_key: opts.dedupeKey, status: 'pending' }) },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      h.touched.add(table)
      const all = () => (h.tables[table] ??= [])
      const tests: ((r: Row) => boolean)[] = []
      let op: null | ((hit: Row[]) => Row[]) = null
      const run = () => {
        if (op && h.failWrites) return { data: null, error: { message: 'down' } }
        const hit = all().filter((r) => tests.every((t) => t(r)))
        return { data: op ? op(hit) : hit, error: null }
      }
      const q: Record<string, unknown> = {}
      Object.assign(q, {
        select: () => q, order: () => q, limit: () => q,
        eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
        gte: () => q, gt: () => q, lt: () => q,
        in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
        ilike: (k: string, v: string) => (tests.push((r) => String(r[k]).toLowerCase() === v.replace(/\\(.)/g, '$1').toLowerCase()), q),
        delete: () => ((op = (hit) => { h.tables[table] = all().filter((r) => !hit.includes(r)); return hit }), q),
        upsert: (rows: Row[]) => ((op = () => {
          const fresh = rows.filter((n) => !all().some((r) => r.idempotency_key === n.idempotency_key)).map((n) => ({ id: 'i', ...n }))
          all().push(...fresh)
          return fresh
        }), q),
        maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (done: (v: unknown) => unknown) => Promise.resolve(run()).then(done),
      })
      return q
    },
  }),
}))
import { CREATOR_CALL_SERVICE_ID } from '@/lib/events/creator-call'
import { listSpaceBookings, markBookingNoShow, undoBookingNoShow } from './booking'

const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const marks = () => h.tables.contact_interactions
const shown = async (id: string) => (await listSpaceBookings('river-id')).find((b) => b.id === id)?.noShow

beforeEach(() => {
  h.me = 'owner'
  h.admin = true
  h.failWrites = false
  h.touched.clear()
  const base = { space_id: 'river-id', status: 'confirmed', note: null, starts_at: at(-5), ends_at: at(-4) }
  h.tables = {
    space_bookings: [
      { ...base, id: 'member', member_profile_id: 'mia' },
      { ...base, id: 'guest', member_profile_id: null, guest_name: 'Grace', guest_email: 'Grace_H@example.com' },
      { ...base, id: 'later', member_profile_id: 'mia', starts_at: at(5), ends_at: at(6) },
    ],
    contacts: [
      { id: 'c-elsewhere', space_id: 'other', email: 'grace_h@example.com' },
      { id: 'c-grace', space_id: 'river-id', email: 'grace_h@example.com' },
    ],
    contact_interactions: [],
    notification_queue: [],
  }
})

describe('undoing a no-show', () => {
  it('clears the mark everywhere it is read, and it can be marked again', async () => {
    await markBookingNoShow('member')
    expect(await shown('member')).toBe(true)
    expect(await undoBookingNoShow('member')).not.toHaveProperty('error')
    expect(marks()).toEqual([])
    expect(await shown('member')).toBe(false)
    expect(await markBookingNoShow('member')).not.toHaveProperty('error')
    expect(marks()).toHaveLength(1)
  })

  it('takes back only this booking, and a second undo from a stale tab is a clean yes', async () => {
    await markBookingNoShow('member')
    await markBookingNoShow('guest')
    await undoBookingNoShow('member')
    expect(await undoBookingNoShow('member')).not.toHaveProperty('error')
    expect(marks().map((m) => m.idempotency_key)).toEqual(['booking_no_show:guest'])
  })

  it('is for Space admins, and says so when it could not be saved', async () => {
    await markBookingNoShow('member')
    h.admin = false
    expect(await undoBookingNoShow('member')).toEqual({ error: 'You do not have permission to mark this booking.' })
    h.me = null
    expect(await undoBookingNoShow('member')).toHaveProperty('error')
    h.me = 'owner'
    h.admin = true
    h.failWrites = true
    expect(await undoBookingNoShow('member')).toEqual({ error: 'We could not undo the no-show. Try again.' })
    expect(marks()).toHaveLength(1)
  })

  it('never touches an order, a payment or the booking itself', async () => {
    const before = structuredClone(h.tables.space_bookings)
    await markBookingNoShow('member')
    await undoBookingNoShow('member')
    expect([...h.touched].sort()).toEqual(['contact_interactions', 'space_bookings'])
    expect(h.tables.space_bookings).toEqual(before)
  })

  it('stops a missed walkthrough note that has not gone out, and leaves one already sent', async () => {
    h.tables.space_bookings[1].service_type_id = CREATOR_CALL_SERVICE_ID
    await markBookingNoShow('guest')
    expect(h.tables.notification_queue).toHaveLength(1)
    await undoBookingNoShow('guest')
    expect(h.tables.notification_queue).toEqual([])
    await markBookingNoShow('guest')
    h.tables.notification_queue[0].status = 'done'
    await undoBookingNoShow('guest')
    expect(h.tables.notification_queue).toHaveLength(1)
  })
})

describe('a website guest', () => {
  it('is marked once, on this Space’s own contact for that address', async () => {
    expect(await markBookingNoShow('guest')).not.toHaveProperty('error')
    expect(await markBookingNoShow('guest')).not.toHaveProperty('error')
    expect(marks()).toHaveLength(1)
    expect(marks()[0]).toMatchObject({ subject_kind: 'contact', subject_id: 'c-grace', space_id: 'river-id', owner_profile_id: 'owner' })
    expect(await shown('guest')).toBe(true)
  })

  it('who is not in the Space’s contacts is refused with the next step', async () => {
    h.tables.contacts.pop()
    expect(await markBookingNoShow('guest')).toEqual({ error: expect.stringMatching(/not in your contacts. Add them/) })
    expect(marks()).toEqual([])
  })
})

it('does not say a mark was saved when it was not, and refuses a booking still ahead', async () => {
  h.failWrites = true
  expect(await markBookingNoShow('member')).toEqual({ error: 'We could not save the no-show. Try again.' })
  h.failWrites = false
  expect(await markBookingNoShow('later')).toEqual({ error: 'This booking has not started yet.' })
})
