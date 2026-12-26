// 1:1 BOOKING for the Practitioner role (ENTITY-SPACES-SYSTEM section 2.4, booking v1). The library
// plus server actions behind the booking surfaces:
//   space_availability: the weekly windows an owner publishes (in the Space's IANA timezone).
//   space_bookings:     a member's confirmed slot against one of those windows (or a guest's, booked on the
//                       Space website with a name and an email: LIVE-835, createGuestBooking).
// Backed by the service-role admin client plus untyped casts (the tables are not in the generated
// DB types yet, ADR-246, mirroring lib/spaces/membership.ts). The server is the authority for
// "which space" and "what may this caller do here" (P5): every write re-checks authorization and
// re-validates the slot server-side; reads fail-safe (empty/null) and writes fail-closed on a
// permission miss.
//
// SHAPE: the PURE slot math (window normalization, slot generation, the tz/UTC conversions) has no
// Supabase/Next imports, so it is fully unit-testable (lib/spaces/booking.test.ts). The IO (the
// admin-client reads/writes) is a thin layer below it, and the ACTION IMPLEMENTATIONS are plain
// async functions here. This module has NO 'use server' directive (so it can ALSO export the pure
// helpers the test needs and the types the surfaces import). The thin 'use server' wrappers the
// CLIENT components call live in lib/spaces/booking-actions.ts (a server-action module must export
// only async functions, so the pure helpers cannot live there). SERVER components import the read
// actions straight from here. Slot generation is the most-tested function: open vs booked vs past,
// window boundaries, slot size, no double-book.
//
// DEFERRED (v1 does not build, by design, see the migration header): calendar sync, buffers beyond
// the slot_minutes window math, a no-show policy, payments/packages, and per-MEMBER timezone
// conversion. v1 keeps ONE timezone per Space and displays slots in that labeled timezone.

import { randomBytes } from 'node:crypto'
import { readBookingReferral } from './booking-referral'
import { isCallableNumber } from '@/lib/spaces/booking-format'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId, getCallerProfile } from '@/lib/auth'
import { getSpaceById, patchSpacePreferences } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { isJanitor } from '@/lib/core/roles'
import { canTakePayments } from '@/lib/commerce/selling'
import { spaceCanTakePayments } from '@/lib/pricing/payments-gate'
import { payoutsLive } from '@/lib/billing/connect'
import { rateLimitOk } from '@/lib/rate-limit'
import { recordContactInteraction, recordSpaceMemberActivity } from '@/lib/crm/interactions'
import { escapeLike } from '@/lib/search-sanitize'
import { CREATOR_CALL_SERVICE_ID, walkthroughServiceId } from '@/lib/events/creator-call'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { checkSpaceBookingMeter, checkSpaceServicesMeter } from '@/lib/spaces/counted-meters'
import { chargeablePrice, syncServiceProducts } from '@/lib/spaces/service-product-sync'
import { sellingPriceError } from '@/lib/billing/paid-price-floor'
import { bookingPolicyPatch, cleanServiceCategory, cleanServicePriceMode, readBookingPolicy, readServiceCategories, readServicePriceModes, serviceCategoriesPatch, servicePriceModeOf, servicePriceModesPatch, type ServicePriceMode } from '@/lib/spaces/booking-terms'
import { blockingRange, type EntryRow } from '@/lib/calendar/entries'
import { expandPencilSeries, seriesRule } from '@/lib/calendar/pencil-series'
import { eventInstant, isValidTimeZone, HOME_TZ } from '@/lib/time/zone'
import { bookedByTurns, cleanHostIds, cleanHostMode, freeHosts, hostsByTurn, onlyHost, rangesForHost, type HostMode, type HostedRange, type ServiceHosts } from '@/lib/spaces/booking-hosts'

/** SCAN-715: how long a hold-first Checkout stays open. Stripe's minimum (30 minutes), the same
 *  window the ticket rail holds a seat; an abandoned session frees its slot through the
 *  checkout.session.expired path instead of Stripe's 24-hour default. */
export const BOOKING_CHECKOUT_SECONDS = 30 * 60

/** SCAN-834: how long a website guest's unconfirmed hold keeps its slot. The guest clicks the link in
 *  the "Confirm your booking" email inside this window or the hold lapses and the slot opens again. */
export const GUEST_HOLD_MINUTES = 30

// ── Types ─────────────────────────────────────────────────────────────────────────────────────

/** One weekly availability window, as the app consumes it (camelCased). weekday 0 = Sunday to 6 =
 *  Saturday; start/end are minutes from local midnight in `timezone`; slotMinutes slices it. */
export interface AvailabilityWindow {
  weekday: number
  startMinute: number
  endMinute: number
  slotMinutes: number
  timezone: string
  /** P1 (ADR-605): optional bind to one service type. null = this window offers EVERY active service;
   *  a set id = this window offers ONLY that service. Absent/undefined is treated as null (offers all). */
  serviceTypeId?: string | null
}

/** One booking question (P3): asked when a member books this service; the answer lands in the booking's
 *  `answers` map keyed by `id`. `type` is a plain input kind. */
export interface BookingQuestion {
  id: string
  label: string
  /** BOOK-035: 'phone' is a short answer typed on a phone keypad; the owner's list and emails make it a tap-to-call link. */
  type: 'short' | 'long' | 'phone'
  required: boolean
}

/** A stored booking answer, LABELED so the owner reads it without re-resolving the service (P3). */
interface BookingAnswer {
  id: string
  label: string
  value: string
}

/** A Space's reusable bookable offering (the Calendly "event type", P1). The free path uses only
 *  name + description + durationMinutes; priceCents is display-only until P4 payments. */
export interface ServiceType {
  id: string
  name: string
  description: string | null
  durationMinutes: number
  /** Display-only price in cents (null = free). The free booking path never charges. */
  priceCents: number | null
  /** LIVE-3887: how the price works. 'paid' is taken at booking when the Space has payments on (LIVE-2594);
   *  'shown' and 'from' ("From $65") are only shown. Absent reads as 'paid'. */
  priceMode?: ServicePriceMode
  active: boolean
  sortOrder: number
  /** P3 booking questions asked at booking (ordered). Empty when none. */
  questions: BookingQuestion[]
  /** P4 (dark): linked commerce service product. When set AND deposits are live, booking this service
   *  opens deposit checkout; otherwise the free P0 confirm-only path is used. Null = free. */
  productId: string | null
  /** BOOK-010: where the service happens (an address, a phone number or a meeting link). Null = not set. */
  location: ServiceLocation | null
  /** BOOK-016: this service's own minimum notice, in minutes. Null = the Space's scheduling rule. */
  minNoticeMinutes: number | null
  /** BOOK-016: how many days out this service can be booked. Null = the Space's scheduling rule. */
  bookingWindowDays: number | null
  /** LIVE-2849: the people a booker may pick between, for a service booked by turns with two or more hosts.
   *  Absent otherwise. A booker who picks nobody gets whoever is free. */
  reps?: ServiceRep[]
  /** BOOK-024: 'zoom' = each booking gets its own Zoom meeting on the host's account (the location link,
   *  when set, is the fallback). Null = the location alone, as before. */
  meetingProvider?: 'zoom' | null
  /** LIVE-3912: the group this service sits under on the Book page ("Color Design", "Scalp Spa"). Null = none. */
  category?: string | null
  /** Private Space-scoped name for a single shared room. */
  roomKey?: string | null
}

/** LIVE-2849: one host a booker may pick, as the booking page names them. */
interface ServiceRep {
  id: string
  name: string
}

/** BOOK-010: where a service happens. `value` is the address, the phone number or the meeting link. */
export interface ServiceLocation {
  kind: 'in_person' | 'phone' | 'video'
  value: string
}

/** Coerce a stored or typed location to a clean one, or null (fail-closed: an unknown kind or a blank
 *  value is no location). A video value must be an http(s) link. Pure. */
export function cleanServiceLocation(kind: unknown, value: unknown): ServiceLocation | null {
  if (kind !== 'in_person' && kind !== 'phone' && kind !== 'video') return null
  const v = typeof value === 'string' ? value.trim().slice(0, 500) : ''
  if (!v) return null
  if (kind === 'video' && !/^https?:\/\/\S+$/i.test(v)) return null
  return { kind, value: v }
}

/** One open slot offered to a member: the absolute UTC instant it starts, plus its length so the
 *  surface can label the duration. Never carries who booked anything (only OPEN slots are emitted). */
export interface OpenSlot {
  /** Absolute UTC instant (ISO 8601) the slot starts at. */
  startsAt: string
  /** Slot length in minutes (the service duration, else the window's slot_minutes). */
  slotMinutes: number
}

/**
 * ADDITIVE, PURE options threaded into the slot generator as the booking ladder grows (ADR-605). Each
 * field defaults to "off", so an absent options object reproduces booking v1 exactly (every existing
 * caller + test is unchanged). Never a fork: the same generateOpenSlots / slotLengthAt honor these.
 *   P1: durationMinutes  — slice every window by the chosen service's duration, not window.slot_minutes.
 * (P2 adds buffers / min-notice / overrides here in the same shape.)
 */
export interface SlotGenOptions {
  /** P1 service duration: when set, slice each window by this length (and stamp it on each slot),
   *  overriding the window's own slot_minutes. When absent, the window's slot_minutes is used. */
  durationMinutes?: number
  /** P2 minimum scheduling notice: drop any slot starting sooner than this many minutes from `now`. */
  minNoticeMinutes?: number
  /** P2 buffer before an existing booking: a candidate is blocked if it ends within this many minutes
   *  of a booked interval's start. Reads `bookedRanges` (buffers alone do nothing without them). */
  bufferBeforeMinutes?: number
  /** P2 buffer after an existing booking: a candidate is blocked if it starts within this many minutes
   *  of a booked interval's end. */
  bufferAfterMinutes?: number
  /** P2 buffer-aware conflict input: the [startMs, endMs) of existing bookings (confirmed + pending),
   *  so a slot too close to one is blocked. The exact-instant set + the DB unique index remain the
   *  final race guard; this only WIDENS the check by the buffers. */
  bookedRanges?: ReadonlyArray<{ startMs: number; endMs: number }>
  /** P2 date overrides (blackouts + one-off open blocks). A date present here is REMOVED from the
   *  normal weekly windows; a non-blackout override with start/end injects its own block for that date. */
  overrides?: readonly SlotOverride[]
  /** P2 timezone the override dates are local to (the schedule tz). Defaults to the first window's tz. */
  overrideTimezone?: string
  /** BOOK-016 start-time step: a slot starts every this many minutes from the window start, whatever its
   *  length (a 45 minute service can start at 9:00, 9:15, 9:30). Absent = one slot after another. Slots
   *  that overlap a booking are dropped through `bookedRanges`, so the caller must pass them. */
  startIncrementMinutes?: number | null
  /** BOOK-016 daily cap: once this many bookings start on a local date, that date offers nothing more.
   *  Counts `bookingStartsMs` by date in `overrideTimezone`. Absent = no cap. */
  maxBookingsPerDay?: number | null
  /** BOOK-016: the start instants of the bookings the daily cap counts (bookings only, never calendar blocks). */
  bookingStartsMs?: readonly number[]
  /** BOOK-019: for a service booked by turns, what keeps each host busy (one list per host). A slot is
   *  blocked only when EVERY host is busy for it. When set, `bookedRanges` is not read. */
  hostRanges?: ReadonlyArray<ReadonlyArray<{ startMs: number; endMs: number }>>
}

/** The start-time steps the Scheduling rules form offers (BOOK-016), in minutes. */
const START_INCREMENTS: readonly number[] = [5, 10, 15, 20, 30, 60]

/** The start-time step in force, or null for the default (one slot straight after another). */
function startIncrement(opts?: SlotGenOptions): number | null {
  const step = opts?.startIncrementMinutes
  return typeof step === 'number' && START_INCREMENTS.includes(step) ? step : null
}

/** The local dates (in the schedule zone) that have reached the daily cap (BOOK-016). Empty with no cap. */
function fullDates(opts: SlotGenOptions | undefined, fallbackZone: string): { full: Set<string>; zone: string } {
  const zone = opts?.overrideTimezone ?? fallbackZone
  const cap = opts?.maxBookingsPerDay
  const full = new Set<string>()
  if (typeof cap !== 'number' || !Number.isInteger(cap) || cap < 1) return { full, zone }
  const counts = new Map<string, number>()
  for (const ms of opts?.bookingStartsMs ?? []) {
    const key = localDateKey(new Date(ms), zone)
    if (!key) continue
    const n = (counts.get(key) ?? 0) + 1
    counts.set(key, n)
    if (n >= cap) full.add(key)
  }
  return { full, zone }
}

/** Whether a slot starting at `ms` falls on a date that has reached the daily cap (BOOK-016). */
function onFullDate(ms: number, capped: { full: Set<string>; zone: string }): boolean {
  if (capped.full.size === 0) return false
  const key = localDateKey(new Date(ms), capped.zone)
  return key != null && capped.full.has(key)
}

/** One date-specific override on a schedule (P2). `date` is a local YYYY-MM-DD in the schedule tz.
 *  isBlackout removes that day entirely; otherwise start/end (minutes from local midnight) replace
 *  the day's regular hours with a one-off open block (e.g. a holiday's short hours). */
export interface SlotOverride {
  date: string
  isBlackout: boolean
  startMinute?: number | null
  endMinute?: number | null
}

/** The effective slot length for a window under `opts` (the service duration overrides the window's
 *  own slot_minutes when present, P1). Clamped to a sane [5, 480] so a hostile value can't run wild. */
function effectiveSlotMinutes(window: AvailabilityWindow, opts?: SlotGenOptions): number {
  const override = opts?.durationMinutes
  if (typeof override === 'number' && Number.isInteger(override) && override >= 5 && override <= 480) {
    return override
  }
  return window.slotMinutes
}

/** One of the owner's upcoming bookings (the owner-only list). Carries the member id plus their
 *  display name so the owner sees who is on the calendar. A guest booking from the Space's website
 *  (LIVE-835) has no member: memberProfileId is null, memberName is the name they gave, and guestEmail
 *  is the address they gave. */
export interface SpaceBooking {
  id: string
  spaceId: string
  memberProfileId: string | null
  memberName: string
  /** LIVE-835: the email a guest booker gave on the website. Null for a member booking. */
  guestEmail: string | null
  startsAt: string
  endsAt: string
  note: string | null
  /** P3: the member's answers to the service's booking questions (labeled), for the owner calendar. */
  answers: BookingAnswer[]
  /** SCAN-834: a website guest's hold that still waits for the click on their confirmation email. */
  awaitingGuestConfirmation: boolean
  /** BOOK-012: the service booked (null = a flat booking, or a service since deleted). */
  serviceName: string | null
  /** BOOK-012: the session already started (the owner's Past group, last PAST_BOOKING_DAYS days). */
  past: boolean
  /** BOOK-012: the owner marked this past booking as a no-show. */
  noShow: boolean
  /** BOOK-019: the team member a by-turns booking was given to. Null when the booking has no host. */
  hostName: string | null
  /** BOOK-024: the session's own meeting link (Zoom), pushed onto the owner's synced calendar. */
  meetingJoinUrl?: string | null
}

/** BOOK-012: how far back the owner's list shows past sessions. */
const PAST_BOOKING_DAYS = 30

// How far ahead a member may book. v1 offers a rolling two-week window of open slots.
const HORIZON_DAYS = 14
// Hard caps so a malformed/hostile availability set can never make slot generation unbounded.
const MAX_WINDOWS = 60
const MAX_SLOTS = 2000

// ── PURE: timezone / UTC conversion (no IO, fully testable) ─────────────────────────────────────

/** The wall-clock parts of a UTC instant AS SEEN in an IANA timezone. Uses Intl (no tz library):
 *  formatToParts gives the local Y/M/D/H/M for `date` in `timezone`. Returns null for an invalid
 *  timezone (fail-safe: the caller falls back to UTC). */
function wallPartsInZone(
  date: Date,
  timezone: string,
): { year: number; month: number; day: number; hour: number; minute: number } | null {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    const parts = fmt.formatToParts(date)
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
    let hour = get('hour')
    // Intl can emit '24' for midnight in some engines; normalize to 0.
    if (hour === 24) hour = 0
    const year = get('year')
    const month = get('month')
    const day = get('day')
    const minute = get('minute')
    if ([year, month, day, hour, minute].some((n) => Number.isNaN(n))) return null
    return { year, month, day, hour, minute }
  } catch {
    return null
  }
}

/** The offset (in minutes) `timezone` is ahead of UTC at the instant `date`. Computed by comparing
 *  the zone's wall-clock to the same fields read as UTC. Positive east of UTC (e.g. +120 for
 *  Europe/Athens in summer), negative west (e.g. -300 for America/New_York in winter). Fail-safe to
 *  0 (UTC) on an invalid zone. */
export function zoneOffsetMinutes(date: Date, timezone: string): number {
  const parts = wallPartsInZone(date, timezone)
  if (!parts) return 0
  // The wall-clock fields interpreted AS IF they were UTC, minus the real instant, is the offset.
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
  return Math.round((asUtc - date.getTime()) / 60000)
}

/** The absolute UTC instant for a LOCAL wall-clock time (a calendar date plus minutes-from-midnight)
 *  in `timezone`. The robust two-pass offset solve: guess the instant as if the wall time were UTC,
 *  read the zone's offset there, correct, then re-read the offset at the corrected instant (handles
 *  DST transitions where the offset itself shifts). Pure. */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  minutesFromMidnight: number,
  timezone: string,
): Date {
  const hour = Math.floor(minutesFromMidnight / 60)
  const minute = minutesFromMidnight % 60
  // First guess: treat the wall time as if it were already UTC.
  const guess = Date.UTC(year, month - 1, day, hour, minute)
  const offset1 = zoneOffsetMinutes(new Date(guess), timezone)
  const corrected = guess - offset1 * 60000
  // Re-read the offset at the corrected instant; if it changed (a DST edge), apply the new one.
  const offset2 = zoneOffsetMinutes(new Date(corrected), timezone)
  const finalMs = offset2 === offset1 ? corrected : guess - offset2 * 60000
  return new Date(finalMs)
}

/** The zone a booking surface actually runs in (BOOK-001). A stored zone the runtime cannot resolve
 *  ("Pacific", "Los Angeles", a typo) made every slot builder skip every day, so the Space showed no open
 *  times at all and took no bookings. An unusable value falls back to the Space's own calendar zone
 *  (spaces.time_zone), then to the house zone, never to UTC. Pure. */
export function resolveBookingZone(raw: unknown, spaceZone?: string | null): string {
  const tz = typeof raw === 'string' ? raw.trim() : ''
  if (isValidTimeZone(tz)) return tz
  const fallback = typeof spaceZone === 'string' ? spaceZone.trim() : ''
  return isValidTimeZone(fallback) ? fallback : HOME_TZ
}

// ── PURE: window normalization plus slot generation (no IO, the most-tested function) ───────────

/** Coerce a raw window-ish value to a clean AvailabilityWindow, or null if it cannot be made valid.
 *  Clamps minutes to [0, 1440], requires end > start, defaults a bad slot length to 30, and trims
 *  the timezone (defaulting to 'UTC'). Fail-closed: a malformed row is DROPPED, never trusted. */
export function normalizeWindow(raw: {
  weekday?: unknown
  startMinute?: unknown
  endMinute?: unknown
  slotMinutes?: unknown
  timezone?: unknown
  serviceTypeId?: unknown
}): AvailabilityWindow | null {
  const weekday = Number(raw.weekday)
  const startMinute = Number(raw.startMinute)
  const endMinute = Number(raw.endMinute)
  let slotMinutes = Number(raw.slotMinutes)
  const timezone =
    typeof raw.timezone === 'string' && raw.timezone.trim() ? raw.timezone.trim() : 'UTC'
  // A window may bind to one service (P1). A blank / non-string id means "offers every service" (null).
  const serviceTypeId =
    typeof raw.serviceTypeId === 'string' && raw.serviceTypeId.trim() ? raw.serviceTypeId.trim() : null

  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null
  if (!Number.isInteger(startMinute) || startMinute < 0 || startMinute > 1439) return null
  if (!Number.isInteger(endMinute) || endMinute < 1 || endMinute > 1440) return null
  if (endMinute <= startMinute) return null
  if (!Number.isInteger(slotMinutes) || slotMinutes < 5 || slotMinutes > 480) slotMinutes = 30

  return { weekday, startMinute, endMinute, slotMinutes, timezone, serviceTypeId }
}

/** The local YYYY-MM-DD (in `timezone`) of a UTC instant, matching the override date format. */
function localDateKey(date: Date, timezone: string): string | null {
  const parts = wallPartsInZone(date, timezone)
  if (!parts) return null
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`
}

/** Index the date overrides by their date key, and the set of ALL override dates (blackout + block),
 *  which are removed from the normal weekly windows (an override governs its date). */
function indexOverrides(overrides: readonly SlotOverride[] | undefined): {
  dates: Set<string>
  byDate: Map<string, SlotOverride>
} {
  const dates = new Set<string>()
  const byDate = new Map<string, SlotOverride>()
  for (const o of overrides ?? []) {
    if (typeof o?.date !== 'string' || !o.date) continue
    dates.add(o.date)
    byDate.set(o.date, o)
  }
  return { dates, byDate }
}

/**
 * ALL boundary candidate slots (ms -> length) a schedule produces over the horizon, BEFORE any
 * past / notice / booked filtering. Pure + shared by generateOpenSlots (which filters) and slotLengthAt
 * (which validates one instant), so the two can never disagree on what a real boundary is. Applies:
 *   • P1 service-duration slicing (effectiveSlotMinutes), trailing partial dropped;
 *   • P2 date overrides: a day with an override is removed from the weekly windows, and a non-blackout
 *     override injects its own [start, end) block for that date (sliced by the same step).
 */
function candidateSlots(
  windows: AvailabilityWindow[],
  now: Date,
  horizonDays: number,
  opts?: SlotGenOptions,
): Map<number, number> {
  const byInstant = new Map<number, number>()
  const { dates: overrideDates, byDate } = indexOverrides(opts?.overrides)
  const overrideTz = opts?.overrideTimezone ?? windows[0]?.timezone ?? 'UTC'

  const push = (ms: number, len: number) => {
    byInstant.set(ms, len)
  }

  // Normal weekly windows, skipping any date an override governs.
  for (const window of windows.slice(0, MAX_WINDOWS)) {
    const length = effectiveSlotMinutes(window, opts)
    // BOOK-016: with a start-time step, a slot of the same length starts every `step` minutes.
    const step = startIncrement(opts) ?? length
    for (let dayOffset = 0; dayOffset <= horizonDays; dayOffset++) {
      const anchor = new Date(now.getTime() + dayOffset * 86400000)
      const parts = wallPartsInZone(anchor, window.timezone)
      if (!parts) continue
      const localWeekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()
      if (localWeekday !== window.weekday) continue
      if (overrideDates.size > 0) {
        const key = localDateKey(anchor, window.timezone)
        if (key && overrideDates.has(key)) continue // an override governs this date; skip the weekly hours
      }
      for (let minute = window.startMinute; minute + length <= window.endMinute; minute += step) {
        push(zonedTimeToUtc(parts.year, parts.month, parts.day, minute, window.timezone).getTime(), length)
        if (byInstant.size > MAX_SLOTS) return byInstant
      }
    }
  }

  // Override OPEN blocks: inject each non-blackout override's own [start, end) block on its date.
  if (byDate.size > 0) {
    const length = opts?.durationMinutes && opts.durationMinutes >= 5 ? opts.durationMinutes : 30
    const step = startIncrement(opts) ?? length
    const horizonMs = now.getTime() + (horizonDays + 1) * 86400000
    for (const o of byDate.values()) {
      if (o.isBlackout) continue
      const start = Number(o.startMinute)
      const end = Number(o.endMinute)
      if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) continue
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(o.date)
      if (!m) continue
      const year = Number(m[1])
      const month = Number(m[2])
      const day = Number(m[3])
      for (let minute = start; minute + length <= end; minute += step) {
        const ms = zonedTimeToUtc(year, month, day, minute, overrideTz).getTime()
        if (ms > horizonMs) continue
        push(ms, length)
        if (byInstant.size > MAX_SLOTS) return byInstant
      }
    }
  }

  return byInstant
}

/** Whether a candidate [startMs, endMs) is blocked by a buffered booking (P2). Reserves each booked
 *  interval widened by the buffers and blocks the candidate if it overlaps any. No-op with no ranges. */
function bufferConflict(startMs: number, endMs: number, opts?: SlotGenOptions): boolean {
  const before = Math.max(0, opts?.bufferBeforeMinutes ?? 0) * 60000
  const after = Math.max(0, opts?.bufferAfterMinutes ?? 0) * 60000
  const blockedBy = (ranges: ReadonlyArray<{ startMs: number; endMs: number }>) =>
    ranges.some((r) => startMs < r.endMs + after && endMs > r.startMs - before)
  // BOOK-019: booked by turns, a time is gone only when every host is busy for it.
  const perHost = opts?.hostRanges
  if (perHost && perHost.length > 0) return perHost.every(blockedBy)
  const ranges = opts?.bookedRanges
  if (!ranges || ranges.length === 0) return false
  return blockedBy(ranges)
}

/**
 * THE slot generator (pure, the most-tested function). Given the availability windows, the set of
 * already-booked start instants, the current time, and a horizon, produce the OPEN slot start
 * instants (UTC), sorted ascending and de-duplicated. A slot is OPEN when it is:
 *   in the FUTURE (strictly after `now`, so past and in-progress slots are dropped), and
 *   NOT already booked (its start instant is not in `bookedStartsAtMs`).
 * Overlapping windows that produce the same start instant collapse to one slot. Returns at most
 * MAX_SLOTS. No IO: the caller supplies booked times plus now, so this is deterministic + testable.
 *
 * P2 (via opts): also drops slots inside `minNoticeMinutes` of now, and blocks a slot that falls within
 * the buffers of a booked interval (`bookedRanges` + buffers). Date overrides are applied in candidateSlots.
 */
export function generateOpenSlots(
  windows: AvailabilityWindow[],
  bookedStartsAtMs: ReadonlySet<number>,
  now: Date,
  horizonDays: number = HORIZON_DAYS,
  opts?: SlotGenOptions,
): OpenSlot[] {
  const nowMs = now.getTime()
  const noticeMs = Math.max(0, opts?.minNoticeMinutes ?? 0) * 60000
  const earliestMs = nowMs + noticeMs
  const byInstant = candidateSlots(windows, now, horizonDays, opts)
  const capped = fullDates(opts, windows[0]?.timezone ?? 'UTC')

  const out: { startsAt: string; slotMinutes: number }[] = []
  for (const [ms, slotMinutes] of byInstant) {
    if (ms <= nowMs) continue // strictly future only: drop past + in-progress slots
    if (ms < earliestMs) continue // P2: inside minimum scheduling notice
    if (onFullDate(ms, capped)) continue // BOOK-016: that day has reached its cap
    if (bookedStartsAtMs.has(ms)) continue // already taken (exact instant)
    if (bufferConflict(ms, ms + slotMinutes * 60000, opts)) continue // P2: too close to a booking
    out.push({ startsAt: new Date(ms).toISOString(), slotMinutes })
  }
  return out.sort((a, b) => (a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : 0))
}

/** Whether `startsAtMs` is the start of a real, fully-fitting slot in `windows` (used server-side by
 *  createBooking to confirm a posted instant actually lands on a published slot boundary, not just
 *  any timestamp). Returns the slot length when valid, or null. Honors the same P1/P2 opts as the
 *  generator (service duration, date overrides, minimum notice) so the server matches the member view.
 *  Buffer-aware conflict with live bookings is checked separately in createBooking. Pure. */
export function slotLengthAt(
  windows: AvailabilityWindow[],
  startsAtMs: number,
  now: Date,
  horizonDays: number = HORIZON_DAYS,
  opts?: SlotGenOptions,
): number | null {
  const len = candidateSlots(windows, now, horizonDays, opts).get(startsAtMs)
  if (len == null) return null
  const nowMs = now.getTime()
  if (startsAtMs <= nowMs) return null // a past / in-progress boundary is not bookable
  const noticeMs = Math.max(0, opts?.minNoticeMinutes ?? 0) * 60000
  if (startsAtMs < nowMs + noticeMs) return null // inside minimum notice
  if (onFullDate(startsAtMs, fullDates(opts, windows[0]?.timezone ?? 'UTC'))) return null // BOOK-016: day at its cap
  return len
}

/** A plain-language read of what a Space currently publishes, derived purely from its windows (no
 *  IO). Used by the owner console to show capacity at a glance: how many weekly slots are offered,
 *  how many distinct weekdays carry a window, and the distinct slot lengths in use. `weeklySlots` is
 *  the count of slots one full week of these windows yields (the same fully-fitting slice the
 *  generator uses), so it tracks what members actually see. Empty windows give an all-zero summary. */
interface AvailabilitySummary {
  /** Number of availability windows published. */
  windowCount: number
  /** Number of distinct weekdays that carry at least one window. */
  dayCount: number
  /** Total bookable slots one week of these windows yields. */
  weeklySlots: number
  /** The distinct slot lengths (minutes) in use, ascending. */
  slotLengths: number[]
}

/** Summarize a Space's published windows for the owner console (pure, testable). Counts only fully
 *  fitting slots per window (matching the generator's trailing-partial drop), so the weekly total is
 *  the real offered capacity. */
export function summarizeAvailability(windows: AvailabilityWindow[]): AvailabilitySummary {
  const days = new Set<number>()
  const lengths = new Set<number>()
  let weeklySlots = 0
  for (const w of windows) {
    days.add(w.weekday)
    lengths.add(w.slotMinutes)
    // Whole slots that fit in [startMinute, endMinute); a trailing partial is dropped (as the
    // generator drops it), so the count matches what members can actually book.
    weeklySlots += Math.floor((w.endMinute - w.startMinute) / w.slotMinutes)
  }
  return {
    windowCount: windows.length,
    dayCount: days.size,
    weeklySlots,
    slotLengths: [...lengths].sort((a, b) => a - b),
  }
}

// ── IO: the untyped admin-client seams (tables not in generated types yet, ADR-246) ────────────

// Loosely-typed builders for the two not-yet-typed tables, mirroring lib/spaces/membership.ts.
type AvailabilityRow = {
  id: string
  space_id: string
  weekday: number
  start_minute: number
  end_minute: number
  slot_minutes: number
  timezone: string
  service_type_id?: string | null
}
type ServiceTypeRow = {
  room_key?: string | null
  id: string
  space_id: string
  name: string
  description: string | null
  duration_minutes: number
  price_cents: number | null
  active: boolean
  sort_order: number
  product_id?: string | null
  questions?: unknown
  location_kind?: string | null
  location_value?: string | null
  min_notice_minutes?: number | null
  booking_window_days?: number | null
  meeting_provider?: string | null
}
type BookingRow = {
  order_id?: string | null
  room_key?: string | null
  id: string
  space_id: string
  /** Null for a guest booking from the Space's website (LIVE-835); guest_name + guest_email name them. */
  member_profile_id: string | null
  guest_name?: string | null
  guest_email?: string | null
  starts_at: string
  ends_at: string
  status: string
  note: string | null
  answers?: unknown
  service_type_id?: string | null
  /** SCAN-834: the guest hold columns (migration 20270346008300). Absent before it is applied. */
  guest_confirm_token?: string | null
  guest_confirm_expires_at?: string | null
  guest_confirmed_at?: string | null
  guest_opt_in?: boolean | null
  /** BOOK-019: the host a by-turns booking was given to. Absent before its migration is applied. */
  host_profile_id?: string | null
  /** BOOK-024: the booking's own meeting link (Zoom). Absent before its migration is applied. */
  meeting_join_url?: string | null
}

type AvailabilityQuery = {
  select: (cols: string) => AvailabilityQuery
  eq: (col: string, val: string) => AvailabilityQuery
  delete: () => AvailabilityQuery
  insert: (rows: Record<string, unknown>[]) => Promise<{ error: unknown }>
  then: (
    resolve: (r: { data: AvailabilityRow[] | null; error: unknown }) => unknown,
  ) => Promise<unknown>
}
type BookingQuery = {
  is: (col: string, val: null) => BookingQuery
  select: (cols: string) => BookingQuery
  eq: (col: string, val: string) => BookingQuery
  in: (col: string, vals: string[]) => BookingQuery
  gte: (col: string, val: string) => BookingQuery
  gt: (col: string, val: string) => BookingQuery
  lte: (col: string, val: string) => BookingQuery
  order: (col: string, opts: { ascending: boolean }) => BookingQuery
  update: (patch: Record<string, unknown>) => BookingQuery
  insert: (rows: Record<string, unknown>[]) => BookingQuery
  maybeSingle: () => Promise<{ data: BookingRow | null; error: unknown }>
  then: (
    resolve: (r: { data: BookingRow[] | null; error: unknown }) => unknown,
  ) => Promise<unknown>
}

type ServiceTypeQuery = {
  select: (cols: string) => ServiceTypeQuery
  eq: (col: string, val: string) => ServiceTypeQuery
  in: (col: string, vals: string[]) => ServiceTypeQuery
  order: (col: string, opts: { ascending: boolean }) => ServiceTypeQuery
  update: (patch: Record<string, unknown>) => ServiceTypeQuery
  insert: (rows: Record<string, unknown>[]) => Promise<{ error: unknown }>
  delete: () => ServiceTypeQuery
  then: (
    resolve: (r: { data: ServiceTypeRow[] | null; error: unknown }) => unknown,
  ) => Promise<unknown>
}

function availabilityTable(): AvailabilityQuery {
  const db = createAdminClient() as unknown as { from: (t: string) => AvailabilityQuery }
  return db.from('space_availability')
}
function bookingsTable(): BookingQuery {
  const db = createAdminClient() as unknown as { from: (t: string) => BookingQuery }
  return db.from('space_bookings')
}
function serviceTypesTable(): ServiceTypeQuery {
  const db = createAdminClient() as unknown as { from: (t: string) => ServiceTypeQuery }
  return db.from('space_service_types')
}

type ScheduleRow = {
  id: string
  space_id: string
  timezone: string
  buffer_before_minutes: number
  buffer_after_minutes: number
  min_notice_minutes: number
  booking_window_days: number
  active: boolean
  start_increment_minutes?: number | null
  max_bookings_per_day?: number | null
}
type OverrideRow = {
  id: string
  schedule_id: string
  on_date: string
  is_blackout: boolean
  start_minute: number | null
  end_minute: number | null
}
type ScheduleQuery = {
  select: (cols: string) => ScheduleQuery
  eq: (col: string, val: unknown) => ScheduleQuery
  order: (col: string, opts: { ascending: boolean }) => ScheduleQuery
  limit: (n: number) => ScheduleQuery
  update: (patch: Record<string, unknown>) => ScheduleQuery
  insert: (rows: Record<string, unknown>[]) => ScheduleQuery
  maybeSingle: () => Promise<{ data: ScheduleRow | null; error: unknown }>
  then: (resolve: (r: { data: ScheduleRow[] | null; error: unknown }) => unknown) => Promise<unknown>
}
type OverrideQuery = {
  select: (cols: string) => OverrideQuery
  eq: (col: string, val: string) => OverrideQuery
  delete: () => OverrideQuery
  insert: (rows: Record<string, unknown>[]) => Promise<{ error: unknown }>
  then: (resolve: (r: { data: OverrideRow[] | null; error: unknown }) => unknown) => Promise<unknown>
}
function schedulesTable(): ScheduleQuery {
  const db = createAdminClient() as unknown as { from: (t: string) => ScheduleQuery }
  return db.from('space_availability_schedules')
}
function overridesTable(): OverrideQuery {
  const db = createAdminClient() as unknown as { from: (t: string) => OverrideQuery }
  return db.from('space_availability_overrides')
}

const AVAILABILITY_COLS = 'id, space_id, weekday, start_minute, end_minute, slot_minutes, timezone'
const AVAILABILITY_COLS_P1 = `${AVAILABILITY_COLS}, service_type_id`
const ALREADY_YOURS = 'You already have this time. Check your bookings.'
const HOLD_IN_PROGRESS = 'Payment for this time may be in progress. Check your bookings before trying again.'
const BOOKING_COLS = 'id, space_id, member_profile_id, starts_at, ends_at, status, note'
const BOOKING_COLS_P3 = `${BOOKING_COLS}, answers, service_type_id`
// LIVE-835: the guest booker columns. Read first, with the P3 and base reads as fallbacks, so a database
// without the 20270346005900 migration keeps reading exactly as before.
const BOOKING_COLS_GUEST = `${BOOKING_COLS_P3}, guest_name, guest_email`
// SCAN-834: the guest hold columns. Read first where a hold matters, with the earlier reads as fallbacks,
// so a database without the 20270346008300 migration keeps reading exactly as before.
const BOOKING_COLS_HOLD = `${BOOKING_COLS_GUEST}, guest_confirm_token, guest_confirm_expires_at, guest_confirmed_at, guest_opt_in`
// BOOK-019: the host column. Read first where it matters; a database without it reads exactly as before.
const BOOKING_COLS_HOST = `${BOOKING_COLS_HOLD}, host_profile_id`
const SERVICE_TYPE_COLS = 'id, space_id, name, description, duration_minutes, price_cents, active, sort_order, product_id'
const SERVICE_TYPE_COLS_P3 = `${SERVICE_TYPE_COLS}, questions`
// BOOK-010: the location columns. Read first, with the P3 and base reads as fallbacks, so a database
// without the 20270346270000 migration keeps reading exactly as before.
const SERVICE_TYPE_COLS_LOC = `${SERVICE_TYPE_COLS_P3}, location_kind, location_value`
// BOOK-016: a service's own notice and window. Read first; a database without the columns falls back.
const SERVICE_TYPE_COLS_RULES = `${SERVICE_TYPE_COLS_LOC}, min_notice_minutes, booking_window_days`
// BOOK-024: the meeting provider. Read first; a database without the column falls back.
const SERVICE_TYPE_COLS_MEETING = `${SERVICE_TYPE_COLS_RULES}, meeting_provider`

/** Map a raw availability row to a clean window (drops malformed rows, fail-closed). */
function mapAvailabilityRow(r: AvailabilityRow): AvailabilityWindow | null {
  return normalizeWindow({
    weekday: r.weekday,
    startMinute: r.start_minute,
    endMinute: r.end_minute,
    slotMinutes: r.slot_minutes,
    timezone: r.timezone,
    serviceTypeId: r.service_type_id ?? null,
  })
}

/** Read a Space's availability windows (service-role; FAIL-SAFE to []). Tries the P1 read (with
 *  service_type_id); if that column is absent (pre-migration) the query errors, so it falls back to
 *  the base columns so booking keeps working UNAPPLIED. Malformed rows are dropped (fail-closed). */
async function readWindows(spaceId: string): Promise<AvailabilityWindow[]> {
  const mapMany = (rows: AvailabilityRow[]): AvailabilityWindow[] =>
    rows.flatMap((r) => {
      const w = mapAvailabilityRow(r)
      return w ? [w] : []
    })
  try {
    const ext = await availabilityTable().select(AVAILABILITY_COLS_P1).eq('space_id', spaceId)
    if (!ext.error && ext.data) return repairWindowZones(spaceId, mapMany(ext.data))
  } catch {
    /* pre-migration column missing: fall through to the base read */
  }
  try {
    const { data, error } = await availabilityTable().select(AVAILABILITY_COLS).eq('space_id', spaceId)
    if (error || !data) return []
    return repairWindowZones(spaceId, mapMany(data))
  } catch {
    return []
  }
}

/** The Space's own calendar zone (spaces.time_zone, LIVE-471), or null. Service-role; FAIL-SAFE. */
async function readSpaceZone(spaceId: string): Promise<string | null> {
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: { time_zone: string | null } | null }> }
        }
      }
    }
    const { data } = await db.from('spaces').select('time_zone').eq('id', spaceId).maybeSingle()
    return data?.time_zone ?? null
  } catch {
    return null
  }
}

/** BOOK-001: give every window a zone the slot builder can use. A window saved with free text the
 *  runtime cannot resolve takes the Space's calendar zone (one read, only when a window needs it). */
async function repairWindowZones(spaceId: string, windows: AvailabilityWindow[]): Promise<AvailabilityWindow[]> {
  if (windows.every((w) => isValidTimeZone(w.timezone))) return windows
  const zone = resolveBookingZone(null, await readSpaceZone(spaceId))
  return windows.map((w) => (isValidTimeZone(w.timezone) ? w : { ...w, timezone: zone }))
}

/** The windows that offer `serviceTypeId` (pure). A window with a null service_type_id offers EVERY
 *  service; a window bound to a specific service offers only that one. When `serviceTypeId` is null
 *  (no service chosen / legacy flat booking), every window applies. */
export function windowsForService(
  windows: AvailabilityWindow[],
  serviceTypeId: string | null,
): AvailabilityWindow[] {
  if (!serviceTypeId) return windows
  return windows.filter((w) => !w.serviceTypeId || w.serviceTypeId === serviceTypeId)
}

/** A stored question kind, read fail-closed: anything unknown is a short answer. */
function questionType(raw: unknown): BookingQuestion['type'] {
  return raw === 'long' || raw === 'phone' ? raw : 'short'
}

/** Parse a service's questions jsonb (fail-closed: drop malformed entries; cap the count). */
export function parseQuestions(raw: unknown): BookingQuestion[] {
  if (!Array.isArray(raw)) return []
  const out: BookingQuestion[] = []
  for (const q of raw) {
    if (!q || typeof q !== 'object') continue
    const o = q as Record<string, unknown>
    const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : null
    const label = typeof o.label === 'string' ? o.label.trim().slice(0, 200) : ''
    if (!id || !label) continue
    const type = questionType(o.type)
    out.push({ id, label, type, required: o.required === true })
    if (out.length >= 20) break
  }
  return out
}

/** A whole number inside [min, max], or null for anything else (BOOK-016: null means "use the Space's rule"). */
function optionalInt(v: unknown, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null
}

function mapServiceTypeRow(r: ServiceTypeRow): ServiceType {
  return {
    id: r.id,
    name: typeof r.name === 'string' ? r.name : '',
    description: r.description ?? null,
    durationMinutes:
      Number.isInteger(r.duration_minutes) && r.duration_minutes >= 5 && r.duration_minutes <= 480
        ? r.duration_minutes
        : 30,
    priceCents: typeof r.price_cents === 'number' && r.price_cents >= 0 ? r.price_cents : null,
    active: r.active !== false,
    sortOrder: Number.isInteger(r.sort_order) ? r.sort_order : 0,
    questions: parseQuestions(r.questions),
    productId: typeof r.product_id === 'string' && r.product_id ? r.product_id : null,
    location: cleanServiceLocation(r.location_kind, r.location_value),
    roomKey: r.room_key,
    minNoticeMinutes: optionalInt(r.min_notice_minutes, 0, 43200),
    bookingWindowDays: optionalInt(r.booking_window_days, 1, 365),
    meetingProvider: r.meeting_provider === 'zoom' ? 'zoom' : null,
  }
}

/** A Space's `preferences` blob, for the booking settings kept on it (LIVE-3887: the price kinds and the
 *  booking policy). Service-role; FAIL-SAFE to null, which reads as "nothing set". Never throws. */
async function readSpacePreferences(spaceId: string): Promise<unknown> {
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: { preferences: unknown } | null }> }
        }
      }
    }
    const { data } = await db.from('spaces').select('preferences').eq('id', spaceId).maybeSingle()
    return data?.preferences ?? null
  } catch {
    return null
  }
}

/** LIVE-3887: stamp each priced service with how its price works, and (LIVE-3912) every service with its Book
 *  page group. Both live on the Space's preferences, read once; a Space with no services costs no read. */
async function withPriceModes(spaceId: string, services: ServiceType[]): Promise<ServiceType[]> {
  if (!services.length) return services
  // LIVE-3912: the Book page groups live on the same preferences, so one read serves both.
  const prefs = await readSpacePreferences(spaceId)
  const modes = readServicePriceModes(prefs)
  const groups = readServiceCategories(prefs)
  return services.map((s) => {
    const priced = (s.priceCents ?? 0) > 0 ? { ...s, priceMode: servicePriceModeOf(modes, s.id) } : s
    return { ...priced, category: groups[s.id] ?? null }
  })
}

/** LIVE-3887: the Space's booking policy, as a booker reads it before they confirm. '' when the owner
 *  wrote none. Service-role, no caller check: the policy is shown to anyone who can open the Book page. */
export async function readSpaceBookingPolicy(spaceId: string): Promise<string> {
  return readBookingPolicy(await readSpacePreferences(spaceId))
}

/** Read a Space's service types (service-role; FAIL-SAFE to [], so a missing table pre-migration is
 *  silent). Tries the P3 read (with questions); falls back to base columns when that column is absent.
 *  `activeOnly` filters to bookable ones for the member picker. Sorted by sort_order. */
async function readServiceTypes(
  spaceId: string,
  opts: { activeOnly: boolean },
): Promise<ServiceType[]> {
  const finish = async (data: ServiceTypeRow[]) => {
    const mapped = await withPriceModes(spaceId, data.map(mapServiceTypeRow))
    return opts.activeOnly ? mapped.filter((s) => s.active) : mapped
  }
  for (const cols of [`${SERVICE_TYPE_COLS_MEETING}, room_key`, SERVICE_TYPE_COLS_MEETING, SERVICE_TYPE_COLS_RULES, SERVICE_TYPE_COLS_LOC, SERVICE_TYPE_COLS_P3]) {
    try {
      const ext = await serviceTypesTable()
        .select(cols)
        .eq('space_id', spaceId)
        .order('sort_order', { ascending: true })
      if (!ext.error && ext.data) return finish(ext.data)
    } catch {
      /* a newer column missing (pre-migration): try the older read */
    }
  }
  try {
    const { data, error } = await serviceTypesTable()
      .select(SERVICE_TYPE_COLS)
      .eq('space_id', spaceId)
      .order('sort_order', { ascending: true })
    if (error || !data) return []
    return finish(data)
  } catch {
    return []
  }
}

/** Resolve the full active service (name + duration + questions) for a chosen id, or null. FAIL-SAFE. */
async function resolveService(
  spaceId: string,
  serviceTypeId: string | null | undefined,
): Promise<ServiceType | null> {
  if (!serviceTypeId) return null
  const services = await readServiceTypes(spaceId, { activeOnly: true })
  return services.find((s) => s.id === serviceTypeId) ?? null
}

// ── BOOK-019: service hosts ─────────────────────────────────────────────────────────────────────

type HostRow = { service_type_id: string; profile_id: string; sort_order: number }
type HostQuery = {
  select: (cols: string) => HostQuery
  eq: (col: string, val: string) => HostQuery
  order: (col: string, opts: { ascending: boolean }) => HostQuery
  delete: () => HostQuery
  insert: (rows: Record<string, unknown>[]) => Promise<{ error: unknown }>
  then: (resolve: (r: { data: HostRow[] | null; error: unknown }) => unknown) => Promise<unknown>
}
function hostsTable(): HostQuery {
  const db = createAdminClient() as unknown as { from: (t: string) => HostQuery }
  return db.from('space_service_type_hosts')
}

/** Every service's hosts and mode for a Space (service-role; FAIL-SAFE to an empty map, so a database
 *  without the BOOK-019 migration reads as "no hosts" and booking runs exactly as before). A service
 *  appears only when it has a mode AND at least one host. */
async function readAllServiceHosts(spaceId: string): Promise<Map<string, ServiceHosts>> {
  const out = new Map<string, ServiceHosts>()
  try {
    const [modes, hosts] = await Promise.all([
      serviceTypesTable().select('id, host_mode').eq('space_id', spaceId) as unknown as Promise<{
        data: { id: string; host_mode: unknown }[] | null
        error: unknown
      }>,
      hostsTable().select('service_type_id, profile_id, sort_order').eq('space_id', spaceId).order('sort_order', { ascending: true }) as unknown as Promise<{
        data: HostRow[] | null
        error: unknown
      }>,
    ])
    if (modes.error || hosts.error || !modes.data || !hosts.data) return out
    for (const m of modes.data) {
      const mode = cleanHostMode(m.host_mode)
      if (!mode) continue
      const hostIds = hosts.data.filter((h) => h.service_type_id === m.id).map((h) => h.profile_id)
      if (hostIds.length > 0) out.set(m.id, { mode, hostIds })
    }
  } catch {
    /* no hosts table yet: no hosts */
  }
  return out
}

/**
 * Of these people, who can still host: the Space's owner and active editors and above, the same rule the
 * database applies when a booking lands. Null when it cannot be read; the database still refuses.
 */
async function readWorkingHosts(spaceId: string, profileIds: string[]): Promise<Set<string> | null> {
  try {
    const space = await getSpaceById(spaceId)
    const { data, error } = await createAdminClient().from('space_members').select('profile_id, role')
      .eq('space_id', spaceId).eq('status', 'active').in('profile_id', profileIds)
    if (error || !data) return null
    const working = new Set(data.filter((m) => ['editor', 'moderator', 'admin'].includes(m.role)).map((m) => m.profile_id))
    if (space?.ownerProfileId) working.add(space.ownerProfileId)
    return working
  } catch {
    return null
  }
}

/**
 * One service's hosts, or null when it has none. Someone who left the team or was suspended takes no new
 * bookings: by turns, the others carry on; together, everyone is needed. An empty list (noneWorking) = no one
 * can take it, so it has no open times until the owner edits its hosts.
 */
async function readServiceHosts(spaceId: string, serviceTypeId: string | null | undefined): Promise<ServiceHosts | null> {
  if (!serviceTypeId) return null
  const hosts = (await readAllServiceHosts(spaceId)).get(serviceTypeId) ?? null
  const working = hosts && await readWorkingHosts(spaceId, hosts.hostIds)
  if (!hosts || !working) return hosts
  const hostIds = hosts.hostIds.filter((id) => working.has(id))
  const short = hosts.mode === 'together' && hostIds.length < hosts.hostIds.length
  return { mode: hosts.mode, hostIds: short ? [] : hostIds }
}

/** True when a service has hosts on its list and none of them can take it right now. */
function noneWorking(hosts: ServiceHosts | null): boolean {
  return hosts !== null && hosts.hostIds.length === 0
}

/**
 * EACH HOST'S OWN CALENDAR (LIVE-2849). A host of a by-turns service is also busy whenever their own Space's
 * calendar is (its days off and the Google calendar mirrored into it), so a team can share one booking page
 * while each person's diary keeps their own times off it. Only Spaces the host owns count, never this one
 * (its blocks already keep everyone busy). FAIL-SAFE to [].
 */
async function readHostOwnBlocks(spaceId: string, hosts: ServiceHosts | null, fromISO: string): Promise<HostedRange[]> {
  if (!bookedByTurns(hosts)) return []
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => { select: (c: string) => { in: (k: string, v: string[]) => Promise<{ data: { id: string; owner_profile_id: string }[] | null }> } }
    }
    const { data } = await db.from('spaces').select('id, owner_profile_id').in('owner_profile_id', hosts.hostIds)
    const own = (data ?? []).filter((s) => s.id !== spaceId)
    const blocks = await Promise.all(
      own.map(async (s) => (await readCalendarBlocks(s.id, fromISO)).map((b) => ({ ...b, hostId: s.owner_profile_id }))),
    )
    return blocks.flat()
  } catch {
    return []
  }
}

/** LIVE-2849: add the pickable hosts to each by-turns service with two or more of them. FAIL-SAFE: unchanged. */
async function withReps(spaceId: string, services: ServiceType[]): Promise<ServiceType[]> {
  try {
    const all = await readAllServiceHosts(spaceId)
    const ids = [...new Set([...all.values()].filter((h) => bookedByTurns(h) && h.hostIds.length > 1).flatMap((h) => h.hostIds))]
    if (ids.length === 0) return services
    const db = createAdminClient() as unknown as {
      from: (t: string) => { select: (c: string) => { in: (k: string, v: string[]) => Promise<{ data: { id: string; display_name: string | null }[] | null }> } }
    }
    const { data } = await db.from('profiles').select('id, display_name').in('id', ids)
    const working = await readWorkingHosts(spaceId, ids)
    const names = new Map((data ?? []).map((p) => [p.id, (p.display_name ?? '').trim()]))
    return services.map((s) => {
      const h = all.get(s.id)
      if (!h || !bookedByTurns(h) || h.hostIds.length < 2) return s
      const reps = h.hostIds.filter((id) => !working || working.has(id)).map((id) => ({ id, name: names.get(id) || 'Team member' }))
      return reps.length > 1 ? { ...s, reps } : s
    })
  } catch {
    return services
  }
}

/** Live bookings and calendar blocks as host-aware ranges (a calendar block has no host: it keeps everyone busy). */
function hostedRanges(
  booked: BookingRow[],
  calendarBlocks: ReadonlyArray<{ startMs: number; endMs: number }>,
  roomKey?: string | null,
): HostedRange[] {
  return [
    ...booked.map((b) => ({
      startMs: new Date(b.starts_at).getTime(),
      endMs: new Date(b.ends_at).getTime(),
      hostId: b.host_profile_id ?? null,
    })),
    // A room reservation blocks every practitioner of a service requiring this room.
    // Keep the original host range as well for fair turn counts.
    ...booked.filter(b => roomKey && b.room_key === roomKey).map(b => ({
      startMs: Date.parse(b.starts_at), endMs: Date.parse(b.ends_at), hostId: null,
    })),
    ...calendarBlocks.map((c) => ({ ...c, hostId: null })),
  ]
}

// ── P2: availability schedules (buffers / notice / window / overrides / timezone) ────────────────

/** A Space's scheduling rules (P2). The DEFAULTS reproduce booking v1 exactly (no buffers, no notice,
 *  a 14-day window), so a Space with no schedule row behaves as before. */
export interface ScheduleSettings {
  id: string | null
  timezone: string | null
  bufferBeforeMinutes: number
  bufferAfterMinutes: number
  minNoticeMinutes: number
  bookingWindowDays: number
  /** BOOK-016: a slot starts every this many minutes. Null = one slot straight after another. */
  startIncrementMinutes: number | null
  /** BOOK-016: the most bookings one day takes. Null = no cap. */
  maxBookingsPerDay: number | null
}

/** The neutral defaults used when a Space has no schedule row (or the P2 table is absent). */
const DEFAULT_SCHEDULE: ScheduleSettings = {
  id: null,
  timezone: null,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 0,
  minNoticeMinutes: 0,
  bookingWindowDays: HORIZON_DAYS,
  startIncrementMinutes: null,
  maxBookingsPerDay: null,
}

/** The most bookings a day the daily cap accepts (BOOK-016). */
const MAX_DAILY_CAP = 50

function cleanStartIncrement(v: unknown): number | null {
  return typeof v === 'number' && START_INCREMENTS.includes(v) ? v : null
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

function mapScheduleRow(r: ScheduleRow): ScheduleSettings {
  return {
    id: r.id,
    // BOOK-001: a zone the runtime cannot resolve is no zone, so the (repaired) windows decide.
    timezone: typeof r.timezone === 'string' && isValidTimeZone(r.timezone.trim()) ? r.timezone.trim() : null,
    bufferBeforeMinutes: clampInt(r.buffer_before_minutes, 0, 480, 0),
    bufferAfterMinutes: clampInt(r.buffer_after_minutes, 0, 480, 0),
    minNoticeMinutes: clampInt(r.min_notice_minutes, 0, 43200, 0),
    bookingWindowDays: clampInt(r.booking_window_days, 1, 365, HORIZON_DAYS),
    startIncrementMinutes: cleanStartIncrement(r.start_increment_minutes),
    maxBookingsPerDay: optionalInt(r.max_bookings_per_day, 1, MAX_DAILY_CAP),
  }
}

/** The Space's single active schedule (service-role; FAIL-SAFE to the neutral DEFAULT_SCHEDULE, so a
 *  missing table pre-migration or an unconfigured Space simply uses booking v1 behavior). */
export async function readSchedule(spaceId: string): Promise<ScheduleSettings> {
  const base = 'id, space_id, timezone, buffer_before_minutes, buffer_after_minutes, min_notice_minutes, booking_window_days, active'
  // BOOK-016: the slot rule columns are read first; a database without them reads exactly as before.
  for (const cols of [`${base}, start_increment_minutes, max_bookings_per_day`, base]) {
    try {
      const { data, error } = await schedulesTable()
        .select(cols)
        .eq('space_id', spaceId)
        .eq('active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      if (error) continue
      return data ? mapScheduleRow(data) : DEFAULT_SCHEDULE
    } catch {
      /* try the older read */
    }
  }
  return DEFAULT_SCHEDULE
}

/** A schedule's date overrides as generator input (service-role; FAIL-SAFE to []). */
async function readOverrides(scheduleId: string | null): Promise<SlotOverride[]> {
  if (!scheduleId) return []
  try {
    const { data, error } = await overridesTable()
      .select('id, schedule_id, on_date, is_blackout, start_minute, end_minute')
      .eq('schedule_id', scheduleId)
    if (error || !data) return []
    return data.map((r) => ({
      // on_date is a DATE, serialized 'YYYY-MM-DD' (Postgres) — take the leading 10 chars defensively.
      date: typeof r.on_date === 'string' ? r.on_date.slice(0, 10) : '',
      isBlackout: r.is_blackout === true,
      startMinute: r.start_minute ?? null,
      endMinute: r.end_minute ?? null,
    })).filter((o) => o.date)
  } catch {
    return []
  }
}

/** The columns a blocking entry needs: its span and zone, whether it blocks, whether it is cancelled,
 *  and (PROG-CAL13) its cadence and the days it deliberately skips. `id` dedupes the two reads. */
type BlockRow = Pick<
  EntryRow,
  'id' | 'starts_at' | 'ends_at' | 'time_zone' | 'blocks_time' | 'status' | 'recurrence_rule' | 'exception_dates'
>
const BLOCK_COLS = 'id, starts_at, ends_at, time_zone, blocks_time, status, recurrence_rule, exception_dates'
type BlockQuery = {
  select: (c: string) => BlockQuery
  eq: (c: string, v: unknown) => BlockQuery
  is: (c: string, v: null) => BlockQuery
  gt: (c: string, v: string) => BlockQuery
  lt: (c: string, v: string) => BlockQuery
  not: (c: string, op: string, v: unknown) => BlockQuery
  limit: (n: number) => PromiseLike<{ data: BlockRow[] | null; error: unknown }>
}
/** How far ahead a repeating blocking entry is expanded, in days: the ceiling of `bookingWindowDays`
 *  (mapScheduleRow clamps it to 365), so every landing inside any Space's booking window is a block
 *  whatever horizon the slot builder is handed. The generator never offers a slot past its own
 *  horizon, so a landing beyond it costs nothing. */
const BLOCK_HORIZON_DAYS = 365

/** The Space's UNAVAILABLE time from its private calendar (ADR-1385): every entry that blocks time and
 *  is not cancelled, ending after `fromISO`, as true instant ranges. They join the booked ranges, so a
 *  slot overlapping one is not offered and cannot be booked; existing bookings are never touched.
 *  Service-role (a member choosing a slot cannot read the private layer); FAIL-SAFE to []. The table's
 *  stored ends_at is a wall clock that can sit up to a day off the true instant, hence the day of slack.
 *
 *  A REPEATING ENTRY IS ONE SERIES HERE TOO (PROG-CAL13). A series is one row anchored on its first
 *  date, so a biweekly entry that started in January ends (on its columns) long before today and the
 *  overlap read alone would never see it. A second read fetches every rule-carrying blocking row that
 *  starts before the horizon, and lib/calendar/pencil-series.ts expands each through the same
 *  generator the staff calendar draws from, honouring `exception_dates`: every landing from `fromISO`
 *  to BLOCK_HORIZON_DAYS out is a block, and a deliberately skipped date is NOT. A rule-less row is
 *  handed through untouched, exactly as before. */
export async function readCalendarBlocks(spaceId: string, fromISO: string, strict = false): Promise<Array<{ startMs: number; endMs: number }>> {
  try {
    const fromMs = new Date(fromISO).getTime()
    const slack = new Date(fromMs - 86400000).toISOString()
    // The expansion window, in day keys: from the day of slack (an occurrence running into today still
    // blocks) to the day after the horizon (exclusive), so the last day is fully covered.
    const window = {
      fromDay: slack.slice(0, 10),
      toDay: new Date(fromMs + (BLOCK_HORIZON_DAYS + 1) * 86400000).toISOString().slice(0, 10),
    }
    const db = createAdminClient() as unknown as { from: (t: string) => BlockQuery }
    // 🔴 `removed_at is null` IS NOT OPTIONAL HERE (LIVE-536). This read runs on the SERVICE ROLE, so
    // no policy filters it: a deleted entry is a row this client can still see. Deleting an entry is
    // now a tombstone rather than a `.delete()`, and without this filter a date the operator removed
    // would go on taking slots off every booking page for ever — a Space silently unbookable on time
    // it no longer holds.
    const blocking = () =>
      db
        .from('space_calendar_entries')
        .select(BLOCK_COLS)
        .eq('space_id', spaceId)
        .eq('blocks_time', true)
        .is('removed_at', null)
    const [overlap, repeating] = await Promise.all([
      blocking().gt('ends_at', slack).limit(500),
      blocking().not('recurrence_rule', 'is', null).lt('starts_at', `${window.toDay}T00:00:00Z`).limit(500),
    ])
    if (strict && (overlap.error || !overlap.data || overlap.data.length >= 500 || repeating.error || !repeating.data || repeating.data.length >= 500)) throw new Error('Incomplete calendar')
    if (overlap.error || !overlap.data) return []
    // The series read failing must not read as "no series", but the overlap rows are still right and
    // a booking surface has to answer, so it degrades to the one-off blocks rather than to none.
    const rows: BlockRow[] = [...overlap.data]
    const seen = new Set(rows.map((r) => r.id))
    for (const r of repeating.error || !repeating.data ? [] : repeating.data) {
      if (seen.has(r.id)) continue
      seen.add(r.id)
      rows.push(r)
    }
    return rows
      .flatMap((r) =>
        seriesRule(r)
          ? // EVERY LANDING BLOCKS, and a skipped day does not: the generator has already dropped it.
            expandPencilSeries(r, window).map((o) => blockingRange({ ...r, starts_at: o.starts_at, ends_at: o.ends_at }, eventInstant))
          : [blockingRange(r, eventInstant)],
      )
      .filter((r): r is { startMs: number; endMs: number } => r !== null)
  } catch (error) {
    if (strict) throw error
    return []
  }
}

/** Resolve the full generator context for a Space in one place: the schedule rules + its overrides.
 *  FAIL-SAFE to defaults + []. */
async function readScheduleContext(
  spaceId: string,
): Promise<{ schedule: ScheduleSettings; overrides: SlotOverride[] }> {
  const schedule = await readSchedule(spaceId)
  const overrides = await readOverrides(schedule.id)
  return { schedule, overrides }
}

/** Build the pure SlotGenOptions for a Space from its schedule + service duration (P1) + booked ranges
 *  (P2 buffer conflict). Also returns the effective windows (their timezone overridden by the schedule
 *  tz when the schedule sets one, since P2 moves the tz onto the schedule) and the booking-window days. */
function buildSlotContext(
  windows: AvailabilityWindow[],
  schedule: ScheduleSettings,
  overrides: SlotOverride[],
  service: Pick<ServiceType, 'durationMinutes' | 'minNoticeMinutes' | 'bookingWindowDays'> | null,
  bookedRanges: ReadonlyArray<{ startMs: number; endMs: number }>,
  bookingStartsMs: readonly number[],
  hostRanges?: ReadonlyArray<ReadonlyArray<{ startMs: number; endMs: number }>>,
): { windows: AvailabilityWindow[]; horizonDays: number; opts: SlotGenOptions; timezone: string } {
  const tz = schedule.timezone ?? windows[0]?.timezone ?? 'UTC'
  // When the schedule sets a timezone, it is authoritative (P2 moves tz off the window), so slice every
  // window in it. Otherwise keep each window's own tz (booking v1).
  const effWindows = schedule.timezone ? windows.map((w) => ({ ...w, timezone: tz })) : windows
  const opts: SlotGenOptions = {
    ...(service ? { durationMinutes: service.durationMinutes } : {}),
    // BOOK-016: a service's own notice and window win over the Space's.
    minNoticeMinutes: service?.minNoticeMinutes ?? schedule.minNoticeMinutes,
    bufferBeforeMinutes: schedule.bufferBeforeMinutes,
    bufferAfterMinutes: schedule.bufferAfterMinutes,
    bookedRanges,
    overrides,
    overrideTimezone: tz,
    startIncrementMinutes: schedule.startIncrementMinutes,
    maxBookingsPerDay: schedule.maxBookingsPerDay,
    bookingStartsMs,
    ...(hostRanges ? { hostRanges } : {}),
  }
  return { windows: effWindows, horizonDays: service?.bookingWindowDays ?? schedule.bookingWindowDays, opts, timezone: tz }
}

/** The confirmed bookings of a Space at/after `fromISO` (service-role; FAIL-SAFE to []). Tries the P3
 *  read (with answers, for the owner calendar); falls back to base columns when that column is absent. */
async function readConfirmedBookings(spaceId: string, fromISO: string): Promise<BookingRow[]> {
  for (const cols of [`${BOOKING_COLS_GUEST}, host_profile_id, meeting_join_url`, `${BOOKING_COLS_GUEST}, host_profile_id`, BOOKING_COLS_GUEST, BOOKING_COLS_P3]) {
    try {
      const ext = await bookingsTable()
        .select(cols)
        .eq('space_id', spaceId)
        .eq('status', 'confirmed')
        .gte('starts_at', fromISO)
        .order('starts_at', { ascending: true })
      if (!ext.error && ext.data) return ext.data
    } catch {
      /* a newer column missing (guest pre-LIVE-835, answers pre-P3): try the next read */
    }
  }
  try {
    const { data, error } = await bookingsTable()
      .select(BOOKING_COLS)
      .eq('space_id', spaceId)
      .eq('status', 'confirmed')
      .gte('starts_at', fromISO)
      .order('starts_at', { ascending: true })
    if (error || !data) return []
    return data
  } catch {
    return []
  }
}

/** The longest after-buffer a schedule can carry (mapScheduleRow clamps buffer_after_minutes to it). */
const MAX_BUFFER_MINUTES = 480

/** The bookings that BLOCK a slot as of `nowISO`: confirmed AND pending holds (Phase 4). The open-slot
 *  read must exclude both, matching the widened unique index `status in (confirmed, pending)` — otherwise a
 *  held-but-unpaid slot still renders as available and every booker bounces off it. Pending rows only exist
 *  once the bookable-services migration is applied, so pre-migration this reads exactly like confirmed.
 *
 *  BOOK-005: a booking already in progress still blocks. The read keys on ends_at, not starts_at, and
 *  reaches back by the longest possible after-buffer, so a session that started a minute ago (or ended
 *  inside its buffer) still reserves its tail and buffer. bufferConflict does the exact math; a row whose
 *  reserved span is fully past blocks nothing, because no candidate slot starts in the past.
 *  Service-role; FAIL-SAFE to []. */
async function readBlockingBookings(spaceId: string, nowISO: string): Promise<BookingRow[]> {
  const nowMs = new Date(nowISO).getTime()
  const fromISO = new Date((Number.isFinite(nowMs) ? nowMs : Date.now()) - MAX_BUFFER_MINUTES * 60000).toISOString()
  // SCAN-834: a website guest's hold blocks its slot only until it expires. Read the hold columns first
  // so an expired, not-yet-released hold drops out here; pre-migration the base read blocks as before.
  for (const cols of [`${BOOKING_COLS_HOST}, room_key`, BOOKING_COLS_HOST, BOOKING_COLS_HOLD, BOOKING_COLS]) {
    try {
      const { data, error } = await bookingsTable()
        .select(cols)
        .eq('space_id', spaceId)
        .in('status', ['confirmed', 'pending'])
        .gt('ends_at', fromISO)
        .order('starts_at', { ascending: true })
      if (error || !data) continue
      return data.filter((row) => !guestHoldExpired(row))
    } catch {
      /* the hold columns are missing (pre-migration): try the base read */
    }
  }
  return []
}

/** Is this row a website guest hold whose confirmation window has lapsed? Pure. A confirmed row, a
 *  member row, and a paid deposit hold (no token) are never "expired" here. */
export function guestHoldExpired(
  row: { status: string; guest_confirm_token?: string | null; guest_confirm_expires_at?: string | null },
  now: Date = new Date(),
): boolean {
  if (row.status !== 'pending' || !row.guest_confirm_token || !row.guest_confirm_expires_at) return false
  const t = new Date(row.guest_confirm_expires_at).getTime()
  return Number.isFinite(t) && t <= now.getTime()
}

/** Release every lapsed website guest hold on a Space (status pending -> cancelled), so the
 *  one-active-per-slot index does not keep a dead hold's slot. Runs before a booking is placed. FAIL-SOFT:
 *  pre-migration there is nothing to release. */
async function releaseExpiredGuestHolds(spaceId: string, now: Date = new Date()): Promise<void> {
  try {
    await bookingsTable()
      .update({ status: 'cancelled' })
      .eq('space_id', spaceId)
      .eq('status', 'pending')
      .lte('guest_confirm_expires_at', now.toISOString())
  } catch {
    /* fail-soft: readBlockingBookings filters an expired hold out of the open-slot read regardless */
  }
}

/** The website guest holds of a Space at/after `fromISO` that still wait for the guest's click (SCAN-834),
 *  for the owner's list. Service-role; FAIL-SAFE to [] (and to [] pre-migration). */
async function readAwaitingGuestHolds(spaceId: string, fromISO: string): Promise<BookingRow[]> {
  try {
    const { data, error } = await bookingsTable()
      .select(BOOKING_COLS_HOLD)
      .eq('space_id', spaceId)
      .eq('status', 'pending')
      .gte('starts_at', fromISO)
      .order('starts_at', { ascending: true })
    if (error || !data) return []
    return data.filter((row) => !!row.guest_confirm_token && !guestHoldExpired(row))
  } catch {
    return []
  }
}

/** Batch-read display names for a set of profile ids (service-role; FAIL-SAFE to an empty map). */
async function readMemberNames(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (ids.length === 0) return out
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          in: (
            col: string,
            vals: string[],
          ) => Promise<{ data: { id: string; display_name: string | null }[] | null }>
        }
      }
    }
    const { data } = await db.from('profiles').select('id, display_name').in('id', ids)
    for (const p of data ?? []) out.set(p.id, p.display_name?.trim() || 'A member')
  } catch {
    // fall through to the empty map (callers default to 'A member')
  }
  return out
}

/** BOOK-012: the CRM timeline key of a no-show mark, so a booking is marked at most once. */
const noShowKey = (bookingId: string) => `booking_no_show:${bookingId}`

/** Which of these bookings the owner marked as a no-show (their timeline entries, keyed per booking).
 *  Service-role; FAIL-SAFE to an empty set. */
async function readNoShowMarks(spaceId: string, bookingIds: string[]): Promise<Set<string>> {
  const out = new Set<string>()
  if (bookingIds.length === 0) return out
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (
            col: string,
            val: string,
          ) => {
            in: (col: string, vals: string[]) => Promise<{ data: { idempotency_key: string | null }[] | null }>
          }
        }
      }
    }
    const keys = bookingIds.map(noShowKey)
    const { data } = await db.from('contact_interactions').select('idempotency_key').eq('space_id', spaceId).in('idempotency_key', keys)
    const byKey = new Map(bookingIds.map((id) => [noShowKey(id), id]))
    for (const r of data ?? []) {
      const id = r.idempotency_key ? byKey.get(r.idempotency_key) : undefined
      if (id) out.add(id)
    }
  } catch {
    /* fail-safe: nothing shows as marked */
  }
  return out
}

/** Expire a Space website's cached pages after a booking-setup save, so its Book page (LIVE-835) shows
 *  the new services and times. Best-effort: a cache miss never fails the owner's save. */
async function refreshSiteSoft(slug: string): Promise<void> {
  try {
    const { refreshSite } = await import('@/lib/sites/site-cache')
    refreshSite(slug)
  } catch {
    /* outside a request (tests) or a cache hiccup: the site's ISR window still caps the staleness */
  }
}

// ── PUBLIC SERVER ACTIONS (inline 'use server'; all gated / validated server-side) ─────────────

/**
 * Replace a Space's weekly availability with `windows`. Gated on canEditProfile (owner / admin /
 * editor). Validates + normalizes every window (a malformed one is dropped); an EMPTY list clears
 * availability (a valid "I am not taking bookings" state). Replaces (delete then insert) through the
 * admin client. Returns ActionResult. Fail-closed on permission.
 */
export async function setSpaceAvailability(
  spaceId: string,
  windows: AvailabilityWindow[],
): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to set your availability.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile)
    return fail('You do not have permission to set availability for this space.')
  // PER-SPACE FUNCTION GATE (per-space-roles Phase 2, defense in depth). The page already gates the
  // render on the same resolver; re-check it here so a per-Space role/disable override is enforced on the
  // WRITE too (the resolver folds the tool's on/off + lowest-role for this space).
  if (!spaceFunctionAccess(space, 'availability', caps.role))
    return fail('Availability is not turned on for this space, or your role cannot use it.')

  // BOOK-001: refuse a zone the runtime cannot resolve rather than store one that hides every slot.
  const rawWindows = Array.isArray(windows) ? windows : []
  if (rawWindows.some((w) => typeof w?.timezone === 'string' && w.timezone.trim() && !isValidTimeZone(w.timezone.trim())))
    return fail('Pick your time zone from the list so members see the right times.')

  // Normalize + drop anything invalid. An empty result is a valid "no availability" state.
  const clean = (Array.isArray(windows) ? windows : []).slice(0, MAX_WINDOWS).flatMap((w) => {
    const n = normalizeWindow(w)
    return n ? [n] : []
  })

  try {
    // Clear the existing windows, then insert the new set. The booking surface re-derives slots from
    // these, so a clean replace keeps the rule set the single source of truth.
    const del = await availabilityTable().delete().eq('space_id', spaceId)
    if ((del as unknown as { error?: unknown }).error) {
      return fail('Could not save your availability. Try again.')
    }
    if (clean.length > 0) {
      const base = clean.map((w) => ({
        space_id: spaceId,
        weekday: w.weekday,
        start_minute: w.startMinute,
        end_minute: w.endMinute,
        slot_minutes: w.slotMinutes,
        timezone: w.timezone,
      }))
      // Only stamp the P1 service_type_id column when a window actually binds to a service, so the
      // insert works UNAPPLIED (the column is absent pre-migration). If a bound insert errors on the
      // missing column, retry without the binding (fail-soft: the window is kept, just service-agnostic).
      const anyBound = clean.some((w) => w.serviceTypeId)
      const rows = anyBound
        ? base.map((r, i) => ({ ...r, service_type_id: clean[i]!.serviceTypeId ?? null }))
        : base
      const { error } = await availabilityTable().insert(rows)
      if (error) {
        if (anyBound) {
          const retry = await availabilityTable().insert(base)
          if (retry.error) return fail('Could not save your availability. Try again.')
        } else {
          return fail('Could not save your availability. Try again.')
        }
      }
    }
  } catch {
    return fail('Could not save your availability. Try again.')
  }
  // BOOK-001: the schedule's zone outranks the windows' (buildSlotContext), so a zone changed here must
  // reach the schedule too, or the change silently does nothing. Fail-soft: no schedule row, no write.
  const savedZone = clean[0]?.timezone
  if (savedZone && isValidTimeZone(savedZone)) {
    try {
      await schedulesTable().update({ timezone: savedZone }).eq('space_id', spaceId)
    } catch {
      /* fail-soft: readSchedule drops an unusable zone, and the windows carry this one */
    }
  }
  // The website's Book page reads services and windows (LIVE-835): refresh the cached site.
  await refreshSiteSoft(space.slug)
  return ok()
}

/** A Space's published windows as the editor reads them back (service-role; FAIL-SAFE to []). Gated
 *  on canManage (owner/admin/editor) OR a platform janitor previewing as staff, so the owner and a
 *  staff preview both see the real rule set; WRITES stay on canEditProfile. */
export async function listSpaceAvailability(spaceId: string): Promise<AvailabilityWindow[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return []
  const caps = await getSpaceCapabilities(space, caller?.id ?? null, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []
  return readWindows(spaceId)
}

/**
 * The OPEN slots a member may book, over the next ~14 days (any authenticated caller). Reads the
 * Space's windows plus its confirmed bookings, then runs the pure generator. Returns ONLY open slot
 * instants (never who booked anything). FAIL-SAFE to [] on any error or for an anonymous caller.
 */
export async function listOpenSlots(
  spaceId: string,
  serviceTypeId?: string | null,
  hostId?: string | null,
): Promise<OpenSlot[]> {
  const profileId = await getMyProfileId()
  if (!profileId) return []
  return readOpenSlots(spaceId, serviceTypeId, hostId)
}

/** The OPEN slots of a Space, with NO caller check (LIVE-835). Only the guest door calls it, after it
 *  resolved the Space from a public slug with an anonymous viewer (listGuestOpenSlotsAction), so a
 *  Private Space never reaches here. Returns instants only, never who booked. FAIL-SAFE to []. */
export async function listPublicOpenSlots(
  spaceId: string,
  serviceTypeId?: string | null,
  hostId?: string | null,
): Promise<OpenSlot[]> {
  return readOpenSlots(spaceId, serviceTypeId, hostId)
}

/** The Space's booking timezone with NO caller check, for the public Market detail page (LIVE-884):
 *  the page already resolved the Space as publicly visible before asking, and a timezone label is
 *  not a secret. Same resolution as getSpaceBookingTimezone; FAIL-SAFE to 'UTC'. */
export async function getPublicSpaceBookingTimezone(spaceId: string): Promise<string> {
  try {
    const [schedule, windows] = await Promise.all([readSchedule(spaceId), readWindows(spaceId)])
    return schedule.timezone ?? windows[0]?.timezone ?? 'UTC'
  } catch {
    return 'UTC'
  }
}

/** The open-slot read behind listOpenSlots and listPublicOpenSlots. FAIL-SAFE to []. */
async function readOpenSlots(spaceId: string, serviceTypeId?: string | null, hostId?: string | null): Promise<OpenSlot[]> {
  try {
    const now = new Date()
    // The windows + bookings reads are independent, so start them TOGETHER (Promise.all) instead of
    // waterfalling one after the other. Both readers are fail-safe to [], so Promise.all never rejects.
    // The early-return short-circuit is preserved: with no published windows there are no slots, so we
    // return [] without running the (already-overlapped, cheap) generator.
    const [windows, booked, service, context, calendarBlocks] = await Promise.all([
      readWindows(spaceId),
      // Exclude confirmed AND pending holds, so a held-but-unpaid slot is not offered (matches the index).
      readBlockingBookings(spaceId, now.toISOString()),
      // P1: resolve the chosen service (null = legacy flat booking on window slot_minutes).
      resolveService(spaceId, serviceTypeId),
      // P2: schedule rules (buffers / notice / window / tz) + date overrides.
      readScheduleContext(spaceId),
      readCalendarBlocks(spaceId, now.toISOString()),
    ])
    if (windows.length === 0) return []
    // A service was chosen but did not resolve (inactive / bad id): offer nothing rather than the
    // wrong grid. A null serviceTypeId (no service) keeps every window at its own slot length.
    if (serviceTypeId && !service) return []
    const scoped = windowsForService(windows, serviceTypeId ?? null)
    if (scoped.length === 0) return []
    const bookedMs = new Set(booked.map((b) => new Date(b.starts_at).getTime()))
    const bookedRanges = [
      ...booked.map((b) => ({
        startMs: new Date(b.starts_at).getTime(),
        endMs: new Date(b.ends_at).getTime(),
      })),
      ...calendarBlocks,
    ]
    // BOOK-019: booked by turns, a time stays open until every host is busy, so the per-host lists
    // replace both the exact-start set and the one shared list.
    // LIVE-2849: a booker who picked one host sees only that host's times, and each host's own calendar counts.
    const hosts = onlyHost(await readServiceHosts(spaceId, service?.id), hostId)
    if (noneWorking(hosts)) return []
    // A picked host who is not (or no longer) on the service leaves the list as it was: refuse, never swap.
    if (hostId && (!bookedByTurns(hosts) || !hosts.hostIds.includes(hostId))) return []
    const hostBlocks = await readHostOwnBlocks(spaceId, hosts, now.toISOString())
    const perHost = bookedByTurns(hosts)
      ? hosts.hostIds.map((h) => rangesForHost([...hostedRanges(booked, calendarBlocks, service?.roomKey), ...hostBlocks], h))
      : undefined
    const ctx = buildSlotContext(scoped, context.schedule, context.overrides, service, bookedRanges, [...bookedMs], perHost)
    return generateOpenSlots(ctx.windows, perHost ? new Set<number>() : bookedMs, now, ctx.horizonDays, ctx.opts)
  } catch {
    return []
  }
}

/** The Space's configured booking timezone (the IANA tz its availability windows are stated in). v1
 *  is ONE timezone per Space, so the first window's tz is authoritative. Any authenticated caller;
 *  FAIL-SAFE to 'UTC' when there is no availability or on any error. Used by the member surface to
 *  label every slot in the Space's timezone. */
export async function getSpaceBookingTimezone(spaceId: string): Promise<string> {
  const profileId = await getMyProfileId()
  if (!profileId) return 'UTC'
  return readBookingTimezone(spaceId)
}

/** The same timezone with NO caller check, for the background calendar sync (SCAN-1473), which has no
 *  session and proved the Space's owner or admin itself (lib/cron/calendar-sync.ts). */
export async function getSpaceBookingTimezoneForSync(spaceId: string): Promise<string> {
  return readBookingTimezone(spaceId)
}

async function readBookingTimezone(spaceId: string): Promise<string> {
  try {
    // P2: the schedule owns the timezone when configured; else fall back to the first window's tz.
    const [schedule, windows] = await Promise.all([readSchedule(spaceId), readWindows(spaceId)])
    return schedule.timezone ?? windows[0]?.timezone ?? 'UTC'
  } catch {
    return 'UTC'
  }
}

// ── P1: service types (the bookable "event types") ─────────────────────────────────────────────

/** A Space's ACTIVE bookable services, for the member picker (any authenticated caller). Sorted by
 *  sort_order. FAIL-SAFE to [] (so a Space with the P1 migration UNAPPLIED simply has no services and
 *  the member surface falls back to the legacy flat picker). */
export async function listBookableServices(spaceId: string): Promise<ServiceType[]> {
  const profileId = await getMyProfileId()
  if (!profileId) return []
  return withReps(spaceId, (await readServiceTypes(spaceId, { activeOnly: true })).map(publicService))
}

/** BOOK-010: a service as a booker sees it before booking. A meeting link stays out of the page and goes
 *  out in the confirmation, so it reaches only people who booked. Pure. */
function publicService(s: ServiceType): ServiceType {
  const visible = { ...s }
  delete visible.roomKey
  if (visible.location?.kind === 'video') visible.location = { kind: 'video', value: '' }
  return visible
}

/** What a Space website's Book page needs (LIVE-835), read with NO caller check: the Space's active
 *  services, its booking timezone and how many weekly windows it publishes. Only server code that
 *  already resolved a public, published Space calls it (lib/sites/site-booking.ts). FAIL-SAFE: a read
 *  miss reads as "no services, no windows", which the site turns into a 404. */
export async function readPublicBookingSetup(
  spaceId: string,
): Promise<{ services: ServiceType[]; timezone: string; windowCount: number }> {
  try {
    const [services, schedule, windows] = await Promise.all([
      readServiceTypes(spaceId, { activeOnly: true }),
      readSchedule(spaceId),
      readWindows(spaceId),
    ])
    return {
      services: await withReps(spaceId, services.map(publicService)),
      timezone: schedule.timezone ?? windows[0]?.timezone ?? 'UTC',
      windowCount: windows.length,
    }
  } catch {
    return { services: [], timezone: 'UTC', windowCount: 0 }
  }
}

/** A Space's service types as the OWNER editor reads them back (active + inactive). Gated on
 *  canEditProfile (owner / admin / editor) OR a platform janitor preview. FAIL-SAFE to []. */
export async function listSpaceServiceTypes(spaceId: string): Promise<ServiceType[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return []
  const caps = await getSpaceCapabilities(space, caller?.id ?? null, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []
  return readServiceTypes(spaceId, { activeOnly: false })
}

/** One service type as the owner submits it. A blank id means "insert new"; a set id updates in place
 *  (preserving the id, so any window bound to it keeps its binding). */
export interface ServiceTypeInput {
  id?: string | null
  name: string
  description?: string | null
  durationMinutes: number
  priceCents?: number | null
  /** LIVE-3887: how the price works ('paid', 'shown' or 'from'). Omitted = unchanged. */
  priceMode?: ServicePriceMode
  active?: boolean
  sortOrder?: number
  /** P3 booking questions asked at booking (ordered). */
  questions?: BookingQuestion[]
  /** BOOK-010: where it happens. Null or omitted clears it. */
  location?: { kind: string; value: string } | null
  /** BOOK-016: this service's own minimum notice (minutes). Null = the Space's rule; omitted = unchanged. */
  minNoticeMinutes?: number | null
  /** BOOK-016: how many days out it can be booked. Null = the Space's rule; omitted = unchanged. */
  bookingWindowDays?: number | null
  /** BOOK-024: 'zoom' makes a Zoom meeting per booking. Null clears it; omitted = unchanged. */
  meetingProvider?: 'zoom' | null
  /** LIVE-3912: the Book page group. Null or blank clears it; omitted = unchanged. */
  category?: string | null
  /** Private Space-scoped name for a single shared room. */
  roomKey?: string | null
}

/** Coerce raw booking questions to a clean, stable list (each gets an id; blank labels dropped). */
function cleanQuestions(raw: BookingQuestion[] | undefined): BookingQuestion[] {
  if (!Array.isArray(raw)) return []
  const out: BookingQuestion[] = []
  for (const q of raw) {
    const label = typeof q?.label === 'string' ? q.label.trim().slice(0, 200) : ''
    if (!label) continue
    const id = typeof q?.id === 'string' && q.id.trim() ? q.id.trim() : `q${out.length + 1}`
    out.push({ id, label, type: questionType(q?.type), required: q?.required === true })
    if (out.length >= 20) break
  }
  return out
}

/** Coerce a raw service-type input to a clean, safe row, or null if it cannot be made valid (a blank
 *  name is dropped). Clamps duration to [5, 480] and a bad price to null. Fail-closed. */
function cleanServiceInput(raw: ServiceTypeInput, index: number): {
  id: string | null
  name: string
  description: string | null
  duration_minutes: number
  price_cents: number | null
  /** undefined = the caller did not say, so the saved kind is kept. */
  price_mode: ServicePriceMode | undefined
  active: boolean
  sort_order: number
  questions: BookingQuestion[]
  location: ServiceLocation | null
  /** undefined = the caller did not say, so a saved value is kept. */
  min_notice_minutes: number | null | undefined
  booking_window_days: number | null | undefined
  /** undefined = the caller did not say, so a saved value is kept. */
  meeting_provider: 'zoom' | null | undefined
  /** undefined = the caller did not say, so a saved value is kept. */
  category: string | null | undefined
  room_key: string | null | undefined
} | null {
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : ''
  if (!name) return null
  let duration = Number(raw.durationMinutes)
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) duration = 30
  const description =
    typeof raw.description === 'string' && raw.description.trim()
      ? raw.description.trim().slice(0, 1000)
      : null
  const price =
    typeof raw.priceCents === 'number' && Number.isFinite(raw.priceCents) && raw.priceCents >= 0
      ? Math.round(raw.priceCents)
      : null
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : null
  return {
    id,
    name,
    description,
    duration_minutes: duration,
    price_cents: price,
    room_key: raw.roomKey === undefined ? undefined : (raw.roomKey?.trim().toLowerCase().replace(/ +/g, ' ') || null),
    price_mode: raw.priceMode === undefined ? undefined : cleanServicePriceMode(raw.priceMode),
    active: raw.active !== false,
    sort_order: Number.isInteger(raw.sortOrder) ? (raw.sortOrder as number) : index,
    questions: cleanQuestions(raw.questions),
    location: raw.location ? cleanServiceLocation(raw.location.kind, raw.location.value) : null,
    min_notice_minutes: raw.minNoticeMinutes === undefined ? undefined : optionalInt(raw.minNoticeMinutes, 0, 43200),
    booking_window_days: raw.bookingWindowDays === undefined ? undefined : optionalInt(raw.bookingWindowDays, 1, 365),
    meeting_provider: raw.meetingProvider === undefined ? undefined : raw.meetingProvider === 'zoom' ? 'zoom' : null,
    category: raw.category === undefined ? undefined : cleanServiceCategory(raw.category),
  }
}

/**
 * Replace a Space's service types with `services` (owner / admin / editor, gated on canEditProfile).
 * Preserves ids of existing rows (updates them in place) so any availability window bound to a service
 * keeps its binding; inserts new rows; deletes rows the owner removed. An EMPTY list clears all
 * services (a valid "no services" state that falls back to the legacy flat picker). Returns
 * ActionResult; fail-closed on permission, fail-soft when the P1 table is absent.
 */
export async function setSpaceServiceTypes(
  spaceId: string,
  services: ServiceTypeInput[],
): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to set your services.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile)
    return fail('You do not have permission to set services for this space.')
  if (!spaceFunctionAccess(space, 'availability', caps.role))
    return fail('Availability is not turned on for this space, or your role cannot use it.')

  if (Array.isArray(services) && services.some(s => s?.roomKey != null && (
    typeof s.roomKey !== 'string' || s.roomKey.length > 60 ||
    (s.roomKey.trim() && !/^[a-zA-Z0-9][a-zA-Z0-9 ._-]*$/.test(s.roomKey.trim()))
  ))) return fail('Use a room name up to 60 characters. Start with a letter or number and use spaces, periods, underscores or hyphens.')

  const MAX_SERVICES = 40
  const clean = (Array.isArray(services) ? services : [])
    .slice(0, MAX_SERVICES)
    .flatMap((s, i) => {
      const c = cleanServiceInput(s, i)
      return c ? [c] : []
    })

  // LIVE-3887: how each price works. A caller that did not say keeps the saved kind (a new service is 'paid').
  const savedModes = clean.some((c) => c.price_mode === undefined) ? readServicePriceModes(await readSpacePreferences(spaceId)) : {}
  const modeOf = (c: (typeof clean)[number]): ServicePriceMode => c.price_mode ?? (c.id ? servicePriceModeOf(savedModes, c.id) : 'paid')

  // LIVE-2594: a paid price takes payment at booking, so it must clear the paid floor ($3), or be free. A price
  // that is only shown ('shown', 'from') is never charged, so the floor does not apply to it.
  const underFloor = clean.find((c) => modeOf(c) === 'paid' && c.price_cents !== null && c.price_cents > 0 && !chargeablePrice(c.price_cents))
  if (underFloor) return fail(`${underFloor.name}: ${sellingPriceError(underFloor.price_cents, 'item')} Leave it blank to keep it free.`)

  // Bookable services (space_services, LIVE-750). Only a set that grows asks.
  const servicesMeter = await checkSpaceServicesMeter(spaceId, clean.length)
  if (!servicesMeter.ok) return fail(servicesMeter.error)

  try {
    // Existing rows for this Space (to know which to update vs delete). FAIL-SOFT to [] if the table
    // is absent pre-migration (the write below then no-ops with a friendly message rather than crash).
    const existing = await readServiceTypes(spaceId, { activeOnly: false })
    const existingIds = new Set(existing.map((s) => s.id))
    if (clean.some(row => row.id && !existingIds.has(row.id))) {
      return fail('A service changed. Refresh the list and try again.')
    }
    const missingColumn = (error: unknown) => {
      const code = (error as { code?: string })?.code
      return code === '42703' || code === 'PGRST204'
    }
    const keptIds = new Set<string>()

    for (const row of clean) {
      const base = {
        name: row.name,
        description: row.description,
        duration_minutes: row.duration_minutes,
        price_cents: row.price_cents,
        active: row.active,
        sort_order: row.sort_order,
      }
      // Include the P3 questions column when possible; if it is absent pre-migration the write errors,
      // so retry without questions (fail-soft: the service saves, just without its questions).
      const withQuestions = { ...base, questions: row.questions }
      // BOOK-010: the location columns, newest first; each older shape is the fallback before its migration.
      const withLocation = {
        ...withQuestions,
        location_kind: row.location?.kind ?? null,
        location_value: row.location?.value ?? null,
      }
      // BOOK-016: the service's own notice and window. A value the caller did not send keeps what is saved.
      const before = row.id ? existing.find((s) => s.id === row.id) : undefined
      const withRules = {
        ...withLocation,
        min_notice_minutes: row.min_notice_minutes === undefined ? (before?.minNoticeMinutes ?? null) : row.min_notice_minutes,
        booking_window_days: row.booking_window_days === undefined ? (before?.bookingWindowDays ?? null) : row.booking_window_days,
      }
      // BOOK-024: the meeting provider. A value the caller did not send keeps what is saved.
      const withMeeting = {
        ...withRules,
        meeting_provider: row.meeting_provider === undefined ? (before?.meetingProvider ?? null) : row.meeting_provider,
      }
      // Never silently discard an assigned room to work around an older schema.
      // An editor with no change to this field may continue using older service columns.
      const roomChanged = row.room_key !== undefined && row.room_key !== (before?.roomKey ?? null)
      const shapes = roomChanged
        ? [{ ...withMeeting, room_key: row.room_key }]
        : [withMeeting, withRules, withLocation, withQuestions, base]
      let saved = false
      if (row.id && existingIds.has(row.id)) {
        keptIds.add(row.id)
        for (const shape of shapes) {
          const res = await serviceTypesTable().update(shape).eq('space_id', spaceId).eq('id', row.id).select('id')
          if (!res.error) {
            saved = res.data?.length === 1
            break
          }
          if (!missingColumn(res.error)) break
        }
      } else {
        for (const shape of shapes) {
          const res = await serviceTypesTable().insert([{ space_id: spaceId, ...shape }])
          if (!res.error) {
            saved = true
            break
          }
          if (!missingColumn(res.error)) break
        }
      }
      if (!saved) return fail('Could not save your services. Try again.')
    }

    // Delete the rows the owner removed (present before, absent now).
    const toDelete = [...existingIds].filter((id) => !keptIds.has(id))
    if (toDelete.length > 0) {
      const { error } = (await serviceTypesTable()
        .delete()
        .eq('space_id', spaceId)
        .in('id', toDelete)) as unknown as { error?: unknown }
      if (error) return fail('Could not save your services. Try again.')
    }
  } catch {
    return fail('Could not save your services. Try again.')
  }
  // LIVE-3887: save how each price works, by the id each row ended up with (a new row has no id until it is
  // inserted, so rows are matched on their place and name). Written before the product sync below reads it.
  if (clean.some((c) => c.price_mode !== undefined)) {
    const key = (order: number, name: string) => `${order}\n${name}`
    const wanted = new Map(clean.map((c) => [key(c.sort_order, c.name), c.price_cents ? modeOf(c) : 'paid'] as const))
    const modes: Record<string, ServicePriceMode> = {}
    for (const s of await readServiceTypes(spaceId, { activeOnly: false })) {
      modes[s.id] = wanted.get(key(s.sortOrder, s.name)) ?? 'paid'
    }
    if (!(await patchSpacePreferences(spaceId, servicePriceModesPatch(modes)))) {
      return fail('Your services saved, but how each price works did not. Save again.')
    }
  }
  // LIVE-3912: save each service's Book page group, by the id each row ended up with (matched on place and name,
  // as above). A caller that did not send a group keeps the saved one.
  if (clean.some((c) => c.category !== undefined)) {
    const key = (order: number, name: string) => `${order}\n${name}`
    const wanted = new Map(clean.map((c) => [key(c.sort_order, c.name), c.category] as const))
    const groups: Record<string, string> = {}
    for (const s of await readServiceTypes(spaceId, { activeOnly: false })) {
      const sent = wanted.get(key(s.sortOrder, s.name))
      const group = sent === undefined ? (s.category ?? null) : sent
      if (group) groups[s.id] = group
    }
    if (!(await patchSpacePreferences(spaceId, serviceCategoriesPatch(groups)))) {
      return fail('Your services saved, but their groups did not. Save again.')
    }
  }
  // LIVE-2594: a priced service takes payment at booking. Keep each service's product link in step with its price
  // (lib/spaces/service-product-sync.ts). Fail-soft: the services are already saved.
  try {
    await syncServiceProducts(spaceId, await readServiceTypes(spaceId, { activeOnly: false }))
  } catch {
    /* the next save retries */
  }
  // The website's Book page reads services and windows (LIVE-835): refresh the cached site.
  await refreshSiteSoft(space.slug)
  return ok()
}

// ── BOOK-019: who takes each service ────────────────────────────────────────────────────────────

/** What the hosts editor reads: the team, and each service's hosts and mode. */
interface ServiceHostsForEditor {
  team: { id: string; name: string }[]
  byService: Record<string, ServiceHosts>
}

/** The Space's team, as hosts are picked from it. Loaded on demand: the inbox module is heavy and only
 *  the hosts editor needs it, never the slot reads. */
async function readSpaceTeam(spaceId: string, ownerProfileId: string | null): Promise<{ id: string; name: string }[]> {
  const { listSpaceAssignableAgents } = await import('@/lib/comms/workspace')
  return listSpaceAssignableAgents(spaceId, ownerProfileId)
}

/** The team and every service's hosts, as the OWNER editor reads them (canEditProfile OR janitor preview).
 *  FAIL-SAFE to an empty team, which hides the editor. The team is the owner plus the active editors,
 *  moderators and admins: the same people a conversation can be assigned to. */
export async function getServiceHostsForEditor(spaceId: string): Promise<ServiceHostsForEditor> {
  const empty: ServiceHostsForEditor = { team: [], byService: {} }
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return empty
  const caps = await getSpaceCapabilities(space, caller?.id ?? null, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return empty
  const [team, hosts] = await Promise.all([
    readSpaceTeam(space.id, space.ownerProfileId ?? null),
    readAllServiceHosts(space.id),
  ])
  return { team, byService: Object.fromEntries(hosts) }
}

/**
 * Set who takes one service, and how (owner / admin / editor, gated on canEditProfile and the
 * availability function, like every booking setting). Only people on the Space's team can be hosts.
 * An empty list clears the hosts and the mode: the service is booked one at a time again. Bookings
 * already given to a host keep that host. Returns ActionResult; fail-closed on permission.
 */
export async function setServiceHosts(
  spaceId: string,
  serviceTypeId: string,
  input: { hostIds: string[]; mode: HostMode },
): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to set who takes a service.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile) return fail('You do not have permission to set services for this space.')
  if (!spaceFunctionAccess(space, 'availability', caps.role))
    return fail('Availability is not turned on for this space, or your role cannot use it.')

  // The service must be this Space's own: the write below is service-role.
  const services = await readServiceTypes(spaceId, { activeOnly: false })
  if (!services.some((s) => s.id === serviceTypeId)) return fail('That service no longer exists.')

  const team = await readSpaceTeam(space.id, space.ownerProfileId ?? null)
  const hostIds = cleanHostIds(input?.hostIds, new Set(team.map((t) => t.id)))
  if (!Array.isArray(input?.hostIds) || hostIds.length !== new Set(input.hostIds).size)
    return fail('The team changed. Refresh the list and pick the hosts again.')
  const mode = hostIds.length > 0 ? (cleanHostMode(input?.mode) ?? 'turns') : null
  const failed = (r: unknown) => Boolean((r as { error?: unknown }).error)

  try {
    const cleared = await hostsTable().delete().eq('space_id', spaceId).eq('service_type_id', serviceTypeId)
    if (failed(cleared)) return fail('Could not save who takes this service. Try again.')
    if (hostIds.length > 0) {
      const added = await hostsTable().insert(
        hostIds.map((id, i) => ({ space_id: spaceId, service_type_id: serviceTypeId, profile_id: id, sort_order: i })),
      )
      if (failed(added)) return fail('Could not save who takes this service. Try again.')
    }
    const moded = await serviceTypesTable().update({ host_mode: mode }).eq('id', serviceTypeId).eq('space_id', spaceId)
    if (failed(moded)) return fail('Could not save who takes this service. Try again.')
  } catch {
    return fail('Could not save who takes this service. Try again.')
  }
  await refreshSiteSoft(space.slug)
  return ok()
}

// ── P2: schedule settings (buffers / notice / window / overrides) ───────────────────────────────

/** The owner-editable schedule settings + date overrides, read back for the editor. */
interface ScheduleForEditor {
  settings: ScheduleSettings
  overrides: SlotOverride[]
}

/** A Space's schedule + overrides as the OWNER editor reads them (canEditProfile OR janitor preview).
 *  FAIL-SAFE to the neutral defaults + [] (so a pre-migration Space shows editable defaults). */
export async function getSpaceSchedule(spaceId: string): Promise<ScheduleForEditor> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return { settings: DEFAULT_SCHEDULE, overrides: [] }
  const caps = await getSpaceCapabilities(space, caller?.id ?? null, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole))
    return { settings: DEFAULT_SCHEDULE, overrides: [] }
  const { schedule, overrides } = await readScheduleContext(spaceId)
  return { settings: schedule, overrides }
}

/** The schedule settings + overrides as the owner submits them. */
export interface ScheduleInput {
  timezone?: string | null
  bufferBeforeMinutes?: number
  bufferAfterMinutes?: number
  minNoticeMinutes?: number
  bookingWindowDays?: number
  overrides?: SlotOverride[]
  /** BOOK-016: start-time step in minutes. Null = one slot after another; omitted = unchanged. */
  startIncrementMinutes?: number | null
  /** BOOK-016: most bookings a day. Null = no cap; omitted = unchanged. */
  maxBookingsPerDay?: number | null
}

/** Coerce raw overrides to clean rows (drop malformed; a non-blackout needs start < end). Fail-closed. */
function cleanOverrides(raw: SlotOverride[] | undefined): {
  on_date: string
  is_blackout: boolean
  start_minute: number | null
  end_minute: number | null
}[] {
  const out: { on_date: string; is_blackout: boolean; start_minute: number | null; end_minute: number | null }[] = []
  const seen = new Set<string>()
  for (const o of raw ?? []) {
    if (typeof o?.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) continue
    if (seen.has(o.date)) continue // one override per date (matches the unique index)
    const isBlackout = o.isBlackout === true
    if (isBlackout) {
      out.push({ on_date: o.date, is_blackout: true, start_minute: null, end_minute: null })
      seen.add(o.date)
      continue
    }
    const start = Number(o.startMinute)
    const end = Number(o.endMinute)
    if (!Number.isInteger(start) || start < 0 || start > 1439) continue
    if (!Number.isInteger(end) || end < 1 || end > 1440 || end <= start) continue
    out.push({ on_date: o.date, is_blackout: false, start_minute: start, end_minute: end })
    seen.add(o.date)
  }
  return out.slice(0, 200)
}

/**
 * Save a Space's schedule settings + date overrides (owner / admin / editor, gated on canEditProfile).
 * Upserts the Space's single active schedule row and REPLACES its overrides. Returns ActionResult;
 * fail-closed on permission, fail-soft when the P2 tables are absent (a friendly message, no crash).
 */
export async function setSpaceSchedule(spaceId: string, input: ScheduleInput): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to set your scheduling rules.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile)
    return fail('You do not have permission to set scheduling rules for this space.')
  if (!spaceFunctionAccess(space, 'availability', caps.role))
    return fail('Availability is not turned on for this space, or your role cannot use it.')

  const timezone =
    typeof input.timezone === 'string' && input.timezone.trim() ? input.timezone.trim() : null
  const patch: Record<string, unknown> = {
    buffer_before_minutes: clampInt(input.bufferBeforeMinutes, 0, 480, 0),
    buffer_after_minutes: clampInt(input.bufferAfterMinutes, 0, 480, 0),
    min_notice_minutes: clampInt(input.minNoticeMinutes, 0, 43200, 0),
    booking_window_days: clampInt(input.bookingWindowDays, 1, 365, HORIZON_DAYS),
    active: true,
  }
  if (timezone && !isValidTimeZone(timezone))
    return fail('Pick your time zone from the list so members see the right times.')
  if (timezone) patch.timezone = timezone
  // BOOK-016: the slot rules ride their own patch, so a caller that does not send them changes nothing
  // and a database without the columns still saves the rest.
  const rules: Record<string, unknown> = {}
  if (input.startIncrementMinutes !== undefined) rules.start_increment_minutes = cleanStartIncrement(input.startIncrementMinutes)
  if (input.maxBookingsPerDay !== undefined) rules.max_bookings_per_day = optionalInt(input.maxBookingsPerDay, 1, MAX_DAILY_CAP)
  const hasRules = Object.keys(rules).length > 0
  const failed = (r: unknown) => Boolean((r as { error?: unknown }).error)

  try {
    const existing = await readSchedule(spaceId)
    let scheduleId = existing.id
    if (scheduleId) {
      let res: unknown = await schedulesTable().update({ ...patch, ...rules }).eq('id', scheduleId)
      if (failed(res) && hasRules) res = await schedulesTable().update(patch).eq('id', scheduleId)
      if (failed(res)) return fail('Could not save your scheduling rules. Try again.')
    } else {
      let ins: unknown = await schedulesTable().insert([{ space_id: spaceId, ...patch, ...rules }])
      if (failed(ins) && hasRules) ins = await schedulesTable().insert([{ space_id: spaceId, ...patch }])
      if (failed(ins)) return fail('Could not save your scheduling rules. Try again.')
      scheduleId = (await readSchedule(spaceId)).id
    }
    if (!scheduleId) return fail('Could not save your scheduling rules. Try again.')

    // Replace the overrides: clear then insert the clean set.
    const del = (await overridesTable().delete().eq('schedule_id', scheduleId)) as unknown as {
      error?: unknown
    }
    if (del.error) return fail('Could not save your scheduling rules. Try again.')
    const rows = cleanOverrides(input.overrides).map((o) => ({ schedule_id: scheduleId, ...o }))
    if (rows.length > 0) {
      const { error } = await overridesTable().insert(rows)
      if (error) return fail('Could not save your scheduling rules. Try again.')
    }
  } catch {
    return fail('Could not save your scheduling rules. Try again.')
  }
  return ok()
}

/**
 * Save a Space's follow-up settings (BOOK-020): whether a thank-you goes out after a session, and the
 * owner's own line. Same gate as the scheduling rules. Stored on the Space's preferences, this key only.
 */
export async function setBookingFollowUp(spaceId: string, input: { enabled: boolean; note: string }): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to change your follow-up.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile) return fail('You do not have permission to change the follow-up for this space.')
  if (!spaceFunctionAccess(space, 'availability', caps.role))
    return fail('Availability is not turned on for this space, or your role cannot use it.')

  const { followUpPreferencesPatch } = await import('@/lib/spaces/booking-follow-up')
  const saved = await patchSpacePreferences(spaceId, followUpPreferencesPatch(input))
  return saved ? ok() : fail('Could not save your follow-up. Try again.')
}

/**
 * Save a Space's booking policy (LIVE-3887): the few lines a booker reads before they confirm, repeated in
 * their emails. Same gate as the scheduling rules. Stored on the Space's preferences, this key only.
 */
export async function setBookingPolicy(spaceId: string, policy: string): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to change your booking policy.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile) return fail('You do not have permission to change the booking policy for this space.')
  if (!spaceFunctionAccess(space, 'availability', caps.role))
    return fail('Availability is not turned on for this space, or your role cannot use it.')

  const saved = await patchSpacePreferences(spaceId, bookingPolicyPatch(policy))
  if (!saved) return fail('Could not save your booking policy. Try again.')
  // The website's Book page shows the policy (LIVE-835): refresh the cached site.
  await refreshSiteSoft(space.slug)
  return ok()
}

/**
 * Book an open slot. Any authenticated member (resolved via getMyProfileId). The server is the
 * authority: it re-validates that `startsAtISO` is a real, still-future slot WITHIN the Space's
 * published availability, then inserts a confirmed booking. The partial unique index is the final
 * guard against a double-book race: a second booker for the same instant fails the constraint and
 * gets a friendly "just taken" message. Returns ActionResult.
 */
export async function createBooking(
  spaceId: string,
  startsAtISO: string,
  note?: string,
  serviceTypeId?: string | null,
  answers?: Record<string, string> | null,
  bookerTimeZone?: string | null,
  hostId?: string | null,
  visitEventId?: string | null,
): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to book a time.')

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  // SEC-029: a service that takes a deposit is booked ONLY through startServiceDeposit (hold, then pay)
  // once deposits are live. Without this, posting the free confirm-only action with a paid service's id
  // took the slot as confirmed with nothing paid. Mirrors the guest door's refusal below.
  if (serviceTypeId) {
    const service = await resolveService(space.id, serviceTypeId)
    if (service?.productId && (await bookingDepositsLive(space.id))) {
      return fail('This one takes a deposit. Use the Book button to pay and confirm your time.')
    }
  }

  const placed = await validateAndPlaceBooking({
    space,
    booker: { profileId },
    startsAtISO,
    note: note ?? null,
    serviceTypeId: serviceTypeId ?? null,
    answers: answers ?? null,
    rescheduledFrom: null,
    visitEventId,
    bookerTimeZone: bookerTimeZone ?? null,
    hostId: hostId ?? null,
  })
  if (!placed.ok) return fail(placed.error)

  // Best-effort side effects: never block or roll back the booking on a mail hiccup.
  // Only the member's own initial confirmation has a relevant first-touch cookie.
  // Reschedules and payment callbacks must never capture an operator's attribution.
  await afterBookingPlaced(space, placed, await readBookingReferral(space.id))
  return ok()
}

// ── LIVE-835: a guest books from the Space's own website ─────────────────────────────────────────
// Owner ask 2026-10-07: "If someone clicks book, that happens through the site." A visitor with no
// Frequency account books with a name and an email. The booking goes through the SAME
// validateAndPlaceBooking core as a member's (same slot re-validation, buffers, meter, unique index); only
// the booker differs. The guest door (createGuestBookingAction) resolves the Space from a public slug and
// carries the honeypot and the per-IP rate limit; this impl trusts neither the client nor that door for
// anything but the Space id.

/** Who holds a booking: a member profile, or a guest who booked on the Space's website (LIVE-835). */
type Booker = { profileId: string } | { guestName: string; guestEmail: string }

/** The booker columns a space_bookings row is written with. Pure. Exactly one side is set, which is the
 *  space_bookings_booker_check constraint. */
export function bookerColumns(booker: Booker): {
  member_profile_id: string | null
  guest_name: string | null
  guest_email: string | null
} {
  return 'profileId' in booker
    ? { member_profile_id: booker.profileId, guest_name: null, guest_email: null }
    : { member_profile_id: null, guest_name: booker.guestName, guest_email: booker.guestEmail }
}

/** The booker of a stored row, or null when it names neither (a row the constraint would refuse). Pure. */
export function bookerFromRow(row: {
  member_profile_id: string | null
  guest_name?: string | null
  guest_email?: string | null
}): Booker | null {
  if (row.member_profile_id) return { profileId: row.member_profile_id }
  if (row.guest_name && row.guest_email) return { guestName: row.guest_name, guestEmail: row.guest_email }
  return null
}

/** A loose email shape check, the expression every public capture door uses. */
const GUEST_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const GUEST_NAME_MAX = 120
const GUEST_EMAIL_MAX = 254

/** Validate a guest's name and email (LIVE-835). Pure. The name is trimmed with its inner whitespace
 *  collapsed and must be 1 to 120 characters; the email is trimmed, lowercased, at most 254 characters,
 *  and must look like an address. */
export function cleanGuestBooker(
  rawName: unknown,
  rawEmail: unknown,
): { ok: true; guestName: string; guestEmail: string } | { ok: false; error: string } {
  const name = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim() : ''
  if (!name) return { ok: false, error: 'Add your name so they know who is coming.' }
  if (name.length > GUEST_NAME_MAX) return { ok: false, error: 'That name is too long. Keep it under 120 characters.' }
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : ''
  if (!email || email.length > GUEST_EMAIL_MAX || !GUEST_EMAIL_RE.test(email))
    return { ok: false, error: 'Enter an email address so we can send your confirmation.' }
  return { ok: true, guestName: name, guestEmail: email }
}

interface GuestBookingInput {
  spaceId: string
  startsAtISO: string
  name: string
  email: string
  note?: string | null
  serviceTypeId?: string | null
  answers?: Record<string, string> | null
  /** The guest ticked "Keep me posted". The ONLY thing that makes their CRM contact mailable. */
  optIn?: boolean
  /** BOOK-009: the time zone the guest's browser reported, so their emails state their own time. */
  timeZone?: string | null
  /** LIVE-2849: the host the guest picked on a by-turns service. Null = any free host. */
  hostId?: string | null
}

/**
 * Book an open slot as a GUEST from the Space's website (LIVE-835). Server-only: the caller is the
 * guest door, which resolved `spaceId` from a public slug. Validates the name and email, refuses a
 * service that would take a deposit (there is no account to check out against), then places a HOLD
 * through the shared core (SCAN-834, owner ruling 2026-10-12): a 'pending' row with a confirm token
 * that lapses after GUEST_HOLD_MINUTES. The only side effect here is the "Confirm your booking" email
 * to the address the guest typed. The booking confirmation, the reminder, and the CRM lead (with the
 * guest's opt-in) all wait for confirmGuestBooking, which only the link in that email can reach.
 * Returns ActionResult.
 */
export async function createGuestBooking(input: GuestBookingInput): Promise<ActionResult<GuestBookingPlaced>> {
  const guest = cleanGuestBooker(input.name, input.email)
  if (!guest.ok) return fail(guest.error)

  const space = await getSpaceById(input.spaceId)
  if (!space) return fail('Space not found.')

  const serviceTypeId = input.serviceTypeId ?? null
  if (serviceTypeId) {
    // A paid service rides deposit checkout once payments are live, and that needs a buyer account.
    const service = await resolveService(space.id, serviceTypeId)
    if (service?.productId && (await bookingDepositsLive(space.id))) {
      return fail('This one takes a deposit, so it cannot be booked here yet. Send a message and they will set it up with you.')
    }
  }

  const hold = {
    token: mintGuestConfirmToken(),
    expiresAt: new Date(Date.now() + GUEST_HOLD_MINUTES * 60000).toISOString(),
    optIn: input.optIn === true,
  }

  const placed = await validateAndPlaceBooking({
    space,
    booker: { guestName: guest.guestName, guestEmail: guest.guestEmail },
    startsAtISO: input.startsAtISO,
    note: input.note ?? null,
    serviceTypeId,
    answers: input.answers ?? null,
    rescheduledFrom: null,
    guestHold: hold,
    bookerTimeZone: input.timeZone ?? null,
    hostId: input.hostId ?? null,
  })
  if (!placed.ok) return fail(placed.error)

  // LIVE-3274 (owner pick 2026-12-08, "Confirm at booking"): Frequency's own walkthrough confirms on the spot.
  // Of 5 walkthrough holds in 30 days, 1 was confirmed; the rest lapsed waiting on the email click. The hold
  // was placed through the same core, so it is flipped here by the same compare-and-set the email link uses,
  // which sends the booking confirmation (with the calendar invite) and the reminder and records the guest.
  // No hold email, no "requested" ping and no nudge: the booking already stands. Every other Space and
  // service keeps the email check (SCAN-834).
  if (confirmsAtBooking(serviceTypeId)) {
    const confirmed = await confirmGuestBooking(hold.token, space.id)
    if (confirmed.ok) {
      try {
        const { onCreatorCallHeld } = await import('@/lib/crm/creator-deal')
        const { resolveAcquisition } = await import('@/lib/attribution/server')
        const acquisition = await resolveAcquisition().catch(() => null)
        await onCreatorCallHeld({
          serviceTypeId,
          email: guest.guestEmail,
          name: guest.guestName,
          acquisition: acquisition ? { channel: acquisition.channel, utm: acquisition.first_touch?.utm ?? null } : null,
        })
      } catch {
        /* fail-soft */
      }
      return ok({ confirmed: true })
    }
    // A confirm that did not take falls through to the ordinary hold, so the guest still gets the link.
  }

  // The one email a hold sends: the link that proves the address. Best-effort, like every booking mail;
  // a hold whose email never lands simply lapses and frees its slot.
  try {
    const { notifyGuestBookingHold } = await import('@/lib/spaces/booking-notify')
    const { siteConfirmBookingUrl } = await import('@/lib/sites/site-booking')
    await notifyGuestBookingHold({
      spaceId: space.id,
      spaceName: space.brandName?.trim() || space.name,
      guest: { name: guest.guestName, email: guest.guestEmail },
      startsAt: placed.startsAt,
      endsAt: placed.endsAt,
      serviceName: placed.serviceName,
      confirmUrl: await siteConfirmBookingUrl(space, hold.token),
      holdMinutes: GUEST_HOLD_MINUTES,
      bookerTimeZone: cleanBookerTimeZone(input.timeZone),
    })
  } catch {
    /* fail-soft */
  }
  // BOOK-026: the owner and host hear about the hold now (email + bell), with the address the guest typed,
  // so a guest whose confirm email never lands is not lost. Best-effort; never blocks the hold.
  try {
    const { notifyHostsBookingRequested } = await import('@/lib/spaces/booking-notify')
    await notifyHostsBookingRequested({
      spaceId: space.id,
      spaceSlug: space.slug,
      spaceName: space.brandName?.trim() || space.name,
      ownerProfileId: space.ownerProfileId,
      hostProfileId: placed.hostProfileId ?? null,
      guest: { name: guest.guestName, email: guest.guestEmail },
      startsAt: placed.startsAt,
      endsAt: placed.endsAt,
      serviceName: placed.serviceName,
      holdMinutes: GUEST_HOLD_MINUTES,
      bookingId: placed.bookingId,
    })
  } catch {
    /* fail-soft */
  }
  // LIVE-2844: a walkthrough hold opens the person's Deal now, with where they came from, so a guest who
  // never clicks the confirm link is not lost. Best-effort; never blocks the hold.
  try {
    const { onCreatorCallHeld } = await import('@/lib/crm/creator-deal')
    const { resolveAcquisition } = await import('@/lib/attribution/server')
    const acquisition = await resolveAcquisition().catch(() => null)
    await onCreatorCallHeld({
      serviceTypeId,
      email: guest.guestEmail,
      name: guest.guestName,
      acquisition: acquisition ? { channel: acquisition.channel, utm: acquisition.first_touch?.utm ?? null } : null,
    })
  } catch {
    /* fail-soft */
  }
  // LIVE-2938: a walkthrough hold that is still unconfirmed about 2 hours later gets one nudge from Daniel.
  // Queued only with WALKTHROUGH_FOLLOWUPS_ENABLED on; the job re-reads the hold and skips a confirmed one.
  try {
    const { scheduleWalkthroughNudge } = await import('@/lib/crm/walkthrough-followups')
    await scheduleWalkthroughNudge({ bookingId: placed.bookingId, serviceTypeId })
  } catch {
    /* fail-soft */
  }
  return ok({ confirmed: false })
}

/** What a guest booking became: `confirmed` when it stands now (Frequency's walkthrough, LIVE-3274),
 *  otherwise a hold waiting on the email click (SCAN-834). The picker words its calm screen from it. */
export type GuestBookingPlaced = { confirmed: boolean }

/** Frequency's own walkthrough confirms at booking (LIVE-3274); every other service holds for the email. */
function confirmsAtBooking(serviceTypeId: string | null): boolean {
  return serviceTypeId === CREATOR_CALL_SERVICE_ID || walkthroughServiceId(serviceTypeId) === CREATOR_CALL_SERVICE_ID
}

/** A url-safe, hard-to-guess one-time confirm secret (the claim-token convention, lib/spaces/claim.ts). */
function mintGuestConfirmToken(): string {
  return randomBytes(24).toString('base64url')
}

/** What confirmGuestBooking tells the confirmation page. `already` is a second click on a link that
 *  already did its job; `expired` and `invalid` are the two ways a link can fail. */
export type GuestConfirmOutcome =
  | {
      ok: true
      state: 'confirmed' | 'already'
      spaceId: string
      spaceSlug: string
      spaceName: string
      startsAt: string
      endsAt: string
      serviceName: string | null
    }
  | { ok: false; reason: 'expired' | 'invalid' }

/** The website Confirm button's state: nothing yet, or the outcome with its time written out (SCAN-858). */
export type GuestConfirmFormState = { outcome: GuestConfirmOutcome; when: string | null } | null

/**
 * The click on a website guest's confirmation link (SCAN-834). Server-only; the caller passes the token
 * from the link. A live, unexpired hold flips to confirmed with a COMPARE-AND-SET scoped to
 * (token, status pending), so two clicks confirm once; the first then sends the booking confirmation
 * (guest + owner, with .ics), schedules the reminder, and records the guest in the Space CRM with the
 * opt-in they ticked, none of which happened before this click. An expired hold is released on the spot.
 */
export async function confirmGuestBooking(rawToken: unknown, expectedSpaceId?: string): Promise<GuestConfirmOutcome> {
  const token = typeof rawToken === 'string' ? rawToken.trim() : ''
  if (!token || token.length > 64 || !/^[A-Za-z0-9_-]+$/.test(token)) return { ok: false, reason: 'invalid' }

  let row: BookingRow | null = null
  try {
    const res = await bookingsTable().select(BOOKING_COLS_HOLD).eq('guest_confirm_token', token).maybeSingle()
    row = res.error ? null : res.data
  } catch {
    row = null
  }
  const booker = row ? bookerFromRow(row) : null
  if (!row || !booker || 'profileId' in booker) return { ok: false, reason: 'invalid' }

  const space = await getSpaceById(row.space_id)
  if (!space) return { ok: false, reason: 'invalid' }
  // A link opened on another Space's website names a booking that is not this site's (SCAN-858): refuse it
  // before anything is written, rather than confirming under the wrong Space's branding.
  if (expectedSpaceId && space.id !== expectedSpaceId) return { ok: false, reason: 'invalid' }
  const serviceName = row.service_type_id ? ((await resolveService(space.id, row.service_type_id))?.name ?? null) : null
  const summary = {
    spaceId: space.id,
    spaceSlug: space.slug,
    spaceName: space.brandName?.trim() || space.name,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    serviceName,
  }

  if (row.status === 'confirmed') return { ok: true, state: 'already', ...summary }
  if (row.status !== 'pending') return { ok: false, reason: 'expired' }
  if (guestHoldExpired(row)) {
    await releaseExpiredGuestHolds(space.id)
    return { ok: false, reason: 'expired' }
  }

  // Compare-and-set: only a still-pending row flips, so a double click confirms (and mails) once.
  let flipped = false
  try {
    const res = await bookingsTable()
      .update({ status: 'confirmed', guest_confirmed_at: new Date().toISOString(), guest_confirm_expires_at: null })
      .eq('guest_confirm_token', token)
      .eq('status', 'pending')
      .select(BOOKING_COLS)
      .maybeSingle()
    flipped = !res.error && !!res.data
  } catch {
    flipped = false
  }
  if (!flipped) return { ok: true, state: 'already', ...summary }

  // The booking stands from here. Its mail and reminder are best-effort, like every booking's.
  try {
    // BOOK-026: the host the hold was given to hears about it too (their email and bell), not only the
    // owner. A database without the host column reads as no host, exactly as before.
    let hostProfileId: string | null = null
    try {
      const h = await bookingsTable().select(BOOKING_COLS_HOST).eq('id', row.id).maybeSingle()
      hostProfileId = !h.error && typeof h.data?.host_profile_id === 'string' ? h.data.host_profile_id : null
    } catch {
      hostProfileId = null
    }
    await afterBookingPlaced(space, {
      ok: true,
      bookingId: row.id,
      booker,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      serviceName,
      hostProfileId,
    })
  } catch {
    /* fail-soft */
  }

  // The guest lands in the owner's CRM as a lead only now, with the address proven by the click. Their
  // "Keep me posted" tick was parked on the hold for this moment. Best-effort: a CRM miss (the contact
  // allowance, a write error) never undoes a booking that already stands.
  try {
    const { captureLead } = await import('@/lib/crm/lead-capture')
    const captured = await captureLead({
      spaceId: space.id,
      door: 'website_booking',
      email: booker.guestEmail,
      displayName: booker.guestName,
      where: summary.spaceName,
      label: serviceName ? `Booked: ${serviceName}` : 'Booked a time',
      optedIn: row.guest_opt_in === true,
      channel: 'system',
      metadata: { bookingId: row.id, startsAt: row.starts_at, serviceName },
    })
    // EMAIL-131: a confirmed booking is a moment the Space can follow up on (its booking.created rules).
    const { signalSpaceBooking } = await import('@/lib/spaces/space-signals')
    await signalSpaceBooking({
      spaceId: space.id,
      contactId: captured?.contactId ?? null,
      serviceName,
      startsAt: row.starts_at,
    })
  } catch {
    /* fail-soft: the booking and both emails already went out */
  }
  return { ok: true, state: 'confirmed', ...summary }
}

/** The result of a successful placement (used by the confirmation + reminder side effects). */
interface PlacedBooking {
  ok: true
  bookingId: string
  booker: Booker
  startsAt: string
  endsAt: string
  serviceName: string | null
  /** BOOK-019: the host a by-turns booking was given to (told about it beside the owner). */
  hostProfileId?: string | null
}

/** BOOK-009: the booker's browser zone, kept only when it is a real IANA zone (at most 64 characters),
 *  else null. Pure. */
export function cleanBookerTimeZone(tz: string | null | undefined): string | null {
  const t = typeof tz === 'string' ? tz.trim() : ''
  if (!t || t.length > 64) return null
  return isValidTimeZone(t) ? t : null
}

/**
 * The shared validate-then-insert core for createBooking AND rescheduleBooking. Re-derives the Space's
 * published slots under the full P1/P2 context (service duration, buffers, notice, overrides, window),
 * enforces the exact-instant + buffer conflict, then inserts a CONFIRMED booking (or a 'pending' hold:
 * a website guest's, SCAN-834, or a paid deposit hold, BOOK-006). The partial unique index is the final
 * race guard. Captures the service's booking questions into `answers` (required ones
 * must be filled). Never downgrade a reservation by dropping the service or answers.
 */
export async function validateAndPlaceBooking(params: {
  space: { id: string; slug: string }
  booker: Booker
  startsAtISO: string
  note: string | null
  serviceTypeId: string | null
  answers: Record<string, string> | null
  rescheduledFrom: string | null
  /** Optional attendance link. Only a signed-in member can request it. */
  visitEventId?: string | null
  /** SCAN-834: place a website guest's HOLD (status pending, with its confirm token and expiry) instead
   *  of a confirmed booking. Null for every member path. */
  guestHold?: { token: string; expiresAt: string; optIn: boolean } | null
  /** BOOK-006: place a member's PAID hold (status pending, stamped with the commerce product the deposit
   *  checkout sells) instead of a confirmed booking. The settle webhook confirms it (confirmBookingByOrder).
   *  Never together with guestHold. */
  paidHold?: { productId: string } | null
  /** BOOK-009: the zone the booker's browser reported. Stored for the booker's emails; a reschedule
   *  without one inherits the old booking's (a database trigger). Ignored when not a real IANA zone. */
  bookerTimeZone?: string | null
  /** LIVE-2849: the host the booker picked on a by-turns service. Null = any free host. A stale selection is refused. */
  hostId?: string | null
}): Promise<PlacedBooking | { ok: false; error: string }> {
  const { space, booker, startsAtISO, serviceTypeId, rescheduledFrom } = params
  const visit = params.visitEventId
  if (visit != null && (typeof visit !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(visit)
    || !('profileId' in booker) || rescheduledFrom)) {
    return { ok: false, error: 'Choose an attended event or continue without linking a visit.' }
  }
  const guestHold = params.guestHold ?? null
  const paidHold = guestHold ? null : (params.paidHold ?? null)
  const spaceId = space.id

  const startsAt = new Date(startsAtISO)
  if (Number.isNaN(startsAt.getTime())) return { ok: false, error: 'Pick a valid time.' }
  const now = new Date()
  if (startsAt.getTime() <= now.getTime())
    return { ok: false, error: 'That time has already passed. Pick another.' }

  const allWindows = await readWindows(spaceId)
  if (allWindows.length === 0)
    return { ok: false, error: 'This space is not taking bookings right now.' }

  const service = await resolveService(spaceId, serviceTypeId)
  if (serviceTypeId && !service)
    return { ok: false, error: 'That service is no longer available. Pick another.' }
  const scoped = windowsForService(allWindows, serviceTypeId)
  if (scoped.length === 0) return { ok: false, error: 'That time is no longer available. Pick another.' }

  // SCAN-834: a lapsed guest hold must not keep its slot through the unique index, so release them first.
  await releaseExpiredGuestHolds(spaceId, now)
  const context = await readScheduleContext(spaceId)
  const [blocking, calendarBlocks] = await Promise.all([
    readBlockingBookings(spaceId, now.toISOString()),
    readCalendarBlocks(spaceId, now.toISOString()),
  ])
  // BOOK-017: a reschedule never conflicts with the booking it replaces (that row is cancelled once the
  // new one lands). The unique index still refuses moving to the identical start, which is no move anyway.
  const booked = rescheduledFrom ? blocking.filter((b) => b.id !== rescheduledFrom) : blocking
  // The same person asking twice for the same service and time is a retry, never a second booking. By turns,
  // a free second host would otherwise take it. The database refuses the same thing when two arrive together.
  const own = 'profileId' in booker
    ? booked.find((b) => b.member_profile_id === booker.profileId && (b.service_type_id ?? null) === serviceTypeId &&
        new Date(b.starts_at).getTime() === startsAt.getTime())
    : undefined
  if (own) return { ok: false, error: own.status === 'pending' ? HOLD_IN_PROGRESS : ALREADY_YOURS }
  const bookedRanges = [
    ...booked.map((b) => ({
      startMs: new Date(b.starts_at).getTime(),
      endMs: new Date(b.ends_at).getTime(),
    })),
    ...calendarBlocks,
  ]
  // BOOK-019: a service booked by turns is judged host by host; anything else is judged as one calendar.
  const hosts = onlyHost(await readServiceHosts(spaceId, service?.id), params.hostId)
  if (noneWorking(hosts)) return { ok: false, error: 'This service has no one available right now. Pick another service.' }
  if (params.hostId && (!bookedByTurns(hosts) || !hosts.hostIds.includes(params.hostId))) {
    return { ok: false, error: 'That time is no longer available. Pick another.' }
  }
  const hosted = [...hostedRanges(booked, calendarBlocks, service?.roomKey), ...(await readHostOwnBlocks(spaceId, hosts, now.toISOString()))]
  const ctx = buildSlotContext(
    scoped,
    context.schedule,
    context.overrides,
    service,
    bookedRanges,
    booked.map((b) => new Date(b.starts_at).getTime()),
    bookedByTurns(hosts) ? hosts.hostIds.map((hostId) => rangesForHost(hosted, hostId)) : undefined,
  )

  const slotMinutes = slotLengthAt(ctx.windows, startsAt.getTime(), now, ctx.horizonDays, ctx.opts)
  if (slotMinutes == null) return { ok: false, error: 'That time is no longer available. Pick another.' }

  // The hosts to try, in turn order. [null] is the one-calendar path: a booking with no host.
  let hostOrder: (string | null)[] = [null]
  if (bookedByTurns(hosts)) {
    const free = freeHosts(hosts, startsAt.getTime(), startsAt.getTime() + slotMinutes * 60000, hosted, {
      beforeMinutes: context.schedule.bufferBeforeMinutes,
      afterMinutes: context.schedule.bufferAfterMinutes,
    })
    if (free.length === 0) return { ok: false, error: 'That time was just taken. Pick another.' }
    hostOrder = hostsByTurn(free, hosts, hosted, now.getTime())
  } else {
    if (booked.some((b) => new Date(b.starts_at).getTime() === startsAt.getTime()))
      return { ok: false, error: 'That time was just taken. Pick another.' }
    if (bufferConflict(startsAt.getTime(), startsAt.getTime() + slotMinutes * 60000, ctx.opts))
      return { ok: false, error: 'That time is too close to another booking. Pick another.' }
  }

  // P3: validate answers against the service's questions (required ones must be filled).
  const cleanAnswers = cleanAnswers_(service?.questions ?? [], params.answers)
  if (cleanAnswers === null) return { ok: false, error: 'Answer the required questions to book, with a full phone number where one is asked.' }

  const endsAt = new Date(startsAt.getTime() + slotMinutes * 60000)
  const cleanNote = typeof params.note === 'string' ? params.note.trim().slice(0, 500) : ''

  // A guest booker's columns ride the base row: a guest insert must fail on a database without the
  // LIVE-835 columns rather than retry without them (the booker check would refuse a null member anyway).
  const bookerCols = bookerColumns(booker)
  const baseRow: Record<string, unknown> = {
    space_id: spaceId,
    member_profile_id: bookerCols.member_profile_id,
    ...(visit ? { visit_event_id: visit } : {}),
    ...('profileId' in booker ? {} : { guest_name: bookerCols.guest_name, guest_email: bookerCols.guest_email }),
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    status: guestHold || paidHold ? 'pending' : 'confirmed',
    note: cleanNote ? cleanNote : null,
    // BOOK-006: the paid hold's product rides the base row too, like the guest hold's columns.
    ...(paidHold ? { product_id: paidHold.productId } : {}),
    // SCAN-834: a guest hold's columns ride the base row too, so a hold can never degrade into a confirmed
    // booking on a database without the 20270346008300 migration: the insert fails instead.
    ...(guestHold
      ? {
          guest_confirm_token: guestHold.token,
          guest_confirm_expires_at: guestHold.expiresAt,
          guest_opt_in: guestHold.optIn,
        }
      : {}),
  }
  // Never strip the service, answers or reschedule chain on retry. A service-less
  // retry can bypass the shared room lock after a real exclusion failure.
  const optional: Record<string, unknown> = {}
  if (cleanAnswers && cleanAnswers.length > 0) optional.answers = cleanAnswers
  if (rescheduledFrom) optional.rescheduled_from = rescheduledFrom
  if (serviceTypeId) optional.service_type_id = serviceTypeId
  // BOOK-009: the booker's zone rides apart from the P3 columns, so a database without the column drops
  // only the zone, never the service, the answers or the reschedule link.
  const zone = cleanBookerTimeZone(params.bookerTimeZone)

  // The bookings-a-month meter (space_bookings, LIVE-749). A reschedule moves a booking the Space
  // already counted, so it never asks.
  if (!rescheduledFrom) {
    const meter = await checkSpaceBookingMeter(spaceId)
    if (!meter.ok) return { ok: false, error: meter.error }
  }

  try {
    // BOOK-019: by turns, each free host is tried in order. The database lock refuses a host who was
    // booked in the same instant by someone else, and the next host is tried. A host's id rides the base
    // row: a by-turns booking must fail on a database without the column, never land with no host.
    for (const hostId of hostOrder) {
      const row = hostId ? { ...baseRow, host_profile_id: hostId } : baseRow
      let res = await bookingsTable()
        .insert([{ ...row, ...optional, ...(zone ? { booker_time_zone: zone } : {}) }])
        .select(BOOKING_COLS)
        .maybeSingle()
      const failure = res.error as { code?: string; message?: string } | null
      if (zone && (failure?.code === '42703' || failure?.code === 'PGRST204') &&
          failure.message?.includes('booker_time_zone')) {
        res = await bookingsTable().insert([{ ...row, ...optional }]).select(BOOKING_COLS).maybeSingle()
      }
      const issue = res.error as { code?: string; message?: string } | null
      if (issue?.code === 'FQ410') {
        return { ok: false, error: rescheduledFrom ? 'This booking changed. Reload your bookings.' : 'This visit changed. Reload your visits or choose no event.' }
      }
      // Never offer the next host to the same person: they already have this time.
      if (issue?.message?.includes('space_bookings_same_booker')) {
        return { ok: false, error: 'profileId' in booker ? ALREADY_YOURS : 'That time was just taken. Pick another.' }
      }
      if (visit && issue?.message?.includes('space_bookings_one_follow_up')) {
        return { ok: false, error: 'A follow-up for this visit is already booked or held. Check your bookings.' }
      }
      if (visit && issue && issue.code !== '23505' && issue.code !== '23P01') {
        return { ok: false, error: 'We could not link this visit. Check your bookings before retrying.' }
      }
      if (res.error || !res.data) continue
      return {
        ok: true,
        bookingId: res.data.id,
        booker,
        startsAt: res.data.starts_at,
        endsAt: res.data.ends_at,
        serviceName: service?.name ?? null,
        hostProfileId: hostId,
      }
    }
    return { ok: false, error: 'That time was just taken. Pick another.' }
  } catch {
    return { ok: false, error: 'Could not book that time. Try again.' }
  }
}

/** Validate + shape the member's answers against a service's questions. Returns an ordered, LABELED
 *  array (so the owner can read it without re-resolving the service), or null when a required question
 *  is unanswered. Empty questions -> empty array. */
function cleanAnswers_(
  questions: BookingQuestion[],
  raw: Record<string, string> | null | undefined,
): BookingAnswer[] | null {
  const out: BookingAnswer[] = []
  for (const q of questions) {
    const val = raw && typeof raw[q.id] === 'string' ? raw[q.id]!.trim().slice(0, 2000) : ''
    if (q.required && !val) return null
    // BOOK-035: a phone answer must hold a callable number (7 to 15 digits), so the owner can ring it back.
    if (q.type === 'phone' && val && !isCallableNumber(val)) return null
    if (val) out.push({ id: q.id, label: q.label, value: val })
  }
  return out
}

/** Rebuild the id->value answer map (what `cleanAnswers_` / `validateAndPlaceBooking` expect) from a
 *  booking's STORED labeled answers jsonb, for carrying answers across a reschedule. Null when there is
 *  nothing to carry (so a service with no questions is unaffected). */
function answersMapFromStored(raw: unknown): Record<string, string> | null {
  const parsed = parseAnswers(raw)
  if (parsed.length === 0) return null
  const map: Record<string, string> = {}
  for (const a of parsed) map[a.id] = a.value
  return map
}

/** Parse a booking's stored answers jsonb into the labeled array (fail-closed). */
export function parseAnswers(raw: unknown): BookingAnswer[] {
  if (!Array.isArray(raw)) return []
  const out: BookingAnswer[] = []
  for (const a of raw) {
    if (!a || typeof a !== 'object') continue
    const o = a as Record<string, unknown>
    const label = typeof o.label === 'string' ? o.label : ''
    const value = typeof o.value === 'string' ? o.value : ''
    if (!label || !value) continue
    out.push({ id: typeof o.id === 'string' ? o.id : label, label, value })
    if (out.length >= 20) break
  }
  return out
}

/** Fire the confirmation email (booker + owner, with .ics) and schedule the reminder. Best-effort. A
 *  guest booker (LIVE-835) is mailed at the address they gave, and has no member timeline to log onto. */
export async function afterBookingPlaced(
  space: {
    id: string
    slug: string
    name: string
    brandName: string | null
    ownerProfileId: string | null
    domain?: string | null
  },
  placed: PlacedBooking,
  referral: Awaited<ReturnType<typeof readBookingReferral>> = null,
): Promise<void> {
  const { notifyBookingConfirmed, scheduleBookingReminder, scheduleBookingFollowUp } = await import('@/lib/spaces/booking-notify')
  const booker = placed.booker
  // BOOK-024: a Zoom service gets its own meeting (or keeps its moved one) before the mail goes, so the
  // confirmation, the reminder and the invite carry the link. Best-effort; the service link stands in.
  await import('@/lib/spaces/booking-meeting')
    .then((m) => m.ensureBookingMeeting(placed.bookingId))
    .catch(() => {})
  await notifyBookingConfirmed({
    bookingId: placed.bookingId,
    spaceId: space.id,
    spaceSlug: space.slug,
    spaceName: space.brandName?.trim() || space.name,
    ownerProfileId: space.ownerProfileId,
    memberProfileId: 'profileId' in booker ? booker.profileId : null,
    memberName: 'profileId' in booker ? null : booker.guestName,
    // BOOK-007: a guest's mail opens their own manage page (cancel or move), keyed by the booking's secret.
    guest: 'profileId' in booker ? null : await guestManageRecipient(space, placed.bookingId, booker),
    startsAt: placed.startsAt,
    endsAt: placed.endsAt,
    serviceName: placed.serviceName,
    hostProfileId: placed.hostProfileId ?? null,
  })
  await scheduleBookingReminder(placed.bookingId, placed.startsAt)
  // BOOK-020: thanks, a book-again link and a review ask, a couple of hours after the session ends.
  await scheduleBookingFollowUp(placed.bookingId, placed.endsAt)
  // LIVE-2690: a creator call moves (or opens) the booker's deal on Frequency's pipeline. Best-effort.
  await import('@/lib/crm/creator-deal')
    .then((m) => m.onCreatorCallBooked(placed.bookingId))
    .catch(() => {})
  // LIVE-2930: a booking ends any drip this Space was sending the booker. Best-effort, never throws.
  await import('@/lib/spaces/drip-enroll')
    .then((m) =>
      m.stopDripEnrollments(
        'profileId' in booker
          ? { spaceId: space.id, profileId: booker.profileId, reason: 'booked' }
          : { spaceId: space.id, email: booker.guestEmail, reason: 'booked' },
      ),
    )
    .catch(() => 0)
  // CAL-BOOK: the owner's synced Google Calendar gets the change now, not at the next hourly run.
  await import('@/lib/cron/calendar-sync')
    .then((m) => m.syncSpaceCalendarNow(space.id))
    .catch(() => {})
  if (!('profileId' in booker)) return
  // Log the booking onto the member's Space timeline (event attendance shows on Resonance, ADR-796).
  // Keyed to THIS booking row so a member who books, cancels, and re-books logs each occurrence.
  await recordSpaceMemberActivity({
    spaceId: space.id,
    spaceOwnerProfileId: space.ownerProfileId,
    memberProfileId: booker.profileId,
    channel: 'event',
    summary: placed.serviceName ? `Booked: ${placed.serviceName}` : 'Booked a time',
    idempotencyKey: `booking:${placed.bookingId}`,
    metadata: { kind: 'booking', bookingId: placed.bookingId, serviceName: placed.serviceName, startsAt: placed.startsAt, referral },
    // Scope spine (ADR-827): first-class booking scope, dual-written next to the legacy metadata.
    scope: { kind: 'booking', id: placed.bookingId },
  })
  // EMAIL-131: a member's confirmed booking is a moment the Space can follow up on (booking.created).
  // A guest's fires from confirmGuestBooking, once the lead capture has made their contact.
  await import('@/lib/spaces/space-signals')
    .then((m) =>
      m.signalSpaceBooking({
        spaceId: space.id,
        profileId: booker.profileId,
        serviceName: placed.serviceName,
        startsAt: placed.startsAt,
      }),
    )
    .catch(() => {})
}

/** A guest booker as the notify layer mails them: their address, their name, and the link their email
 *  opens, which is the Space website's Book page (never Frequency: owner ask 2026-10-07, LIVE-835). */
async function guestRecipient(
  space: { id: string; slug: string; domain?: string | null },
  booker: { guestName: string; guestEmail: string },
): Promise<{ name: string; email: string; manageUrl: string }> {
  const { siteBookUrl } = await import('@/lib/sites/site-booking')
  return { name: booker.guestName, email: booker.guestEmail, manageUrl: await siteBookUrl(space) }
}

/** BOOK-007: the guest recipient whose link opens their manage page (lib/spaces/booking-guest-manage.ts),
 *  falling back to the Book page when the booking carries no secret. */
async function guestManageRecipient(
  space: { id: string; slug: string; domain?: string | null },
  bookingId: string,
  booker: { guestName: string; guestEmail: string },
): Promise<{ name: string; email: string; manageUrl: string }> {
  try {
    const { guestManageUrlForBooking } = await import('@/lib/spaces/booking-guest-manage')
    const manageUrl = await guestManageUrlForBooking(space, bookingId)
    if (manageUrl) return { name: booker.guestName, email: booker.guestEmail, manageUrl }
  } catch {
    /* fall back to the Book page */
  }
  return guestRecipient(space, booker)
}

/** BOOK-007: a website guest cancels their own booking from the link in their email. The token is the
 *  booking's guest secret; the work lives in lib/spaces/booking-guest-manage.ts. */
export async function cancelGuestBooking(
  token: unknown,
  expectedSpaceId: string,
  reason?: string | null,
): Promise<ActionResult> {
  const { cancelGuestBookingByToken } = await import('@/lib/spaces/booking-guest-manage')
  return cancelGuestBookingByToken(token, expectedSpaceId, reason)
}

/**
 * Reschedule a member's own booking to a new time (ADR-605 P3). ATOMIC in effect: it acquires the NEW
 * slot FIRST (through the same validateAndPlaceBooking re-validation + unique-index guard), and only
 * then cancels the old one, so a race can never free-then-lose the slot. Gated to the booker (or an
 * admin) and the cancellation policy window. Carries the service forward. Fires confirmation + reminder
 * for the new booking and a cancellation notice for the old is skipped (it is a move, not a loss).
 */
export async function rescheduleBooking(
  bookingId: string,
  newStartsAtISO: string,
  serviceTypeId?: string | null,
): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to reschedule.')

  const old = await readBookingById(bookingId)
  if (!old) return fail('Booking not found.')
  if (old.status !== 'confirmed') return fail('That booking cannot be rescheduled.')

  const space = await getSpaceById(old.space_id)
  if (!space) return fail('Space not found.')

  // The booker may reschedule their own; otherwise an admin.
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  const isBooker = old.member_profile_id === profileId
  if (!isBooker && !caps.isAdmin)
    return fail('You do not have permission to reschedule this booking.')

  // Policy window: a booker may not move a booking inside the minimum notice; an admin always may.
  if (isBooker && !caps.isAdmin) {
    const schedule = await readSchedule(old.space_id)
    if (!withinModifyWindow(old.starts_at, schedule.minNoticeMinutes)) {
      return fail('This booking is too close to its start time to reschedule.')
    }
  }

  // Acquire the NEW slot first (as the original booker), re-validated + guarded by the unique index.
  // A move cannot convert a free or cheaper reservation into a different service.
  if (serviceTypeId != null && serviceTypeId !== old.service_type_id) {
    return fail('Choose a new time for the same service.')
  }
  const carryService = old.service_type_id ?? null
  // Carry the original booking's ANSWERS forward. The reschedule picker hides the question inputs (it is a
  // move, not a re-answer), so passing null made validateAndPlaceBooking reject any service with a REQUIRED
  // question ("Answer the required questions to book.") and silently dropped answers for the rest. Rebuild
  // the id->value map cleanAnswers_ expects from the stored labeled answers.
  const carriedAnswers = answersMapFromStored(old.answers)
  // The original booker carries over: a member, or a guest from the website (LIVE-835), whom only an
  // admin can move (a guest has no profile, so isBooker is never true for one).
  const booker = bookerFromRow(old)
  if (!booker) return fail('That booking cannot be rescheduled.')
  const placed = await validateAndPlaceBooking({
    space,
    booker,
    startsAtISO: newStartsAtISO,
    note: old.note,
    serviceTypeId: carryService,
    answers: carriedAnswers,
    rescheduledFrom: old.id,
  })
  if (!placed.ok) return fail(placed.error)

  if (old.member_profile_id) {
    // The member replacement trigger retires the original in the same transaction.
    // Do not announce success on a stale schema, or undo a committed move on a read failure.
    const previous = await readBookingById(old.id)
    if (previous?.status !== 'cancelled') {
      if (previous?.status === 'confirmed') {
        try {
          const rollback = await bookingsTable().update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
            .eq('id', placed.bookingId).eq('space_id', old.space_id).eq('member_profile_id', old.member_profile_id)
            .eq('rescheduled_from', old.id).eq('status', 'confirmed').select('id').maybeSingle()
          if (!rollback.error && rollback.data?.id === placed.bookingId) return fail('The move failed. Your original booking is unchanged.')
        } catch { /* Unconfirmed rollback: ask the member to check before any retry. */ }
      }
      return fail('We could not verify the move. Check your bookings before retrying.')
    }
  } else {
    // Guest bookings still use their existing separate lifecycle.
    try {
      await bookingsTable().update({ status: 'cancelled', cancelled_at: new Date().toISOString() }).eq('id', old.id)
    } catch {
      try {
        await bookingsTable().update({ status: 'cancelled' }).eq('id', old.id)
      } catch { /* best effort on the legacy guest path */ }
    }
  }

  await afterBookingPlaced(space, placed)
  return ok()
}

/** Whether a booking at `startsAt` is far enough out to still be modified under `minNoticeMinutes`
 *  (the cancellation / reschedule policy window; 0 = always allowed). Pure. */
export function withinModifyWindow(startsAt: string | Date, minNoticeMinutes: number): boolean {
  const startMs = typeof startsAt === 'string' ? new Date(startsAt).getTime() : startsAt.getTime()
  if (!Number.isFinite(startMs)) return false
  const notice = Math.max(0, minNoticeMinutes) * 60000
  return startMs - Date.now() >= notice
}

/** Read one booking row by id (service-role; FAIL-SAFE to null). Tries the P3 columns (service_type_id
 *  / answers) and falls back to base when absent. */
async function readBookingById(bookingId: string): Promise<BookingRow | null> {
  for (const cols of [BOOKING_COLS_GUEST, BOOKING_COLS_P3]) {
    try {
      const ext = await bookingsTable().select(cols).eq('id', bookingId).maybeSingle()
      if (!ext.error && ext.data) return ext.data
    } catch {
      /* a newer column missing (guest pre-LIVE-835, P3 pre-lifecycle): try the next read */
    }
  }
  try {
    const { data } = await bookingsTable().select(BOOKING_COLS).eq('id', bookingId).maybeSingle()
    return data
  } catch {
    return null
  }
}

// The cancellation has already written its durable job. Attempt it immediately
// for the buyer. A process crash or a lost reply still leaves a scheduled retry.
async function refundCancelledBooking(bookingId: string, orderId: string | null, sellerCancelled: boolean): Promise<{ error?: string }> {
  if (!orderId) return {}
  try {
    const { settleBookingRefund } = await import('@/lib/commerce/booking-refund')
    await settleBookingRefund(bookingId, orderId, sellerCancelled)
    return {}
  } catch (error) {
    const { TerminalQueueError } = await import('@/lib/queue/terminal-error')
    if (error instanceof TerminalQueueError) {
      const { holdRefund } = await import('@/lib/commerce/refund-recovery')
      await holdRefund('booking_refund:' + bookingId)
      return { error: 'The booking is cancelled. Your refund needs a review by Frequency support.' }
    }
    console.error('[booking] Refund awaiting reconciliation', { bookingId, orderId })
    return { error: 'The booking is cancelled. We could not confirm your refund yet. We’ll check it automatically.' }
  }
}

/**
 * Cancel a booking. Allowed for the BOOKER (the member who made it) OR a space admin. Reads the row
 * (admin client), checks ownership / admin, then flips status to 'cancelled' (which releases the
 * slot via the partial unique index, so it can be re-booked). Fail-closed on permission.
 *
 * BOOK-018: a 'pending' HOLD cancels too. An admin may drop any hold (a paid one waiting on checkout, or
 * a website guest's waiting on their click), and a member may drop their own paid hold. Only a member's
 * row can be a paid hold (a guest has no profile), so `isBooker` on a pending row means exactly that. A
 * hold was never confirmed, so no notice window applies and no cancellation notice or timeline entry is
 * sent. Anything already cancelled stays an idempotent ok().
 */
export async function cancelBooking(bookingId: string, reason?: string): Promise<ActionResult & { cancelled?: true }> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to cancel a booking.')

  const row = await readBookingById(bookingId)
  if (!row) return fail('Booking not found.')
  const isHold = row.status === 'pending'
  if (!isHold && row.status !== 'confirmed') return ok() // already cancelled: idempotent no-op

  // The booker may cancel their own (within the policy window); an admin always may.
  const space = await getSpaceById(row.space_id)
  const isBooker = row.member_profile_id === profileId
  let isAdmin = false
  if (space) {
    const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
    isAdmin = caps.isAdmin
  }
  if (!isBooker && !isAdmin) return fail('You do not have permission to cancel this booking.')
  if (isBooker && !isAdmin && !isHold) {
    const schedule = await readSchedule(row.space_id)
    if (!withinModifyWindow(row.starts_at, schedule.minNoticeMinutes)) {
      return fail('This booking is too close to its start time to cancel.')
    }
  }

  const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : null

  let orderId: string | null
  try {
    if (isHold) {
      const link = await bookingsTable().select('order_id').eq('id', bookingId).eq('status', 'pending').maybeSingle()
      if (link.error || !link.data) return fail('The booking changed. Refresh and check its status.')
      if (link.data.order_id) {
        const { closePendingBookingCheckout } = await import('@/lib/commerce/checkout')
        if (!await closePendingBookingCheckout(link.data.order_id)) {
          return fail('Payment may be in progress. Refresh and check your booking.')
        }
        const latest = await readBookingById(bookingId)
        return latest?.status === 'cancelled' ? ok() : fail('The booking changed. Refresh and check its status.')
      }
    }
    // Only the writer that changed the original state may issue a refund or
    // announce the cancellation. A new checkout link wins over an unlinked cancel.
    const update = bookingsTable()
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString(), cancel_reason: cleanReason,
        ...(!isHold ? { refund_by_space: !isBooker || isAdmin } : {}),
      })
      .eq('status', isHold ? 'pending' : 'confirmed').eq('id', bookingId).eq('space_id', row.space_id)
    if (isHold) update.is('order_id', null)
    const result = await update.select('id, order_id').maybeSingle()
    if (result.error) return fail('Could not cancel the booking. Try again.')
    if (!result.data) {
      const latest = await readBookingById(bookingId)
      return latest?.status === 'cancelled' ? ok() : fail('The booking changed. Refresh and check its status.')
    }
    orderId = result.data.order_id ?? null
  } catch {
    return fail('Could not cancel the booking. Try again.')
  }
  if (isHold) return ok()
  // Resolve money before best-effort notifications. The update returned the order
  // in the same statement, so a failed second read cannot silently lose a refund.
  const refund = await refundCancelledBooking(bookingId, orderId, !isBooker || isAdmin)
  if (row.service_type_id) {
    await import('./booking-vacancies').then(m => m.offerReleasedTime(row)).catch(() => {
      console.error('[booking] Waitlist unavailable after cancellation')
    })
  }
  // BOOK-024: the booking's Zoom meeting goes with it. Best-effort.
  await import('@/lib/spaces/booking-meeting')
    .then((m) => m.releaseBookingMeeting(bookingId))
    .catch(() => {})
  // CAL-BOOK: the owner's synced Google Calendar gets the change now, not at the next hourly run.
  await import('@/lib/cron/calendar-sync')
    .then((m) => m.syncSpaceCalendarNow(row.space_id))
    .catch(() => {})

  // Best-effort cancellation notice (never blocks the cancel).
  if (space) {
    try {
      const { notifyBookingCancelled } = await import('@/lib/spaces/booking-notify')
      await notifyBookingCancelled(
        {
          spaceId: space.id,
          spaceSlug: space.slug,
          spaceName: space.brandName?.trim() || space.name,
          ownerProfileId: space.ownerProfileId,
          memberProfileId: row.member_profile_id,
          memberName: row.guest_name ?? null,
          guest:
            !row.member_profile_id && row.guest_name && row.guest_email
              ? await guestRecipient(space, { guestName: row.guest_name, guestEmail: row.guest_email })
              : null,
          startsAt: row.starts_at,
          serviceName: null,
          cancelledBy: profileId,
        },
        cleanReason,
      )
    } catch {
      /* fail-soft */
    }
  }
  // Log the departure onto the member's Space timeline (ADR-796): the comms center records booking
  // cancellations too. Keyed to this booking row so it logs exactly once per cancel. A guest booking
  // (LIVE-835) has no member timeline.
  if (space && row.member_profile_id) {
    await recordSpaceMemberActivity({
      spaceId: space.id,
      spaceOwnerProfileId: space.ownerProfileId,
      memberProfileId: row.member_profile_id,
      channel: 'event',
      summary: 'Cancelled a booking',
      idempotencyKey: `booking_cancel:${bookingId}`,
      metadata: { kind: 'booking_cancel', bookingId, startsAt: row.starts_at, reason: cleanReason },
      // Scope spine (ADR-827): first-class booking scope, dual-written next to the legacy metadata.
      scope: { kind: 'booking', id: bookingId },
    })
  }
  if (refund.error) return { cancelled: true, error: refund.error }
  return ok()
}

/** The booking and Space behind a no-show mark or its undo, or why this caller may not touch it. Space admins only
 *  (the owner is always one), the same gate as cancelBooking's admin path. */
async function noShowBooking(
  bookingId: string,
): Promise<{ row: BookingRow; space: NonNullable<Awaited<ReturnType<typeof getSpaceById>>> } | { error: string }> {
  const profileId = await getMyProfileId()
  if (!profileId) return { error: 'Sign in to mark a no-show.' }
  const row = await readBookingById(bookingId)
  if (!row || row.status !== 'confirmed') return { error: 'Booking not found.' }
  const space = await getSpaceById(row.space_id)
  if (!space) return { error: 'Booking not found.' }
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.isAdmin) return { error: 'You do not have permission to mark this booking.' }
  if (new Date(row.starts_at).getTime() > Date.now()) return { error: 'This booking has not started yet.' }
  return { row, space }
}

/** The Space's own contact for a website guest, by the address they booked with. Null when there is none. */
async function guestContactId(spaceId: string, email: string): Promise<string | null> {
  try {
    const { data } = await createAdminClient()
      .from('contacts')
      .select('id')
      .eq('space_id', spaceId)
      .ilike('email', escapeLike(email.trim()))
      .maybeSingle()
    return data?.id ?? null
  } catch {
    return null
  }
}

/**
 * BOOK-012: the owner marks a past booking as a no-show. The booking row stays confirmed (its status check has no
 * no_show); the mark is a timeline entry on the person's Space record (kind booking_no_show), keyed per booking so it
 * lands once. It is the signal contact-risk's recentNoShow is meant to read. A member's mark sits on their profile; a
 * website guest's (LIVE-4803) sits on the contact made when they confirmed. NO MONEY MOVES: a Space's no-show fee is
 * worked out when a paid booking is cancelled or refunded (lib/commerce/cancellation.ts), never here.
 */
export async function markBookingNoShow(bookingId: string): Promise<ActionResult> {
  const found = await noShowBooking(bookingId)
  if ('error' in found) return fail(found.error)
  const { row, space } = found

  const mark = {
    channel: 'event' as const,
    summary: 'Missed a booking',
    idempotencyKey: noShowKey(bookingId),
    metadata: { kind: 'booking_no_show', bookingId, startsAt: row.starts_at },
    scope: { kind: 'booking' as const, id: bookingId },
  }
  if (row.member_profile_id) {
    await recordSpaceMemberActivity({
      ...mark,
      spaceId: space.id,
      spaceOwnerProfileId: space.ownerProfileId,
      memberProfileId: row.member_profile_id,
    })
  } else {
    const contactId = row.guest_email ? await guestContactId(space.id, row.guest_email) : null
    if (!contactId) return fail('This guest is not in your contacts. Add them with the email they booked with, then mark the no-show.')
    if (space.ownerProfileId) {
      await recordContactInteraction(
        { ...mark, ownerProfileId: space.ownerProfileId, subjectKind: 'contact', subjectId: contactId, direction: 'inbound', source: 'engagement' },
        space.id,
      )
    }
  }
  // Both writers swallow a failure, so the mark is read back before anyone is told it stands.
  if (!(await readNoShowMarks(space.id, [bookingId])).has(bookingId)) return fail('We could not save the no-show. Try again.')

  // LIVE-2938: a missed walkthrough gets a same-day note with the link to pick another time (switch-gated).
  if (walkthroughServiceId(row.service_type_id) === CREATOR_CALL_SERVICE_ID) {
    const { scheduleWalkthroughMissed } = await import('@/lib/crm/walkthrough-followups')
    await scheduleWalkthroughMissed(bookingId)
  }
  return ok()
}

/**
 * Take a no-show mark back (LIVE-4803). It removes the timeline entry, which is all the owner's list, the calendar and
 * the follow-up email read, and stops a missed note that has not gone out yet. It moves no money, because the mark
 * moved none, and it cannot recall an email already sent. Undoing a mark that is already gone is a clean yes.
 */
export async function undoBookingNoShow(bookingId: string): Promise<ActionResult> {
  const found = await noShowBooking(bookingId)
  if ('error' in found) return fail(found.error)
  try {
    const { error } = await createAdminClient()
      .from('contact_interactions')
      .delete()
      .eq('space_id', found.space.id)
      .eq('idempotency_key', noShowKey(bookingId))
    if (error) return fail('We could not undo the no-show. Try again.')
  } catch {
    return fail('We could not undo the no-show. Try again.')
  }
  if (walkthroughServiceId(found.row.service_type_id) === CREATOR_CALL_SERVICE_ID) {
    const { cancelWalkthroughMissed } = await import('@/lib/crm/walkthrough-followups')
    await cancelWalkthroughMissed(bookingId)
  }
  return ok()
}

/** One of the member's OWN upcoming bookings, for the self-serve list (P3). */
export interface MyBooking {
  id: string
  startsAt: string
  endsAt: string
  note: string | null
  /** The service this was booked for, carried into a reschedule (null = legacy flat booking). */
  serviceTypeId: string | null
  serviceName: string | null
  /** Whether it is still far enough out to cancel / reschedule under the policy window. */
  canModify: boolean
}

/** The current member's upcoming confirmed bookings with a Space (P3 self-serve). Any authenticated
 *  caller sees only THEIR OWN. FAIL-SAFE to []. */
export async function listMyBookings(spaceId: string): Promise<MyBooking[]> {
  const profileId = await getMyProfileId()
  if (!profileId) return []
  try {
    const rows = await readConfirmedBookings(spaceId, new Date().toISOString())
    const mine = rows.filter((r) => r.member_profile_id === profileId)
    if (mine.length === 0) return []
    const [schedule, services] = await Promise.all([
      readSchedule(spaceId),
      readServiceTypes(spaceId, { activeOnly: false }),
    ])
    const nameById = new Map(services.map((s) => [s.id, s.name]))
    return mine.map((r) => {
      const serviceTypeId = r.service_type_id ?? null
      return {
        id: r.id,
        startsAt: r.starts_at,
        endsAt: r.ends_at,
        note: r.note,
        serviceTypeId,
        serviceName: serviceTypeId ? (nameById.get(serviceTypeId) ?? null) : null,
        canModify: withinModifyWindow(r.starts_at, schedule.minNoticeMinutes),
      }
    })
  } catch {
    return []
  }
}

// ── P4 (ADR-605, DARK): deposit-at-booking for a Space service type, on the commerce spine ──────
// A Space service type carries an optional link to a commerce service product (space_service_types.
// product_id, P1). When that link is set AND deposits are live, booking the service opens deposit
// checkout (HOLD-FIRST, below); a free service (no product_id) keeps the untouched P0 confirm-only
// path. The whole path is DOUBLE-GATED OFF: a Business account may take payments (canTakePayments)
// AND payouts must be live (payoutsLive(), ADR-178) — both must hold, so it NO-OPS until an owner
// turns payments on. Everything is additive + fail-soft; nothing new is written until then.

/** Whether the deposit-at-booking path is live for a Space (dark by default). Three gates: a 'space'
 *  owner-kind may take payments, payouts are live, and THIS Space clears the payments gate on its plan
 *  (space_payments at Business, ADR-1709 / LIVE-753, outside the grace window). A free Space keeps the
 *  confirm-only booking path. Server-only. */
export async function bookingDepositsLive(spaceId: string): Promise<boolean> {
  if (!canTakePayments('space') || !(await payoutsLive())) return false
  return spaceCanTakePayments(spaceId)
}

/** What a deposit checkout hands the browser (BOOK-032): an on-page card form (secret + session id, so the page
 *  settles the order and confirms the hold itself) or, when that cannot be offered, a hosted URL. */
export interface DepositCheckoutStart {
  url?: string
  clientSecret?: string
  sessionId?: string
  error?: string
}

/** PURE: branch on what ARRIVED, never on what was asked for. The order id stays on the server. */
export function depositHandOff(c: { url?: string; clientSecret?: string; sessionId?: string }): DepositCheckoutStart {
  if (c.clientSecret) return { clientSecret: c.clientSecret, sessionId: c.sessionId }
  if (c.url) return { url: c.url }
  return { error: 'Could not start checkout.' }
}

/**
 * Open deposit checkout for a PAID Space service type (P4, dark). HOLD-FIRST: place a 'pending' hold on
 * the slot, then the deposit rides the SAME commerce checkout; the settle webhook (confirmBookingByOrder)
 * flips the hold to confirmed and a refund (cancelBookingByOrder) releases it. NO-OPS unless deposits are
 * live and the service links a product, so the free confirm-only path is never affected. Returns the
 * checkout URL to redirect to, or an error. Fail-soft.
 */
export async function startServiceDeposit(
  spaceId: string,
  serviceTypeId: string,
  startsAtISO: string,
  details?: { note?: string | null; answers?: Record<string, string> | null; hostId?: string | null; bookerTimeZone?: string | null; visitEventId?: string | null },
  /** BOOK-032: the deposit is taken ON THE PAGE (the same card form as a ticket or a shop item) whenever the
   *  browser can mount it. `forceHosted` is the panel's fallback after a failed mount: without it the retry
   *  would ask for another on-page session and dead-end the buyer. */
  opts?: { forceHosted?: boolean },
): Promise<DepositCheckoutStart> {
  const profileId = await getMyProfileId()
  if (!profileId) return { error: 'Sign in to book.' }

  // A visit can back only one hold, so its deposit always goes to Stripe's page.
  if (details?.visitEventId) opts = { ...opts, forceHosted: true }

  // DOUBLE GATE (dark): both must hold or this no-ops back to the free path.
  if (!(await bookingDepositsLive(spaceId))) return { error: 'Payments are not turned on yet.' }

  const service = await resolveService(spaceId, serviceTypeId)
  if (!service || !service.productId) return { error: 'This service is not set up for paid booking.' }

  // SCAN-715: the same door as bookServiceAction. A hold blocks the slot until the Checkout settles
  // or expires, so the starts are capped and the session is short.
  if (!(await rateLimitOk('service_book', profileId, 5, '1 h'))) {
    return { error: 'You have started a lot of bookings. Try again in a little while.' }
  }

  // HOLD-FIRST: reserve the slot (a 'pending' booking), then take the deposit via commerce checkout.
  // BOOK-006: the hold is placed by the same core as a free booking, so the service's own length, buffers,
  // notice, days off, calendar blocks and booking window all apply, and the note and answers are kept.
  const hold = await holdSlotForBooking(spaceId, profileId, startsAtISO, service.productId, {
    serviceTypeId: service.id,
    note: details?.note ?? null,
    answers: details?.answers ?? null,
    hostId: details?.hostId ?? null,
    bookerTimeZone: details?.bookerTimeZone ?? null,
    visitEventId: details?.visitEventId,
  })
  if ('error' in hold) return { error: hold.error }

  try {
    // Dynamic import to avoid a static import cycle (checkout imports confirm/cancelBookingByOrder here).
    const { createCommerceCheckout } = await import('@/lib/commerce/checkout')
    const { onPageCheckoutAvailable } = await import('@/lib/billing/stripe-browser')
    const checkout = await createCommerceCheckout({
      buyerProfileId: profileId,
      items: [{ productId: service.productId, qty: 1 }],
      expiresInSeconds: BOOKING_CHECKOUT_SECONDS,
      ui: opts?.forceHosted ? 'hosted' : onPageCheckoutAvailable() ? 'elements' : 'hosted',
    })
    // 🔴 NOT `!checkout.url`: an on-page session has NO url (docs/CHECKOUT.md §3, TRAP 1). Either way to pay
    // will do; without one, or without the order the settle needs, the hold is released.
    if (checkout.error || (!checkout.url && !checkout.clientSecret) || !checkout.orderId) {
      // Without an order the settle webhook can never confirm the hold; release it and stop.
      await releasePendingHold(hold.bookingId)
      return { error: checkout.error ?? 'Could not start checkout.' }
    }
    if (!await linkBookingToOrder(hold.bookingId, checkout.orderId)) {
      await releasePendingHold(hold.bookingId)
      return { error: 'We could not verify your reservation. Check your bookings before retrying.' }
    }
    return depositHandOff(checkout)
  } catch {
    await releasePendingHold(hold.bookingId)
    return { error: 'Could not start checkout.' }
  }
}

/**
 * Release a never-confirmed 'pending' hold (the deposit checkout failed to start, so no order was ever
 * linked and the settle webhook can never reap it). A DIRECT status flip scoped to a still-pending row:
 * cancelBooking cannot do this — it early-returns for any non-'confirmed' status and enforces the
 * member cancellation-notice window, neither of which fits a system-side hold release. Without this the
 * pending row lingers and readBlockingBookings (which counts 'confirmed' + 'pending') dead-locks the
 * slot for every future booker. FAIL-SOFT.
 */
export async function releasePendingHold(bookingId: string): Promise<void> {
  try {
    await bookingsTable().update({ status: 'cancelled' }).eq('id', bookingId).eq('status', 'pending').is('order_id', null)
  } catch {
    /* fail-soft: a lingering hold self-heals on the next checkout-expired webhook if an order was linked */
  }
}

// ── Bookable services (Phase 4, ADR-596): HOLD-FIRST booking tied to a commerce deposit ─────────
// These write the 'pending' status + order_id/product_id columns from migration 20261102000000, which
// is applied only when payments are enabled. They run ONLY in the paid service-booking path (gated
// behind commerce checkout, which is OFF until payouts are live), never in the free createBooking path
// above. All are FAIL-SOFT so a normal product-order settle/refund is never blocked pre-migration.

/**
 * A buyer retrying a deposit still holds the time from their first try. Close that checkout and free it, so the
 * retry gets the same time back. A checkout that may still take payment is never replaced: false means it is open.
 */
async function releaseOwnHold(spaceId: string, memberProfileId: string, startsAtISO: string, productId: string): Promise<boolean> {
  const startMs = Date.parse(startsAtISO)
  if (Number.isNaN(startMs)) return true
  try {
    const { data, error } = await (bookingsTable()
      .select('id, starts_at, product_id, order_id')
      .eq('space_id', spaceId)
      .eq('member_profile_id', memberProfileId)
      .eq('status', 'pending') as unknown as Promise<{
        data: { id: string; starts_at: string; product_id: string | null; order_id: string | null }[] | null
        error: unknown
      }>)
    if (error || !data) return true // The placement below still refuses a taken time.
    for (const hold of data.filter((h) => h.product_id === productId && Date.parse(h.starts_at) === startMs)) {
      if (!hold.order_id) {
        await releasePendingHold(hold.id)
        continue
      }
      const { closePendingBookingCheckout } = await import('@/lib/commerce/checkout')
      if (!(await closePendingBookingCheckout(hold.order_id))) return false
    }
    return true
  } catch {
    return false
  }
}

/**
 * Place a HOLD (a 'pending' booking) on an open slot for a paid service, before its deposit settles.
 * BOOK-006: the hold goes through the SAME validateAndPlaceBooking core as a free booking (paid-hold mode:
 * status 'pending', stamped with the product, no guest token), so the service's duration, buffers,
 * minimum notice, days off and override hours, calendar blocks, the schedule's zone, the service-to-window
 * binding and the booking window all apply, and the note, answers and service_type_id are kept. The month
 * meter is checked once, inside the core. Two callers: startServiceDeposit knows the service type; the
 * Market door passes only the commerce product, so the active service type selling that product is
 * resolved here, and with none the hold is validated on the window grid under the same schedule rules.
 * The widened unique index (confirmed OR pending) blocks a second hold/confirm on the same slot. Returns
 * the new booking id + its end instant, or the reason it could not be held.
 */
export async function holdSlotForBooking(
  spaceId: string,
  memberProfileId: string,
  startsAtISO: string,
  productId: string,
  details?: {
    serviceTypeId?: string | null
    hostId?: string | null
    visitEventId?: string | null
    bookerTimeZone?: string | null
    note?: string | null
    answers?: Record<string, string> | null
  },
): Promise<{ bookingId: string; endsAt: string } | { error: string }> {
  const space = await getSpaceById(spaceId)
  if (!space) return { error: 'This space is not taking bookings right now.' }
  let serviceTypeId = details?.serviceTypeId ?? null
  if (!serviceTypeId) {
    const services = await readServiceTypes(space.id, { activeOnly: true })
    serviceTypeId = services.find((s) => s.productId === productId)?.id ?? null
  }
  if (!(await releaseOwnHold(space.id, memberProfileId, startsAtISO, productId))) return { error: HOLD_IN_PROGRESS }
  const placed = await validateAndPlaceBooking({
    space,
    booker: { profileId: memberProfileId },
    startsAtISO,
    note: details?.note ?? null,
    serviceTypeId,
    answers: details?.answers ?? null,
    hostId: details?.hostId ?? null,
    bookerTimeZone: details?.bookerTimeZone ?? null,
    visitEventId: details?.visitEventId,
    rescheduledFrom: null,
    paidHold: { productId },
  })
  if (!placed.ok) return { error: placed.error }
  return { bookingId: placed.bookingId, endsAt: placed.endsAt }
}

/** Never overwrite a linked order. Resolve a lost response or a retry by reading
 * back the exact pending link before releasing a checkout URL or client secret. */
export async function linkBookingToOrder(bookingId: string, orderId: string): Promise<boolean> {
  if (!bookingId || !orderId) return false
  try {
    const { data, error } = await bookingsTable().update({ order_id: orderId })
      .eq('id', bookingId).eq('status', 'pending').is('order_id', null).select('id').maybeSingle()
    if (!error && data?.id === bookingId) return true
  } catch { /* The write may already have committed. */ }
  try {
    const { data, error } = await bookingsTable().select('id').eq('id', bookingId)
      .eq('status', 'pending').eq('order_id', orderId).maybeSingle()
    return !error && data?.id === bookingId
  } catch {
    return false
  }
}

/** The paid holds an order is waiting to confirm (service-role; FAIL-SAFE to []). Read before the flip so
 *  confirmBookingByOrder announces only the rows it moved from pending to confirmed itself. */
async function readPendingHoldsByOrder(orderId: string): Promise<BookingRow[]> {
  for (const cols of [BOOKING_COLS_GUEST, BOOKING_COLS]) {
    try {
      const { data, error } = await bookingsTable()
        .select(cols)
        .eq('order_id', orderId)
        .eq('status', 'pending')
        .order('starts_at', { ascending: true })
      if (!error && data) return data
    } catch {
      /* a newer column missing, or no booking columns at all: try the next read */
    }
  }
  return []
}

/** Of the holds read before the flip, the ones that are confirmed now (service-role; FAIL-SAFE to []). */
async function readNowConfirmed(holds: BookingRow[]): Promise<BookingRow[]> {
  if (holds.length === 0) return []
  try {
    const { data, error } = await bookingsTable()
      .select(BOOKING_COLS)
      .in('id', holds.map((h) => h.id))
      .order('starts_at', { ascending: true })
    if (error || !data) return []
    const confirmed = new Set(data.filter((r) => r.status === 'confirmed').map((r) => r.id))
    return holds.filter((h) => confirmed.has(h.id))
  } catch {
    return []
  }
}

/** A confirmed paid hold as afterBookingPlaced takes it: the Space, the booker, and the service name. */
async function placedFromRow(row: BookingRow): Promise<{
  space: NonNullable<Awaited<ReturnType<typeof getSpaceById>>>
  placed: PlacedBooking
} | null> {
  const booker = bookerFromRow(row)
  const space = await getSpaceById(row.space_id)
  if (!booker || !space) return null
  const services = row.service_type_id ? await readServiceTypes(space.id, { activeOnly: false }) : []
  const serviceName = services.find((s) => s.id === row.service_type_id)?.name ?? null
  return {
    space,
    placed: { ok: true, bookingId: row.id, booker, startsAt: row.starts_at, endsAt: row.ends_at, serviceName },
  }
}

/** Confirm a pending paid hold. Strict recovery uses the order-locked authority RPC;
 * default/noncommerce callers retain their existing fail-soft behavior.
 *
 * BOOK-006: a settled paid booking is announced like a free one, exactly once. The holds waiting on this
 * order are read BEFORE the flip; after it, only those now confirmed are announced. A retried settle finds
 * nothing pending, so it sends nothing again. The announcement is best-effort and never fails the settle. */
export async function confirmBookingByOrder(orderId: string, opts?: { strict?: boolean }): Promise<void> {
  if (!orderId) return
  const waiting = await readPendingHoldsByOrder(orderId)
  try {
    if (opts?.strict) {
      // Narrow local adapter until approved073 is applied and public schema types are regenerated.
      const db = createAdminClient() as unknown as {
        rpc(name: 'confirm_paid_commerce_booking', args: { _order: string }): Promise<{ data: boolean | null; error: unknown }>
      }
      const { data, error } = await db.rpc('confirm_paid_commerce_booking', { _order: orderId })
      if (error) throw error
      if (data !== true) throw new Error('[booking] paid order refused confirmation')
    } else {
      await bookingsTable().update({ status: 'confirmed' }).eq('order_id', orderId).eq('status', 'pending')
    }
  } catch (error) {
    if (opts?.strict) throw error
    /* pre-migration / no linked booking: no-op */
    return
  }
  // The booker and the owner hear about it the way a free booking does: afterBookingPlaced sends
  // notifyBookingConfirmed (with the .ics), schedules the reminder, and logs the member's timeline.
  for (const row of await readNowConfirmed(waiting)) {
    try {
      const announce = await placedFromRow(row)
      if (announce) await afterBookingPlaced(announce.space, announce.placed)
    } catch (err) {
      console.error('[booking] paid booking confirmation notice failed', err)
    }
  }
}

/** Release the refunded/cancelled order slot; strict recovery callers propagate database failures. */
export async function cancelBookingByOrder(orderId: string, opts?: { strict?: boolean; pendingOnly?: boolean }): Promise<void> {
  if (!orderId) return
  try {
    const update = bookingsTable().update({ status: 'cancelled' }).eq('order_id', orderId)
    if (opts?.pendingOnly) update.eq('status', 'pending')
    const { error } = await update
    if (error && opts?.strict) {
      const message = typeof error === 'object' && 'message' in error ? String(error.message) : String(error)
      throw new Error(`[booking] cancel failed: ${message}`)
    }
    // BOOK-024: a cancelled paid booking's Zoom meeting goes too. Best-effort.
    if (!error && !opts?.pendingOnly) {
      await import('@/lib/spaces/booking-meeting')
        .then((m) => m.releaseOrderMeetings(orderId))
        .catch(() => {})
    }
  } catch (error) {
    if (opts?.strict) throw error
    /* fail-soft */
  }
}

/**
 * The owner's confirmed bookings (member name + service + time): upcoming ones, and BOOK-012 the past
 * PAST_BOOKING_DAYS days (marked `past`, with any no-show mark). Gated on canEditProfile (owner / admin /
 * editor). Resolves member display names and service names in batched lookups. FAIL-SAFE to [] for an
 * anonymous / unauthorized caller or any error.
 */
export async function listSpaceBookings(spaceId: string): Promise<SpaceBooking[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!space) return []
  const caps = await getSpaceCapabilities(space, caller?.id ?? null, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []
  return readSpaceBookingRows(spaceId)
}

/** How many bookings still ahead these people host here. NO caller check: getTeamHandover gates it.
 *  Null when it cannot be read, never zero. */
export async function countHostedBookings(spaceId: string, profileIds: string[]): Promise<number | null> {
  try {
    const { count, error } = await createAdminClient()
      .from('space_bookings')
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId)
      .in('host_profile_id', profileIds)
      .in('status', ['confirmed', 'pending'])
      .gt('ends_at', new Date().toISOString())
    return error ? null : count
  } catch {
    return null
  }
}

/** The same bookings with NO caller check, for the background calendar sync (SCAN-1473), which has no
 *  session and proved the Space's owner or admin itself (lib/cron/calendar-sync.ts). Read-only. */
export async function listSpaceBookingsForSync(spaceId: string): Promise<SpaceBooking[]> {
  return readSpaceBookingRows(spaceId)
}

async function readSpaceBookingRows(spaceId: string): Promise<SpaceBooking[]> {
  try {
    const nowMs = Date.now()
    const nowISO = new Date(nowMs).toISOString()
    const pastFromISO = new Date(nowMs - PAST_BOOKING_DAYS * 86_400_000).toISOString()
    const [confirmed, awaiting] = await Promise.all([
      readConfirmedBookings(spaceId, pastFromISO),
      // SCAN-834: a website guest's live hold shows too, marked as waiting on their click.
      readAwaitingGuestHolds(spaceId, nowISO),
    ])
    const awaitingIds = new Set(awaiting.map((r) => r.id))
    const rows = [...confirmed, ...awaiting].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    if (rows.length === 0) return []

    // Batch-resolve member display names (one query for all member bookers). A guest booking from the
    // website (LIVE-835) has no profile: it shows the name and email the guest gave.
    const ids = [...new Set(rows.flatMap((r) => [r.member_profile_id, r.host_profile_id].filter((id): id is string => !!id)))]
    const pastIds = rows.filter((r) => r.starts_at < nowISO).map((r) => r.id)
    const [names, services, noShows] = await Promise.all([
      readMemberNames(ids),
      rows.some((r) => r.service_type_id) ? readServiceTypes(spaceId, { activeOnly: false }) : Promise.resolve([]),
      readNoShowMarks(spaceId, pastIds),
    ])
    const serviceNames = new Map(services.map((s) => [s.id, s.name]))

    return rows.map((r) => ({
      id: r.id,
      spaceId: r.space_id,
      memberProfileId: r.member_profile_id,
      memberName: r.member_profile_id
        ? (names.get(r.member_profile_id) ?? 'A member')
        : r.guest_name?.trim() || 'A guest',
      guestEmail: r.member_profile_id ? null : (r.guest_email ?? null),
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      note: r.note,
      answers: parseAnswers(r.answers),
      awaitingGuestConfirmation: awaitingIds.has(r.id),
      serviceName: r.service_type_id ? (serviceNames.get(r.service_type_id) ?? null) : null,
      past: r.starts_at < nowISO,
      noShow: noShows.has(r.id),
      hostName: r.host_profile_id ? (names.get(r.host_profile_id) ?? 'A teammate') : null,
      meetingJoinUrl: r.meeting_join_url ?? null,
    }))
  } catch {
    return []
  }
}
