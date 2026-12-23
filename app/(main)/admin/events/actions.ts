'use server'

import { wallClockToIso } from '@/lib/events/datetime'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { isStaff } from '@/lib/core/roles'
import { getEventCapabilities, getGlobalCapabilities } from '@/lib/core/load-capabilities'
import { authorizeAction } from '@/lib/admin/guard'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { slugify } from '@/lib/utils'
import { spaceIdForCircle } from '@/lib/circles/store'
import { cancelSeries, refundAndNotifyForCancelledEvent } from '@/lib/events/cancellation'
import { saveEventLocation, type EventAddress, type AttendanceMode } from '@/lib/events/geocode'
import { nominatimGeocoder } from '@/lib/events/geocode-provider'
import { cancelAudit, reinstateAudit } from '@/lib/events/event-lifecycle'
import {
  createEventTicketTier,
  updateEventTicketTier,
  setEventTicketTierActive,
} from '@/lib/events/ticket-tiers'
import { isAllowedSellingPrice, sellingPriceError } from '@/lib/billing/paid-price-floor'

// Operator curation: stamp (or clear) an event's featured marker. Gated on the platform
// `admin.access` capability so only operators hand-pick the events that surface first.
// `featured_at` doubles as the ordering key.
export async function setEventFeaturedAction(id: string, on: boolean): Promise<ActionResult> {
  if (!(await getGlobalCapabilities()).has('admin.access')) return fail('Not allowed')
  const admin = createAdminClient()
  const { error } = await admin
    .from('events')
    .update({ featured_at: on ? new Date().toISOString() : null })
    .eq('id', id)
  if (error) return fail(error.message)
  revalidatePath('/admin/events')
  revalidatePath('/events')
  return ok()
}

// Geocode-on-save for the admin surface (EVENTS-REWORK B1). The admin event forms
// collect only the free-text `location`, so we hand the event's address to the
// frozen saveEventLocation with the keyless Nominatim provider. saveEventLocation
// rewrites the structured address columns, so we read the row's EXISTING structured
// address first and pass it through unchanged — preserving anything the member
// create form set — and only fall back to the free-text `location` (as a single-line
// query in `street`) when there is no structured address to geocode. Best-effort:
// never throws into the save; a blank/sparse address simply leaves geog NULL.
async function geocodeEventLocation(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string,
  location: string | null,
): Promise<void> {
  try {
    // Read the row's current geo columns + attendance mode (typed read).
    const { data: row } = await admin
      .from('events')
      .select('venue_name, street, city, region, country, postal_code, attendance_mode, online_url')
      .eq('id', eventId)
      .maybeSingle()
    const r = row ?? {
      venue_name: null,
      street: null,
      city: null,
      region: null,
      country: null,
      postal_code: null,
      attendance_mode: null as string | null,
      online_url: null,
    }

    const existing: EventAddress = {
      venueName: r.venue_name ?? null,
      street: r.street ?? null,
      city: r.city ?? null,
      region: r.region ?? null,
      country: r.country ?? null,
      postalCode: r.postal_code ?? null,
    }
    const hasStructured = Boolean(
      existing.venueName || existing.street || existing.city || existing.region || existing.postalCode,
    )

    // Prefer the structured address; otherwise place the free-text line as a single
    // query in `street` so the whole string reaches the provider.
    const address: EventAddress = hasStructured
      ? existing
      : { ...existing, street: location?.trim() || null }

    const attendanceMode: AttendanceMode =
      r.attendance_mode === 'online' || r.attendance_mode === 'hybrid'
        ? r.attendance_mode
        : 'in_person'

    await saveEventLocation(eventId, {
      address,
      attendanceMode,
      onlineUrl: r.online_url ?? null,
      geocoder: nominatimGeocoder,
    })
  } catch (e) {
    console.error('[admin events geocode]', e)
  }
}

// Shared guard: community host+ (the floor for event management in /admin).
async function requireEventHost() {
  return authorizeAction(await getCallerProfile(), 'host', 'community')
}

// Scope-aware guard: the caller must hold event.editSettings on THIS event
// (they host it, manage its circle, or are community admin+/staff). Mirrors the
// pattern used by toggleCancelEvent in admin/actions.ts.
async function requireEventEditor(eventId: string) {
  const [caller, caps] = await Promise.all([getCallerProfile(), getEventCapabilities(eventId)])
  if (!caller) throw new Error('Unauthorized')
  if (caps.has('event.editSettings')) return caller
  if (isStaff(caller.webRole)) return caller // platform staff (web_role, ADR-208) — global reach
  throw new Error('Unauthorized')
}

/** The picked start and end, kept as the event's own wall clock (lib/events/datetime.ts). Reading
 *  them with `new Date()` used the server's zone, so a staff save moved the event (LIVE-4791). */
function eventTimes(startsAt: string, endsAt: string | null): { startsIso: string; endsIso: string | null } {
  const startsIso = wallClockToIso(startsAt)
  if (!startsIso) throw new Error('That start time did not read as a valid date.')
  const endsIso = endsAt ? wallClockToIso(endsAt) : null
  if (endsAt && !endsIso) throw new Error('That end time did not read as a valid date.')
  if (endsIso && endsIso < startsIso) throw new Error('The end time must be after the start.')
  return { startsIso, endsIso }
}

// ── Create ─────────────────────────────────────────────────────────────────────
// Admin-side create: identical to the member-facing action but explicitly gated
// with community host+ (no gamification awards — admin ops shouldn't game zaps).

export async function createEvent(fd: FormData) {
  const caller = await requireEventHost()
  const admin = createAdminClient()

  const title       = (fd.get('title') as string).trim()
  const description = (fd.get('description') as string)?.trim() || null
  const location    = (fd.get('location') as string)?.trim() || null
  const scopeId     = (fd.get('scope_id') as string).trim()
  const startsAt    = fd.get('starts_at') as string
  const endsAt      = (fd.get('ends_at') as string) || null

  if (!title || !scopeId || !startsAt) throw new Error('title, scope_id, and starts_at are required')
  const { startsIso, endsIso } = eventTimes(startsAt, endsAt)

  const base = slugify(title) + '-' + startsAt.slice(0, 10)
  let slug   = base
  const { data: existing } = await admin.from('events').select('slug').eq('slug', slug).maybeSingle()
  if (existing) slug = base + '-' + Math.random().toString(36).slice(2, 6)

  // A circle's events belong to the circle's Space too (ADR-857).
  const circleSpaceId = await spaceIdForCircle(scopeId)
  const { data: inserted, error } = await admin.from('events').insert({
    title,
    description,
    location,
    scope_id:   scopeId,
    scope_type: 'circle',
    starts_at:  startsIso,
    ends_at:    endsIso,
    host_id:    caller.id,
    slug,
    ...(circleSpaceId ? { space_id: circleSpaceId } : {}),
  }).select('id').single()
  if (error) throw new Error(error.message)

  // Geocode the venue to a map point (best-effort; never fails the create).
  if (inserted) await geocodeEventLocation(admin, inserted.id, location)

  revalidatePath('/admin/events')
  revalidatePath('/events')
  revalidatePath('/feed')
}

// ── Update ────────────────────────────────────────────────────────────────────

export async function updateEvent(id: string, fd: FormData) {
  await requireEventEditor(id)
  const admin   = createAdminClient()
  const startsAt = fd.get('starts_at') as string
  const endsAt   = fd.get('ends_at') as string
  const times    = startsAt ? eventTimes(startsAt, endsAt) : null

  // Ticket price in dollars → cents (ADR-177). Blank/0 = free (no ticket, RSVP only).
  const priceRaw = (fd.get('price') as string)?.trim()
  const priceNum = priceRaw ? Number(priceRaw) : 0
  const priceCents = Number.isFinite(priceNum) && priceNum > 0 ? Math.round(priceNum * 100) : null
  // THE $3 FLOOR (lib/billing/paid-price-floor.ts) on a changed price only: an event already priced
  // under $3 keeps its price.
  if (priceCents != null && !isAllowedSellingPrice(priceCents)) {
    const { data: current } = await admin.from('events').select('price_cents').eq('id', id).maybeSingle()
    const floor = sellingPriceError(priceCents, 'ticket', (current as { price_cents?: number | null } | null)?.price_cents ?? null)
    if (floor) throw new Error(floor)
  }

  const location = (fd.get('location') as string)?.trim() || null

  const { error } = await admin.from('events').update({
    title:       (fd.get('title') as string).trim(),
    description: (fd.get('description') as string)?.trim() || null,
    location,
    starts_at:   times?.startsIso,
    ends_at:     times ? times.endsIso : undefined,
    price_cents: priceCents,
  }).eq('id', id)
  if (error) throw new Error(error.message)

  // Re-resolve the map point from the (possibly changed) location. Best-effort:
  // preserves any structured address already on the row; never fails the save.
  await geocodeEventLocation(admin, id, location)

  revalidatePath('/admin/events')
  revalidatePath('/events')
  revalidatePath('/feed')
}

// ── Cancel / reinstate ────────────────────────────────────────────────────────

export async function cancelEvent(id: string) {
  // AUTHORIZATION: host of this event / its circle manager / community admin+.
  // Re-verified here (never trusts the client); refund + notify run ONLY behind it.
  const caller = await requireEventEditor(id)
  const admin = createAdminClient()

  // Flip the flag and learn whether THIS call is the one that transitioned the
  // event from live → cancelled. `.eq('is_cancelled', false)` + `.select()` means
  // a re-run (already cancelled) returns zero rows, so the refund + notify side
  // effects below run at most once per cancellation — the email idempotency guard.
  // (refundTicket is itself idempotent on the money side regardless.)
  const { data: flipped, error } = await admin
    .from('events')
    .update(cancelAudit(caller.id, null))
    .eq('id', id)
    .eq('is_cancelled', false)
    .select('id')
  if (error) throw new Error(error.message)

  const firstCancel = (flipped ?? []).length > 0

  revalidatePath('/admin/events')
  revalidatePath('/events')
  revalidatePath('/feed')

  // Only fan out refunds + notifications on the live → cancelled transition.
  if (firstCancel) {
    await refundAndNotifyForCancelledEvent(id)
  }
}

/** What the console is told after a series cancel: every bucket the seam reports, because a bulk
 *  money action that says only "done" hides the dates it could not reach. */
export interface AdminSeriesCancelSummary {
  cancelled: number
  alreadyCancelled: number
  /** Dates this caller may not cancel; still live. */
  skipped: number
  failed: number
  /** Cancelled, but the refund/notify fan-out failed; the event's Manage page shows what is owed. */
  needsAttention: number
  truncated: boolean
}

/** Cancel every date of this event's series that is still to come (LIVE-206). The seam is
 *  lib/events/cancellation.ts cancelSeries — per occurrence, idempotent, refunds through the
 *  outbox — and this console passes its OWN gate into it: `requireEventEditor` is asked once for
 *  the date the operator invoked it from, and then once PER OCCURRENCE, because the right to
 *  cancel tonight's date is not the right to cancel next month's. app/(main)/events/admin-actions.ts
 *  cancelEventSeries is the worked example this mirrors with the host's gate. */
export async function cancelEventSeriesAsEditor(id: string): Promise<AdminSeriesCancelSummary> {
  const caller = await requireEventEditor(id)
  const result = await cancelSeries({
    eventId: id,
    actorProfileId: caller.id,
    canCancel: async (occurrenceId) => {
      if (occurrenceId === id) return true
      try {
        await requireEventEditor(occurrenceId)
        return true
      } catch {
        return false
      }
    },
  })

  revalidatePath('/admin/events')
  revalidatePath('/events')
  revalidatePath('/feed')
  // A space event surfaces on its Space's Calendar console, public Calendar tab and .ics feed.
  revalidatePath('/spaces', 'layout')
  revalidatePath('/circles', 'layout')

  return {
    cancelled: result.cancelled.length,
    alreadyCancelled: result.alreadyCancelled.length,
    skipped: result.unauthorized.length,
    failed: result.failed.length,
    needsAttention: result.fanoutFailed.length,
    truncated: result.truncated,
  }
}

export async function reinstateEvent(id: string) {
  await requireEventEditor(id)
  const admin = createAdminClient()
  const { error } = await admin.from('events').update(reinstateAudit()).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/events')
  revalidatePath('/events')
  revalidatePath('/feed')
}

// ── Ticket tiers (EVENTS-SYSTEM §2.2) ────────────────────────────────────────────
// Named tiers with richer pricing modes + inventory. The validation + service-role
// writes live in the shared lib/events/ticket-tiers module (the host-facing surface
// reuses the exact same logic); these actions add the admin authz gate + the admin
// revalidation. The `sold` count is billing-owned and never set here.

/** Create a ticket tier on an event. The caller must be able to edit the event. */
export async function createTicketTier(eventId: string, slug: string, fd: FormData) {
  await requireEventEditor(eventId)
  await createEventTicketTier(eventId, fd)
  revalidatePath(`/admin/events/${eventId}`)
  revalidatePath(`/events/${slug}`)
}

/** Edit a tier's catalog fields. Never touches `sold` (billing-owned). */
export async function updateTicketTier(tierId: string, eventId: string, slug: string, fd: FormData) {
  await requireEventEditor(eventId)
  await updateEventTicketTier(tierId, eventId, fd)
  revalidatePath(`/admin/events/${eventId}`)
  revalidatePath(`/events/${slug}`)
}

/** Retire / reactivate a tier. Retiring stops new sales but keeps it for the
 *  tickets already sold against it (it's never hard-deleted while sold > 0). */
export async function setTicketTierActive(
  tierId: string,
  eventId: string,
  slug: string,
  active: boolean,
) {
  await requireEventEditor(eventId)
  await setEventTicketTierActive(tierId, eventId, active)
  revalidatePath(`/admin/events/${eventId}`)
  revalidatePath(`/events/${slug}`)
}
