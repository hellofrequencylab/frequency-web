'use server'

// THE CLIENT-CALLABLE SERVER ACTIONS for 1:1 booking (ENTITY-SPACES-SYSTEM section 2.4, booking v1).
//
// A 'use server' module may export ONLY async functions, so it cannot also hold the pure slot math
// or the shared types. Those live in lib/spaces/booking.ts (no directive: pure helpers + IO + the
// action implementations + types, all unit-testable). This thin file is the seam the CLIENT
// surfaces import, so the mutations cross the network boundary as proper Server Actions:
//   booking-availability-form.tsx -> setSpaceAvailability
//   booking-picker.tsx            -> createBooking
//   booking-cancel-button.tsx     -> cancelBooking
//   booking-no-show-button.tsx    -> markBookingNoShow / undoBookingNoShow (BOOK-012)
//   the website's Book page       -> listGuestOpenSlotsAction / createGuestBookingAction (LIVE-835)
//   the website's confirm page    -> confirmGuestBookingFormAction (SCAN-834, SCAN-858)
//   the guest's manage page       -> list/cancel/rescheduleGuestBooking*Action (BOOK-007)
//
// SERVER components (booking-member, booking-owner-list, the pages) import the READ actions
// (listOpenSlots / listSpaceBookings / listSpaceAvailability / getSpaceBookingTimezone) directly
// from lib/spaces/booking.ts: they never cross a client boundary, so they need no wrapper. The
// authorization + validation all live in the implementations; these wrappers just re-expose them.

import { headers } from 'next/headers'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { rateLimitOk } from '@/lib/rate-limit'
import {
  cancelGuestBookingByToken,
  listGuestRescheduleSlots,
  rescheduleGuestBookingByToken,
} from '@/lib/spaces/booking-guest-manage'
import {
  setSpaceAvailability as setSpaceAvailabilityImpl,
  setSpaceServiceTypes as setSpaceServiceTypesImpl,
  setSpaceSchedule as setSpaceScheduleImpl,
  setBookingFollowUp as setBookingFollowUpImpl,
  setBookingPolicy as setBookingPolicyImpl,
  setServiceHosts as setServiceHostsImpl,
  listOpenSlots as listOpenSlotsImpl,
  createBooking as createBookingImpl,
  rescheduleBooking as rescheduleBookingImpl,
  cancelBooking as cancelBookingImpl,
  markBookingNoShow as markBookingNoShowImpl,
  undoBookingNoShow as undoBookingNoShowImpl,
  startServiceDeposit as startServiceDepositImpl,
  type DepositCheckoutStart,
  listPublicOpenSlots,
  createGuestBooking as createGuestBookingImpl,
  confirmGuestBooking as confirmGuestBookingImpl,
  getPublicSpaceBookingTimezone,
  type GuestConfirmFormState,
  type GuestBookingPlaced,
  type AvailabilityWindow,
  type ServiceTypeInput,
  type ScheduleInput,
  type OpenSlot,
} from '@/lib/spaces/booking'
import { type ActionResult, ok, fail } from '@/lib/action-result'

/** Replace a Space's weekly availability. Gated on canEditProfile (see the implementation). */
export async function setSpaceAvailability(
  spaceId: string,
  windows: AvailabilityWindow[],
): Promise<ActionResult> {
  return setSpaceAvailabilityImpl(spaceId, windows)
}

/** Replace a Space's service types (the bookable "event types", P1). Gated on canEditProfile. */
export async function setSpaceServiceTypes(
  spaceId: string,
  services: ServiceTypeInput[],
): Promise<ActionResult> {
  return setSpaceServiceTypesImpl(spaceId, services)
}

/** Save a Space's scheduling rules + date overrides (buffers / notice / window, P2). canEditProfile. */
export async function setSpaceSchedule(
  spaceId: string,
  input: ScheduleInput,
): Promise<ActionResult> {
  return setSpaceScheduleImpl(spaceId, input)
}

/** Save whether a thank-you follows a session, and the owner's own line (BOOK-020). canEditProfile. */
export async function setBookingFollowUp(
  spaceId: string,
  input: { enabled: boolean; note: string },
): Promise<ActionResult> {
  return setBookingFollowUpImpl(spaceId, input)
}

/** LIVE-3887: save the Space's booking policy, shown before a booker confirms and in their emails. canEditProfile. */
export async function setBookingPolicy(spaceId: string, policy: string): Promise<ActionResult> {
  return setBookingPolicyImpl(spaceId, policy)
}

/** BOOK-019: set who takes one service, and whether by turns or together. canEditProfile. */
export async function setServiceHosts(
  spaceId: string,
  serviceTypeId: string,
  input: { hostIds: string[]; mode: 'turns' | 'together' },
): Promise<ActionResult> {
  return setServiceHostsImpl(spaceId, serviceTypeId, input)
}

/** The open slots for a chosen service (P1), so the client service picker can load times per service
 *  after the member picks one. Any authenticated member; FAIL-SAFE to [] in the implementation. */
export async function listOpenSlotsForService(
  spaceId: string,
  serviceTypeId: string | null,
  hostId?: string | null,
): Promise<OpenSlot[]> {
  return listOpenSlotsImpl(spaceId, serviceTypeId, hostId ?? null)
}

/** Book an open slot. Any authenticated member; the slot is re-validated server-side. `serviceTypeId`
 *  (P1) validates the instant against the chosen service's duration + windows. `answers` (P3) captures
 *  the service's booking questions. */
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
  return createBookingImpl(spaceId, startsAtISO, note, serviceTypeId, answers, bookerTimeZone, hostId ?? null, visitEventId)
}

/** Reschedule the member's own booking to a new time (P3). Atomic new-then-cancel, re-validated. */
export async function rescheduleBooking(
  bookingId: string,
  newStartsAtISO: string,
  serviceTypeId?: string | null,
): Promise<ActionResult> {
  return rescheduleBookingImpl(bookingId, newStartsAtISO, serviceTypeId)
}

/** Cancel a booking. The booker (within the policy window) or a space admin (gated in the
 *  implementation). `reason` (P3) is an optional member/owner-facing note. */
export async function cancelBooking(bookingId: string, reason?: string): Promise<ActionResult<void | { refundNotice: string }>> {
  const result = await cancelBookingImpl(bookingId, reason)
  // The appointment was released even if payment confirmation is still pending.
  return result.cancelled && 'error' in result ? ok({ refundNotice: result.error }) : result
}

/** Mark a past booking as a no-show (BOOK-012). Space admins only (gated in the implementation). */
export async function markBookingNoShow(bookingId: string): Promise<ActionResult> {
  return markBookingNoShowImpl(bookingId)
}

/** Take a no-show mark back (LIVE-4803). Same gate. Moves no money. */
export async function undoBookingNoShow(bookingId: string): Promise<ActionResult> {
  return undoBookingNoShowImpl(bookingId)
}

/** Open deposit checkout for a paid Space service type (P4, DARK: double-gated off, no-ops until
 *  payments are turned on). Returns a checkout URL to redirect to, or an error. The note and answers
 *  ride the hold like a free booking's (BOOK-006); a required question must be answered. */
export async function startServiceDeposit(
  spaceId: string,
  serviceTypeId: string,
  startsAtISO: string,
  details?: { note?: string | null; answers?: Record<string, string> | null; hostId?: string | null; bookerTimeZone?: string | null; visitEventId?: string | null },
  opts?: { forceHosted?: boolean },
): Promise<DepositCheckoutStart> {
  return startServiceDepositImpl(spaceId, serviceTypeId, startsAtISO, details, opts)
}

// ── LIVE-835: the guest door, for a Space website's Book page ────────────────────────────────────
// The second anonymous write surface beside the contact form (app/(main)/spaces/[slug]/contact-form-actions.ts),
// guarded the same way, in the order it runs:
//   1. The SPACE IS RESOLVED SERVER-SIDE FROM THE SLUG with an ANONYMOUS viewer (getVisibleSpaceBySlug(slug,
//      null)), never taken as an id, so a Private or missing Space fails closed.
//   2. The HONEYPOT answers exactly like a success and writes nothing.
//   3. A PER-IP RATE LIMIT (default deny-when-unconfigured), because a booking holds a slot.
// The slot itself is re-validated by the same core a member booking uses. Unlike the contact form, a
// booking cannot answer "success" when it failed: the visitor must know their time is not held.
//
// authz-ok: anonymous by design. The Space comes from a public slug resolved with an anonymous viewer; a
// honeypot and a per-IP rate limit sit above the write; the booking is re-validated server-side; the
// guest's consent comes only from their own tick.

/** The open slots a website visitor may book (LIVE-835). Anonymous; the Space is resolved from its public
 *  slug. FAIL-SAFE to []. */
export async function listGuestOpenSlotsAction(slug: string, serviceTypeId: string | null, hostId?: string | null): Promise<OpenSlot[]> {
  const clean = typeof slug === 'string' ? slug.trim() : ''
  if (!clean) return []
  const space = await getVisibleSpaceBySlug(clean, null)
  if (!space) return []
  return listPublicOpenSlots(space.id, serviceTypeId, typeof hostId === 'string' ? hostId : null)
}

interface GuestBookingActionInput {
  /** The Space's slug, from the website the picker renders on. Resolved server-side; see above. */
  slug: string
  startsAtISO: string
  name: string
  email: string
  note?: string | null
  serviceTypeId?: string | null
  answers?: Record<string, string> | null
  /** The guest ticked "Keep me posted". */
  optIn?: boolean
  /** Honeypot: bots fill it, people never see it. */
  company?: string
  /** BOOK-009: the zone the guest's browser reported, for their own emails. */
  timeZone?: string | null
  /** LIVE-2849: the host the guest picked. Re-checked server-side against the service's hosts. */
  hostId?: string | null
}

/** Book an open slot as a guest from a Space website (LIVE-835). Same ActionResult as createBooking.
 *  SCAN-834: a success here is a HOLD, not a booking. The guest's time is kept for GUEST_HOLD_MINUTES while
 *  the "Confirm your booking" email travels to the address they typed; confirmGuestBookingFormAction finishes
 *  it. Nothing is confirmed, mailed to the owner, or recorded as consent until that click. */
export async function createGuestBookingAction(input: GuestBookingActionInput): Promise<ActionResult<GuestBookingPlaced>> {
  // The honeypot answers like a success: telling a bot it was caught only teaches it to stop.
  if (typeof input.company === 'string' && input.company.trim()) return ok({ confirmed: false })

  const slug = typeof input.slug === 'string' ? input.slug.trim() : ''
  const space = slug ? await getVisibleSpaceBySlug(slug, null) : null
  if (!space) return fail('This space is not taking bookings right now.')

  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('booking_guest', ip, 6, '10 m'))) {
    return fail('Too many bookings just now. Please try again in a few minutes.')
  }

  return createGuestBookingImpl({
    spaceId: space.id,
    startsAtISO: input.startsAtISO,
    name: input.name,
    email: input.email,
    note: input.note ?? null,
    serviceTypeId: input.serviceTypeId ?? null,
    answers: input.answers ?? null,
    optIn: input.optIn === true,
    ...(typeof input.timeZone === 'string' ? { timeZone: input.timeZone } : {}),
    ...(typeof input.hostId === 'string' ? { hostId: input.hostId } : {}),
  })
}

/** The website's Confirm button (SCAN-858). Confirming used to happen when the page rendered, so a mail
 *  scanner that opened the link confirmed the booking; now only this POST does. The outcome comes back with
 *  the time already written in the Space's booking timezone. */
export async function confirmGuestBookingFormAction(
  _prev: GuestConfirmFormState,
  form: FormData,
): Promise<GuestConfirmFormState> {
  const token = String(form.get('token') ?? '')
  const spaceId = String(form.get('spaceId') ?? '')
  const outcome = await confirmGuestBookingImpl(token, spaceId || undefined)
  if (!outcome.ok) return { outcome, when: null }
  const timezone = await getPublicSpaceBookingTimezone(outcome.spaceId)
  const when = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(outcome.startsAt))
  return { outcome, when }
}

// ── BOOK-007: a website guest cancels or moves their own booking ─────────────────────────────────
// The manage page's buttons post here; opening its link writes nothing (SCAN-858). Each action carries the
// guest's secret from the link and the Space id of the page that rendered it, and the work refuses a secret
// minted for another Space. The two writes share one per-IP limit, like the guest booking door.
//
// authz-ok: anonymous by design. The booking is the one the guest's secret names, bound to the page's Space;
// the notice window and the slot rules are re-checked server-side (lib/spaces/booking-guest-manage.ts).

async function guestManageAllowed(): Promise<boolean> {
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  return rateLimitOk('booking_guest_manage', ip, 10, '10 m')
}

/** The open times a guest may move their booking to (the same service's). FAIL-SAFE to []. */
export async function listGuestRescheduleSlotsAction(token: string, spaceId: string): Promise<OpenSlot[]> {
  return listGuestRescheduleSlots(token, typeof spaceId === 'string' ? spaceId : '')
}

/** Cancel a guest's booking from their manage page, with an optional reason. */
export async function cancelGuestBookingAction(token: string, spaceId: string, reason?: string | null): Promise<ActionResult> {
  if (!(await guestManageAllowed())) return fail('Too many changes just now. Please try again in a few minutes.')
  return cancelGuestBookingByToken(token, typeof spaceId === 'string' ? spaceId : '', reason ?? null)
}

/** Move a guest's booking to another open time of the same service. */
export async function rescheduleGuestBookingAction(
  token: string,
  spaceId: string,
  startsAtISO: string,
): Promise<ActionResult<{ startsAt: string }>> {
  if (!(await guestManageAllowed())) return fail('Too many changes just now. Please try again in a few minutes.')
  return rescheduleGuestBookingByToken(token, typeof spaceId === 'string' ? spaceId : '', startsAtISO)
}

export async function updateVacancyAlert(spaceId: string, serviceId: string, join: boolean): Promise<ActionResult> {
  const { setVacancyAlert } = await import('./booking-vacancies')
  return setVacancyAlert(spaceId, serviceId, join)
}
