// BOOKING NOTIFICATIONS (1:1 booking lifecycle, ADR-605 P3). Confirmation (member + owner, with an
// .ics attachment), a scheduled reminder (a durable outbox job, idempotent), and cancellation notices.
// Server-only: reads through the service-role admin client and enqueues email via the existing spine
// (lib/email.ts + lib/queue/outbox.ts). Everything here is BEST-EFFORT: a mail hiccup never blocks or
// rolls back a booking, and every send respects global suppression inside sendRawEmail.
//
// The reminder is idempotent by DESIGN: the job carries only the booking id, and the handler re-reads
// the booking at fire time. If the booking is no longer 'confirmed' (cancelled, or replaced by a
// reschedule), the reminder simply no-ops. So a cancel / reschedule needs no job surgery: cancelling
// the booking cancels its reminder, and a reschedule enqueues a fresh reminder for the new booking.
//
// GUEST BOOKERS (LIVE-835). A booking from a Space website may have no member profile: the guest's own
// name and email stand in for it. Their mail goes to that address, and its link opens the website's Book
// page, never Frequency (owner ask 2026-10-07: "The website is stand alone"). The owner's copy is unchanged.

import { createAdminClient } from '@/lib/supabase/admin'
import { enqueue } from '@/lib/queue/outbox'
import { routeNotification } from '@/lib/notifications/router'
import {
  sendBookingConfirmationEmail,
  type BookerContact,
  sendGuestBookingConfirmEmail,
  sendBookingRequestOwnerEmail,
  buildBookingReminderEmail,
  buildBookingFollowUpEmail,
  sendBookingCancelledEmail,
  enqueueEmail,
  type BookingWhere,
} from '@/lib/email'
import { madeWithUrl } from '@/lib/marketing/made-with'
import { envString } from '@/lib/env/string'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
const REMINDER_LEAD_MS = 24 * 60 * 60 * 1000 // 24h before the session
// BOOK-014: a booking made inside 24 hours gets one short reminder an hour out instead, and only when that
// hour mark is still at least half an hour away (otherwise the confirmation is the reminder).
const SHORT_REMINDER_LEAD_MS = 60 * 60 * 1000
const SHORT_REMINDER_MIN_GAP_MS = 30 * 60 * 1000
export const BOOKING_REMINDER_KIND = 'booking_reminder'
/** BOOK-020: the outbox job that sends the follow-up after a session ends. */
export const BOOKING_FOLLOW_UP_KIND = 'booking_follow_up'

// A loose query surface for the not-yet-typed booking tables (ADR-246, mirroring lib/spaces/booking.ts):
// space_availability_schedules / space_availability / space_bookings are absent from the generated DB
// types, so reach them through an untyped cast.
type LooseQuery = {
  select: (cols: string) => LooseQuery
  eq: (col: string, val: unknown) => LooseQuery
  limit: (n: number) => LooseQuery
  order: (col: string, opts: { ascending: boolean }) => LooseQuery
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: unknown }>
}
function looseFrom(admin: Admin, table: string): LooseQuery {
  return (admin as unknown as { from: (t: string) => LooseQuery }).from(table)
}

/** The context a caller (createBooking / rescheduleBooking) already holds, so confirmation mail needs
 *  no re-read of the just-written row. */
interface BookingNotifyContext {
  bookingId: string
  spaceId: string
  spaceSlug: string
  spaceName: string
  ownerProfileId: string | null
  /** BOOK-019: the team member a by-turns booking was given to. They get the same work notice as the owner. */
  hostProfileId?: string | null
  /** Null for a guest booking (LIVE-835); `guest` then names who to mail. */
  memberProfileId: string | null
  memberName: string | null
  /** LIVE-835: a guest booker from the Space's website, mailed at the address they gave with a link to
   *  the website's Book page. Null for a member booking. */
  guest?: GuestRecipient | null
  startsAt: string
  endsAt: string
  serviceName: string | null
  /** BOOK-008: the calendar identity of this booking's invite. Omitted, it is read from the booking: the
   *  first booking of its rescheduled_from chain is the UID, and the chain's depth the SEQUENCE, so a moved
   *  booking updates the one calendar event instead of adding a second. */
  invite?: { uid: string; sequence: number } | null
}

/** A guest booker (LIVE-835): where their mail goes and the website link it carries. */
interface GuestRecipient {
  name: string
  email: string
  manageUrl: string
}

// ── helpers ─────────────────────────────────────────────────────────────────────────────────────

type Admin = ReturnType<typeof createAdminClient>

/** Resolve a profile's deliverable email + name (email lives on the auth user). Null when none. */
async function resolveRecipient(
  admin: Admin,
  profileId: string,
): Promise<{ email: string; name: string } | null> {
  try {
    const { data: profile } = await admin
      .from('profiles')
      .select('display_name, auth_user_id')
      .eq('id', profileId)
      .maybeSingle()
    const p = profile as { display_name: string | null; auth_user_id: string | null } | null
    if (!p?.auth_user_id) return null
    const {
      data: { user },
    } = await admin.auth.admin.getUserById(p.auth_user_id)
    if (!user?.email) return null
    return { email: user.email, name: p.display_name?.trim() || 'there' }
  } catch {
    return null
  }
}

/** The booker's mail address: the guest's own (LIVE-835), else the member profile's. Null when neither. */
async function bookerRecipient(
  admin: Admin,
  ctx: { memberProfileId: string | null; guest?: GuestRecipient | null },
): Promise<{ email: string; name: string } | null> {
  if (ctx.guest) return { email: ctx.guest.email, name: ctx.guest.name }
  return ctx.memberProfileId ? resolveRecipient(admin, ctx.memberProfileId) : null
}

function durationMinutes(startsAt: string, endsAt: string): number {
  const ms = new Date(endsAt).getTime() - new Date(startsAt).getTime()
  return Number.isFinite(ms) && ms > 0 ? Math.round(ms / 60000) : 30
}

/** Format a booking instant in a timezone, e.g. "Wed, Jul 22 · 7:00 AM PDT". Fail-safe to a plain UTC. */
function formatWhen(iso: string, timezone: string): string {
  try {
    return new Date(iso)
      .toLocaleString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: timezone,
        timeZoneName: 'short',
      })
      .replace(',', '')
      .replace(' at ', ' · ')
  } catch {
    return new Date(iso).toUTCString()
  }
}

// ── ICS (RFC 5545), inline attachment — no external hosting / auth ──────────────────────────────

function icsStamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    'T' +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    'Z'
  )
}
function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** The address a booking invite names as its ORGANIZER: the no-reply sender every booking email already
 *  comes from (lib/email.ts EMAIL_FROM), so a calendar never offers to write to a person's own inbox. */
function organizerAddress(): string {
  const from = envString('EMAIL_FROM', 'Frequency <noreply@send.frequencylocal.com>')
  const inside = /<([^<>\s]+@[^<>\s]+)>/.exec(from)?.[1] ?? (/^[^\s<>]+@[^\s<>]+$/.test(from.trim()) ? from.trim() : null)
  return inside ?? 'noreply@send.frequencylocal.com'
}

/** A CN parameter value: quoted, with the characters a quoted parameter cannot hold removed. */
function icsParam(s: string): string {
  return `"${s.replace(/["\r\n\\]/g, '').trim() || 'Frequency'}"`
}

/** Fold a content line at 75 octets (RFC 5545 3.1): CRLF plus one space before each continuation. */
function icsFold(line: string): string {
  if (Buffer.byteLength(line, 'utf-8') <= 75) return line
  const out: string[] = []
  let cur = ''
  for (const ch of line) {
    const limit = out.length === 0 ? 75 : 74
    if (Buffer.byteLength(cur + ch, 'utf-8') > limit) {
      out.push(cur)
      cur = ch
    } else cur += ch
  }
  if (cur) out.push(cur)
  return out.join('\r\n ')
}

/** What a booking invite says. `method` REQUEST adds or updates the event in the booker's calendar; CANCEL
 *  removes it. The UID must stay the same across a reschedule, and SEQUENCE must grow with every change. */
interface BookingIcsParams {
  method: 'REQUEST' | 'CANCEL'
  uid: string
  sequence: number
  startsAt: string
  endsAt: string
  summary: string
  url: string
  /** The Space, named as the organizer (the address is the no-reply sender). */
  organizerName: string
  /** The booker. Omitted when unknown. */
  attendee?: { name: string; email: string } | null
  /** Where it happens. Omitted when the service names no place yet (BOOK-010 adds one). */
  location?: string | null
}

/** A single-event VCALENDAR for a booking, as text. Pure. */
export function buildBookingIcs(params: BookingIcsParams): string {
  const cancel = params.method === 'CANCEL'
  const location = params.location?.trim()
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Frequency//Booking//EN',
    'CALSCALE:GREGORIAN',
    cancel ? 'METHOD:CANCEL' : 'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${params.uid}@frequency`,
    `SEQUENCE:${Math.max(0, Math.floor(params.sequence))}`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(new Date(params.startsAt))}`,
    `DTEND:${icsStamp(new Date(params.endsAt))}`,
    `SUMMARY:${icsEscape(params.summary)}`,
    `ORGANIZER;CN=${icsParam(params.organizerName)}:mailto:${organizerAddress()}`,
    ...(params.attendee
      ? [
          `ATTENDEE;CN=${icsParam(params.attendee.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=${cancel ? 'DECLINED' : 'ACCEPTED'};RSVP=FALSE:mailto:${params.attendee.email.replace(/[\s<>"]/g, '')}`,
        ]
      : []),
    ...(location ? [`LOCATION:${icsEscape(location)}`] : []),
    `URL:${icsEscape(params.url)}`,
    `STATUS:${cancel ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(icsFold).join('\r\n') + '\r\n'
}

/** The same invite as a base64 string ready to attach. Pure. */
function buildBookingIcsBase64(params: BookingIcsParams): string {
  return Buffer.from(buildBookingIcs(params), 'utf-8').toString('base64')
}

/** True when the runtime can format in `tz`. Local on purpose: this module is loaded by a sandboxed
 *  copy probe (scripts/probes/lifecycle-copy.mjs) whose reviewed-import list it must not grow. */
function usableZone(tz: string | null | undefined): tz is string {
  if (!tz || !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(tz)) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** The Space's booking timezone label source: the schedule tz, else the first window tz, else the
 *  Space's calendar zone (every Space carries one since LIVE-471's backfill), else UTC. BOOK-001: a stored value the runtime cannot resolve
 *  ("Pacific") is skipped, so a confirmation never prints a time in UTC by accident. */
async function bookingTimezone(admin: Admin, spaceId: string): Promise<string> {
  const candidates: Array<string | null | undefined> = []
  try {
    const { data: sched } = await looseFrom(admin, 'space_availability_schedules')
      .select('timezone')
      .eq('space_id', spaceId)
      .eq('active', true)
      .limit(1)
      .maybeSingle()
    candidates.push((sched as { timezone?: string } | null)?.timezone)
  } catch {
    /* fall through */
  }
  try {
    const { data: win } = await looseFrom(admin, 'space_availability')
      .select('timezone')
      .eq('space_id', spaceId)
      .limit(1)
      .maybeSingle()
    candidates.push((win as { timezone?: string } | null)?.timezone)
  } catch {
    /* fall through */
  }
  for (const tz of candidates) if (tz && usableZone(tz.trim())) return tz.trim()
  try {
    const { data: space } = await looseFrom(admin, 'spaces').select('time_zone').eq('id', spaceId).maybeSingle()
    const zone = (space as { time_zone?: string | null } | null)?.time_zone?.trim()
    return usableZone(zone) ? zone : 'UTC'
  } catch {
    return 'UTC'
  }
}

/** LIVE-3887: the Space's booking policy, for the booker's emails. '' when none or unreadable. Never throws.
 *  Read straight off `preferences.bookingPolicy`, which bookingPolicyPatch (lib/spaces/booking-terms.ts) already cleaned
 *  and capped on save; this module keeps its reviewed import closure (scripts/probes/lifecycle-copy.mjs, LIVE-1317). */
async function bookingPolicyOf(admin: Admin, spaceId: string): Promise<string> {
  try {
    const { data } = await looseFrom(admin, 'spaces').select('preferences').eq('id', spaceId).maybeSingle()
    const prefs = (data as { preferences?: unknown } | null)?.preferences
    const policy = prefs && typeof prefs === 'object' ? (prefs as Record<string, unknown>).bookingPolicy : null
    return typeof policy === 'string' ? policy.trim().slice(0, 800) : ''
  } catch {
    return ''
  }
}

// ── BOOK-008 / BOOK-014: what a booking's mail needs that its caller may not hold ─────────────────

/** The calendar identity of a booking's invite: the first booking of its rescheduled_from chain is the UID,
 *  and how many moves led here is the SEQUENCE. A database without the column (or any read miss) gives the
 *  booking's own id at SEQUENCE 0, which is what every invite said before. */
async function inviteIdentity(admin: Admin, bookingId: string): Promise<{ uid: string; sequence: number }> {
  let uid = bookingId
  let sequence = 0
  const seen = new Set([bookingId])
  try {
    for (let hop = 0; hop < 25; hop++) {
      const { data, error } = await looseFrom(admin, 'space_bookings').select('id, rescheduled_from').eq('id', uid).maybeSingle()
      const prev = !error && typeof data?.rescheduled_from === 'string' ? data.rescheduled_from : null
      if (!prev || seen.has(prev)) break
      seen.add(prev)
      uid = prev
      sequence++
    }
  } catch {
    /* keep what was read so far */
  }
  return { uid, sequence }
}

/** A service's name by id, active or not. Null when there is none to name. */
async function serviceNameOf(admin: Admin, serviceTypeId: unknown): Promise<string | null> {
  if (typeof serviceTypeId !== 'string' || !serviceTypeId) return null
  try {
    const { data } = await looseFrom(admin, 'space_service_types').select('name').eq('id', serviceTypeId).maybeSingle()
    const name = data?.name
    return typeof name === 'string' && name.trim() ? name.trim() : null
  } catch {
    return null
  }
}

/** BOOK-010: where a service happens, by id. Null when none is set, or before the location columns exist. */
async function serviceWhereOf(admin: Admin, serviceTypeId: unknown): Promise<BookingWhere | null> {
  if (typeof serviceTypeId !== 'string' || !serviceTypeId) return null
  try {
    const { data, error } = await looseFrom(admin, 'space_service_types')
      .select('location_kind, location_value')
      .eq('id', serviceTypeId)
      .maybeSingle()
    if (error || !data) return null
    const kind = data.location_kind
    const value = typeof data.location_value === 'string' ? data.location_value.trim() : ''
    if ((kind !== 'in_person' && kind !== 'phone' && kind !== 'video') || !value) return null
    return { kind, value }
  } catch {
    return null
  }
}

/** BOOK-024: where a booking happens. Its own Zoom meeting first (made by lib/spaces/booking-meeting.ts),
 *  else the service's location. A database without the meeting columns reads as no meeting. */
async function bookingWhereOf(admin: Admin, bookingId: string | null | undefined, serviceTypeId: unknown): Promise<BookingWhere | null> {
  if (bookingId) {
    try {
      const { data, error } = await looseFrom(admin, 'space_bookings').select('meeting_join_url').eq('id', bookingId).maybeSingle()
      const url = !error && typeof data?.meeting_join_url === 'string' ? data.meeting_join_url.trim() : ''
      if (/^https:\/\/\S+$/i.test(url)) return { kind: 'video', value: url }
    } catch {
      /* fall through to the service's own location */
    }
  }
  return serviceWhereOf(admin, serviceTypeId)
}

/** The service a booking is for, by booking id. Null on any miss. */
async function bookingServiceId(admin: Admin, bookingId: string | null | undefined): Promise<string | null> {
  if (!bookingId) return null
  try {
    const { data } = await looseFrom(admin, 'space_bookings').select('service_type_id').eq('id', bookingId).maybeSingle()
    return typeof data?.service_type_id === 'string' ? data.service_type_id : null
  } catch {
    return null
  }
}

/** The cancelled booking a notice is about, when the caller did not name it: the newest cancelled booking of
 *  this booker at this start on this Space. Null on any miss (the notice then goes without a calendar file). */
async function findCancelledBooking(
  admin: Admin,
  ctx: { spaceId: string; startsAt: string; memberProfileId: string | null; guest?: GuestRecipient | null },
): Promise<Record<string, unknown> | null> {
  try {
    let q = looseFrom(admin, 'space_bookings')
      .select('id, ends_at, service_type_id, host_profile_id')
      .eq('space_id', ctx.spaceId)
      .eq('starts_at', ctx.startsAt)
      .eq('status', 'cancelled')
    if (ctx.memberProfileId) q = q.eq('member_profile_id', ctx.memberProfileId)
    else if (ctx.guest) q = q.eq('guest_email', ctx.guest.email)
    else return null
    const { data, error } = await q.order('cancelled_at', { ascending: false }).limit(1).maybeSingle()
    return error ? null : data
  } catch {
    return null
  }
}

/** BOOK-035: the answers the booker gave (phone first, flagged for a call link), for the owner's notices.
 *  Read straight from the stored labeled jsonb. [] on any miss, a booking without answers, or no id. */
async function bookerAnswersOf(admin: Admin, bookingId: string | null | undefined): Promise<BookerContact['answers']> {
  if (!bookingId) return []
  try {
    const { data, error } = await looseFrom(admin, 'space_bookings').select('answers').eq('id', bookingId).maybeSingle()
    if (error || !Array.isArray(data?.answers)) return []
    const out: BookerContact['answers'] = []
    for (const raw of data.answers as unknown[]) {
      if (!raw || typeof raw !== 'object') continue
      const o = raw as Record<string, unknown>
      const label = typeof o.label === 'string' ? o.label.trim() : ''
      const value = typeof o.value === 'string' ? o.value.trim() : ''
      if (!label || !value) continue
      // The same test as isPhoneAnswer (lib/spaces/booking-format.ts), kept inline: this module's import set is
      // pinned by the lifecycle-copy probe (LIVE-1317), which loads it in isolation.
      const phone = o.id === 'phone' || /\b(phone|mobile|cell)\b/i.test(label)
      out.push({ label, value, phone })
      if (out.length >= 20) break
    }
    return [...out.filter((a) => a.phone), ...out.filter((a) => !a.phone)]
  } catch {
    return []
  }
}

/** BOOK-009: the zone the booker's browser reported when they booked, or null (none stored, not a zone
 *  this runtime can format, or a database without the column). The booker's own emails use it; the
 *  owner's keep the Space's zone. Fail-soft: any error reads as null. */
async function bookerZoneOf(admin: Admin, bookingId: string | null | undefined): Promise<string | null> {
  if (!bookingId) return null
  try {
    const { data, error } = await looseFrom(admin, 'space_bookings')
      .select('booker_time_zone')
      .eq('id', bookingId)
      .maybeSingle()
    const zone = !error && typeof data?.booker_time_zone === 'string' ? data.booker_time_zone.trim() : ''
    return usableZone(zone) ? zone : null
  } catch {
    return null
  }
}

// ── public: confirmation, reminder scheduling, cancellation ─────────────────────────────────────

/** Send the confirmation email to the member (with .ics) and the owner. Best-effort; never throws. */
export async function notifyBookingConfirmed(ctx: BookingNotifyContext): Promise<void> {
  try {
    const admin = createAdminClient()
    const tz = await bookingTimezone(admin, ctx.spaceId)
    const whenAbsolute = formatWhen(ctx.startsAt, tz)
    // BOOK-009: the booker reads the time in their own zone; the owner keeps the Space's.
    const bookerZone = await bookerZoneOf(admin, ctx.bookingId)
    const bookerWhen = bookerZone ? formatWhen(ctx.startsAt, bookerZone) : whenAbsolute
    const mins = durationMinutes(ctx.startsAt, ctx.endsAt)
    const manageUrl = `${APP_URL}/spaces/${ctx.spaceSlug}/book`
    const member = await bookerRecipient(admin, ctx)
    // BOOK-008: an invite, not a published copy. Same UID across a move, a higher SEQUENCE each time.
    const invite = ctx.invite ?? (await inviteIdentity(admin, ctx.bookingId))
    // BOOK-010: where it happens, in the email and as the invite's LOCATION.
    const where = await bookingWhereOf(admin, ctx.bookingId, await bookingServiceId(admin, ctx.bookingId))
    const inviteBase = {
      method: 'REQUEST' as const,
      uid: invite.uid,
      sequence: invite.sequence,
      startsAt: ctx.startsAt,
      endsAt: ctx.endsAt,
      summary: ctx.serviceName ?? `Session with ${ctx.spaceName}`,
      organizerName: ctx.spaceName,
      attendee: member,
      location: where?.value ?? null,
    }
    const icsBase64 = buildBookingIcsBase64({ ...inviteBase, url: manageUrl })
    if (member) {
      await sendBookingConfirmationEmail({
        to: member.email,
        recipientName: member.name,
        audience: 'member',
        recipientIsGuest: !!ctx.guest,
        spaceName: ctx.spaceName,
        serviceName: ctx.serviceName,
        where,
        whenAbsolute: bookerWhen,
        durationMinutes: mins,
        otherPartyName: ctx.spaceName,
        manageUrl: ctx.guest?.manageUrl ?? manageUrl,
        // LIVE-3887: the booker's copy repeats the Space's policy. The owner wrote it, so theirs does not.
        policy: await bookingPolicyOf(admin, ctx.spaceId),
        // A guest's calendar entry links back to the website, like their email.
        icsBase64: ctx.guest
          ? buildBookingIcsBase64({ ...inviteBase, url: ctx.guest.manageUrl })
          : icsBase64,
        // The customer's copy carries the mark (LIVE-804); the owner's is a work notice and does not.
        madeWith: { label: 'Made with Frequency', url: madeWithUrl('booking-email', APP_URL) },
      })
    }
    // BOOK-035: the owner's copy says how to reach the booker: the guest's email, their phone, their answers.
    const contact: BookerContact = { email: ctx.guest?.email ?? null, answers: await bookerAnswersOf(admin, ctx.bookingId) }
    // The owner, and (BOOK-019) the host the booking was given to when that is someone else.
    const team = [...new Set([ctx.ownerProfileId, ctx.hostProfileId ?? null])].filter((id): id is string => !!id && id !== ctx.memberProfileId)
    for (const teamId of team) {
      const owner = await resolveRecipient(admin, teamId)
      if (owner) {
        await sendBookingConfirmationEmail({
          to: owner.email,
          recipientName: owner.name,
          audience: 'owner',
          spaceName: ctx.spaceName,
          serviceName: ctx.serviceName,
          where,
          whenAbsolute,
          durationMinutes: mins,
          // A guest's address (and phone) now print on their own lines below (BOOK-035), so the name stands alone.
          otherPartyName: ctx.guest ? ctx.guest.name : (ctx.memberName ?? member?.name ?? 'A member'),
          manageUrl,
          icsBase64,
          contact,
        })
      }
      // BOOK-026: the same news on the bell, so a booking never lives only in an inbox.
      await ringBookingBell(teamId, {
        kind: 'confirmed',
        actorId: ctx.memberProfileId,
        who: ctx.guest ? ctx.guest.name : null,
        serviceName: ctx.serviceName,
        when: whenAbsolute,
        spaceSlug: ctx.spaceSlug,
        spaceId: ctx.spaceId,
      })
    }
  } catch (err) {
    console.error('[booking-notify] confirm failed', err)
  }
}

/** BOOK-026: one bell row for a booking, to one teammate. A guest has no profile, so the sentence names
 *  them; a member is the row's actor, whose name the bell prints first. Best-effort; never throws. */
async function ringBookingBell(
  profileId: string,
  b: {
    kind: 'requested' | 'confirmed' | 'cancelled'
    actorId: string | null
    who: string | null
    serviceName: string | null
    when: string
    spaceSlug: string
    spaceId: string
  },
): Promise<void> {
  try {
    await routeNotification('booking.owner', { profileId }, b)
  } catch (err) {
    console.error('[booking-notify] booking bell failed', err)
  }
}

/** BOOK-026: a website guest is holding a time until they click their confirm link. Tell the owner and
 *  the host now, by email and on the bell, with the address the guest typed. Before this they heard
 *  nothing until the click, so a guest whose confirm email bounced (a typo) was lost without a trace.
 *  Best-effort; never throws. */
export async function notifyHostsBookingRequested(ctx: {
  spaceId: string
  spaceSlug: string
  spaceName: string
  ownerProfileId: string | null
  hostProfileId: string | null
  guest: { name: string; email: string }
  startsAt: string
  endsAt: string
  serviceName: string | null
  holdMinutes: number
  /** BOOK-035: the held booking, so the notice can print the phone and answers the guest gave. */
  bookingId?: string | null
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const tz = await bookingTimezone(admin, ctx.spaceId)
    const whenAbsolute = formatWhen(ctx.startsAt, tz)
    const answers = await bookerAnswersOf(admin, ctx.bookingId)
    const team = [...new Set([ctx.ownerProfileId, ctx.hostProfileId])].filter((id): id is string => !!id)
    for (const teamId of team) {
      const owner = await resolveRecipient(admin, teamId)
      if (owner) {
        await sendBookingRequestOwnerEmail({
          to: owner.email,
          recipientName: owner.name,
          spaceName: ctx.spaceName,
          serviceName: ctx.serviceName,
          whenAbsolute,
          durationMinutes: durationMinutes(ctx.startsAt, ctx.endsAt),
          guestName: ctx.guest.name,
          guestEmail: ctx.guest.email,
          holdMinutes: ctx.holdMinutes,
          bookingsUrl: `${APP_URL}/spaces/${ctx.spaceSlug}/settings/offerings?tab=bookings`,
          answers,
        })
      }
      await ringBookingBell(teamId, {
        kind: 'requested',
        actorId: null,
        who: ctx.guest.name,
        serviceName: ctx.serviceName,
        when: whenAbsolute,
        spaceSlug: ctx.spaceSlug,
        spaceId: ctx.spaceId,
      })
    }
  } catch (err) {
    console.error('[booking-notify] booking request notice failed', err)
  }
}

/** SCAN-834: the one email a website guest's HOLD sends, before anything is confirmed: the link that
 *  proves the address they typed. No .ics, no owner copy, no reminder; those follow the click. Best-effort;
 *  never throws. */
export async function notifyGuestBookingHold(ctx: {
  spaceId: string
  spaceName: string
  guest: { name: string; email: string }
  startsAt: string
  endsAt: string
  serviceName: string | null
  confirmUrl: string
  holdMinutes: number
  /** BOOK-009: the guest's browser zone, already checked; null falls back to the Space's. */
  bookerTimeZone?: string | null
}): Promise<void> {
  try {
    const admin = createAdminClient()
    const tz = usableZone(ctx.bookerTimeZone ?? null)
      ? (ctx.bookerTimeZone as string)
      : await bookingTimezone(admin, ctx.spaceId)
    await sendGuestBookingConfirmEmail({
      to: ctx.guest.email,
      guestName: ctx.guest.name,
      spaceName: ctx.spaceName,
      serviceName: ctx.serviceName,
      whenAbsolute: formatWhen(ctx.startsAt, tz),
      durationMinutes: durationMinutes(ctx.startsAt, ctx.endsAt),
      confirmUrl: ctx.confirmUrl,
      holdMinutes: ctx.holdMinutes,
      policy: await bookingPolicyOf(admin, ctx.spaceId),
    })
  } catch (err) {
    console.error('[booking-notify] guest hold email failed', err)
  }
}

/** Enqueue a durable reminder job for `startsAt - lead`. Idempotent by design (the handler re-checks
 *  the booking status). Best-effort; never throws back into the booking flow. */
export async function scheduleBookingReminder(bookingId: string, startsAt: string): Promise<void> {
  try {
    const startMs = new Date(startsAt).getTime()
    if (!Number.isFinite(startMs)) return
    const fireMs = startMs - REMINDER_LEAD_MS
    // BOOK-014: booked inside 24 hours, the confirmation that just went out already says when. A reminder
    // now would only repeat it, so send one an hour out instead, if that is still a while away.
    if (fireMs <= Date.now()) {
      const shortMs = startMs - SHORT_REMINDER_LEAD_MS
      if (shortMs - Date.now() < SHORT_REMINDER_MIN_GAP_MS) return
      await enqueue(BOOKING_REMINDER_KIND, { bookingId }, { runAfter: new Date(shortMs) })
      return
    }
    await enqueue(BOOKING_REMINDER_KIND, { bookingId }, { runAfter: new Date(fireMs) })
  } catch (err) {
    console.error('[booking-notify] schedule reminder failed', err)
  }
}

/** Send a cancellation notice to the member or guest (and the owner). Best-effort; never throws. */
export async function notifyBookingCancelled(
  ctx: Pick<
    BookingNotifyContext,
    | 'spaceId'
    | 'spaceSlug'
    | 'spaceName'
    | 'ownerProfileId'
    | 'memberProfileId'
    | 'memberName'
    | 'guest'
    | 'startsAt'
    | 'serviceName'
  > & {
    /** BOOK-008: the cancelled booking and its end, for the calendar file that removes it. Omitted, the
     *  booking is looked up by who booked it and when. */
    bookingId?: string | null
    endsAt?: string | null
    /** The teammate the booking was given to (BOOK-019). Omitted, it is read off the cancelled booking. */
    hostProfileId?: string | null
    /** Who pressed cancel. They know already, so their own bell stays quiet. */
    cancelledBy?: string | null
  },
  reason: string | null,
): Promise<void> {
  try {
    const admin = createAdminClient()
    const tz = await bookingTimezone(admin, ctx.spaceId)
    const whenAbsolute = formatWhen(ctx.startsAt, tz)
    const bookUrl = `${APP_URL}/spaces/${ctx.spaceSlug}/book`

    // BOOK-008 / BOOK-014: name the service and remove the calendar event, even when the caller named neither.
    const found =
      ctx.bookingId && ctx.endsAt && ctx.serviceName && ctx.hostProfileId !== undefined ? null : await findCancelledBooking(admin, ctx)
    const bookingId = ctx.bookingId ?? (typeof found?.id === 'string' ? found.id : null)
    const endsAt = ctx.endsAt ?? (typeof found?.ends_at === 'string' ? found.ends_at : null)
    const serviceName = ctx.serviceName ?? (await serviceNameOf(admin, found?.service_type_id))

    const member = await bookerRecipient(admin, ctx)
    // BOOK-009: the booker reads the time in their own zone; the owner keeps the Space's.
    const bookerZone = await bookerZoneOf(admin, bookingId)
    const bookerWhen = bookerZone ? formatWhen(ctx.startsAt, bookerZone) : whenAbsolute
    let icsBase64: string | null = null
    if (bookingId) {
      const invite = await inviteIdentity(admin, bookingId)
      icsBase64 = buildBookingIcsBase64({
        method: 'CANCEL',
        uid: invite.uid,
        // One past the invite it replaces, so the calendar takes the cancel over the last update.
        sequence: invite.sequence + 1,
        startsAt: ctx.startsAt,
        endsAt: endsAt ?? ctx.startsAt,
        summary: serviceName ?? `Session with ${ctx.spaceName}`,
        url: bookUrl,
        organizerName: ctx.spaceName,
        attendee: member,
        location: null,
      })
    }
    if (member) {
      await sendBookingCancelledEmail({
        to: member.email,
        recipientName: member.name,
        audience: 'member',
        recipientIsGuest: !!ctx.guest,
        spaceName: ctx.spaceName,
        serviceName,
        whenAbsolute: bookerWhen,
        reason,
        bookUrl: ctx.guest?.manageUrl ?? bookUrl,
        icsBase64,
      })
    }
    // The owner, and the host the booking was given to: whoever was told it was booked is told it is off.
    const hostId = ctx.hostProfileId ?? (typeof found?.host_profile_id === 'string' ? found.host_profile_id : null)
    const team = [...new Set([ctx.ownerProfileId, hostId])].filter((id): id is string => !!id && id !== ctx.memberProfileId)
    for (const teamId of team) {
      const owner = await resolveRecipient(admin, teamId)
      if (owner) {
        await sendBookingCancelledEmail({
          to: owner.email,
          recipientName: owner.name,
          audience: 'owner',
          spaceName: ctx.spaceName,
          serviceName,
          whenAbsolute,
          reason,
          bookUrl,
          icsBase64,
        })
      }
      if (teamId === ctx.cancelledBy) continue
      // The bell too, as when it was booked. Cancelled by the team, the row must not read as the booker's doing.
      const byBooker = !ctx.cancelledBy || ctx.cancelledBy === ctx.memberProfileId
      await ringBookingBell(teamId, {
        kind: 'cancelled',
        actorId: byBooker ? ctx.memberProfileId : (ctx.cancelledBy ?? null),
        who: byBooker && ctx.guest ? ctx.guest.name : null,
        serviceName,
        when: whenAbsolute,
        spaceSlug: ctx.spaceSlug,
        spaceId: ctx.spaceId,
      })
    }
  } catch (err) {
    console.error('[booking-notify] cancel failed', err)
  }
}

// ── outbox handler: the scheduled reminder ──────────────────────────────────────────────────────

/** The `booking_reminder` outbox handler. Re-reads the booking; a no-op unless it is still confirmed
 *  and in the future. Idempotent (a cancelled / rescheduled booking sends nothing). */
export async function runBookingReminder(payload: Record<string, unknown>): Promise<void> {
  const bookingId = typeof payload.bookingId === 'string' ? payload.bookingId : null
  if (!bookingId) return
  const admin = createAdminClient()

  // LIVE-835: read the guest columns too; a database without them falls back to the member-only read.
  // BOOK-014 / BOOK-007: the service (to name it) and the guest's secret (for their manage link) ride first.
  const baseCols = 'id, space_id, member_profile_id, starts_at, ends_at, status'
  let read = await looseFrom(admin, 'space_bookings')
    .select(`${baseCols}, service_type_id, guest_name, guest_email, guest_confirm_token`)
    .eq('id', bookingId)
    .maybeSingle()
  if (read.error)
    read = await looseFrom(admin, 'space_bookings')
      .select(`${baseCols}, guest_name, guest_email`)
      .eq('id', bookingId)
      .maybeSingle()
  if (read.error) read = await looseFrom(admin, 'space_bookings').select(baseCols).eq('id', bookingId).maybeSingle()
  const booking = read.data as {
    id: string
    space_id: string
    member_profile_id: string | null
    guest_name?: string | null
    guest_email?: string | null
    guest_confirm_token?: string | null
    service_type_id?: string | null
    starts_at: string
    ends_at: string
    status: string
  } | null
  if (!booking || booking.status !== 'confirmed') return // cancelled / rescheduled: nothing to send
  if (new Date(booking.starts_at).getTime() <= Date.now()) return // already started: skip

  const { data: spaceRow } = await admin
    .from('spaces')
    .select('name, brand_name, slug, domain')
    .eq('id', booking.space_id)
    .maybeSingle()
  const space = spaceRow as { name: string; brand_name: string | null; slug: string; domain: string | null } | null
  if (!space) return
  const spaceName = space.brand_name?.trim() || space.name

  // BOOK-009: a reminder only ever goes to the booker, so it states their own zone when they gave one.
  const tz = (await bookerZoneOf(admin, booking.id)) ?? (await bookingTimezone(admin, booking.space_id))
  const serviceName = await serviceNameOf(admin, booking.service_type_id)
  const where = await bookingWhereOf(admin, booking.id, booking.service_type_id)

  // A guest booker (LIVE-835) has no profile for the notification router's gate: the reminder is the
  // same transactional email, enqueued straight onto the outbox (sendRawEmail still honours global
  // suppression), and its link opens the Space website's Book page.
  if (!booking.member_profile_id) {
    if (!booking.guest_name || !booking.guest_email) return
    // BOOK-007: the link opens the guest's manage page (cancel or move), else the Book page.
    const { siteBookUrl, siteManageBookingUrl } = await import('@/lib/sites/site-booking')
    const site = { id: booking.space_id, slug: space.slug, domain: space.domain }
    const token = booking.guest_confirm_token
    await enqueueEmail(
      buildBookingReminderEmail({
        to: booking.guest_email,
        recipientName: booking.guest_name,
        spaceName,
        serviceName,
        where,
        whenAbsolute: formatWhen(booking.starts_at, tz),
        manageUrl: token ? await siteManageBookingUrl(site, token) : await siteBookUrl(site),
      }),
    )
    return
  }

  const member = await resolveRecipient(admin, booking.member_profile_id)
  if (!member) return

  // Route through the notification registry (ADR-627): the 'booking.reminder' type is
  // transactional email, so the gate only weighs global suppression (no consent/pref) — the
  // same guard sendRawEmail applied before, now uniform + declarative. The email is rendered
  // from the existing template and handed to the router to transport durably.
  await routeNotification(
    'booking.reminder',
    { profileId: booking.member_profile_id, email: member.email },
    {
      email: buildBookingReminderEmail({
        to: member.email,
        recipientName: member.name,
        spaceName,
        serviceName,
        where,
        whenAbsolute: formatWhen(booking.starts_at, tz),
        manageUrl: `${APP_URL}/spaces/${space.slug}/book`,
      }),
    },
  )
}

// ── outbox handler: the follow-up after a session (BOOK-020) ────────────────────────────────────

/** Enqueue the follow-up for a couple of hours after the session ends. One job per booking (the dedupe
 *  key), and the handler re-reads the booking, so a cancel or a reschedule needs no job surgery.
 *  Best-effort; never throws back into the booking flow. */
export async function scheduleBookingFollowUp(bookingId: string, endsAt: string): Promise<void> {
  try {
    const { followUpRunAt } = await import('@/lib/spaces/booking-follow-up')
    const runAfter = followUpRunAt(endsAt)
    if (!runAfter) return
    await enqueue(BOOKING_FOLLOW_UP_KIND, { bookingId }, { runAfter, dedupeKey: `booking_follow_up:${bookingId}` })
  } catch (err) {
    console.error('[booking-notify] schedule follow-up failed', err)
  }
}

/** The `booking_follow_up` outbox handler: thanks, a book-again link for the same service and a review ask.
 *  Sends nothing unless the booking is still confirmed, the session is over, the owner left the follow-up
 *  on and did not mark a no-show. It is a lifecycle email (rank 2, lib/lifecycle/registry.ts), so it is
 *  reserved against the person's one a day and three a week first, and a held one is dropped, not retried:
 *  a thank-you that arrives days late is worse than none. Consent: a member's lifecycle switch and their
 *  mute of this Space; a guest's contact lane. Every copy carries the one-click unsubscribe. */
export async function runBookingFollowUp(payload: Record<string, unknown>): Promise<void> {
  const bookingId = typeof payload.bookingId === 'string' ? payload.bookingId : null
  if (!bookingId) return
  const admin = createAdminClient()
  // The follow-up's own dependencies load here, on the one path that needs them, so the module's static
  // imports (which the email consequence probe pins) stay as they were.
  const [rules, cap, gateMod, consent, tokens, siteBooking, interactions] = await Promise.all([
    import('@/lib/spaces/booking-follow-up'),
    import('@/lib/lifecycle/cap-io'),
    import('@/lib/comms/send-gate'),
    import('@/lib/crm/contact-consent'),
    import('@/lib/unsubscribe-tokens'),
    import('@/lib/sites/site-booking'),
    import('@/lib/crm/interactions'),
  ])

  const read = await looseFrom(admin, 'space_bookings')
    .select('id, space_id, member_profile_id, starts_at, ends_at, status, service_type_id, guest_name, guest_email')
    .eq('id', bookingId)
    .maybeSingle()
  const booking = read.data as {
    id: string
    space_id: string
    member_profile_id: string | null
    guest_name: string | null
    guest_email: string | null
    service_type_id: string | null
    starts_at: string
    ends_at: string
    status: string
  } | null
  if (!booking) return

  const spaceRead = await looseFrom(admin, 'spaces')
    .select('name, brand_name, slug, domain, owner_profile_id, preferences')
    .eq('id', booking.space_id)
    .maybeSingle()
  const space = spaceRead.data as {
    name: string
    brand_name: string | null
    slug: string
    domain: string | null
    owner_profile_id: string | null
    preferences: unknown
  } | null
  if (!space) return
  const settings = rules.readFollowUpSettings(space.preferences)

  // BOOK-012: an owner's no-show mark is a timeline entry keyed per booking. Someone who did not come is
  // not thanked for coming.
  const noShowRead = await looseFrom(admin, 'contact_interactions')
    .select('id')
    .eq('space_id', booking.space_id)
    .eq('idempotency_key', `booking_no_show:${booking.id}`)
    .limit(1)
    .maybeSingle()
  if (noShowRead.error) throw new Error('booking follow-up: the no-show read failed') // retried by the queue
  const skip = rules.followUpSkipReason({ status: booking.status, endsAt: booking.ends_at, enabled: settings.enabled, noShow: !!noShowRead.data })
  if (skip) return

  const spaceName = space.brand_name?.trim() || space.name
  const member = booking.member_profile_id ? await resolveRecipient(admin, booking.member_profile_id) : null
  const recipient = booking.member_profile_id
    ? member
    : booking.guest_email && booking.guest_name
      ? { email: booking.guest_email, name: booking.guest_name }
      : null
  if (!recipient) return

  // Consent, before anything is reserved. Fail-closed: a read error denies the send.
  // The contact lane first, for everyone: it is what the "Stop these follow-ups" link switches off. Then, for a
  // member, their own lifecycle switch and their mute of this Space.
  if (!(await consent.canEmailContact(recipient.email, 'transactional', booking.space_id)).allowed) return
  if (booking.member_profile_id) {
    const gate = await gateMod.resolveSendGate(booking.member_profile_id, 'email', 'lifecycle', {
      email: recipient.email,
      subject: { subjectType: 'space', subjectId: booking.space_id },
    })
    if (!gate.allowed) return
  }

  const dedupeKey = `booking_follow_up:${booking.id}`
  const reservation = await cap.reserveLifecycleSend(admin, {
    recipient: recipient.email,
    profileId: booking.member_profile_id,
    kind: 'booking_follow_up',
    dedupeKey,
  })
  if (reservation === 'error') throw new Error('booking follow-up: the cap could not be read') // retried by the queue
  if (reservation !== 'reserved') return // capped (dropped on purpose) or already sent

  const serviceName = await serviceNameOf(admin, booking.service_type_id)
  try {
    const bookUrl = booking.member_profile_id
      ? `${APP_URL}/spaces/${space.slug}/book`
      : await siteBooking.siteBookUrl({ id: booking.space_id, slug: space.slug, domain: space.domain })
    await enqueueEmail(
      buildBookingFollowUpEmail({
        to: recipient.email,
        recipientName: recipient.name,
        spaceName,
        serviceName,
        note: settings.note,
        bookAgainUrl: rules.bookAgainUrl(bookUrl, booking.service_type_id),
        reviewUrl: `${APP_URL}/spaces/${space.slug}/reviews`,
        unsubscribeUrl: tokens.buildSpaceUnsubscribeUrl({ baseUrl: APP_URL, spaceId: booking.space_id, email: recipient.email }),
      }),
      { dedupeKey },
    )
  } catch (err) {
    // EMAIL-061: the cap is not spent on an email that never left.
    await cap.releaseLifecycleSend(admin, dedupeKey)
    throw err
  }

  // The owner's record of the person shows the follow-up went out (members only: a guest has no timeline).
  await interactions.recordSpaceMemberActivity({
    spaceId: booking.space_id,
    spaceOwnerProfileId: space.owner_profile_id,
    memberProfileId: booking.member_profile_id,
    channel: 'email',
    direction: 'outbound',
    summary: `Follow-up sent after ${serviceName ?? 'a session'}: thanks, book again, review`,
    idempotencyKey: dedupeKey,
    metadata: { kind: 'booking_follow_up', bookingId: booking.id },
  })
}

