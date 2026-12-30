import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { events, referrals, seats, SPACE_A, MEMBER, HOST } from '@/test/path-b-contract/fixtures'
import { FIRST_TOUCH_COOKIE, encodeFirstTouch } from '@/lib/attribution/first-touch'
import { CONSENT_COOKIE } from '@/lib/consent/cookie-consent'
import { isAdmitted } from '@/lib/events/admission'
import { attendanceCount } from '@/lib/events/attendance'
import { eventInstant } from '@/lib/time/zone'

const visitCookies = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => ({ value: visitCookies.get(name) }) }) }))

// 1:1 BOOKING (ENTITY-SPACES-SYSTEM section 2.4, booking v1). What is locked here, all network-free
// (the supabase admin client + auth + store + capability seam are mocked):
//   1. THE PURE SLOT GENERATOR is correct: open vs booked vs past slots, window boundaries (the
//      trailing partial slot is dropped), slot size, overlapping windows collapse, and no
//      double-book (a booked instant never reappears as open).
//   2. TIMEZONE math: a window stated in a non-UTC IANA zone produces the right UTC instants, and
//      the tz/UTC round-trip holds (including a DST-aware zone).
//   3. NORMALIZATION is fail-closed: malformed windows are dropped.
//   4. PERMISSION GATING on the actions: setSpaceAvailability / listSpaceBookings require
//      canEditProfile (anonymous + non-editor are rejected, nothing is written); createBooking
//      rejects an anonymous caller, a past time, a non-slot time, and an already-taken slot.

// ── Mock the caller identity + Space resolver + capability seam (toggled per test) ──────────────
let currentProfileId: string | null = 'member-0000-4000-a000-0000000membr'
let currentWebRole: 'none' | 'admin' | 'janitor' = 'none'
vi.mock('@/lib/auth', () => ({
  getMyProfileId: async () => currentProfileId,
  getCallerProfile: async () =>
    currentProfileId ? { id: currentProfileId, webRole: currentWebRole } : null,
}))

let resolvedSpace: { id: string; slug: string; ownerProfileId?: string | null } | null = {
  id: 'space-1',
  slug: 'river-yoga',
  ownerProfileId: 'owner-0000-4000-a000-0000000ownr',
}
vi.mock('./store', () => ({
  getSpaceById: async () => resolvedSpace,
}))

let canEdit = true
let isAdmin = true
// Keep the PURE entitlement readers real (the per-space-roles Phase 2 defense-in-depth in the action
// calls spaceFunctionAccess -> spaceEntitlements); override only getSpaceCapabilities.
vi.mock('./entitlements', async (orig) => ({
  ...(await orig<typeof import('./entitlements')>()),
  getSpaceCapabilities: async () => ({
    isOwner: canEdit,
    isAdmin,
    role: canEdit ? 'admin' : null,
    canEditProfile: canEdit,
    canManageMembers: isAdmin,
    canInvite: canEdit,
  }),
}))

// ── A chainable admin-client mock backed by an in-memory store ──────────────────────────────────
// availability[space_id] = rows; bookings = rows. Records inserts/deletes/updates for assertions.
type AvailRow = {
  id: string
  space_id: string
  weekday: number
  start_minute: number
  end_minute: number
  slot_minutes: number
  timezone: string
}
type BookRow = {
  id: string
  space_id: string
  // Null for a guest booking from a Space website (LIVE-835).
  member_profile_id: string | null
  guest_name?: string | null
  guest_email?: string | null
  starts_at: string
  ends_at: string
  status: string
  note: string | null
  answers?: unknown
  service_type_id?: string | null
  host_profile_id?: string | null
  room_key?: string | null
  booker_time_zone?: string | null
  // SCAN-834: the website guest hold columns.
  guest_confirm_token?: string | null
  guest_confirm_expires_at?: string | null
  guest_confirmed_at?: string | null
  guest_opt_in?: boolean | null
  // Phase 4 / BOOK-006: the paid hold columns.
  product_id?: string | null
  order_id?: string | null
  rescheduled_from?: string | null
}
type ServiceTypeRow = {
  room_key?: string | null
  host_mode?: string
  id: string
  space_id: string
  product_id?: string | null
  name: string
  duration_minutes: number
  active: boolean
  sort_order: number
  questions?: unknown
}
const db = {
  availability: [] as AvailRow[],
  bookings: [] as BookRow[],
  serviceTypes: [] as ServiceTypeRow[],
  serviceWrites: [] as Record<string, unknown>[],
  failServiceWrite: false,
  hosts: [] as { space_id: string; service_type_id: string; profile_id: string }[],
  profiles: [] as { id: string; display_name: string | null }[],
  inserts: [] as Record<string, unknown>[],
  deletes: [] as string[],
  // A switch to simulate the partial-unique-index rejection on a confirmed double-book.
  /** Hosts who left the team or are suspended. Null = the team cannot be read. */
  left: [] as string[] | null,
  failNextInsert: false,
  insertError: null as { code: string; message: string } | null,
  atomicMoves: true,
  beforeCancel: null as (() => void) | null,
  linkFailure: '' as '' | 'rejected' | 'lost-reply',
}

function availabilityBuilder() {
  const filters: { space_id?: string } = {}
  const api = {
    select() {
      return api
    },
    eq(col: string, val: string) {
      if (col === 'space_id') filters.space_id = val
      return api
    },
    delete() {
      return {
        async eq(_col: string, val: string) {
          db.deletes.push(val)
          db.availability = db.availability.filter((r) => r.space_id !== val)
          return { error: null }
        },
      }
    },
    async insert(rows: Record<string, unknown>[]) {
      for (const r of rows) {
        db.inserts.push(r)
        db.availability.push({ id: `a${db.availability.length}`, ...(r as object) } as AvailRow)
      }
      return { error: null }
    },
    then(resolve: (r: { data: AvailRow[] | null; error: null }) => unknown) {
      const data = db.availability.filter((r) => r.space_id === filters.space_id)
      return Promise.resolve(resolve({ data, error: null }))
    },
  }
  return api
}

function bookingsBuilder() {
  const filters: {
    space_id?: string
    status?: string
    statusIn?: string[]
    id?: string
    ids?: string[]
    orderId?: string
    onlyUnlinked?: boolean
    member?: string
    original?: string
    gte?: string
    gtEnds?: string
    token?: string
    lteExpires?: string
  } = {}
  let pendingInsert: Record<string, unknown> | null = null
  let pendingUpdate: Record<string, unknown> | null = null
  const matches = (b: BookRow): boolean =>
    (filters.space_id === undefined || b.space_id === filters.space_id) &&
    (filters.status === undefined || b.status === filters.status) &&
    (filters.statusIn === undefined || filters.statusIn.includes(b.status)) &&
    (filters.id === undefined || b.id === filters.id) &&
    (filters.ids === undefined || filters.ids.includes(b.id)) &&
    (!filters.onlyUnlinked || b.order_id == null) &&
    (filters.member === undefined || b.member_profile_id === filters.member) &&
    (filters.original === undefined || b.rescheduled_from === filters.original) &&
    (filters.orderId === undefined || b.order_id === filters.orderId) &&
    (filters.token === undefined || b.guest_confirm_token === filters.token) &&
    (filters.gte === undefined || b.starts_at >= filters.gte) &&
    (filters.gtEnds === undefined || b.ends_at > filters.gtEnds) &&
    (filters.lteExpires === undefined ||
      (typeof b.guest_confirm_expires_at === 'string' && b.guest_confirm_expires_at <= filters.lteExpires))
  const api = {
    select() {
      return api
    },
    in(col: string, vals: string[]) {
      // readBlockingBookings uses .in('status', ['confirmed','pending']) to exclude held + confirmed slots.
      if (col === 'status') filters.statusIn = vals
      if (col === 'id') filters.ids = vals
      return api
    },
    eq(col: string, val: string) {
      if (col === 'space_id') filters.space_id = val
      if (col === 'status') filters.status = val
      if (col === 'id') filters.id = val
      if (col === 'guest_confirm_token') filters.token = val
      if (col === 'order_id') filters.orderId = val
      if (col === 'member_profile_id') filters.member = val
      if (col === 'rescheduled_from') filters.original = val
      return api
    },
    is(col: string, value: null) {
      if (col === 'order_id' && value === null) filters.onlyUnlinked = true
      return api
    },
    gte(col: string, val: string) {
      if (col === 'starts_at') filters.gte = val
      return api
    },
    gt(col: string, val: string) {
      // BOOK-005: readBlockingBookings keys on ends_at, so an in-progress booking still blocks.
      if (col === 'ends_at') filters.gtEnds = val
      return api
    },
    lte(col: string, val: string) {
      // releaseExpiredGuestHolds: .lte('guest_confirm_expires_at', now)
      if (col === 'guest_confirm_expires_at') filters.lteExpires = val
      return api
    },
    order() {
      return api
    },
    insert(rows: Record<string, unknown>[]) {
      pendingInsert = rows[0] ?? null
      return api
    },
    update(patch: Record<string, unknown>) {
      pendingUpdate = patch
      return api
    },
    async maybeSingle() {
      // A compare-and-set update (.update().eq(...).eq(...).select().maybeSingle()): flip the filtered rows,
      // answer with the first one, or null when nothing matched.
      if (pendingUpdate) {
        if (pendingUpdate.order_id && db.linkFailure === 'rejected') return { data: null, error: { code: '42501' } }
        if (pendingUpdate.status === 'cancelled') db.beforeCancel?.()
        const hit = db.bookings.filter(matches)
        for (const row of hit) Object.assign(row, pendingUpdate)
        if (pendingUpdate.order_id && db.linkFailure === 'lost-reply') throw Error('response lost')
        return { data: hit[0] ?? null, error: null }
      }
      if (pendingInsert) {
        if (db.insertError) {
          const error = db.insertError
          db.insertError = null
          return { data: null, error }
        }
        if (db.failNextInsert) {
          db.failNextInsert = false
          return { data: null, error: { code: '23505', message: 'duplicate key' } }
        }
        const row = {
          id: `inserted-${db.bookings.length}`,
          ...(pendingInsert as object),
        } as BookRow
        // Fixture copy of the visit uniqueness guard. The two-session Postgres check
        // separately covers distinct times, rollback and moves in the same chain.
        if (pendingInsert.visit_event_id && !row.rescheduled_from && db.inserts.some(insert =>
          insert.visit_event_id === pendingInsert?.visit_event_id && insert.space_id === row.space_id &&
          insert.member_profile_id === row.member_profile_id && db.bookings.some(existing =>
            existing.member_profile_id === row.member_profile_id && existing.starts_at === insert.starts_at &&
            existing.space_id === row.space_id && ['pending', 'confirmed'].includes(existing.status)))) {
          return { data: null, error: { code: '23P01', message: 'Visit already linked' } }
        }
        if (db.atomicMoves && row.rescheduled_from && row.member_profile_id) {
          const old = db.bookings.find(b => b.id === row.rescheduled_from && b.space_id === row.space_id &&
            b.member_profile_id === row.member_profile_id && b.status === 'confirmed')
          if (!old) return { data: null, error: { code: 'FQ410' } }
          old.status = 'cancelled'
        }
        db.bookings.push(row)
        db.inserts.push(pendingInsert)
        return { data: row, error: null }
      }
      // a select().eq('id' | 'guest_confirm_token', ...).maybeSingle() read
      const row = db.bookings.find(matches) ?? null
      return { data: row, error: null }
    },
    then(resolve: (r: { data: BookRow[] | null; error: null }) => unknown) {
      // A filtered update awaited directly (releaseExpiredGuestHolds): flip every matching row.
      if (pendingUpdate) {
        for (const row of db.bookings.filter(matches)) Object.assign(row, pendingUpdate)
        return Promise.resolve(resolve({ data: null, error: null }))
      }
      const data = [...db.bookings.filter(matches)].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      return Promise.resolve(resolve({ data, error: null }))
    },
  }
  return api
}

function serviceTypesBuilder() {
  const filters: { space_id?: string; id?: string } = {}
  let update: Record<string, unknown> | null = null
  const api = {
    update(shape: Record<string, unknown>) {
      update = shape
      return api
    },
    select() {
      return api
    },
    eq(col: string, val: string) {
      if (col === 'space_id' || col === 'id') filters[col] = val
      return api
    },
    order() {
      return api
    },
    then(resolve: (r: { data: ServiceTypeRow[] | null; error: unknown }) => unknown) {
      const data = db.serviceTypes.filter((r) => r.space_id === filters.space_id && (!filters.id || r.id === filters.id))
      if (update) {
        db.serviceWrites.push(update)
        if (db.failServiceWrite) return Promise.resolve(resolve({ data: null, error: { code: '42703' } }))
        for (const row of data) Object.assign(row, update)
      }
      return Promise.resolve(resolve({ data, error: null }))
    },
  }
  return api
}

function profilesBuilder() {
  return {
    select() {
      return {
        async in(_col: string, ids: string[]) {
          return { data: db.profiles.filter((p) => ids.includes(p.id)) }
        },
      }
    },
  }
}

type CalendarEntryRow = {
  id: string
  space_id: string
  starts_at: string
  ends_at: string
  time_zone: string
  status: string
  blocks_time: boolean
  recurrence_rule: string | null
  exception_dates: string[]
  /** LIVE-536: the tombstone. A removed entry is still a row the service-role client can see, so
   *  the fake has to carry it or a test cannot tell a filtered read from an unfiltered one. */
  removed_at?: string | null
}
type ScheduleRow = {
  id: string
  space_id: string
  timezone: string | null
  buffer_before_minutes: number
  buffer_after_minutes: number
  min_notice_minutes: number
  booking_window_days: number
  active: boolean
}
const calendarDb: { entries: CalendarEntryRow[]; schedules: ScheduleRow[] } = { entries: [], schedules: [] }

/** readCalendarBlocks' two reads: the overlap read (`gt ends_at`) and the series read (`not
 *  recurrence_rule is null` + `lt starts_at`). Every filter is applied so the test proves a master that
 *  ENDED before the window is fetched only because it carries a rule. */
function calendarEntriesBuilder() {
  const filters: {
    space_id?: string
    blocks_time?: boolean
    gtEnds?: string
    ltStarts?: string
    ruleNotNull?: boolean
    liveOnly?: boolean
  } = {}
  const api = {
    select() {
      return api
    },
    eq(col: string, val: unknown) {
      if (col === 'space_id') filters.space_id = val as string
      if (col === 'blocks_time') filters.blocks_time = val as boolean
      return api
    },
    gt(col: string, val: string) {
      if (col === 'ends_at') filters.gtEnds = val
      return api
    },
    lt(col: string, val: string) {
      if (col === 'starts_at') filters.ltStarts = val
      return api
    },
    is(col: string, val: unknown) {
      if (col === 'removed_at' && val === null) filters.liveOnly = true
      return api
    },
    not(col: string, op: string, val: unknown) {
      if (col === 'recurrence_rule' && op === 'is' && val === null) filters.ruleNotNull = true
      return api
    },
    limit() {
      return api
    },
    then(resolve: (r: { data: CalendarEntryRow[] | null; error: null }) => unknown) {
      const data = calendarDb.entries.filter(
        (r) =>
          r.space_id === filters.space_id &&
          (filters.blocks_time === undefined || r.blocks_time === filters.blocks_time) &&
          (filters.gtEnds === undefined || r.ends_at > filters.gtEnds) &&
          (filters.ltStarts === undefined || r.starts_at < filters.ltStarts) &&
          (!filters.ruleNotNull || r.recurrence_rule !== null) &&
          (!filters.liveOnly || (r.removed_at ?? null) === null),
      )
      return Promise.resolve(resolve({ data, error: null }))
    },
  }
  return api
}

function schedulesBuilder() {
  const filters: { space_id?: string } = {}
  const api = {
    select() {
      return api
    },
    eq(col: string, val: unknown) {
      if (col === 'space_id') filters.space_id = val as string
      return api
    },
    order() {
      return api
    },
    limit() {
      return api
    },
    async maybeSingle() {
      const data = calendarDb.schedules.find((r) => r.space_id === filters.space_id && r.active) ?? null
      return { data, error: null }
    },
  }
  return api
}

// SCAN-834: what a guest hold must NOT do until the click, and what the click must do.
const captureLeadSpy = vi.fn(async (_input: unknown) => null)
// SEC-029: the three deposit gates, OFF by default so every existing suite keeps the dark path.
let depositsOn = false
const refundOrderSpy = vi.hoisted(() => vi.fn(async (_id: string, _o?: { ignorePolicy?: boolean }): Promise<{ ok?: true; error?: string }> => ({ ok: true })))
const checkoutSpy = vi.hoisted(() => vi.fn())
const expireSpy = vi.hoisted(() => vi.fn())
vi.mock('@/lib/commerce/booking-refund', () => ({
  settleBookingRefund: async (bookingId: string, orderId: string, bySpace: boolean) => {
    expect(bookingId).toBe('b1')
    expect(db.bookings.find(b => b.id === bookingId)).toMatchObject({ status: 'cancelled', refund_by_space: bySpace })
    const result = await refundOrderSpy(orderId, { ignorePolicy: bySpace })
    if (result.error) throw new Error(result.error)
  },
}))
vi.mock('@/lib/commerce/checkout', () => ({ closePendingBookingCheckout: expireSpy, createCommerceCheckout: checkoutSpy }))
vi.mock('@/lib/billing/stripe-browser', () => ({ onPageCheckoutAvailable: () => true }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))
vi.mock('@/lib/commerce/selling', async (orig) => ({
  ...(await orig<typeof import('@/lib/commerce/selling')>()),
  canTakePayments: () => depositsOn,
}))
vi.mock('@/lib/billing/connect', async (orig) => ({
  ...(await orig<typeof import('@/lib/billing/connect')>()),
  payoutsLive: async () => depositsOn,
}))
vi.mock('@/lib/pricing/payments-gate', async (orig) => ({
  ...(await orig<typeof import('@/lib/pricing/payments-gate')>()),
  spaceCanTakePayments: async () => depositsOn,
}))
vi.mock('@/lib/crm/lead-capture', () => ({ captureLead: captureLeadSpy }))
const holdEmailSpy = vi.fn(async (_input: unknown) => undefined)
vi.mock('@/lib/email', async (orig) => ({
  ...(await orig<typeof import('@/lib/email')>()),
  sendGuestBookingConfirmEmail: holdEmailSpy,
}))
vi.mock('@/lib/sites/site-booking', () => ({
  siteConfirmBookingUrl: async (_space: unknown, token: string) => `https://river-yoga.test/confirm-booking?token=${token}`,
  siteBookUrl: async () => 'https://river-yoga.test/book',
}))

// BOOK-006: the settle path announces a paid booking through the same notify calls as a free one.
const notifySpies = vi.hoisted(() => ({
  confirmed: vi.fn(async (_ctx: unknown) => undefined),
  reminder: vi.fn(async (_id: string, _startsAt: string) => undefined),
}))
vi.mock('@/lib/spaces/booking-notify', async (orig) => ({
  ...(await orig<typeof import('@/lib/spaces/booking-notify')>()),
  notifyBookingConfirmed: notifySpies.confirmed,
  scheduleBookingReminder: notifySpies.reminder,
}))

// BOOK-012: the CRM timeline the no-show mark writes to and the owner's list reads back.
const timeline = vi.hoisted(() => ({ rows: [] as { space_id: string; idempotency_key: string; metadata?: unknown }[] }))
vi.mock('@/lib/crm/interactions', async (orig) => ({
  ...(await orig<typeof import('@/lib/crm/interactions')>()),
  recordSpaceMemberActivity: async (input: { spaceId: string; idempotencyKey: string; metadata?: unknown }) => {
    if (timeline.rows.some((r) => r.idempotency_key === input.idempotencyKey)) return
    timeline.rows.push({ space_id: input.spaceId, idempotency_key: input.idempotencyKey, metadata: input.metadata })
  },
}))
function interactionsBuilder() {
  let spaceId: string | undefined
  return {
    select() {
      return this
    },
    eq(col: string, val: string) {
      if (col === 'space_id') spaceId = val
      return this
    },
    async in(_col: string, keys: string[]) {
      return { data: timeline.rows.filter((r) => r.space_id === spaceId && keys.includes(r.idempotency_key)) }
    },
  }
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    // The paid-order authority (confirm_paid_commerce_booking): flips the order's pending holds.
    async rpc(name: string, args: { _order: string }) {
      if (name !== 'confirm_paid_commerce_booking') throw new Error(`unexpected rpc ${name}`)
      for (const b of db.bookings) if (b.order_id === args._order && b.status === 'pending') b.status = 'confirmed'
      return { data: true, error: null }
    },
    from(table: string) {
      if (table === 'qr_codes') {
        const fields = new Map<string, string>()
        const lookup = {
          select: () => lookup,
          eq: (name: string, value: string) => { fields.set(name, value); return lookup },
          maybeSingle: async () => ({
            data: fields.get('space_id') === SPACE_A && fields.get('slug') === referrals.scanned.code
              ? { space_id: SPACE_A, slug: referrals.scanned.code, source_tag: referrals.scanned.utm?.campaign,
                  active: true, valid_from: null, valid_until: null } : null,
            error: null,
          }),
        }
        return lookup
      }
      if (table === 'space_availability') return availabilityBuilder()
      if (table === 'space_bookings') return bookingsBuilder()
      if (table === 'space_service_types') return serviceTypesBuilder()
      if (table === 'space_service_type_hosts') return {
        select: () => ({ eq: (_: string, space: string) => ({
          order: async () => ({ data: db.hosts.filter(h => h.space_id === space), error: null }),
        }) }),
      }
      if (table === 'space_members') {
        const team = {
          select: () => team, eq: () => team,
          in: async (_: string, ids: string[]) => db.left === null
            ? { data: null, error: { code: '08006' } }
            : { data: ids.filter(id => !db.left!.includes(id)).map(profile_id => ({ profile_id, role: 'editor' })), error: null },
        }
        return team
      }
      if (table === 'profiles') return profilesBuilder()
      if (table === 'space_calendar_entries') return calendarEntriesBuilder()
      if (table === 'space_availability_schedules') return schedulesBuilder()
      if (table === 'contact_interactions') return interactionsBuilder()
      throw new Error(`unexpected table ${table}`)
    },
  }),
}))

import {
  listBookableServices,
  listSpaceServiceTypes,
  setSpaceServiceTypes,
  cleanServiceLocation,
  cleanBookerTimeZone,
  normalizeWindow,
  generateOpenSlots,
  slotLengthAt,
  summarizeAvailability,
  windowsForService,
  zoneOffsetMinutes,
  zonedTimeToUtc,
  setSpaceAvailability,
  listOpenSlots,
  createBooking,
  cancelBooking,
  rescheduleBooking,
  listSpaceBookings,
  markBookingNoShow,
  withinModifyWindow,
  parseQuestions,
  parseAnswers,
  bookingDepositsLive,
  startServiceDeposit,
  linkBookingToOrder,
  listPublicOpenSlots,
  createGuestBooking,
  confirmGuestBooking,
  guestHoldExpired,
  GUEST_HOLD_MINUTES,
  cleanGuestBooker,
  bookerColumns,
  bookerFromRow,
  resolveBookingZone,
  holdSlotForBooking,
  confirmBookingByOrder,
  cancelBookingByOrder,
  releasePendingHold,
  type AvailabilityWindow,
} from './booking'

beforeEach(() => {
  depositsOn = false
  currentProfileId = 'member-0000-4000-a000-0000000membr'
  currentWebRole = 'none'
  resolvedSpace = { id: 'space-1', slug: 'river-yoga', ownerProfileId: 'owner-0000-4000-a000-0000000ownr' }
  canEdit = true
  isAdmin = true
  db.availability = []
  db.bookings = []
  db.serviceTypes = []
  db.serviceWrites = []
  db.failServiceWrite = false
  db.hosts = []
  db.profiles = []
  db.inserts = []
  db.deletes = []
  db.failNextInsert = false
  db.beforeCancel = null
  db.atomicMoves = true
  db.linkFailure = ''
  db.left = []
  checkoutSpy.mockReset()
  timeline.rows = []
  calendarDb.entries = []
  calendarDb.schedules = []
  captureLeadSpy.mockClear()
  holdEmailSpy.mockClear()
  notifySpies.confirmed.mockClear()
  notifySpies.reminder.mockClear()
})

// A reference "now": a fixed Tuesday so weekday math is deterministic.
// 2026-06-23T09:00:00Z is a Tuesday (weekday 2).
const NOW = new Date('2026-06-23T09:00:00.000Z')

function utcWindow(over: Partial<AvailabilityWindow> = {}): AvailabilityWindow {
  return { weekday: 2, startMinute: 600, endMinute: 720, slotMinutes: 30, timezone: 'UTC', ...over }
}

describe('normalizeWindow (pure, fail-closed)', () => {
  it('accepts a valid window', () => {
    expect(normalizeWindow({ weekday: 1, startMinute: 540, endMinute: 1020, slotMinutes: 60, timezone: 'America/New_York' })).toEqual({
      weekday: 1,
      startMinute: 540,
      endMinute: 1020,
      slotMinutes: 60,
      timezone: 'America/New_York',
      serviceTypeId: null, // P1: unbound window offers every service
    })
  })

  it('drops a window whose end is not after start', () => {
    expect(normalizeWindow({ weekday: 1, startMinute: 600, endMinute: 600 })).toBeNull()
    expect(normalizeWindow({ weekday: 1, startMinute: 700, endMinute: 600 })).toBeNull()
  })

  it('drops an out-of-range weekday or minute', () => {
    expect(normalizeWindow({ weekday: 7, startMinute: 100, endMinute: 200 })).toBeNull()
    expect(normalizeWindow({ weekday: -1, startMinute: 100, endMinute: 200 })).toBeNull()
    expect(normalizeWindow({ weekday: 1, startMinute: -1, endMinute: 200 })).toBeNull()
    expect(normalizeWindow({ weekday: 1, startMinute: 100, endMinute: 1441 })).toBeNull()
  })

  it('defaults a bad slot length to 30 and an empty timezone to UTC', () => {
    const w = normalizeWindow({ weekday: 1, startMinute: 540, endMinute: 600, slotMinutes: 0, timezone: '  ' })
    expect(w?.slotMinutes).toBe(30)
    expect(w?.timezone).toBe('UTC')
  })
})

describe('timezone / UTC conversion (pure)', () => {
  it('UTC has a zero offset', () => {
    expect(zoneOffsetMinutes(new Date('2026-06-23T12:00:00Z'), 'UTC')).toBe(0)
  })

  it('a fixed UTC window maps minutes-from-midnight to the same UTC hour', () => {
    // 10:00 local in UTC = 10:00 UTC.
    const d = zonedTimeToUtc(2026, 6, 23, 600, 'UTC')
    expect(d.toISOString()).toBe('2026-06-23T10:00:00.000Z')
  })

  it('a New York summer window (EDT, UTC-4) maps 10:00 local to 14:00 UTC', () => {
    // June is EDT (UTC-4): 10:00 New York = 14:00 UTC.
    const off = zoneOffsetMinutes(new Date('2026-06-23T14:00:00Z'), 'America/New_York')
    expect(off).toBe(-240)
    const d = zonedTimeToUtc(2026, 6, 23, 600, 'America/New_York')
    expect(d.toISOString()).toBe('2026-06-23T14:00:00.000Z')
  })

  it('a New York winter window (EST, UTC-5) maps 10:00 local to 15:00 UTC (DST handled)', () => {
    const off = zoneOffsetMinutes(new Date('2026-01-13T15:00:00Z'), 'America/New_York')
    expect(off).toBe(-300)
    const d = zonedTimeToUtc(2026, 1, 13, 600, 'America/New_York')
    expect(d.toISOString()).toBe('2026-01-13T15:00:00.000Z')
  })
})

describe('generateOpenSlots (pure, the most-tested function)', () => {
  it('slices a window into back-to-back slots by slot length', () => {
    // Tue 10:00-12:00 UTC, 30-min slots => 10:00, 10:30, 11:00, 11:30 (four). Next Tue is 2026-06-30.
    const slots = generateOpenSlots([utcWindow()], new Set(), NOW)
    const todays = slots.filter((s) => s.startsAt.startsWith('2026-06-23'))
    expect(todays.map((s) => s.startsAt)).toEqual([
      '2026-06-23T10:00:00.000Z',
      '2026-06-23T10:30:00.000Z',
      '2026-06-23T11:00:00.000Z',
      '2026-06-23T11:30:00.000Z',
    ])
    expect(todays.every((s) => s.slotMinutes === 30)).toBe(true)
  })

  it.each([
    // The local wall time stays 9:00 AM on both sides of each change.
    ['spring', '2027-03-06T00:00:00Z', ['2027-03-07T14:00:00.000Z', '2027-03-14T13:00:00.000Z']],
    ['autumn', '2027-10-30T00:00:00Z', ['2027-10-31T13:00:00.000Z', '2027-11-07T14:00:00.000Z']],
  ])('keeps a weekly 9 AM slot at 9 AM across the %s clock change', (_, now, starts) => {
    const window = utcWindow({ weekday: 0, startMinute: 540, endMinute: 570, timezone: 'America/New_York' })
    expect(generateOpenSlots([window], new Set(), new Date(now)).map((s) => s.startsAt)).toEqual(starts)
  })

  it('never offers one instant twice around the repeated hour, or an hour that does not exist', () => {
    const night = utcWindow({ weekday: 0, startMinute: 60, endMinute: 240, timezone: 'America/New_York' })
    for (const now of ['2027-03-13T12:00:00Z', '2027-11-06T12:00:00Z']) {
      const slots = generateOpenSlots([night], new Set(), new Date(now)).map((s) => Date.parse(s.startsAt))
      expect(new Set(slots).size).toBe(slots.length)
      for (let i = 1; i < slots.length; i++) expect(slots[i]! - slots[i - 1]!).toBeGreaterThanOrEqual(30 * 60000)
    }
  })

  it('DROPS a trailing partial slot that does not fully fit before end', () => {
    // 10:00-11:10, 30-min slots => 10:00, 10:30 fit; 11:00 would end 11:30 > 11:10, so it is dropped.
    const slots = generateOpenSlots([utcWindow({ endMinute: 670 })], new Set(), NOW).filter((s) =>
      s.startsAt.startsWith('2026-06-23'),
    )
    expect(slots.map((s) => s.startsAt)).toEqual([
      '2026-06-23T10:00:00.000Z',
      '2026-06-23T10:30:00.000Z',
    ])
  })

  it('OMITS a booked slot (no double-book) but keeps the rest of the window', () => {
    const booked = new Set([new Date('2026-06-23T10:30:00Z').getTime()])
    const slots = generateOpenSlots([utcWindow()], booked, NOW).filter((s) =>
      s.startsAt.startsWith('2026-06-23'),
    )
    expect(slots.map((s) => s.startsAt)).toEqual([
      '2026-06-23T10:00:00.000Z',
      '2026-06-23T11:00:00.000Z',
      '2026-06-23T11:30:00.000Z',
    ])
  })

  it('OMITS past + in-progress slots (strictly future only)', () => {
    // now is 2026-06-23T09:00Z. A window earlier that day (07:00-09:30) leaves only future slots.
    // 07:00, 07:30, 08:00, 08:30 are past; 09:00 == now is also dropped (strictly future).
    const earlier = utcWindow({ startMinute: 420, endMinute: 570 }) // 07:00-09:30
    const slots = generateOpenSlots([earlier], new Set(), NOW).filter((s) =>
      s.startsAt.startsWith('2026-06-23'),
    )
    // Only 09:00 would be the boundary; it equals now so it is excluded. Nothing remains today.
    expect(slots).toEqual([])
  })

  it('respects slot size: a 60-min slot length halves the count', () => {
    const slots = generateOpenSlots([utcWindow({ slotMinutes: 60 })], new Set(), NOW).filter((s) =>
      s.startsAt.startsWith('2026-06-23'),
    )
    expect(slots.map((s) => s.startsAt)).toEqual([
      '2026-06-23T10:00:00.000Z',
      '2026-06-23T11:00:00.000Z',
    ])
  })

  it('COLLAPSES overlapping windows that share a start instant', () => {
    // Two identical windows: the duplicate instants collapse to one slot each.
    const slots = generateOpenSlots([utcWindow(), utcWindow()], new Set(), NOW).filter((s) =>
      s.startsAt.startsWith('2026-06-23'),
    )
    expect(slots.length).toBe(4) // not 8
  })

  it('returns slots sorted ascending across the horizon', () => {
    const slots = generateOpenSlots([utcWindow()], new Set(), NOW)
    const times = slots.map((s) => s.startsAt)
    expect(times).toEqual([...times].sort())
    // Within 14 days there are two Tuesdays (the 23rd and the 30th).
    expect(slots.some((s) => s.startsAt.startsWith('2026-06-30'))).toBe(true)
  })

  it('an empty window set yields no slots', () => {
    expect(generateOpenSlots([], new Set(), NOW)).toEqual([])
  })

  it('a New York window emits the correct UTC instants', () => {
    // Tue 10:00-11:00 New York (EDT, UTC-4), 30-min slots => 10:00 + 10:30 local = 14:00 + 14:30 UTC.
    const nyWindow = utcWindow({ startMinute: 600, endMinute: 660, timezone: 'America/New_York' })
    const slots = generateOpenSlots([nyWindow], new Set(), NOW).filter((s) =>
      s.startsAt.startsWith('2026-06-23'),
    )
    expect(slots.map((s) => s.startsAt)).toEqual([
      '2026-06-23T14:00:00.000Z',
      '2026-06-23T14:30:00.000Z',
    ])
  })
})

describe('slotLengthAt (pure)', () => {
  it('returns the slot length for a real slot boundary, null otherwise', () => {
    const windows = [utcWindow()]
    expect(slotLengthAt(windows, new Date('2026-06-23T10:30:00Z').getTime(), NOW)).toBe(30)
    // 10:15 is not a slot boundary.
    expect(slotLengthAt(windows, new Date('2026-06-23T10:15:00Z').getTime(), NOW)).toBeNull()
    // A past time is not generated, so it is not a valid slot.
    expect(slotLengthAt(windows, new Date('2026-06-23T07:00:00Z').getTime(), NOW)).toBeNull()
  })
})

describe('setSpaceAvailability (action) — permission gating', () => {
  it('rejects an anonymous caller and writes nothing', async () => {
    currentProfileId = null
    const r = await setSpaceAvailability('space-1', [utcWindow()])
    expect('error' in r).toBe(true)
    expect(db.inserts).toHaveLength(0)
    expect(db.deletes).toHaveLength(0)
  })

  it('rejects a caller without canEditProfile and writes nothing', async () => {
    canEdit = false
    const r = await setSpaceAvailability('space-1', [utcWindow()])
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/permission/i)
    expect(db.inserts).toHaveLength(0)
  })

  it('rejects a missing Space', async () => {
    resolvedSpace = null
    const r = await setSpaceAvailability('nope', [utcWindow()])
    expect('error' in r).toBe(true)
    expect(db.inserts).toHaveLength(0)
  })

  it('an authorized editor replaces the windows (delete then insert), dropping invalid ones', async () => {
    const r = await setSpaceAvailability('space-1', [
      utcWindow(),
      { weekday: 9, startMinute: 0, endMinute: 10, slotMinutes: 30, timezone: 'UTC' }, // invalid weekday: dropped
    ])
    expect('error' in r).toBe(false)
    expect(db.deletes).toContain('space-1') // cleared first
    expect(db.inserts).toHaveLength(1) // only the valid window was inserted
    expect(db.inserts[0]!.start_minute).toBe(600)
  })

  it('an empty list clears availability (valid "not taking bookings")', async () => {
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    const r = await setSpaceAvailability('space-1', [])
    expect('error' in r).toBe(false)
    expect(db.deletes).toContain('space-1')
    expect(db.inserts).toHaveLength(0)
  })
})

describe('listOpenSlots (action)', () => {
  it('returns [] for an anonymous caller', async () => {
    currentProfileId = null
    expect(await listOpenSlots('space-1')).toEqual([])
  })

  it('returns generated open slots, excluding a confirmed booking', async () => {
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    // Book the next available Tuesday 10:00 across the horizon (use a far-future confirmed row).
    const slotsBefore = await listOpenSlots('space-1')
    expect(slotsBefore.length).toBeGreaterThan(0)
    const first = slotsBefore[0]!.startsAt
    db.bookings.push({
      id: 'b0',
      space_id: 'space-1',
      member_profile_id: 'someone',
      starts_at: first,
      ends_at: first,
      status: 'confirmed',
      note: null,
    })
    const slotsAfter = await listOpenSlots('space-1')
    expect(slotsAfter.some((s) => s.startsAt === first)).toBe(false)
    expect(slotsAfter.length).toBe(slotsBefore.length - 1)
  })

  it('a cancelled booking does NOT block its slot', async () => {
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    const slots = await listOpenSlots('space-1')
    const first = slots[0]!.startsAt
    db.bookings.push({
      id: 'b0',
      space_id: 'space-1',
      member_profile_id: 'someone',
      starts_at: first,
      ends_at: first,
      status: 'cancelled',
      note: null,
    })
    const after = await listOpenSlots('space-1')
    expect(after.some((s) => s.startsAt === first)).toBe(true)
  })

  it('returns [] when the Space has no availability', async () => {
    expect(await listOpenSlots('space-1')).toEqual([])
  })
})

describe('readCalendarBlocks expands a repeating blocking entry (PROG-CAL13)', () => {
  // Tuesdays 10:00 to 12:00 UTC in half-hour slots, over a 60-day booking window, seen from the
  // fixed Tuesday NOW (2026-06-23 09:00Z). Tuesdays in the window: 06-23, 06-30, ..., 08-18.
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    calendarDb.schedules.push({
      id: 'sched-1',
      space_id: 'space-1',
      timezone: null,
      buffer_before_minutes: 0,
      buffer_after_minutes: 0,
      min_notice_minutes: 0,
      booking_window_days: 60,
      active: true,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const entry = (over: Partial<CalendarEntryRow> = {}): CalendarEntryRow => ({
    id: 'entry-1',
    space_id: 'space-1',
    // 10:00 to 11:00 on Tuesday 9 June, TWO WEEKS BEFORE the window: the master row itself has ended,
    // so only the series read can find it.
    starts_at: '2026-06-09T10:00:00.000Z',
    ends_at: '2026-06-09T11:00:00.000Z',
    time_zone: 'UTC',
    status: 'confirmed',
    blocks_time: true,
    recurrence_rule: 'FREQ=WEEKLY;INTERVAL=2',
    exception_dates: [],
    ...over,
  })
  const offered = (slots: { startsAt: string }[], day: string, time: string) =>
    slots.some((s) => s.startsAt === `${day}T${time}:00.000Z`)

  // 🔴 THE TOMBSTONE ACTUALLY FILTERS (LIVE-536), which is the whole claim of the change that added
  // `removed_at is null` to readCalendarBlocks. That read runs on the SERVICE ROLE, so no policy
  // filters it and a removed row is one this client can still see. Without the filter a date the
  // operator deleted goes on taking slots off the booking page for ever -- a Space silently
  // unbookable on time it no longer holds.
  //
  // This case is the pair to the one below: the SAME entry, blocking the same landings, differing
  // only by the tombstone. Adding `is()` to the fake query builder without this case would have
  // restored the old behaviour and proved nothing, since every other fixture leaves removed_at null.
  it('stops blocking once the entry is removed, and blocks while it is live', async () => {
    calendarDb.entries.push(entry({ removed_at: '2026-06-20T00:00:00.000Z' }))
    const afterRemoval = await listOpenSlots('space-1')
    for (const day of ['2026-06-23', '2026-07-07', '2026-08-04']) {
      expect(offered(afterRemoval, day, '10:00'), `${day} 10:00 is removed, so it must be bookable`).toBe(true)
      expect(offered(afterRemoval, day, '10:30'), `${day} 10:30 is removed, so it must be bookable`).toBe(true)
    }
    // The control: the identical entry, live, still blocks. So the difference above is the
    // tombstone and not the fixture being wrong in some other way.
    calendarDb.entries.length = 0
    calendarDb.entries.push(entry())
    const whileLive = await listOpenSlots('space-1')
    for (const day of ['2026-06-23', '2026-07-07', '2026-08-04']) {
      expect(offered(whileLive, day, '10:00'), `${day} 10:00 is live, so it must be blocked`).toBe(false)
    }
  })

  it('blocks EVERY landing of a biweekly entry except the deliberately skipped one', async () => {
    calendarDb.entries.push(entry({ exception_dates: ['2026-07-21'] }))
    const slots = await listOpenSlots('space-1')
    expect(slots.length).toBeGreaterThan(0)
    // Landings inside the window: 06-23, 07-07, 07-21 (skipped), 08-04, 08-18. The 10:00 and 10:30
    // slots fall inside the 10:00 to 11:00 block; 11:00 does not.
    for (const day of ['2026-06-23', '2026-07-07', '2026-08-04', '2026-08-18']) {
      expect(offered(slots, day, '10:00'), `${day} 10:00 should be blocked`).toBe(false)
      expect(offered(slots, day, '10:30'), `${day} 10:30 should be blocked`).toBe(false)
      expect(offered(slots, day, '11:00'), `${day} 11:00 should stay open`).toBe(true)
    }
    // THE STORED SKIP: the skipped landing is bookable, and the cadence is not re-based around it.
    expect(offered(slots, '2026-07-21', '10:00')).toBe(true)
    expect(offered(slots, '2026-07-21', '10:30')).toBe(true)
    // The off weeks were never landings.
    for (const day of ['2026-06-30', '2026-07-14', '2026-07-28', '2026-08-11']) {
      expect(offered(slots, day, '10:00'), `${day} 10:00 should stay open`).toBe(true)
    }
  })

  it('a rule-less blocking entry blocks its one date only, as before', async () => {
    calendarDb.entries.push(entry({ starts_at: '2026-06-30T10:00:00.000Z', ends_at: '2026-06-30T11:00:00.000Z', recurrence_rule: null }))
    const slots = await listOpenSlots('space-1')
    expect(offered(slots, '2026-06-30', '10:00')).toBe(false)
    expect(offered(slots, '2026-07-07', '10:00')).toBe(true)
    expect(offered(slots, '2026-07-14', '10:00')).toBe(true)
  })

  it('a rule-less entry that already ended is not fetched, and a non-blocking series blocks nothing', async () => {
    calendarDb.entries.push(entry({ id: 'ended', recurrence_rule: null }))
    calendarDb.entries.push(entry({ id: 'soft', blocks_time: false }))
    const slots = await listOpenSlots('space-1')
    for (const day of ['2026-06-23', '2026-07-07', '2026-08-04']) expect(offered(slots, day, '10:00')).toBe(true)
  })

  it('a cancelled series blocks nothing', async () => {
    calendarDb.entries.push(entry({ status: 'cancelled' }))
    const slots = await listOpenSlots('space-1')
    for (const day of ['2026-06-23', '2026-07-07', '2026-08-04']) expect(offered(slots, day, '10:00')).toBe(true)
  })

  it('createBooking refuses a slot on a landing and takes one on the skipped date', async () => {
    calendarDb.entries.push(entry({ exception_dates: ['2026-07-21'] }))
    const blocked = await createBooking('space-1', '2026-07-07T10:00:00.000Z')
    expect('error' in blocked).toBe(true)
    if ('error' in blocked) expect(blocked.error).toMatch(/too close|no longer available/i)
    const taken = await createBooking('space-1', '2026-07-21T10:00:00.000Z')
    expect('error' in taken).toBe(false)
  })
})

describe('createBooking (action)', () => {
  // The createBooking action derives "now" from the real system clock (new Date()), and the slot
  // generator only emits instants within HORIZON_DAYS of now. These tests assert against fixed
  // instants (the 2026-06-30 slot boundaries and a 2020 past time), so we FREEZE the clock to a
  // fixed instant where those dates land correctly: 2026-06-29T08:00:00Z makes the 2026-06-30 slots
  // future AND within the 14-day horizon, and the 2020 instant past. Without this the suite is a
  // time-bomb: once the real date reaches 2026-06-30 the "future" slot instants become past and the
  // off-boundary test wrongly trips the "already passed" guard before the slot-boundary guard.
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-29T08:00:00.000Z'))
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('rejects an anonymous caller', async () => {
    currentProfileId = null
    const r = await createBooking('space-1', new Date('2026-06-30T10:00:00Z').toISOString())
    expect('error' in r).toBe(true)
    expect(db.bookings).toHaveLength(0)
  })

  it('rejects a past time', async () => {
    const r = await createBooking('space-1', new Date('2020-01-01T10:00:00Z').toISOString())
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/passed/i)
    expect(db.bookings).toHaveLength(0)
  })

  it('rejects a time that is not a published slot boundary', async () => {
    const r = await createBooking('space-1', new Date('2026-06-30T10:15:00Z').toISOString())
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/no longer available/i)
    expect(db.bookings).toHaveLength(0)
  })

  it('books a valid open slot (confirmed)', async () => {
    const open = await listOpenSlots('space-1')
    const target = open.find((s) => s.startsAt > NOW.toISOString())!.startsAt
    const r = await createBooking('space-1', target, '  Looking forward.  ')
    expect('error' in r).toBe(false)
    expect(db.bookings).toHaveLength(1)
    expect(db.bookings[0]!.status).toBe('confirmed')
    expect(db.bookings[0]!.member_profile_id).toBe(currentProfileId)
    expect(db.bookings[0]!.note).toBe('Looking forward.') // trimmed
    // ends_at = starts_at + 30 minutes.
    expect(new Date(db.bookings[0]!.ends_at).getTime() - new Date(target).getTime()).toBe(30 * 60000)
  })

  it('rejects an already-taken slot with a friendly message (pre-check)', async () => {
    const open = await listOpenSlots('space-1')
    const target = open[0]!.startsAt
    db.bookings.push({
      id: 'b0',
      space_id: 'space-1',
      member_profile_id: 'someone-else',
      starts_at: target,
      ends_at: target,
      status: 'confirmed',
      note: null,
    })
    const r = await createBooking('space-1', target)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/just taken/i)
  })

  it('translates the unique-index race (insert error) into a friendly message', async () => {
    const open = await listOpenSlots('space-1')
    const target = open[0]!.startsAt
    db.failNextInsert = true // simulate the partial-unique-index rejection
    const r = await createBooking('space-1', target)
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/just taken/i)
  })
})

describe('shared room and practitioner reservations', () => {
  const target = '2026-06-30T10:00:00.000Z'
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-29T08:00:00Z'))
    db.availability.push({ id: 'w', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    db.serviceTypes.push({
      id: 'session', space_id: 'space-1', name: 'Session', duration_minutes: 30,
      sort_order: 0, active: true, room_key: 'east', host_mode: 'turns', product_id: 'p',
    })
    db.hosts = ['one', 'two'].map(profile_id => ({ space_id: 'space-1', service_type_id: 'session', profile_id }))
  })
  afterEach(() => vi.useRealTimers())

  it('rejects invalid attendance and sends only the selected occurrence for verification at insert', async () => {
    db.serviceTypes[0]!.product_id = null
    const reserve = (id: string) => createBooking('space-1', target, '', 'session', null, 'UTC', 'one', id)
    expect(await reserve('seat-1')).toHaveProperty('error')
    expect(db.inserts).toHaveLength(0)
    const id = '00000000-0000-4000-8000-000000000101'
    expect(await reserve(id)).toHaveProperty('data')
    expect(db.inserts[0]).toMatchObject({ visit_event_id: id, status: 'confirmed' })
    expect(db.inserts[0]).not.toHaveProperty('visit_seat_id')
  })

  it('shows one private calendar visit, rechecks a revoked tab, and removes the cancelled session', async () => {
    const { listBookingCalendarItems } = await import('@/lib/calendar/bookings-store')
    const calendar = () => listBookingCalendarItems('space-1', '2026-06-30', '2026-07-01', 'America/Los_Angeles')
    db.serviceTypes[0]!.product_id = null
    const reserve = () => createBooking('space-1', target, '', 'session', null, 'America/Los_Angeles', 'one')
    expect(await reserve()).toHaveProperty('data')
    expect(await reserve()).toHaveProperty('error')
    expect(db.bookings).toHaveLength(1)
    const id = db.bookings[0]!.id
    expect(await calendar()).toMatchObject([{
      slug: 'booking-' + id, dayKey: '2026-06-30', startInstantIso: target, layer: 'private',
    }])
    canEdit = false
    isAdmin = false
    expect(await calendar()).toEqual([])
    canEdit = true
    isAdmin = true
    expect(await cancelBooking(id)).toHaveProperty('data')
    expect(await cancelBooking(id)).toHaveProperty('data')
    expect(await calendar()).toEqual([])
    expect((await listOpenSlots('space-1', 'session', 'two')).some(slot => slot.startsAt === target)).toBe(true)
  })

  it('blocks another host in that room through a pending hold, then frees it after cancellation', async () => {
    db.bookings.push({
      id: 'held', space_id: 'space-1', starts_at: '2026-06-30T09:45:00Z', ends_at: '2026-06-30T10:15:00Z',
      member_profile_id: 'guest', status: 'pending', note: null, room_key: 'east', host_profile_id: 'one',
    })
    const open = async () => (await listOpenSlots('space-1', 'session', 'two')).some(s => s.startsAt === target)
    expect(await open()).toBe(false)
    expect(await createBooking('space-1', target, '', 'session', null, null, 'two')).toMatchObject({ error: expect.stringMatching(/taken/) })
    expect(db.inserts).toHaveLength(0)
    await releasePendingHold('held')
    expect(await open()).toBe(true)
    const result = await holdSlotForBooking('space-1', 'guest2', target, 'p', {
      serviceTypeId: 'session', hostId: 'two', bookerTimeZone: 'America/Denver',
    })
    expect(result).toHaveProperty('bookingId')
    expect(db.bookings[1]).toMatchObject({ host_profile_id: 'two', booker_time_zone: 'America/Denver', product_id: 'p' })
  })

  it('gives a former host no new times, and keeps the service open through the rest of the team', async () => {
    db.serviceTypes[0]!.product_id = null
    db.left = ['one']
    expect(await listOpenSlots('space-1', 'session', 'one')).toEqual([])
    expect(await createBooking('space-1', target, '', 'session', null, null, 'one')).toHaveProperty('error')
    expect((await listBookableServices('space-1'))[0]).not.toHaveProperty('reps')
    expect(await createBooking('space-1', target, '', 'session')).toHaveProperty('data')
    expect(db.bookings.map(b => b.host_profile_id)).toEqual(['two'])
  })

  it.each([['turns', ['one', 'two']], ['together', ['one']]] as const)(
    'shows no open times when a %s service cannot be staffed', async (mode, left) => {
      db.serviceTypes[0]!.product_id = null
      db.serviceTypes[0]!.host_mode = mode
      expect(await listOpenSlots('space-1', 'session')).not.toEqual([])
      db.left = [...left]
      expect(await listOpenSlots('space-1', 'session')).toEqual([])
      expect(await createBooking('space-1', target, '', 'session')).toEqual({ error: expect.stringMatching(/no one available/) })
      expect(db.inserts).toHaveLength(0)
    })

  it('refuses a second host for the same person, service and time, and still books another person', async () => {
    db.serviceTypes[0]!.product_id = null
    db.serviceTypes[0]!.room_key = null
    const reserve = () => createBooking('space-1', target, '', 'session')
    expect(await reserve()).toHaveProperty('data')
    expect(await reserve()).toEqual({ error: 'You already have this time. Check your bookings.' })
    expect(db.bookings).toHaveLength(1)
    currentProfileId = 'someone-else'
    expect(await reserve()).toHaveProperty('data')
    expect(db.bookings.map(b => b.host_profile_id)).toEqual(['one', 'two'])
  })

  it('stops at the database refusal instead of offering a double submit the next host', async () => {
    db.serviceTypes[0]!.product_id = null
    db.insertError = { code: '23505', message: 'space_bookings_same_booker' }
    expect(await createBooking('space-1', target, '', 'session')).toEqual({ error: 'You already have this time. Check your bookings.' })
    expect(db.bookings).toHaveLength(0)
  })

  it('keeps other rooms and Spaces independent without freeing a busy host', async () => {
    const b = { space_id: 'space-1', starts_at: target, ends_at: '2026-06-30T10:30:00Z',
      member_profile_id: 'guest', status: 'confirmed', note: null }
    db.bookings.push({ ...b, id: 'busy', room_key: 'west', host_profile_id: 'one' },
      { ...b, id: 'other', space_id: 'space-2', room_key: 'east', host_profile_id: 'two' })
    expect((await listOpenSlots('space-1', 'session', 'one')).some(s => s.startsAt === target)).toBe(false)
    expect((await listOpenSlots('space-1', 'session', 'two')).some(s => s.startsAt === target)).toBe(true)
  })

  it('never retries a database collision without the room-bound service or the chosen practitioner', async () => {
    db.failNextInsert = true
    expect(await createBooking('space-1', target, '', 'session', null, 'America/Denver', 'two')).toHaveProperty('error')
    expect(db.bookings).toHaveLength(0)
    db.hosts.pop()
    expect(await createBooking('space-1', target, '', 'session', null, null, 'two')).toHaveProperty('error')
    expect(db.bookings).toHaveLength(0)
  })

  it('normalizes a room, preserves it for older editors and permits explicit removal', async () => {
    const service = { id: 'session', name: 'Session', durationMinutes: 30 }
    expect(await setSpaceServiceTypes('space-1', [{ ...service, roomKey: ' West   3 ' }])).not.toHaveProperty('error')
    expect(db.serviceTypes[0].room_key).toBe('west 3')
    await setSpaceServiceTypes('space-1', [service])
    expect(db.serviceWrites[1]).not.toHaveProperty('room_key')
    expect(db.serviceTypes[0].room_key).toBe('west 3')
    await setSpaceServiceTypes('space-1', [{ ...service, roomKey: ' ' }])
    expect(db.serviceTypes[0].room_key).toBeNull()
  })

  it('rejects a stale service or invalid room and never strips the room to retry a failed save', async () => {
    const service = { id: 'session', name: 'Session', durationMinutes: 30, roomKey: 'west' }
    expect(await setSpaceServiceTypes('space-1', [{ ...service, id: 'elsewhere' }])).toHaveProperty('error')
    expect(await setSpaceServiceTypes('space-1', [{ ...service, roomKey: 'a/b' }])).toHaveProperty('error')
    expect(db.serviceWrites).toHaveLength(0)
    db.failServiceWrite = true
    expect(await setSpaceServiceTypes('space-1', [service])).toHaveProperty('error')
    expect(db.serviceWrites).toHaveLength(1)
    expect(db.serviceTypes[0].room_key).toBe('east')
  })

  it('shows private room keys to the editor only and rejects a revoked editor', async () => {
    expect((await listSpaceServiceTypes('space-1'))[0]).toHaveProperty('roomKey', 'east')
    expect((await listBookableServices('space-1'))[0]).not.toHaveProperty('roomKey')
    canEdit = false
    expect(await listSpaceServiceTypes('space-1')).toEqual([])
    expect(await setSpaceServiceTypes('space-1', [{name: 'Session', durationMinutes: 30, roomKey: 'west'}]))
      .toMatchObject({ error: expect.stringMatching(/permission/) })
  })
})

// ── LIVE-835: a guest books on the Space's website (name + email, no account) ───────────────────
describe('guest booker (LIVE-835, pure)', () => {
  it('cleanGuestBooker trims and collapses the name, lowercases the email', () => {
    expect(cleanGuestBooker('  Ada   Lovelace ', '  Ada@Example.COM ')).toEqual({
      ok: true,
      guestName: 'Ada Lovelace',
      guestEmail: 'ada@example.com',
    })
  })

  it('cleanGuestBooker refuses a blank or overlong name', () => {
    expect(cleanGuestBooker('   ', 'a@b.co').ok).toBe(false)
    expect(cleanGuestBooker(null, 'a@b.co').ok).toBe(false)
    expect(cleanGuestBooker('x'.repeat(120), 'a@b.co').ok).toBe(true)
    expect(cleanGuestBooker('x'.repeat(121), 'a@b.co').ok).toBe(false)
  })

  it('cleanGuestBooker refuses a malformed or overlong email', () => {
    for (const bad of ['', 'nope', 'a@b', 'a b@c.co', '@b.co', undefined]) {
      expect(cleanGuestBooker('Ada', bad).ok).toBe(false)
    }
    expect(cleanGuestBooker('Ada', `${'a'.repeat(245)}@b.co`).ok).toBe(true) // 250 chars
    expect(cleanGuestBooker('Ada', `${'a'.repeat(250)}@b.co`).ok).toBe(false) // 255 chars
  })

  it('bookerColumns sets exactly one side (the space_bookings_booker_check constraint)', () => {
    expect(bookerColumns({ profileId: 'm1' })).toEqual({ member_profile_id: 'm1', guest_name: null, guest_email: null })
    expect(bookerColumns({ guestName: 'Ada', guestEmail: 'ada@example.com' })).toEqual({
      member_profile_id: null,
      guest_name: 'Ada',
      guest_email: 'ada@example.com',
    })
  })

  it('bookerFromRow reads a member, a guest, or nothing', () => {
    expect(bookerFromRow({ member_profile_id: 'm1', guest_name: 'x', guest_email: 'y' })).toEqual({ profileId: 'm1' })
    expect(bookerFromRow({ member_profile_id: null, guest_name: 'Ada', guest_email: 'ada@example.com' })).toEqual({
      guestName: 'Ada',
      guestEmail: 'ada@example.com',
    })
    expect(bookerFromRow({ member_profile_id: null, guest_name: 'Ada' })).toBeNull()
  })
})

describe('createGuestBooking (LIVE-835) holds the slot until the guest confirms (SCAN-834)', () => {
  // Same frozen clock and window as the createBooking suite.
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-29T08:00:00.000Z'))
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    currentProfileId = null // a website visitor has no account
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('the member read stays signed-in only; the public read lists the same open slots', async () => {
    expect(await listOpenSlots('space-1')).toEqual([])
    const open = await listPublicOpenSlots('space-1')
    expect(open.length).toBeGreaterThan(0)
  })

  it('places a PENDING hold with a confirm token and a 30 minute expiry, and mails only the confirm link', async () => {
    const target = (await listPublicOpenSlots('space-1'))[0]!.startsAt
    const r = await createGuestBooking({
      spaceId: 'space-1',
      startsAtISO: target,
      name: ' Ada Lovelace ',
      email: 'Ada@Example.com',
      note: '  First time.  ',
      optIn: true,
    })
    expect('error' in r).toBe(false)
    expect(db.bookings).toHaveLength(1)
    const row = db.bookings[0]!
    expect(row.status).toBe('pending')
    expect(row.member_profile_id).toBeNull()
    expect(row.guest_name).toBe('Ada Lovelace')
    expect(row.guest_email).toBe('ada@example.com')
    expect(row.note).toBe('First time.')
    expect(row.guest_confirm_token).toMatch(/^[A-Za-z0-9_-]{20,}$/)
    expect(row.guest_confirm_expires_at).toBe(new Date(Date.now() + GUEST_HOLD_MINUTES * 60000).toISOString())
    expect(row.guest_opt_in).toBe(true)
    // The lead (and its opt-in) waits for the click; the one email sent carries the confirm link.
    expect(captureLeadSpy).not.toHaveBeenCalled()
    expect(holdEmailSpy).toHaveBeenCalledTimes(1)
    const mail = holdEmailSpy.mock.calls[0]![0] as unknown as { to: string; confirmUrl: string }
    expect(mail.to).toBe('ada@example.com')
    expect(mail.confirmUrl).toBe(`https://river-yoga.test/confirm-booking?token=${row.guest_confirm_token}`)
  })

  it('refuses a bad email before touching the slot', async () => {
    const target = (await listPublicOpenSlots('space-1'))[0]!.startsAt
    const r = await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Ada', email: 'nope' })
    expect('error' in r).toBe(true)
    expect(db.bookings).toHaveLength(0)
    expect(holdEmailSpy).not.toHaveBeenCalled()
  })

  it('runs the same slot validation as a member booking (off-boundary, taken)', async () => {
    const off = await createGuestBooking({
      spaceId: 'space-1',
      startsAtISO: new Date('2026-06-30T10:15:00Z').toISOString(),
      name: 'Ada',
      email: 'ada@example.com',
    })
    if ('error' in off) expect(off.error).toMatch(/no longer available/i)
    else throw new Error('expected an error')

    const target = (await listPublicOpenSlots('space-1'))[0]!.startsAt
    db.bookings.push({
      id: 'b0',
      space_id: 'space-1',
      member_profile_id: 'someone-else',
      starts_at: target,
      ends_at: target,
      status: 'confirmed',
      note: null,
    })
    const taken = await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Ada', email: 'ada@example.com' })
    if ('error' in taken) expect(taken.error).toMatch(/just taken/i)
    else throw new Error('expected an error')
    expect(db.bookings).toHaveLength(1)
  })

  it('a live hold blocks the slot for the next guest; an expired hold does not', async () => {
    const target = (await listPublicOpenSlots('space-1'))[0]!.startsAt
    const first = await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Ada', email: 'ada@example.com' })
    expect('error' in first).toBe(false)
    // The held time is out of the public list and a second guest bounces off it.
    expect((await listPublicOpenSlots('space-1')).some((s) => s.startsAt === target)).toBe(false)
    const second = await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Bob', email: 'bob@example.com' })
    if ('error' in second) expect(second.error).toMatch(/just taken/i)
    else throw new Error('expected an error')
    expect(db.bookings).toHaveLength(1)

    // The hold lapses: the slot is open again, and the next guest's hold releases the dead one.
    vi.setSystemTime(new Date(Date.now() + (GUEST_HOLD_MINUTES + 1) * 60000))
    expect((await listPublicOpenSlots('space-1')).some((s) => s.startsAt === target)).toBe(true)
    const third = await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Cy', email: 'cy@example.com' })
    expect('error' in third).toBe(false)
    expect(db.bookings).toHaveLength(2)
    expect(db.bookings[0]!.status).toBe('cancelled')
    expect(db.bookings[1]!.status).toBe('pending')
  })

  it('the click tells the host the hold was given to, not only the owner (BOOK-026)', async () => {
    const target = (await listPublicOpenSlots('space-1'))[0]!.startsAt
    await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Ada', email: 'ada@example.com' })
    db.bookings[0]!.host_profile_id = 'host-9'
    notifySpies.confirmed.mockClear()
    await confirmGuestBooking(db.bookings[0]!.guest_confirm_token!)
    expect(notifySpies.confirmed.mock.calls[0]?.[0]).toMatchObject({ hostProfileId: 'host-9' })
  })

  it('Frequency’s own walkthrough confirms at booking: no hold email, the booking stands (LIVE-3274)', async () => {
    const { CREATOR_CALL_SERVICE_ID } = await import('@/lib/events/creator-call')
    db.serviceTypes.push({ id: CREATOR_CALL_SERVICE_ID, space_id: 'space-1', product_id: null, name: 'Walkthrough', duration_minutes: 30, active: true, sort_order: 0 })
    const target = (await listPublicOpenSlots('space-1', CREATOR_CALL_SERVICE_ID))[0]!.startsAt
    holdEmailSpy.mockClear()
    notifySpies.confirmed.mockClear()
    const r = await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Ada', email: 'ada@example.com', serviceTypeId: CREATOR_CALL_SERVICE_ID })
    expect(r).toEqual({ data: { confirmed: true } })
    expect(db.bookings[0]!.status).toBe('confirmed')
    expect(holdEmailSpy).not.toHaveBeenCalled()
    expect(notifySpies.confirmed).toHaveBeenCalledTimes(1)
    // Any other service still holds for the email click (SCAN-834).
    db.bookings.length = 0
    const held = await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Bo', email: 'bo@example.com' })
    expect(held).toEqual({ data: { confirmed: false } })
    expect(db.bookings[0]!.status).toBe('pending')
  })

  it('the click confirms the hold, and only then records the lead with the opt-in', async () => {
    const target = (await listPublicOpenSlots('space-1'))[0]!.startsAt
    await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Ada', email: 'ada@example.com', optIn: true })
    const token = db.bookings[0]!.guest_confirm_token!
    expect(captureLeadSpy).not.toHaveBeenCalled()

    const r = await confirmGuestBooking(token)
    expect(r).toMatchObject({ ok: true, state: 'confirmed', spaceSlug: 'river-yoga', startsAt: target })
    expect(db.bookings[0]!.status).toBe('confirmed')
    expect(db.bookings[0]!.guest_confirmed_at).toBeTruthy()
    expect(captureLeadSpy).toHaveBeenCalledTimes(1)
    expect(captureLeadSpy.mock.calls[0]![0]).toMatchObject({
      spaceId: 'space-1',
      door: 'website_booking',
      email: 'ada@example.com',
      optedIn: true,
    })
    // The slot stays taken once confirmed.
    expect((await listPublicOpenSlots('space-1')).some((s) => s.startsAt === target)).toBe(false)

    // A second click is idempotent: no second lead, no second flip.
    const again = await confirmGuestBooking(token)
    expect(again).toMatchObject({ ok: true, state: 'already' })
    expect(captureLeadSpy).toHaveBeenCalledTimes(1)
  })

  it('an expired token is refused, releases the hold, and records nothing', async () => {
    const target = (await listPublicOpenSlots('space-1'))[0]!.startsAt
    await createGuestBooking({ spaceId: 'space-1', startsAtISO: target, name: 'Ada', email: 'ada@example.com', optIn: true })
    const token = db.bookings[0]!.guest_confirm_token!
    vi.setSystemTime(new Date(Date.now() + (GUEST_HOLD_MINUTES + 1) * 60000))

    expect(await confirmGuestBooking(token)).toEqual({ ok: false, reason: 'expired' })
    expect(db.bookings[0]!.status).toBe('cancelled')
    expect(captureLeadSpy).not.toHaveBeenCalled()
  })

  it('an unknown or malformed token is refused without a lookup side effect', async () => {
    expect(await confirmGuestBooking('nope')).toEqual({ ok: false, reason: 'invalid' })
    expect(await confirmGuestBooking('bad token!')).toEqual({ ok: false, reason: 'invalid' })
    expect(await confirmGuestBooking(null)).toEqual({ ok: false, reason: 'invalid' })
    expect(captureLeadSpy).not.toHaveBeenCalled()
  })

  it('guestHoldExpired (pure): only a pending guest hold past its expiry', () => {
    const now = new Date('2026-06-29T08:00:00.000Z')
    const past = '2026-06-29T07:59:00.000Z'
    const future = '2026-06-29T08:30:00.000Z'
    expect(guestHoldExpired({ status: 'pending', guest_confirm_token: 't', guest_confirm_expires_at: past }, now)).toBe(true)
    expect(guestHoldExpired({ status: 'pending', guest_confirm_token: 't', guest_confirm_expires_at: future }, now)).toBe(false)
    expect(guestHoldExpired({ status: 'confirmed', guest_confirm_token: 't', guest_confirm_expires_at: past }, now)).toBe(false)
    // A paid deposit hold has no token: it is never "expired" by this rule.
    expect(guestHoldExpired({ status: 'pending', guest_confirm_token: null, guest_confirm_expires_at: past }, now)).toBe(false)
    expect(guestHoldExpired({ status: 'pending' }, now)).toBe(false)
  })
})

describe('cancelBooking (action) — permission', () => {
  beforeEach(() => {
    db.bookings.push({
      id: 'b1',
      space_id: 'space-1',
      member_profile_id: 'member-0000-4000-a000-0000000membr',
      starts_at: '2026-06-30T10:00:00.000Z',
      ends_at: '2026-06-30T10:30:00.000Z',
      status: 'confirmed',
      note: null,
    })
  })

  it('the booker may cancel their own booking', async () => {
    const r = await cancelBooking('b1')
    expect('error' in r).toBe(false)
    expect(db.bookings[0]!.status).toBe('cancelled')
  })

  it('a non-booker who is NOT an admin may not cancel', async () => {
    currentProfileId = 'other-0000-4000-a000-00000000othr'
    canEdit = false
    isAdmin = false
    const r = await cancelBooking('b1')
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/permission/i)
    expect(db.bookings[0]!.status).toBe('confirmed') // unchanged
  })

  it('a space admin may cancel another member booking', async () => {
    currentProfileId = 'admin-0000-4000-a000-00000000admn'
    isAdmin = true
    const r = await cancelBooking('b1')
    expect('error' in r).toBe(false)
    expect(db.bookings[0]!.status).toBe('cancelled')
  })

  it('rejects an anonymous caller', async () => {
    currentProfileId = null
    const r = await cancelBooking('b1')
    expect('error' in r).toBe(true)
  })
})

describe('listSpaceBookings (action) — owner only', () => {
  beforeEach(() => {
    db.profiles.push({ id: 'm1', display_name: 'Ada Lovelace' })
    db.bookings.push({
      id: 'b1',
      space_id: 'space-1',
      member_profile_id: 'm1',
      starts_at: '2099-06-30T10:00:00.000Z',
      ends_at: '2099-06-30T10:30:00.000Z',
      status: 'confirmed',
      note: 'hi',
    })
  })

  it('returns [] for a non-editor (gated on canEditProfile)', async () => {
    canEdit = false
    expect(await listSpaceBookings('space-1')).toEqual([])
  })

  it('a platform janitor (staff preview) sees the real bookings even as a non-editor', async () => {
    canEdit = false
    currentWebRole = 'janitor'
    const list = await listSpaceBookings('space-1')
    expect(list).toHaveLength(1)
    expect(list[0]!.memberName).toBe('Ada Lovelace')
  })

  it('returns the owner upcoming bookings with the member display name', async () => {
    const list = await listSpaceBookings('space-1')
    expect(list).toHaveLength(1)
    expect(list[0]!.memberName).toBe('Ada Lovelace')
    expect(list[0]!.startsAt).toBe('2099-06-30T10:00:00.000Z')
  })

  it('falls back to a generic name when the profile is missing', async () => {
    db.profiles = []
    const list = await listSpaceBookings('space-1')
    expect(list[0]!.memberName).toBe('A member')
  })

  it('shows a guest booking (LIVE-835) by the name and email the guest gave', async () => {
    db.bookings.push({
      id: 'b2',
      space_id: 'space-1',
      member_profile_id: null,
      guest_name: 'Grace Hopper',
      guest_email: 'grace@example.com',
      starts_at: '2099-07-01T10:00:00.000Z',
      ends_at: '2099-07-01T10:30:00.000Z',
      status: 'confirmed',
      note: null,
    })
    const list = await listSpaceBookings('space-1')
    const guest = list.find((b) => b.id === 'b2')!
    expect(guest.memberProfileId).toBeNull()
    expect(guest.memberName).toBe('Grace Hopper')
    expect(guest.guestEmail).toBe('grace@example.com')
    expect(list.find((b) => b.id === 'b1')!.guestEmail).toBeNull()
  })
})

describe('the owner list names the service, shows the past 30 days and marks a no-show (BOOK-012)', () => {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
  beforeEach(() => {
    db.profiles.push({ id: 'm1', display_name: 'Ada Lovelace' })
    db.serviceTypes = [{ id: 'svc-1', space_id: 'space-1', name: 'Intro call', duration_minutes: 30, active: false, sort_order: 0 }]
    db.bookings.push(
      { id: 'up', space_id: 'space-1', member_profile_id: 'm1', starts_at: '2099-06-30T10:00:00.000Z', ends_at: '2099-06-30T10:30:00.000Z', status: 'confirmed', note: null, service_type_id: 'svc-1' },
      { id: 'past', space_id: 'space-1', member_profile_id: 'm1', starts_at: hoursAgo(48), ends_at: hoursAgo(47), status: 'confirmed', note: null },
      { id: 'old', space_id: 'space-1', member_profile_id: 'm1', starts_at: hoursAgo(24 * 40), ends_at: hoursAgo(24 * 40 - 1), status: 'confirmed', note: null },
      { id: 'guest', space_id: 'space-1', member_profile_id: null, guest_name: 'Grace', guest_email: 'g@example.com', starts_at: hoursAgo(5), ends_at: hoursAgo(4), status: 'confirmed', note: null },
    )
  })
  afterEach(() => {
    db.serviceTypes = []
  })

  it('names the service (even one since switched off) and splits past from upcoming', async () => {
    const list = await listSpaceBookings('space-1')
    expect(list.map((b) => b.id).sort()).toEqual(['guest', 'past', 'up'])
    expect(list.find((b) => b.id === 'up')).toMatchObject({ serviceName: 'Intro call', past: false, noShow: false })
    expect(list.find((b) => b.id === 'past')).toMatchObject({ serviceName: null, past: true, noShow: false })
  })

  it('marks a past member booking once and the list shows it', async () => {
    expect('error' in (await markBookingNoShow('past'))).toBe(false)
    expect('error' in (await markBookingNoShow('past'))).toBe(false)
    expect(timeline.rows).toHaveLength(1)
    expect(timeline.rows[0]!.metadata).toMatchObject({ kind: 'booking_no_show', bookingId: 'past' })
    expect(db.bookings.find((b) => b.id === 'past')!.status).toBe('confirmed')
    const list = await listSpaceBookings('space-1')
    expect(list.find((b) => b.id === 'past')!.noShow).toBe(true)
  })

  it('refuses a non-admin, an upcoming booking and a guest booking', async () => {
    isAdmin = false
    expect('error' in (await markBookingNoShow('past'))).toBe(true)
    isAdmin = true
    expect('error' in (await markBookingNoShow('up'))).toBe(true)
    expect('error' in (await markBookingNoShow('guest'))).toBe(true)
    currentProfileId = null
    expect('error' in (await markBookingNoShow('past'))).toBe(true)
    expect(timeline.rows).toHaveLength(0)
  })
})

// ── P1 (ADR-605): service durations slice the generator; window-to-service binding ──────────────
describe('generateOpenSlots with a service duration (P1, pure)', () => {
  it('slices a window by the SERVICE duration, not the window slot_minutes', () => {
    // Window 10:00-12:00 UTC declared at 30-min slots, but a 60-min service => 10:00, 11:00 only.
    const slots = generateOpenSlots([utcWindow()], new Set(), NOW, undefined, {
      durationMinutes: 60,
    }).filter((s) => s.startsAt.startsWith('2026-06-23'))
    expect(slots.map((s) => s.startsAt)).toEqual([
      '2026-06-23T10:00:00.000Z',
      '2026-06-23T11:00:00.000Z',
    ])
    // Every emitted slot carries the SERVICE length, so the surface labels it correctly.
    expect(slots.every((s) => s.slotMinutes === 60)).toBe(true)
  })

  it('drops the trailing partial against the SERVICE duration', () => {
    // 10:00-11:10 with a 45-min service => 10:00 fits (ends 10:45); 10:45 would end 11:30 > 11:10, dropped.
    const slots = generateOpenSlots([utcWindow({ endMinute: 670 })], new Set(), NOW, undefined, {
      durationMinutes: 45,
    }).filter((s) => s.startsAt.startsWith('2026-06-23'))
    expect(slots.map((s) => s.startsAt)).toEqual(['2026-06-23T10:00:00.000Z'])
  })

  it('a service longer than the window yields no slots for that window', () => {
    // A 120-min service does not fit a 120-min window? 10:00-12:00 is exactly 120 => one slot at 10:00.
    const exact = generateOpenSlots([utcWindow()], new Set(), NOW, undefined, {
      durationMinutes: 120,
    }).filter((s) => s.startsAt.startsWith('2026-06-23'))
    expect(exact.map((s) => s.startsAt)).toEqual(['2026-06-23T10:00:00.000Z'])
    // A 121-min service does not fit at all.
    const tooLong = generateOpenSlots([utcWindow()], new Set(), NOW, undefined, {
      durationMinutes: 130,
    }).filter((s) => s.startsAt.startsWith('2026-06-23'))
    expect(tooLong).toEqual([])
  })

  it('an out-of-range duration falls back to the window slot_minutes', () => {
    // A bogus 0-minute duration is ignored; the window's own 30-min slicing applies (four slots).
    const slots = generateOpenSlots([utcWindow()], new Set(), NOW, undefined, {
      durationMinutes: 0,
    }).filter((s) => s.startsAt.startsWith('2026-06-23'))
    expect(slots.length).toBe(4)
    expect(slots.every((s) => s.slotMinutes === 30)).toBe(true)
  })
})

describe('slotLengthAt with a service duration (P1, pure)', () => {
  it('validates the instant against the service duration and returns it', () => {
    const windows = [utcWindow()]
    // With a 60-min service, 11:00 is a real boundary (10:00 + 60), 10:30 is NOT.
    expect(slotLengthAt(windows, new Date('2026-06-23T11:00:00Z').getTime(), NOW, undefined, { durationMinutes: 60 })).toBe(60)
    expect(slotLengthAt(windows, new Date('2026-06-23T10:30:00Z').getTime(), NOW, undefined, { durationMinutes: 60 })).toBeNull()
  })
})

describe('windowsForService (pure)', () => {
  const general = utcWindow({ serviceTypeId: null })
  const boundA = utcWindow({ weekday: 3, serviceTypeId: 'svc-a' })
  const boundB = utcWindow({ weekday: 4, serviceTypeId: 'svc-b' })

  it('returns every window when no service is chosen', () => {
    expect(windowsForService([general, boundA, boundB], null)).toHaveLength(3)
  })

  it('keeps general (unbound) windows plus windows bound to the chosen service only', () => {
    const forA = windowsForService([general, boundA, boundB], 'svc-a')
    expect(forA).toContain(general)
    expect(forA).toContain(boundA)
    expect(forA).not.toContain(boundB)
  })
})

// ── P2 (ADR-605): buffers, minimum notice, booking window, date overrides (pure) ────────────────
describe('generateOpenSlots minimum notice (P2, pure)', () => {
  it('drops slots starting sooner than minNoticeMinutes from now', () => {
    // now 09:00Z, window 10:00-12:00 @30. A 120-min notice makes 11:00 the earliest bookable start.
    const slots = generateOpenSlots([utcWindow()], new Set(), NOW, undefined, {
      minNoticeMinutes: 120,
    }).filter((s) => s.startsAt.startsWith('2026-06-23'))
    expect(slots.map((s) => s.startsAt)).toEqual([
      '2026-06-23T11:00:00.000Z',
      '2026-06-23T11:30:00.000Z',
    ])
  })
})

describe('generateOpenSlots buffer-aware conflict (P2, pure)', () => {
  it('blocks slots within the before/after buffers of an existing booking', () => {
    // A 30-min booking 10:30-11:00. With 30-min buffers both sides, 10:00 (before) and 11:00 (after)
    // are blocked; 10:30 is the exact booked instant; only 11:30 survives today.
    const bookedRanges = [
      { startMs: new Date('2026-06-23T10:30:00Z').getTime(), endMs: new Date('2026-06-23T11:00:00Z').getTime() },
    ]
    const bookedExact = new Set([new Date('2026-06-23T10:30:00Z').getTime()])
    const slots = generateOpenSlots([utcWindow()], bookedExact, NOW, undefined, {
      bufferBeforeMinutes: 30,
      bufferAfterMinutes: 30,
      bookedRanges,
    }).filter((s) => s.startsAt.startsWith('2026-06-23'))
    expect(slots.map((s) => s.startsAt)).toEqual(['2026-06-23T11:30:00.000Z'])
  })

  it('allows back-to-back slots when buffers are zero (no false block)', () => {
    const bookedRanges = [
      { startMs: new Date('2026-06-23T10:30:00Z').getTime(), endMs: new Date('2026-06-23T11:00:00Z').getTime() },
    ]
    const slots = generateOpenSlots([utcWindow()], new Set(), NOW, undefined, {
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      bookedRanges,
    }).filter((s) => s.startsAt.startsWith('2026-06-23'))
    // 11:00 (immediately after the booking) is allowed with no buffer.
    expect(slots.map((s) => s.startsAt)).toContain('2026-06-23T11:00:00.000Z')
  })
})

describe('generateOpenSlots booking window horizon (P2, pure)', () => {
  it('a shorter horizon drops the far Tuesday', () => {
    const wide = generateOpenSlots([utcWindow()], new Set(), NOW, 14)
    expect(wide.some((s) => s.startsAt.startsWith('2026-06-30'))).toBe(true)
    const narrow = generateOpenSlots([utcWindow()], new Set(), NOW, 3)
    expect(narrow.some((s) => s.startsAt.startsWith('2026-06-30'))).toBe(false)
    // The near Tuesday (today) is still offered within the short window.
    expect(narrow.some((s) => s.startsAt.startsWith('2026-06-23'))).toBe(true)
  })
})

describe('generateOpenSlots date overrides (P2, pure)', () => {
  it('a blackout removes that local date but keeps other days', () => {
    const slots = generateOpenSlots([utcWindow()], new Set(), NOW, 14, {
      overrides: [{ date: '2026-06-23', isBlackout: true }],
    })
    expect(slots.some((s) => s.startsAt.startsWith('2026-06-23'))).toBe(false)
    expect(slots.some((s) => s.startsAt.startsWith('2026-06-30'))).toBe(true)
  })

  it('an open-block override replaces that day hours with its own block', () => {
    // Override 2026-06-23 to 14:00-15:00 UTC. The weekly 10:00-12:00 window is skipped that date;
    // the override injects 14:00 + 14:30 (default 30-min step).
    const slots = generateOpenSlots([utcWindow()], new Set(), NOW, 14, {
      overrides: [{ date: '2026-06-23', isBlackout: false, startMinute: 840, endMinute: 900 }],
      overrideTimezone: 'UTC',
    }).filter((s) => s.startsAt.startsWith('2026-06-23'))
    expect(slots.map((s) => s.startsAt)).toEqual([
      '2026-06-23T14:00:00.000Z',
      '2026-06-23T14:30:00.000Z',
    ])
  })
})

describe('slotLengthAt honors notice + overrides (P2, pure)', () => {
  it('rejects a slot inside the minimum notice', () => {
    const windows = [utcWindow()]
    // 10:00 is a real boundary but inside a 120-min notice from 09:00 => rejected.
    expect(slotLengthAt(windows, new Date('2026-06-23T10:00:00Z').getTime(), NOW, 14, { minNoticeMinutes: 120 })).toBeNull()
    // 11:00 is outside the notice => valid.
    expect(slotLengthAt(windows, new Date('2026-06-23T11:00:00Z').getTime(), NOW, 14, { minNoticeMinutes: 120 })).toBe(30)
  })

  it('rejects a slot on a blacked-out date', () => {
    const windows = [utcWindow()]
    expect(
      slotLengthAt(windows, new Date('2026-06-23T10:30:00Z').getTime(), NOW, 14, {
        overrides: [{ date: '2026-06-23', isBlackout: true }],
      }),
    ).toBeNull()
  })
})

// ── P3 (ADR-605): lifecycle policy window + questions/answers parsing (pure) ─────────────────────
describe('withinModifyWindow (P3, pure)', () => {
  it('allows a booking far enough out and blocks one inside the notice window', () => {
    const inThreeHours = new Date(Date.now() + 3 * 3600_000).toISOString()
    const inThirtyMin = new Date(Date.now() + 30 * 60_000).toISOString()
    expect(withinModifyWindow(inThreeHours, 60)).toBe(true) // 3h out, 1h notice
    expect(withinModifyWindow(inThirtyMin, 60)).toBe(false) // 30m out, 1h notice
  })
  it('a zero notice always allows a future booking; a past one is never modifiable', () => {
    expect(withinModifyWindow(new Date(Date.now() + 60_000).toISOString(), 0)).toBe(true)
    expect(withinModifyWindow(new Date(Date.now() - 60_000).toISOString(), 0)).toBe(false)
  })
})

describe('parseQuestions / parseAnswers (P3, pure, fail-closed)', () => {
  it('parses well-formed questions and drops malformed ones', () => {
    const qs = parseQuestions([
      { id: 'q1', label: 'Focus?', type: 'long', required: true },
      { id: '', label: 'no id' },
      { id: 'q2', label: '', type: 'short' },
      { id: 'q3', label: 'Goal?', type: 'weird', required: false },
    ])
    expect(qs).toEqual([
      { id: 'q1', label: 'Focus?', type: 'long', required: true },
      { id: 'q3', label: 'Goal?', type: 'short', required: false }, // unknown type -> short
    ])
  })
  it('parses labeled answers and drops entries missing a label or value', () => {
    const a = parseAnswers([
      { id: 'q1', label: 'Focus?', value: 'shoulders' },
      { id: 'q2', label: 'Goal?', value: '' },
      { label: '', value: 'x' },
    ])
    expect(a).toEqual([{ id: 'q1', label: 'Focus?', value: 'shoulders' }])
  })
  it('non-array input yields empty', () => {
    expect(parseQuestions(null)).toEqual([])
    expect(parseAnswers('nope')).toEqual([])
  })
})

describe('rescheduleBooking (action) — atomic new-then-cancel', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-29T08:00:00.000Z')) // Monday; next Tue is 2026-06-30
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    db.bookings.push({
      id: 'b1',
      space_id: 'space-1',
      member_profile_id: 'member-0000-4000-a000-0000000membr',
      starts_at: '2026-06-30T10:00:00.000Z',
      ends_at: '2026-06-30T10:30:00.000Z',
      status: 'confirmed',
      note: null,
    })
  })
  afterEach(() => vi.useRealTimers())

  it('books the new slot and cancels the old (no free-then-lose)', async () => {
    const r = await rescheduleBooking('b1', '2026-06-30T10:30:00.000Z')
    expect('error' in r).toBe(false)
    // Old booking released.
    expect(db.bookings.find((b) => b.id === 'b1')!.status).toBe('cancelled')
    // A new confirmed booking exists at the new time.
    const fresh = db.bookings.find((b) => b.status === 'confirmed' && b.starts_at === '2026-06-30T10:30:00.000Z')
    expect(fresh).toBeTruthy()
  })

  it('withdraws a duplicate and sends no confirmation if a stale schema left both times active', async () => {
    db.atomicMoves = false
    expect(await rescheduleBooking('b1', '2026-06-30T10:30:00.000Z')).toHaveProperty('error')
    expect(db.bookings.filter(b => b.status === 'confirmed').map(b => b.id)).toEqual(['b1'])
    expect(notifySpies.confirmed).not.toHaveBeenCalled()
  })

  it('refuses to move the same original a second time', async () => {
    expect(await rescheduleBooking('b1', '2026-06-30T10:30:00.000Z')).toHaveProperty('data')
    expect(await rescheduleBooking('b1', '2026-06-30T11:00:00.000Z')).toHaveProperty('error')
    expect(db.bookings.filter(b => b.status === 'confirmed')).toHaveLength(1)
  })

  it('keeps the old booking when the new slot is invalid', async () => {
    const r = await rescheduleBooking('b1', '2026-06-30T10:15:00.000Z') // not a slot boundary
    expect('error' in r).toBe(true)
    expect(db.bookings.find((b) => b.id === 'b1')!.status).toBe('confirmed') // unchanged
  })

  it('carries the original answers forward so a service with a REQUIRED question can be rescheduled', async () => {
    // A service with a required question, and an existing booking that already answered it. The reschedule
    // picker hides the question inputs, so without carrying answers forward the server would reject the move
    // with "Answer the required questions to book." (the pre-fix bug).
    db.serviceTypes.push({
      id: 'svc-1',
      space_id: 'space-1',
      name: 'Intro call',
      duration_minutes: 30,
      active: true,
      sort_order: 0,
      questions: [{ id: 'q1', label: 'Your goal', type: 'short', required: true }],
    })
    db.bookings.length = 0
    db.bookings.push({
      id: 'b1',
      space_id: 'space-1',
      member_profile_id: 'member-0000-4000-a000-0000000membr',
      starts_at: '2026-06-30T10:00:00.000Z',
      ends_at: '2026-06-30T10:30:00.000Z',
      status: 'confirmed',
      note: null,
      service_type_id: 'svc-1',
      answers: [{ id: 'q1', label: 'Your goal', value: 'Flexibility' }],
    })

    const r = await rescheduleBooking('b1', '2026-06-30T10:30:00.000Z', 'svc-1')
    expect('error' in r).toBe(false)
    expect(db.bookings.find((b) => b.id === 'b1')!.status).toBe('cancelled')
    const fresh = db.bookings.find(
      (b) => b.status === 'confirmed' && b.starts_at === '2026-06-30T10:30:00.000Z',
    )
    expect(fresh).toBeTruthy()
    // The answers rode along to the new booking (owner still sees them on the calendar).
    expect(fresh!.answers).toEqual([{ id: 'q1', label: 'Your goal', value: 'Flexibility' }])
  })
})

// ── P4 (ADR-605): deposits are DARK (double-gated off) ───────────────────────────────────────────
describe('deposits stay dark (P4)', () => {
  it('bookingDepositsLive is false with payments off', async () => {
    expect(await bookingDepositsLive('space-1')).toBe(false)
  })
  it('startServiceDeposit no-ops with a "payments not on" message and writes no booking', async () => {
    const r = await startServiceDeposit('space-1', 'svc-1', new Date('2099-06-30T10:00:00Z').toISOString())
    expect(r.url).toBeUndefined()
    expect(r.error).toMatch(/not turned on/i)
    expect(db.bookings).toHaveLength(0) // no hold placed
  })
})

// ── summarizeAvailability (pure, the owner-console at-a-glance read) ─────────────────────────────
describe('summarizeAvailability', () => {
  const w = (
    weekday: number,
    startMinute: number,
    endMinute: number,
    slotMinutes: number,
  ): AvailabilityWindow => ({ weekday, startMinute, endMinute, slotMinutes, timezone: 'UTC' })

  it('is all zero for no windows', () => {
    expect(summarizeAvailability([])).toEqual({
      windowCount: 0,
      dayCount: 0,
      weeklySlots: 0,
      slotLengths: [],
    })
  })

  it('counts only whole slots that fit (drops the trailing partial, like the generator)', () => {
    // 09:00-10:15 (75 min) at 30 min => 2 whole slots (the trailing 15 min is dropped).
    expect(summarizeAvailability([w(1, 540, 615, 30)]).weeklySlots).toBe(2)
  })

  it('aggregates days, weekly slots, and distinct ascending slot lengths', () => {
    const s = summarizeAvailability([
      w(1, 540, 600, 30), // Mon 09:00-10:00 @30 => 2
      w(1, 600, 660, 60), // Mon 10:00-11:00 @60 => 1
      w(3, 540, 600, 30), // Wed 09:00-10:00 @30 => 2
    ])
    expect(s.windowCount).toBe(3)
    expect(s.dayCount).toBe(2) // Mon + Wed (the two Monday windows collapse to one day)
    expect(s.weeklySlots).toBe(5)
    expect(s.slotLengths).toEqual([30, 60])
  })
})

// ── SEC-029: the free confirm-only door never books a deposit service once deposits are live ─────
describe('createBooking never skips a deposit (SEC-029)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-29T08:00:00.000Z'))
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    db.serviceTypes = []
    db.serviceTypes.push({ id: 'svc-paid', space_id: 'space-1', product_id: 'prod-1', name: 'Paid session', duration_minutes: 30, active: true, sort_order: 0 })
    db.serviceTypes.push({ id: 'svc-free', space_id: 'space-1', product_id: null, name: 'Free call', duration_minutes: 30, active: true, sort_order: 1 })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('refuses a deposit service while deposits are live and writes no booking', async () => {
    depositsOn = true
    const r = await createBooking('space-1', '2026-06-30T10:00:00.000Z', undefined, 'svc-paid')
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/deposit/i)
    expect(db.bookings).toHaveLength(0)
  })

  it('still books a free service while deposits are live', async () => {
    depositsOn = true
    const r = await createBooking('space-1', '2026-06-30T10:00:00.000Z', undefined, 'svc-free')
    expect('error' in r).toBe(false)
  })

  it('keeps the confirm-only path for a deposit service while deposits are dark', async () => {
    const r = await createBooking('space-1', '2026-06-30T10:00:00.000Z', undefined, 'svc-paid')
    expect('error' in r).toBe(false)
  })
})

// BOOK-001: every Space that typed its zone ("Pacific", "Los Angeles", "Los Angelas") showed no times.
describe('resolveBookingZone (BOOK-001)', () => {
  it('keeps a real IANA zone', () => {
    expect(resolveBookingZone('America/New_York', 'America/Los_Angeles')).toBe('America/New_York')
  })
  it('falls back to the Space calendar zone for typed text the runtime cannot read', () => {
    for (const typed of ['Pacific', 'Los Angeles', 'Los Angelas', '', null]) {
      expect(resolveBookingZone(typed, 'America/Denver')).toBe('America/Denver')
    }
  })
  it('falls back to the house zone, never UTC, when the Space has none either', () => {
    expect(resolveBookingZone('Pacific', null)).toBe('America/Los_Angeles')
    expect(resolveBookingZone('Pacific', 'nonsense')).toBe('America/Los_Angeles')
  })
  it('a typed zone yields no slots, the resolved one yields the week', () => {
    const now = new Date('2026-11-23T08:00:00Z') // a Monday
    const typed: AvailabilityWindow[] = [
      { weekday: 2, startMinute: 540, endMinute: 600, slotMinutes: 30, timezone: 'Pacific', serviceTypeId: null },
    ]
    expect(generateOpenSlots(typed, new Set(), now, 7)).toHaveLength(0)
    const fixed = typed.map((w) => ({ ...w, timezone: resolveBookingZone(w.timezone, 'America/Los_Angeles') }))
    const slots = generateOpenSlots(fixed, new Set(), now, 7)
    expect(slots.map((s) => s.startsAt)).toEqual(['2026-11-24T17:00:00.000Z', '2026-11-24T17:30:00.000Z'])
  })
})

// BOOK-005: a booking already under way still reserves its tail and its after-buffer.
describe('an in-progress booking still blocks (BOOK-005)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
  })
  afterEach(() => vi.useRealTimers())

  it('a 60 minute session that started 15 minutes ago keeps its remaining half hour', async () => {
    vi.setSystemTime(new Date('2026-06-30T10:15:00.000Z'))
    db.bookings.push({
      id: 'b-live',
      space_id: 'space-1',
      member_profile_id: 'someone',
      starts_at: '2026-06-30T10:00:00.000Z',
      ends_at: '2026-06-30T11:00:00.000Z',
      status: 'confirmed',
      note: null,
    })
    const open = (await listOpenSlots('space-1')).map((s) => s.startsAt)
    expect(open).not.toContain('2026-06-30T10:30:00.000Z')
    expect(open).toContain('2026-06-30T11:00:00.000Z')
    const r = await createBooking('space-1', '2026-06-30T10:30:00.000Z')
    expect('error' in r).toBe(true)
    expect(db.bookings).toHaveLength(1)
  })

  it('a session that just ended still holds its after-buffer', async () => {
    vi.setSystemTime(new Date('2026-06-30T10:05:00.000Z'))
    calendarDb.schedules.push({
      id: 'sch-1',
      space_id: 'space-1',
      timezone: 'UTC',
      buffer_before_minutes: 0,
      buffer_after_minutes: 45,
      min_notice_minutes: 0,
      booking_window_days: 14,
      active: true,
    })
    db.bookings.push({
      id: 'b-done',
      space_id: 'space-1',
      member_profile_id: 'someone',
      starts_at: '2026-06-30T09:00:00.000Z',
      ends_at: '2026-06-30T10:00:00.000Z',
      status: 'confirmed',
      note: null,
    })
    const open = (await listOpenSlots('space-1')).map((s) => s.startsAt)
    expect(open).not.toContain('2026-06-30T10:30:00.000Z') // inside the 45 minute buffer after 10:00
    expect(open).toContain('2026-06-30T11:00:00.000Z')
  })
})

// BOOK-017: moving a booking to a time that overlaps its own old time is a move, not a conflict.
describe('a reschedule ignores the booking it replaces (BOOK-017)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-29T08:00:00.000Z'))
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    db.bookings.push({
      id: 'b1',
      space_id: 'space-1',
      member_profile_id: 'member-0000-4000-a000-0000000membr',
      starts_at: '2026-06-30T10:00:00.000Z',
      ends_at: '2026-06-30T11:00:00.000Z',
      status: 'confirmed',
      note: null,
    })
  })
  afterEach(() => vi.useRealTimers())

  it('moves a 60 minute booking 30 minutes later', async () => {
    const r = await rescheduleBooking('b1', '2026-06-30T10:30:00.000Z')
    expect('error' in r).toBe(false)
    expect(db.bookings.find((b) => b.id === 'b1')!.status).toBe('cancelled')
    expect(db.bookings.some((b) => b.status === 'confirmed' && b.starts_at === '2026-06-30T10:30:00.000Z')).toBe(true)
  })

  it('still refuses a time that overlaps somebody else', async () => {
    db.bookings.push({
      id: 'b2',
      space_id: 'space-1',
      member_profile_id: 'someone-else',
      starts_at: '2026-06-30T11:00:00.000Z',
      ends_at: '2026-06-30T12:00:00.000Z',
      status: 'confirmed',
      note: null,
    })
    const r = await rescheduleBooking('b1', '2026-06-30T11:30:00.000Z')
    expect('error' in r).toBe(true)
    expect(db.bookings.find((b) => b.id === 'b1')!.status).toBe('confirmed')
  })
})

// BOOK-018: a hold still waiting for payment or the guest's click can be cancelled for real.
describe('cancelBooking refunds a paid booking (LIVE-2567)', () => {
  beforeEach(() => {
    refundOrderSpy.mockReset()
    refundOrderSpy.mockResolvedValue({ ok: true })
    db.bookings.push({
      id: 'b1',
      space_id: 'space-1',
      member_profile_id: 'member-0000-4000-a000-0000000membr',
      starts_at: '2026-06-30T10:00:00.000Z',
      ends_at: '2026-06-30T10:30:00.000Z',
      status: 'confirmed',
      note: null,
      order_id: 'order-1',
    } as never)
  })

  it('two simultaneous cancellations issue one refund and one cancellation activity', async () => {
    await Promise.all([cancelBooking('b1'), cancelBooking('b1')])
    expect(db.bookings[0]!.status).toBe('cancelled')
    expect(refundOrderSpy).toHaveBeenCalledTimes(1)
    expect(timeline.rows.filter(r => r.idempotency_key === 'booking_cancel:b1')).toHaveLength(1)
  })

  it('does not allow a reschedule to change the original service', async () => {
    expect(await rescheduleBooking('b1', '2099-06-30T11:00:00.000Z', 'different')).toHaveProperty('error')
    expect(db.inserts).toHaveLength(0)
    expect(db.bookings[0]!.status).toBe('confirmed')
  })

  it('the booker cancelling gets the refund the cancellation policy leaves them', async () => {
    isAdmin = false
    // Far enough out that the booker is inside the Space's notice window.
    db.bookings[0]!.starts_at = '2099-06-30T10:00:00.000Z'
    const r = await cancelBooking('b1')
    expect('error' in r).toBe(false)
    expect(refundOrderSpy).toHaveBeenCalledWith('order-1', { ignorePolicy: false })
  })

  it('an owner cancelling their own booking at their own Space is the Space cancelling', async () => {
    const r = await cancelBooking('b1')
    expect('error' in r).toBe(false)
    expect(refundOrderSpy).toHaveBeenCalledWith('order-1', { ignorePolicy: true })
  })

  it('a cancel by the Space refunds in full, whatever the policy says', async () => {
    currentProfileId = 'admin-0000-4000-a000-00000000admn'
    isAdmin = true
    const r = await cancelBooking('b1')
    expect('error' in r).toBe(false)
    expect(refundOrderSpy).toHaveBeenCalledWith('order-1', { ignorePolicy: true })
  })

  it('says so when the booking cancelled but the refund did not go through', async () => {
    refundOrderSpy.mockResolvedValue({ error: 'Refund failed at the payment processor.' })
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await cancelBooking('b1')
    expect(db.bookings[0]!.status).toBe('cancelled')
    expect('error' in r && r.error).toMatch(/check it automatically/)
    errSpy.mockRestore()
  })

  it('a free booking has no order and refunds nothing', async () => {
    ;(db.bookings[0] as unknown as { order_id: string | null }).order_id = null
    const r = await cancelBooking('b1')
    expect('error' in r).toBe(false)
    expect(refundOrderSpy).not.toHaveBeenCalled()
  })

  it('a permission refusal refunds nothing', async () => {
    currentProfileId = 'other-0000-4000-a000-00000000othr'
    canEdit = false
    isAdmin = false
    await cancelBooking('b1')
    expect(refundOrderSpy).not.toHaveBeenCalled()
  })
})

describe('cancelBooking drops a pending hold (BOOK-018)', () => {
  const hold = (over: Partial<BookRow> = {}): BookRow => ({
    id: 'h1',
    space_id: 'space-1',
    member_profile_id: 'member-0000-4000-a000-0000000membr',
    starts_at: '2099-06-30T10:00:00.000Z',
    ends_at: '2099-06-30T10:30:00.000Z',
    status: 'pending',
    note: null,
    ...over,
  })

  it('cannot claim success when settlement beats the cancel write', async () => {
    db.bookings.push(hold())
    db.beforeCancel = () => { db.bookings[0]!.status = 'confirmed' }
    expect(await cancelBooking('h1')).toHaveProperty('error')
    expect(db.bookings[0]!.status).toBe('confirmed')
  })

  it('requires proof of checkout expiration before releasing a linked hold', async () => {
    db.bookings.push(hold({ order_id: 'pending' }))
    expireSpy.mockResolvedValueOnce(false)
    expect(await cancelBooking('h1')).toHaveProperty('error')
    expect(expireSpy).toHaveBeenCalledWith('pending')
    expect(db.bookings[0]!.status).toBe('pending')
    expireSpy.mockImplementationOnce(async () => {
      await cancelBookingByOrder('pending', { strict: true, pendingOnly: true })
      return true
    })
    expect(await cancelBooking('h1')).toHaveProperty('data')
    expect(db.bookings[0]!.status).toBe('cancelled')
  })

  it('an expired checkout cannot remove a confirmed appointment', async () => {
    db.bookings.push(hold({ order_id: 'order-1', status: 'confirmed' }))
    await cancelBookingByOrder('order-1', { strict: true, pendingOnly: true })
    expect(db.bookings[0]!.status).toBe('confirmed')
  })

  it('an admin cancels a paid hold, which frees its slot', async () => {
    db.bookings.push(hold())
    currentProfileId = 'admin-0000-4000-a000-00000000admn'
    const r = await cancelBooking('h1')
    expect('error' in r).toBe(false)
    expect(db.bookings[0]!.status).toBe('cancelled')
  })

  it("an admin cancels a website guest's hold", async () => {
    db.bookings.push(hold({ member_profile_id: null, guest_name: 'Sam', guest_email: 'sam@example.com', guest_confirm_token: 't' }))
    currentProfileId = 'admin-0000-4000-a000-00000000admn'
    const r = await cancelBooking('h1')
    expect('error' in r).toBe(false)
    expect(db.bookings[0]!.status).toBe('cancelled')
  })

  it('the booker cancels their own paid hold, even inside the notice window', async () => {
    calendarDb.schedules.push({
      id: 'sch-1',
      space_id: 'space-1',
      timezone: 'UTC',
      buffer_before_minutes: 0,
      buffer_after_minutes: 0,
      min_notice_minutes: 43200,
      booking_window_days: 14,
      active: true,
    })
    db.bookings.push(hold({ starts_at: new Date(Date.now() + 3600000).toISOString() }))
    canEdit = false
    isAdmin = false
    const r = await cancelBooking('h1')
    expect('error' in r).toBe(false)
    expect(db.bookings[0]!.status).toBe('cancelled')
  })

  it("someone else cannot cancel another member's hold", async () => {
    db.bookings.push(hold())
    currentProfileId = 'other-0000-4000-a000-00000000othr'
    canEdit = false
    isAdmin = false
    const r = await cancelBooking('h1')
    expect('error' in r).toBe(true)
    expect(db.bookings[0]!.status).toBe('pending')
  })

  it('an already cancelled row stays an idempotent ok', async () => {
    db.bookings.push(hold({ status: 'cancelled' }))
    const r = await cancelBooking('h1')
    expect('error' in r).toBe(false)
    expect(db.bookings[0]!.status).toBe('cancelled')
  })
})

// BOOK-006: a paid hold follows the free booking's slot rules, and a settled one is announced once.
describe('a paid hold uses the free booking rules and is announced on settle (BOOK-006)', () => {
  const buyer = 'member-0000-4000-a000-0000000membr'
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-29T08:00:00.000Z'))
    db.availability.push({ id: 'a0', space_id: 'space-1', weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    db.serviceTypes = [
      {
        id: 'svc-paid',
        space_id: 'space-1',
        product_id: 'prod-1',
        name: 'Deep session',
        duration_minutes: 60,
        active: true,
        sort_order: 0,
        questions: [{ id: 'q1', label: 'Your goal', type: 'short', required: true }],
      },
    ]
  })
  afterEach(() => vi.useRealTimers())

  it.each(['rejected', 'lost-reply', ''] as const)('verifies the visit hold before hosted checkout, link response %s', async reason => {
    depositsOn = true
    try {
      db.linkFailure = reason
      checkoutSpy.mockResolvedValue({ orderId: 'order', url: 'https://checkout.example.test/pay' })
      const result = await startServiceDeposit('space-1', 'svc-paid', '2026-06-30T10:00:00.000Z', {
        visitEventId: '00000000-0000-4000-8000-000000000101', answers: { q1: 'Practice' },
      })
      expect(checkoutSpy).toHaveBeenCalledWith(expect.objectContaining({ ui: 'hosted' }))
      expect(db.inserts).toHaveLength(1)
      if (reason === 'rejected') {
        expect(result).toEqual({ error: expect.stringMatching(/could not verify/) })
        expect(db.bookings[0].status).toBe('cancelled')
      } else {
        expect(result).toEqual({ url: 'https://checkout.example.test/pay' })
        expect(db.bookings[0]).toMatchObject({ order_id: 'order', status: 'pending' })
        const id = db.bookings[0].id
        expect(await linkBookingToOrder(id, 'order')).toBe(true)
        expect(await linkBookingToOrder(id, 'other')).toBe(false)
        await releasePendingHold(id)
        expect(db.bookings[0]).toMatchObject({ order_id: 'order', status: 'pending' })
        db.bookings[0].status = 'confirmed'
        expect(await linkBookingToOrder(id, 'order')).toBe(false)
      }
    } finally { depositsOn = false }
  })

  describe('a buyer retries their own deposit', () => {
    const at = '2026-06-30T10:00:00.000Z'
    const pay = (opts?: { forceHosted?: boolean }) =>
      startServiceDeposit('space-1', 'svc-paid', at, { answers: { q1: 'Practice' } }, opts)
    beforeEach(() => {
      depositsOn = true
      expireSpy.mockReset()
      let order = 0
      checkoutSpy.mockImplementation(async (input: { ui: string }) => ({
        orderId: `order-${++order}`,
        ...(input.ui === 'hosted' ? { url: 'https://checkout.example.test/pay' } : { clientSecret: 'secret', sessionId: 'cs' }),
      }))
    })
    afterEach(() => { depositsOn = false })

    it('closes the first checkout and gives the same time back on the hosted page', async () => {
      expireSpy.mockImplementation(async (orderId: string) => {
        db.bookings.find(b => b.order_id === orderId)!.status = 'cancelled'
        return true
      })
      expect(await pay()).toEqual({ clientSecret: 'secret', sessionId: 'cs' })
      expect(await pay({ forceHosted: true })).toEqual({ url: 'https://checkout.example.test/pay' })
      expect(expireSpy).toHaveBeenCalledExactlyOnceWith('order-1')
      expect(db.bookings.map(b => [b.order_id, b.status])).toEqual([['order-1', 'cancelled'], ['order-2', 'pending']])
    })

    it.each(['still open', 'unreachable'])('keeps the first hold when its checkout is %s', async reason => {
      expireSpy.mockImplementation(async () => { if (reason === 'unreachable') throw Error('no reply'); return false })
      await pay()
      expect(await pay({ forceHosted: true })).toEqual({
        error: 'Payment for this time may be in progress. Check your bookings before trying again.',
      })
      expect(db.bookings).toHaveLength(1)
      expect(db.bookings[0]).toMatchObject({ order_id: 'order-1', status: 'pending' })
      expect(checkoutSpy).toHaveBeenCalledTimes(1)
    })

    it('never closes another buyer\'s checkout', async () => {
      await pay()
      currentProfileId = 'someone-else'
      expect(await pay()).toEqual({ error: expect.stringMatching(/just taken|no longer available/) })
      expect(expireSpy).not.toHaveBeenCalled()
      expect(db.bookings[0]).toMatchObject({ order_id: 'order-1', status: 'pending' })
    })

    it('takes over an abandoned hold that never reached checkout', async () => {
      await holdSlotForBooking('space-1', buyer, at, 'prod-1', { serviceTypeId: 'svc-paid', answers: { q1: 'Practice' } })
      expect(await pay()).toHaveProperty('clientSecret')
      expect(db.bookings.map(b => b.status)).toEqual(['cancelled', 'pending'])
      expect(expireSpy).not.toHaveBeenCalled()
    })
  })

  it('reserves the visit with a deposit without confirming it', async () => {
    const id = '00000000-0000-4000-8000-000000000101'
    const hold = await holdSlotForBooking('space-1', buyer, '2026-06-30T10:00:00.000Z', 'prod-1', {
      serviceTypeId: 'svc-paid', visitEventId: id, answers: { q1: 'Practice' },
    })
    expect(hold).not.toHaveProperty('error')
    expect(db.inserts[0]).toMatchObject({ visit_event_id: id, status: 'pending' })
  })

  it("holds the service's own length as a pending row with the product, service, note and answers", async () => {
    const hold = await holdSlotForBooking('space-1', buyer, '2026-06-30T10:00:00.000Z', 'prod-1', {
      serviceTypeId: 'svc-paid',
      note: ' See you ',
      answers: { q1: 'Sleep better' },
    })
    expect('error' in hold).toBe(false)
    const row = db.bookings[0]!
    expect(row.status).toBe('pending')
    expect(row.product_id).toBe('prod-1')
    expect(row.service_type_id).toBe('svc-paid')
    expect(row.note).toBe('See you')
    expect(row.answers).toEqual([{ id: 'q1', label: 'Your goal', value: 'Sleep better' }])
    expect(row.ends_at).toBe('2026-06-30T11:00:00.000Z') // the service's 60 minutes, not the window's 30
    expect(row.guest_confirm_token).toBeUndefined()
  })

  it('the Market door, which knows only the product, finds the service selling it', async () => {
    const hold = await holdSlotForBooking('space-1', buyer, '2026-06-30T10:00:00.000Z', 'prod-1', {
      answers: { q1: 'Focus' },
    })
    expect('error' in hold).toBe(false)
    expect(db.bookings[0]!.service_type_id).toBe('svc-paid')
    expect(db.bookings[0]!.ends_at).toBe('2026-06-30T11:00:00.000Z')
  })

  it('refuses a time that overlaps another booking, and a required question left blank', async () => {
    db.bookings.push({
      id: 'b-other',
      space_id: 'space-1',
      member_profile_id: 'someone',
      starts_at: '2026-06-30T10:30:00.000Z',
      ends_at: '2026-06-30T11:00:00.000Z',
      status: 'confirmed',
      note: null,
    })
    const overlap = await holdSlotForBooking('space-1', buyer, '2026-06-30T10:00:00.000Z', 'prod-1', {
      serviceTypeId: 'svc-paid',
      answers: { q1: 'x' },
    })
    expect('error' in overlap).toBe(true)
    db.bookings = []
    const blank = await holdSlotForBooking('space-1', buyer, '2026-06-30T10:00:00.000Z', 'prod-1', { serviceTypeId: 'svc-paid' })
    expect('error' in blank).toBe(true)
    if ('error' in blank) expect(blank.error).toMatch(/required questions/i)
    expect(db.bookings).toHaveLength(0)
  })

  it('honors a booking window longer than 14 days', async () => {
    calendarDb.schedules.push({
      id: 'sch-1',
      space_id: 'space-1',
      timezone: 'UTC',
      buffer_before_minutes: 0,
      buffer_after_minutes: 0,
      min_notice_minutes: 0,
      booking_window_days: 30,
      active: true,
    })
    const hold = await holdSlotForBooking('space-1', buyer, '2026-07-21T10:00:00.000Z', 'prod-1', {
      serviceTypeId: 'svc-paid',
      answers: { q1: 'x' },
    })
    expect('error' in hold).toBe(false)
  })

  it('settle confirms the hold and sends the confirmation and reminder exactly once, even on a retry', async () => {
    const hold = await holdSlotForBooking('space-1', buyer, '2026-06-30T10:00:00.000Z', 'prod-1', {
      serviceTypeId: 'svc-paid',
      answers: { q1: 'x' },
    })
    if ('error' in hold) throw new Error(hold.error)
    db.bookings[0]!.order_id = 'order-1'
    await confirmBookingByOrder('order-1', { strict: true })
    expect(db.bookings[0]!.status).toBe('confirmed')
    expect(notifySpies.confirmed).toHaveBeenCalledTimes(1)
    expect(notifySpies.confirmed.mock.calls[0]![0]).toMatchObject({
      bookingId: hold.bookingId,
      memberProfileId: buyer,
      serviceName: 'Deep session',
      startsAt: '2026-06-30T10:00:00.000Z',
    })
    expect(notifySpies.reminder).toHaveBeenCalledWith(hold.bookingId, '2026-06-30T10:00:00.000Z')
    await confirmBookingByOrder('order-1', { strict: true }) // a retried settle
    expect(notifySpies.confirmed).toHaveBeenCalledTimes(1)
    expect(notifySpies.reminder).toHaveBeenCalledTimes(1)
  })

  it('an order with no booking announces nothing', async () => {
    await confirmBookingByOrder('order-goods', { strict: true })
    await confirmBookingByOrder('order-goods')
    expect(notifySpies.confirmed).not.toHaveBeenCalled()
  })

  it('releasePendingHold frees a failed checkout hold', async () => {
    const hold = await holdSlotForBooking('space-1', buyer, '2026-06-30T10:00:00.000Z', 'prod-1', {
      serviceTypeId: 'svc-paid',
      answers: { q1: 'x' },
    })
    if ('error' in hold) throw new Error(hold.error)
    await releasePendingHold(hold.bookingId)
    expect(db.bookings[0]!.status).toBe('cancelled')
  })
})

describe('cleanServiceLocation (BOOK-010)', () => {
  it('keeps an address, a phone number and a meeting link', () => {
    expect(cleanServiceLocation('in_person', ' 12 Main St, Encinitas ')).toEqual({ kind: 'in_person', value: '12 Main St, Encinitas' })
    expect(cleanServiceLocation('phone', '760 555 0100')).toEqual({ kind: 'phone', value: '760 555 0100' })
    expect(cleanServiceLocation('video', 'https://meet.example.com/abc')).toEqual({ kind: 'video', value: 'https://meet.example.com/abc' })
  })
  it('drops an unknown kind, a blank value and a video value that is not a link', () => {
    expect(cleanServiceLocation('carrier_pigeon', 'roof')).toBeNull()
    expect(cleanServiceLocation('in_person', '   ')).toBeNull()
    expect(cleanServiceLocation('video', 'my zoom')).toBeNull()
    expect(cleanServiceLocation(null, null)).toBeNull()
  })
  it('caps a value at 500 characters', () => {
    expect(cleanServiceLocation('in_person', 'x'.repeat(600))?.value.length).toBe(500)
  })
})

describe("cleanBookerTimeZone keeps only a real zone (BOOK-009, pure)", () => {
  it('keeps an IANA zone', () => {
    expect(cleanBookerTimeZone(' America/New_York ')).toBe('America/New_York')
  })
  it('drops a made-up, empty or overlong zone', () => {
    expect(cleanBookerTimeZone('Pacific')).toBeNull()
    expect(cleanBookerTimeZone('')).toBeNull()
    expect(cleanBookerTimeZone(null)).toBeNull()
    expect(cleanBookerTimeZone('A'.repeat(65))).toBeNull()
  })
})

describe('slot rules: start-time step and daily cap (BOOK-016, pure)', () => {
  const day = (slots: { startsAt: string }[]) => slots.filter((s) => s.startsAt.startsWith('2026-06-23')).map((s) => s.startsAt.slice(11, 16))

  it('offers a start every step, each slot the full length, and none that runs past the window', () => {
    // Tue 10:00-12:00 UTC, a 45 minute service, starts every 15 minutes: the last start is 11:15.
    const slots = generateOpenSlots([utcWindow()], new Set(), NOW, 14, { durationMinutes: 45, startIncrementMinutes: 15 })
    expect(day(slots)).toEqual(['10:00', '10:15', '10:30', '10:45', '11:00', '11:15'])
    expect(slots.every((s) => s.slotMinutes === 45)).toBe(true)
  })

  it('keeps one slot after another with no step, or a step the form does not offer', () => {
    expect(day(generateOpenSlots([utcWindow()], new Set(), NOW, 14, { durationMinutes: 45 }))).toEqual(['10:00', '10:45'])
    expect(day(generateOpenSlots([utcWindow()], new Set(), NOW, 14, { durationMinutes: 45, startIncrementMinutes: 7 }))).toEqual(['10:00', '10:45'])
  })

  it('drops every stepped start that overlaps a booking', () => {
    const start = Date.parse('2026-06-23T10:30:00.000Z')
    const slots = generateOpenSlots([utcWindow()], new Set([start]), NOW, 14, {
      durationMinutes: 45,
      startIncrementMinutes: 15,
      bookedRanges: [{ startMs: start, endMs: start + 45 * 60000 }],
    })
    // 10:00 to 10:45 and 10:15 to 11:00 overlap the 10:30 booking; 11:15 starts as it ends.
    expect(day(slots)).toEqual(['11:15'])
  })

  it('stops offering a day once it reaches the cap, and leaves other days alone', () => {
    const taken = [Date.parse('2026-06-23T10:00:00.000Z'), Date.parse('2026-06-23T10:30:00.000Z')]
    const opts = { maxBookingsPerDay: 2, bookingStartsMs: taken, overrideTimezone: 'UTC' }
    const slots = generateOpenSlots([utcWindow()], new Set(taken), NOW, 14, opts)
    expect(day(slots)).toEqual([])
    expect(slots.some((s) => s.startsAt.startsWith('2026-06-30'))).toBe(true)
    // Under the cap the day still offers its open times.
    expect(day(generateOpenSlots([utcWindow()], new Set(taken), NOW, 14, { ...opts, maxBookingsPerDay: 3 }))).toEqual(['11:00', '11:30'])
  })

  it('counts the cap by the day in the schedule zone, not the UTC day', () => {
    // 2026-06-24T02:00Z is still Tuesday 23 June in Los Angeles, so it fills Tuesday there.
    const laWindow = utcWindow({ timezone: 'America/Los_Angeles' })
    const opts = { maxBookingsPerDay: 1, bookingStartsMs: [Date.parse('2026-06-24T02:00:00.000Z')], overrideTimezone: 'America/Los_Angeles' }
    const slots = generateOpenSlots([laWindow], new Set(), NOW, 14, opts)
    expect(slots.some((s) => s.startsAt.startsWith('2026-06-23T17'))).toBe(false)
    expect(slots.some((s) => s.startsAt.startsWith('2026-06-30T17'))).toBe(true)
  })

  it('the server check refuses a start on a full day and accepts a stepped start', () => {
    const windows = [utcWindow()]
    const at = Date.parse('2026-06-23T10:15:00.000Z')
    expect(slotLengthAt(windows, at, NOW, 14, { durationMinutes: 45, startIncrementMinutes: 15 })).toBe(45)
    expect(slotLengthAt(windows, at, NOW, 14, { durationMinutes: 45 })).toBeNull()
    expect(
      slotLengthAt(windows, at, NOW, 14, { durationMinutes: 45, startIncrementMinutes: 15, maxBookingsPerDay: 1, bookingStartsMs: [Date.parse('2026-06-23T11:00:00.000Z')], overrideTimezone: 'UTC' }),
    ).toBeNull()
  })
})

describe('a service booked by turns stays open while any host is free (BOOK-019, pure)', () => {
  const day = (slots: { startsAt: string }[]) => slots.filter((s) => s.startsAt.startsWith('2026-06-23')).map((s) => s.startsAt.slice(11, 16))
  const at = (hhmm: string) => Date.parse(`2026-06-23T${hhmm}:00.000Z`)
  const busy = (hhmm: string) => ({ startMs: at(hhmm), endMs: at(hhmm) + 30 * 60000 })

  it('keeps a time one host has taken, and drops it once every host has', () => {
    // Tue 10:00-12:00 UTC in 30 minute slots, two hosts.
    const oneBusy = generateOpenSlots([utcWindow()], new Set(), NOW, 14, { hostRanges: [[busy('10:00')], []] })
    expect(day(oneBusy)).toEqual(['10:00', '10:30', '11:00', '11:30'])
    const bothBusy = generateOpenSlots([utcWindow()], new Set(), NOW, 14, { hostRanges: [[busy('10:00')], [busy('10:00')]] })
    expect(day(bothBusy)).toEqual(['10:30', '11:00', '11:30'])
  })

  it('applies the buffer to each host on their own', () => {
    const opts = { bufferAfterMinutes: 30, hostRanges: [[busy('10:00')], [busy('10:30')]] }
    // 10:00 goes to host two (busy from 10:30). At 10:30 host one is still in their buffer and host two is
    // busy, so it is gone. From 11:00 host one is clear again.
    expect(day(generateOpenSlots([utcWindow()], new Set(), NOW, 14, opts))).toEqual(['10:00', '11:00', '11:30'])
  })
})


describe('first visit with the Path B occurrence and QR source', () => {
  afterEach(() => { visitCookies.clear(); vi.useRealTimers() })
  it.each([referrals.scanned, referrals.missing])('meets the shared follow-up booking agreement under contention', async touch => {
    const { checkFollowUpAgreement } = await import('@/test/first-visit/follow-up-booking')
    const { listBookingCalendarItems } = await import('@/lib/calendar/bookings-store')
    vi.useFakeTimers().setSystemTime(new Date('2027-03-15T04:00:00Z'))
    currentProfileId = MEMBER
    const occurrence = events.open
    resolvedSpace = { id: occurrence.host_space_id, slug: 'sample-studio', ownerProfileId: HOST }
    visitCookies.set(CONSENT_COOKIE, 'granted')
    if (touch) visitCookies.set(FIRST_TOUCH_COOKIE, encodeFirstTouch(touch))
    db.availability.push({ id: 'visit', space_id: SPACE_A, weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    const at = '2027-03-16T10:00:00.000Z'
    const id = await checkFollowUpAgreement({
      createBooking: (space, start, note, service, answers, zone, host) =>
        createBooking(space, start, note, service, answers, zone, host, occurrence.id),
      cancelBooking,
    }, {
      openService: () => listOpenSlots(SPACE_A),
      bookingIds: async () => db.bookings.filter(b => b.space_id === SPACE_A && b.member_profile_id === MEMBER &&
        b.starts_at === at && b.status === 'confirmed').map(b => b.id),
      calendarLayers: async bookingId => (await listBookingCalendarItems(SPACE_A, '2027-03-16', '2027-03-17', occurrence.time_zone))
        .filter(entry => entry.slug === 'booking-' + bookingId).map(entry => entry.layer ?? 'missing'),
      activities: async () => timeline.rows.map(row => ({
        key: row.idempotency_key, referral: (row.metadata as {referral?: unknown} | null)?.referral,
      })),
    }, { spaceId: SPACE_A, startsAt: at, timeZone: occurrence.time_zone, referral: touch })
    expect(db.inserts[0]?.visit_event_id).toBe(occurrence.id)
    expect(await cancelBooking(id)).toHaveProperty('data')
  })
  it.each([referrals.scanned, referrals.missing])('preserves one authorized booking outcome and keeps unknown attribution unknown', async touch => {
    vi.useFakeTimers()
    const occurrence = events.open
    const seat = seats.memberAdmitted
    expect(isAdmitted(seats.awaitingHost)).toBe(false)
    expect(isAdmitted(seats.guestCancelled)).toBe(false)
    expect(isAdmitted(seat) && seat.status === 'going' && seat.event_id === occurrence.id).toBe(true)
    expect(eventInstant(occurrence.starts_at, occurrence.time_zone)?.toISOString()).toBe('2027-03-15T01:30:00.000Z')
    expect(attendanceCount({ rsvps: [seat], tickets: [], checkedInProfileIds: [MEMBER, MEMBER] })).toBe(1)
    vi.setSystemTime(new Date('2027-03-15T04:00:00Z'))
    currentProfileId = MEMBER
    resolvedSpace = { id: occurrence.host_space_id, slug: 'sample-studio', ownerProfileId: HOST }
    visitCookies.set(CONSENT_COOKIE, 'granted')
    if (touch) visitCookies.set(FIRST_TOUCH_COOKIE, encodeFirstTouch(touch))
    db.availability.push({ id: 'visit', space_id: SPACE_A, weekday: 2, start_minute: 600, end_minute: 720, slot_minutes: 30, timezone: 'UTC' })
    const at = '2027-03-16T10:00:00.000Z'
    for (let open = 0; open < 2; open++) expect((await listOpenSlots(SPACE_A)).some(s => s.startsAt === at)).toBe(true)
    expect(db.bookings).toHaveLength(0)
    const confirm = () => createBooking(SPACE_A, at, '', null, null, occurrence.time_zone, null, occurrence.id)
    expect(await confirm()).toHaveProperty('data')
    expect(await confirm()).toHaveProperty('error')
    expect(db.bookings).toHaveLength(1)
    const bookingId = db.bookings[0]!.id
    expect(db.inserts[0]).toMatchObject({ visit_event_id: occurrence.id })
    expect(timeline.rows).toMatchObject([{ space_id: SPACE_A, idempotency_key: 'booking:' + bookingId,
      metadata: { bookingId, referral: touch } }])
    const { listBookingCalendarItems } = await import('@/lib/calendar/bookings-store')
    const calendar = () => listBookingCalendarItems(SPACE_A, '2027-03-16', '2027-03-17', occurrence.time_zone)
    expect(await calendar()).toMatchObject([{ slug: 'booking-' + bookingId, layer: 'private' }])
    canEdit = false
    isAdmin = false
    expect(await calendar()).toEqual([])
    expect(await cancelBooking(bookingId)).toHaveProperty('data')
    expect(await cancelBooking(bookingId)).toHaveProperty('data')
    canEdit = true
    isAdmin = true
    expect(await calendar()).toEqual([])
    expect(timeline.rows.filter(r => r.idempotency_key === 'booking:' + bookingId)).toHaveLength(1)
  })
})

describe('short opening windows on the clock change',()=>{
  const timezone='America/New_York'
  const now=new Date('2027-03-13T12:00:00Z')
  const closed=utcWindow({weekday:0,startMinute:120,endMinute:180,timezone})
  it('never moves a missing Sunday hour into an earlier closed hour',()=>{
    expect(generateOpenSlots([closed],new Set(),now,2)).toEqual([])
    expect(slotLengthAt([closed],Date.parse('2027-03-14T06:00:00Z'),now,2)).toBeNull()
  })
  it('rejects the same invalid time on a one-day override at submit too',()=>{
    const opts={overrides:[{date:'2027-03-14',isBlackout:false,startMinute:120,endMinute:180}],overrideTimezone:timezone}
    expect(generateOpenSlots([],new Set(),now,2,opts)).toEqual([])
    expect(slotLengthAt([],Date.parse('2027-03-14T06:00:00Z'),now,2,opts)).toBeNull()
  })
  it('retains Sunday daytime when a fixed 24-hour increment skips local midnight',()=>{
    const sunday=utcWindow({weekday:0,startMinute:540,endMinute:570,timezone})
    const late=new Date('2027-03-14T04:30:00Z')
    expect(generateOpenSlots([sunday],new Set(),late,2).map(s=>s.startsAt)).toEqual(['2027-03-14T13:00:00.000Z'])
  })
})
