'use server'

import { GROUP_SIZE_ERROR, parseGroupSize } from '@/lib/events/group-size'
import { sellingPriceError } from '@/lib/billing/paid-price-floor'
import { queueDateChangeNotice } from '@/lib/events/date-change'
import { runSiblings } from '@/lib/events/run-series'
import { scheduleConfirmedRsvp } from '@/lib/analytics/rsvp-telemetry'
import { revalidatePath } from 'next/cache'
import { approvalResetOnEdit } from '@/lib/collective/network-tools'
import { scheduleNetworkEventWaitingNotice } from '@/lib/collective/chapter-notices'
import { clearEventDecisions } from '@/lib/collective/network-tools-store'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { keepSeriesEdit } from '@/lib/events/series-edits'
import { getMyProfileId } from '@/lib/auth'
import { getEventCapabilities, getCircleCapabilities } from '@/lib/core/load-capabilities'
import { memberWithinLeadershipAllowance, EVENT_CREATE_CAP_MESSAGE } from '@/lib/pricing/member-leadership'
import { isUpcomingByInstant, MAX_TZ_OFFSET_MS } from '@/lib/pricing/member-meter-usage'
import { SERIES_COLUMNS, countSeries, type SeriesRow } from '@/lib/events/series'
import type { EntitlementTier } from '@/lib/core/entitlement'
import { slugify } from '@/lib/utils'
import { processGamificationEvent, recordStreakActivity } from '@/lib/achievements'
import { awardGems } from '@/lib/gems'
import { awardZapsForAction } from '@/lib/zaps'
import { recordEngagementEvent } from '@/lib/engagement/events'
import { markVerifiedByAttendance } from '@/lib/verification/attendance'
import {
  propagateAnchorEditsToOccurrences,
  generateOccurrencesForAnchor,
  retireStaleOccurrences,
  type RecurrenceType,
} from '@/lib/event-recurrence'
import { resolveSubmittedRepeat, validateRecurrenceUntil } from '@/lib/events/recurrence'
import { resolveRegionScopeId } from '@/lib/events/event-drafts'
import { canCreateSpaceEvent, journeyLinkPatch } from '@/lib/events/placement'
import { canEditJourney } from '@/lib/journeys/authoring'
import { retirePencilToEvent } from '@/lib/calendar/entries-store'
import { transitionSpacePlanRows } from '@/lib/calendar/plans-store'
import { resolvePlanLink } from '@/lib/events/plan-link'
import { briefError, log } from '@/lib/log'
import { cancelAudit } from '@/lib/events/event-lifecycle'
import { refundAndNotifyForCancelledEvent } from '@/lib/events/cancellation'
import { getCapacityInfo, promoteFromWaitlist } from '@/lib/events/capacity'
import { notifyPromotedSeat } from '@/lib/events/waitlist-notify'
import { capacityRose, fillWaitlistsLater } from '@/lib/events/waitlist-fill'
import { leaveSeat } from '@/lib/events/leave-seat'
import { rsvpRecipient } from '@/lib/events/host-rsvp-notice'
import { notifyEventPeople } from '@/lib/notifications/event-notice'
import { stampEventSpaceId } from '@/lib/events/store'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { spaceIdForCircle } from '@/lib/circles/store'
import { wallClockToIso, dateToWallClockIso } from '@/lib/events/datetime'
import { coerceVisibilityForScope } from '@/lib/events/options'
import { HOME_TZ, isValidTimeZone, zoneAbbrev, resolveZone } from '@/lib/time/zone'
import { readEventCheckInEnabled } from '@/lib/events/checkin-enabled'
import { checkInWindowOpen } from '@/lib/events/checkin-window'
import { isPendingApproval } from '@/lib/events/admission'
import { loadRsvpEvent, CLOSED_FOR_RSVP, MAX_PLUS_ONES, type RsvpGate, hostRsvpLine, RSVP_EVENT_CLOSED, RSVP_WINDOW_CLOSED, type HostRsvpNotice } from '@/lib/events/rsvp-gate'
import { canAnswerCircleEvent } from '@/lib/circles/removal'
import { rsvpWindowStateFromDetails } from '@/lib/events/rsvp-window'
import { embedEvent } from '@/lib/events/embeddings'
import { saveEventLocation, type AttendanceMode } from '@/lib/events/geocode'
import { nominatimGeocoder } from '@/lib/events/geocode-provider'
import { sendEventRsvpConfirmationEmail } from '@/lib/email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { sendSms } from '@/lib/comms/sms'
import { recordContactInteraction } from '@/lib/crm/interactions'
import { captureEventLead } from '@/lib/crm/lead-capture'
import { signalSpaceRsvp } from '@/lib/spaces/space-signals'
import { rewardConnectorAttendanceForCheckin } from '@/lib/rewards/connector'
import { buildGoogleCalendarUrl } from '@/components/events/add-to-calendar'
import { draftEventSpark } from '@/lib/ai/events-ai'
import { EVENT_MANIFEST } from '@/lib/studio/entities/event'
import { normalizeSeedMood } from '@/lib/studio/kernel/moods'
import {
  applyLock,
  declaredLockKeys,
  displayRecord,
  redrawBrief,
  settleRedraw,
  type FieldChange,
} from '@/lib/studio/kernel/redraw'
import { saveSteer } from '@/lib/studio/steer-store'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { proposeAndConfirmCreate } from '@/lib/ai/vera/create-entity'
import { resolveHostingSpaceId, resolveHostingSpaceIdFromRow } from '@/lib/events/host-space'
import { spacePaymentsVerdict, personalPaymentsRefusal } from '@/lib/pricing/payments-gate'
import { checkEventGuestMeter, checkSpaceEventMeter } from '@/lib/spaces/counted-meters'
import {
  createEventWithinAllowance,
  eventCreateLimit,
  eventCreateRequestKey,
  eventGuestLimit,
  sayYesWithinGuestAllowance,
} from '@/lib/events/locked-allowance'

// Gallery images ride as a JSON array of storage paths (the form has no native array
// shape). Parse defensively: a missing/garbage value, a non-array, or any non-string
// member yields a clean string[] (bad members dropped), capped so a crafted payload
// can't bloat the row. Empty array = clear the gallery.
const MAX_GALLERY_IMAGES = 12
function parseGalleryPaths(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .map((p) => p.trim())
      .slice(0, MAX_GALLERY_IMAGES)
  } catch {
    return []
  }
}

// Ticket price from the form: whole cents as a string. Blank / non-positive / garbage → null
// (a free RSVP event). Kept as cents end-to-end so no float rounding creeps into the column.
function parsePriceCents(raw: string | null): number | null {
  const n = raw ? parseInt(raw.trim(), 10) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

// THE JOURNEY LINK (events.journey_id). An ASSOCIATION, like space_id — not a placement. Attaching
// or detaching a Journey never moves the event: its home stays the bare scope_id + scope_type pair,
// so a Circle's event stays on its Circle and a public event stays in its region. The one column
// this writes comes from journeyLinkPatch (lib/events/placement.ts), never a hand-rolled set.
//
// Three outcomes, and the first one matters as much as the others: a form that does not SEND
// `journeyId` leaves the existing link alone. The event editor is not the only writer of an event
// (the draft publish path, Vera's spark, the poster scanner), and a patch built from "the field is
// absent" rather than "the field is empty" is what keeps one of those from silently un-linking an
// event it never knew was part of a Journey. Blank means detach; only a real id attaches.
//
// AUTHORITY is `canEditJourney` — the ONE Journey gate (author, platform operator, or a manager of
// the owning Space), the same rule the Journey editor route and every Journey editor action ask.
// The picker offers exactly what this admits (ADR-883 §3: the offer and the gate are one rule), and
// this re-derives it server-side because the client's list is a convenience, never an authority.
// Detaching needs no Journey authority: the caller already had to hold event.editSettings to get
// here, and taking your own event back out of someone's Journey is their business, not the
// Journey author's.
type JourneyLink = { ok: true; patch: Record<string, unknown> } | { ok: false; message: string }
const NO_JOURNEY_CHANGE: JourneyLink = { ok: true, patch: {} }

async function resolveJourneyLink(formData: FormData, profileId: string | null): Promise<JourneyLink> {
  const raw = formData.get('journeyId')
  if (raw === null) return NO_JOURNEY_CHANGE
  const journeyId = typeof raw === 'string' ? raw.trim() : ''
  if (!journeyId) return { ok: true, patch: journeyLinkPatch(null) }
  if (!(await canEditJourney(journeyId, profileId))) {
    return { ok: false, message: 'You can only add an event to a Journey you run.' }
  }
  return { ok: true, patch: journeyLinkPatch(journeyId) }
}

/** CLOSE THE PRODUCTION SEAM (ADR-1386 phase 3, PROG-CAL3). The event row exists; this is the rest
 *  of what "Make it a Production" means, and all three halves of it were missing.
 *
 *  1. THE PENCIL BECOMES THE EVENT, it is not destroyed by it. This used to be
 *     `deleteCalendarEntryRow(spaceId, pencilId)`, which hard-deleted the date and took its
 *     `description` (the copy ADR-1388 §5 says becomes the event's description), its Team notes and
 *     its `hold_expires_at` with it. ADR-1386 invariant 2 ("one record per thing") is a rendering
 *     rule, not an instruction to destroy one of the two records: the row now carries
 *     `published_event_id`, which retires it from the calendar's item list and back-links the event
 *     it became.
 *  2. THE PLAN ADVANCES. `transitionSpacePlanRows` had two callers, both in the Space's calendar
 *     settings, and NEITHER on the publish path — so every published Plan stayed at Pencil or
 *     Planning on the Workflow board for ever.
 *
 *  ── 🔴 WHY BEST-EFFORT AND NOT A THROW, WHICH IS THE REAL QUESTION HERE ────────────────────────
 *  By the time this runs the event is COMMITTED: the insert ran on the admin client inside a
 *  governed proposal that has already been claimed and closed out. There is no transaction left to
 *  roll back. So throwing would not undo anything — it would surface "Could not create the event"
 *  to a host whose event exists and is about to be listed, and the create action would return a
 *  failure the form navigates away from. That is strictly worse than the thing it is protecting
 *  against: the host loses the event they can see, and the Plan is STILL not advanced.
 *
 *  The cost of choosing best-effort is that a failure here is invisible, and AGENTS.md is explicit
 *  that "every fail-safe needs a gate that notices it fired". Two things notice:
 *    • one structured log line per failure, on its own `event` name, so the failure is queryable
 *      rather than buried in a stack trace;
 *    • and in-product, `planPublishLag` (lib/calendar/plans.ts) DERIVES the lag from the data
 *      itself — a Plan holding a date that carries a `published_event_id` reached Production
 *      whatever its stage column says — and the Plan drawer's readiness bar says so, where the
 *      operator can fix it with one save. A gate nobody reads is the same as no gate.
 *
 *  The two writes are independent on purpose: a failed retire must not stop the Plan advancing, and
 *  a failed transition must not leave the Pencil drawing a duplicate card beside its own event. */
async function closeProductionSeam(
  spaceId: string,
  eventId: string,
  pencilId: string | null,
  planId: string | null,
): Promise<void> {
  if (pencilId) {
    try {
      const retired = await retirePencilToEvent(spaceId, pencilId, eventId)
      if ('error' in retired) {
        log.error('calendar.production_pencil_not_retired', { spaceId, eventId, pencilId })
      }
    } catch (e) {
      log.error('calendar.production_pencil_not_retired', { spaceId, eventId, pencilId, error: briefError(e) })
    }
  }
  if (planId) {
    try {
      const moved = await transitionSpacePlanRows(spaceId, planId, 'production')
      if ('error' in moved) {
        log.error('calendar.production_plan_stage_not_advanced', { spaceId, eventId, planId })
      }
    } catch (e) {
      log.error('calendar.production_plan_stage_not_advanced', { spaceId, eventId, planId, error: briefError(e) })
    }
  }
}

/** ⚠️ The cadence is DERIVED from the submitted rule now (ADR-1299), never posted on its own — see
 *  `resolveSubmittedRepeat`. This list is what the derived value is checked against before it
 *  reaches the column's DB CHECK. */
const VALID_RECURRENCE: RecurrenceType[] = ['none', 'daily', 'weekly', 'monthly', 'yearly']
const VALID_VISIBILITY = ['public', 'unlisted', 'circle_only', 'private']
const VALID_ENERGY = ['high_activation', 'grounding', 'social', 'ceremonial']
const VALID_ATTENDANCE: AttendanceMode[] = ['in_person', 'online', 'hybrid']

// Geocode-on-save (EVENTS-REWORK B1). Reads the structured address + attendance mode
// from the create form and hands them to the frozen saveEventLocation data layer
// with the keyless Nominatim provider. Best-effort by construction: a geocode miss
// (no/sparse address, online event, provider hiccup, rate-limit) just leaves geog
// NULL and the event still exists. Never throws into the create flow.
async function geocodeEventOnCreate(eventId: string, fd: FormData): Promise<void> {
  const str = (key: string): string | null => {
    const v = (fd.get(key) as string | null)?.trim()
    return v ? v : null
  }
  const modeRaw = (fd.get('attendanceMode') as string | null) ?? 'in_person'
  const attendanceMode: AttendanceMode = (VALID_ATTENDANCE as string[]).includes(modeRaw)
    ? (modeRaw as AttendanceMode)
    : 'in_person'

  // Explicit pin from the editor's draggable marker. When the host has placed it themselves,
  // that point is the truth: saveEventLocation persists it via the explicitPoint path and skips
  // the geocoder entirely. A missing/invalid pin (null) falls back to the address geocode below.
  const latRaw = fd.get('venueLat')
  const lngRaw = fd.get('venueLng')
  const lat = typeof latRaw === 'string' ? Number(latRaw) : NaN
  const lng = typeof lngRaw === 'string' ? Number(lngRaw) : NaN
  const point =
    Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
      ? { lat, lng }
      : null

  try {
    await saveEventLocation(eventId, {
      address: {
        venueName: str('venueName'),
        street: str('street'),
        city: str('city'),
        region: str('region'),
        country: str('country'),
        postalCode: str('postalCode'),
        // Free-text fallback: geocode the one-line `location` (what most create paths set, incl.
        // Vera scans + the onboarding wizard) when no structured address was entered.
        query: str('location'),
      },
      attendanceMode,
      onlineUrl: str('onlineUrl'),
      geocoder: nominatimGeocoder,
      // A dragged/picked pin wins over the address geocode (geocode.ts explicitPoint path).
      point,
    })
  } catch (e) {
    // saveEventLocation already swallows a geocode miss; this guards the
    // address-column write itself so the create flow never fails on location.
    console.error('[createEvent geocode]', e)
  }
}

// Returns ActionResult so the form can SHOW a failure (lib/action-result). Every
// guard used to be a silent `return`, which left the editor open with no message
// and nothing saved — indistinguishable from success. Navigation moved client-side
// (the form redirects to the returned slug on ok).
// ── SETTING A PRICE ASKS THE PAYMENTS GATE (ADR-1709, LIVE-753, superseding ADR-914) ──────────
//
// Only a Space on Business or above takes money. A PERSONAL event (a Member or Crew host, no hosting
// Space) never carries a ticket price, and a Space event carries one only when its Space clears
// `space_payments` (lib/pricing/payments-gate.ts), outside the grace window. The buy path
// (lib/billing/tickets.ts) asks again, because it is the only place that sees every sale.
//
// A refusal is never a dead end: its sentence is the upgrade moment's (isPaymentsRefusal), so the
// event form opens the panel with the host's draft intact, where they can start the Business trial
// or keep the event free. Payout readiness is still NOT checked here: someone can
// price their event and connect their bank in either order.
async function priceRefusal(
  priceCents: number | null,
  hostingSpaceId: string | null,
  /** The stored price on an edit: a ticket already under the $3 minimum keeps selling at that price. */
  previousCents: number | null = null,
): Promise<string | null> {
  if (!priceCents || priceCents <= 0) return null
  const payments = hostingSpaceId ? await spacePaymentsVerdict(hostingSpaceId) : personalPaymentsRefusal()
  // The $3 minimum was on ticket types and staff edits but not on this form (LIVE-4834).
  return payments.ok ? sellingPriceError(priceCents, 'ticket', previousCents) : payments.refusal.message
}

/**
 * The personal `event_create` allowance check (ADR-908, ADR-1444). Counts the member's
 * UPCOMING personal gatherings (host_id = them, no Space placement) against their tier.
 *
 * OWN-063 / 2026-09-08: the owner ruled this allowance caps GATHERINGS. A weekly series
 * costs ONE. Folding loosens a paid cap (a free member can then run one series plus
 * another gathering where today each date burned a slot). That is the intended pricing,
 * not a hygiene off-by-N, which is why this comment names the row and the ruling date
 * rather than only the LIVE-198 sibling pattern.
 *
 * dropCancelled is false so a cancelled upcoming row still occupies a slot, the same
 * as before the fold. The change is the series key, not a new cancellation rule.
 *
 * FAIL-SAFE to allowed in every failure path: a count we cannot complete, or a profile we cannot
 * read, must never stop someone putting a gathering on the calendar.
 */
async function memberEventAllowanceOk(
  profileId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const admin = createAdminClient()
    const { data: p } = await admin
      .from('profiles')
      .select('membership_tier')
      .eq('id', profileId)
      .maybeSingle()
    const tier = ((p as { membership_tier: string | null } | null)?.membership_tier ??
      'free') as EntitlementTier
    // 2026-09-05 (scan2 L6-14, ADR-1211): starts_at is the event's wall clock stored in UTC parts, so a raw
    // comparison against now() dropped a Los Angeles evening event from the allowance at noon local and kept
    // a Sydney morning event until the evening. Read a band widened by the largest zone offset and count by
    // the real instant, the way the reminder crons already do.
    const { data: upcomingRows } = await admin
      .from('events')
      .select(`id, starts_at, time_zone, ${SERIES_COLUMNS}`)
      .eq('host_id', profileId)
      // Personal = not hosted by a Space. Every event is stamped with a space_id (the root for a
      // personal one, stampEventSpaceId), so `space_id is null` counted almost nothing and the cap
      // never bit (LIVE-752). A Space-hosted event is the Space's space_events meter instead.
      .is('host_space_id', null)
      .gte('starts_at', new Date(Date.now() - MAX_TZ_OFFSET_MS).toISOString())
    const upcoming = ((upcomingRows ?? []) as (SeriesRow & { time_zone: string | null })[]).filter(
      (r): r is SeriesRow & { time_zone: string | null; starts_at: string } =>
        r.starts_at != null && isUpcomingByInstant({ starts_at: r.starts_at, time_zone: r.time_zone }),
    )
    const count = countSeries(upcoming, { dropCancelled: false })
    if (await memberWithinLeadershipAllowance('event_create', tier, count)) return { ok: true }
    return { ok: false, message: EVENT_CREATE_CAP_MESSAGE }
  } catch {
    return { ok: true }
  }
}

/** Whether the signed-in member is at their free event allowance (LIVE-1070): the Events page's Add an event box
 *  shows an upgrade door instead of a New event that createEvent would reject. The same check createEvent runs. */
export async function memberAtEventCap(): Promise<boolean> {
  const profileId = await getMyProfileId()
  if (!profileId) return false
  return !(await memberEventAllowanceOk(profileId)).ok
}

export async function createEvent(formData: FormData): Promise<ActionResult<{ slug: string }>> {
  const title = (formData.get('title') as string | null)?.trim()
  const description = (formData.get('description') as string | null)?.trim() || null
  const location = (formData.get('location') as string | null)?.trim() || null
  // WHERE DOES IT LIVE. Three shapes:
  //   • 'public' — a standalone local event placed in the creator's region (resolved below).
  //   • 'circle' — belongs to a circle the creator HOSTS (scope_id = circle, scope_type='circle').
  //   • 'space'  — lives under a space the creator RUNS: region-scoped like a public event, plus
  //                events.space_id = the space (that column is the "lives under this Space" placement,
  //                and 'space' is not a valid scope_type, so the base scope_type stays 'public').
  const scopeRaw = (formData.get('scopeType') as string | null) ?? 'public'
  const scopeChoice: 'public' | 'circle' | 'space' =
    scopeRaw === 'circle' ? 'circle' : scopeRaw === 'space' ? 'space' : 'public'
  const isPublic = scopeChoice === 'public'
  // The scope_type COLUMN only ever holds 'circle' or 'public' (a space event is 'public' + space_id).
  const scopeType = scopeChoice === 'circle' ? 'circle' : 'public'
  const formScopeId = formData.get('scopeId') as string | null
  const startsAt = formData.get('startsAt') as string | null
  const endsAt = (formData.get('endsAt') as string | null) || null

  // ONE field carries the whole repeat answer (ADR-1299): the RRULE pattern plus, when the host
  // chose an end date, `UNTIL=YYYYMMDD`. The resolver validates it, canonicalises it, splits the
  // end back out, and hands back the coarse `recurrence_type` mirror the cron filter and the DB
  // CHECK read. An unreadable rule resolves to "does not repeat" rather than to a half-rule.
  const submittedRepeat = resolveSubmittedRepeat(formData.get('recurrenceRule') as string | null)
  const recurrenceRule = submittedRepeat.rule
  const recurrenceType: RecurrenceType = (VALID_RECURRENCE as string[]).includes(submittedRepeat.type)
    ? submittedRepeat.type
    : 'none'
  const recurrenceUntil = submittedRepeat.untilDate
    ? dateToWallClockIso(submittedRepeat.untilDate)
    : null

  // P0 fields (additive). Capacity is the only real scarcity signal; visibility
  // defaults to circle_only to preserve the pre-P0 model.
  const capacity = parseGroupSize(formData.get('capacity'))
  if (capacity === 'too-big') return fail(GROUP_SIZE_ERROR)

  const visibilityRaw = (formData.get('visibility') as string | null) || 'circle_only'
  let visibility = VALID_VISIBILITY.includes(visibilityRaw) ? visibilityRaw : 'circle_only'
  // Only a circle event has a circle to scope to — a public OR space event can't be circle_only.
  // Step DOWN to unlisted, never up to public (ADR-883: a host who picked the narrow option
  // never gets broadcast instead). Same rule as updateEvent, via the one shared helper.
  visibility = coerceVisibilityForScope(visibility, scopeType)

  const category = (formData.get('category') as string | null)?.trim() || 'gathering'

  const energyRaw = (formData.get('energyTag') as string | null) || ''
  const energyTag = VALID_ENERGY.includes(energyRaw) ? energyRaw : null

  // Cover image (a storage path in the public event-media bucket, resolved to a URL at render).
  const coverImagePath = (formData.get('coverImagePath') as string | null)?.trim() || null
  // Additional gallery images (ordered storage paths in the same bucket).
  const galleryImagePaths = parseGalleryPaths(formData.get('galleryImagePaths') as string | null)
  // Unified gallery: the FIRST gallery image IS the header/cover. Lead the gallery with the cover and
  // set cover_image_path = gallery[0], so the editor + event-page invariant holds from creation.
  const galleryWithCover =
    coverImagePath && !galleryImagePaths.includes(coverImagePath)
      ? [coverImagePath, ...galleryImagePaths]
      : galleryImagePaths
  const headerCover = galleryWithCover[0] ?? null
  // Ticket price in cents (blank = a free RSVP event).
  const priceCents = parsePriceCents(formData.get('priceCents') as string | null)

  // Special instructions (parking, what to bring, door code, accessibility). Stored in the
  // events.details JSONB under `specialInstructions` — no new column/migration. A fresh manual
  // event has no other details, so this is the only key we set here. Blank = leave details as-is.
  const specialInstructions = (formData.get('specialInstructions') as string | null)?.trim() || null

  // Event time zone (lib/time/zone): the venue's coordinates aren't known at insert (geocoding
  // runs async below), so seed the column with the creator's submitted zone when the form sends
  // one, else HOME_TZ. geocodeEventOnCreate then refines it from the resolved point (in-person),
  // so an in-person event ends up in its venue's zone and an online one keeps the creator's.
  const submittedTz = (formData.get('timeZone') as string | null)?.trim() || null
  const timeZone = isValidTimeZone(submittedTz) ? submittedTz : HOME_TZ

  if (!title || !startsAt) return fail('Give the event a title and a start time.')
  // A circle or space event must name its target; a public event resolves its scope below.
  if (!isPublic && !formScopeId) return fail('Pick where this event lives.')
  // An end before the start is never valid — reject the bad write rather than store a
  // negative-duration event (the form should also block it, this is the server guard).
  if (endsAt && new Date(endsAt) < new Date(startsAt)) return fail('The end time must be after the start.')

  // UTC-naive: keep the picked wall-clock literally (lib/events/datetime), not tz-shifted.
  const startsIso = wallClockToIso(startsAt)
  const endsIso = endsAt ? wallClockToIso(endsAt) : null
  if (!startsIso) return fail('That start time did not read as a valid date.')

  // A repeat-end before the start would yield zero occurrences — reject rather than
  // store a dead series (the form blocks it too; this is the server guard).
  if (validateRecurrenceUntil(recurrenceType, startsIso, recurrenceUntil)) {
    return fail('The repeat end date must be after the start.')
  }

  const myProfileId = await getMyProfileId()
  if (!myProfileId) return fail('Sign in to create an event.')

  // FIRST ONE FREE (ADR-908): a free Member runs the couple of events their membership includes;
  // Crew runs unlimited. Scoped to PERSONAL events (not a 'space' placement) because an event under
  // a Space is the Space plan's business, not the personal ladder. Counts only UPCOMING events, so
  // the allowance is about what you are actually running, and past events never accumulate into a
  // wall. 🔴 Inert until the gates go live, and fail-safe to allowed.
  if (scopeChoice !== 'space') {
    const capacityCheck = await memberEventAllowanceOk(myProfileId)
    if (!capacityCheck.ok) return fail(capacityCheck.message)
  }

  // AUTHZ RE-VALIDATION — the single most important guard here. The form only OFFERS circles the
  // caller hosts and spaces they run, but an attacker can POST any id. Because an owned target
  // places INSTANTLY (no steward approval step), the server must be the authority: re-derive the
  // steward set for the chosen target and FAIL CLOSED unless the caller is in it. Never trust the
  // client's scope list. `space_id` for a space event is set below (that column = instant placement).
  let spaceIdForPlacement: string | null = null
  if (scopeChoice === 'circle') {
    // The circle has to EXIST before its authority is asked for: a staff viewer resolves
    // circle.editSettings on any circle id, including one that names no row, and `scope_id` has no
    // foreign key to catch it. Fail closed on a target that is not there.
    const { data: targetCircle } = await createAdminClient()
      .from('circles')
      .select('id')
      .eq('id', formScopeId as string)
      .neq('status', 'archived')
      .maybeSingle()
    if (!targetCircle) return fail('That Circle could not be found.')
    // ONE circle authority: `circle.editSettings` — its host (by FK or stewardship edge), platform
    // staff, or the guide/mentor over its hub/nexus. The old check read circles.host_id alone, so
    // someone who runs the Circle everywhere else (and may even APPROVE another host's placement
    // into it, viewerIsSteward in placement-actions.ts) could not create its events. Same rule on
    // both sides now. "If you run the scope, you run its events."
    const circleCaps = await getCircleCapabilities(formScopeId as string)
    if (!circleCaps.has('circle.editSettings')) {
      return fail('You can only add an event to a Circle you run.')
    }
    // A circle's events belong to the circle's Space too (ADR-857): derive the placement from
    // the circle so the event lands on BOTH the circle page (scope_id) and the Space calendar
    // (space_id). A personal circle derives the root space — exactly today's behaviour.
    spaceIdForPlacement = await spaceIdForCircle(formScopeId as string)
  } else if (scopeChoice === 'space') {
    // Editor+ managers create under the space (the Calendar console admits editors); the narrower
    // admin-only steward set stays the approval authority for external placement requests.
    if (!(await canCreateSpaceEvent(formScopeId as string, myProfileId))) {
      return fail('You can only add an event to a space you help run.')
    }
    spaceIdForPlacement = formScopeId
  }

  // The Journey this event is part of, if any — resolved and AUTHORIZED before the insert, so a
  // link the caller may not make fails the create outright instead of leaving a created event with
  // a silently dropped association (the failure mode ADR-883 catalogued for the circle path).
  const journeyLink = await resolveJourneyLink(formData, myProfileId)
  if (!journeyLink.ok) return fail(journeyLink.message)

  // Resolve the base scope_id column: a circle event uses the chosen circle; a public OR space
  // event is region-scoped (a space event additionally carries space_id, set at insert below).
  const scopeId = scopeChoice === 'circle' ? formScopeId : await resolveRegionScopeId(myProfileId)
  if (!scopeId) return fail('We could not place this event in your area. Please try again.')

  const admin = createAdminClient()

  // Unique slug generation
  const base = slugify(title) + '-' + startsAt.slice(0, 10)
  let slug = base
  const { data: existing } = await admin
    .from('events')
    .select('slug')
    .eq('slug', slug)
    .maybeSingle()
  if (existing) {
    slug = base + '-' + Math.random().toString(36).slice(2, 6)
  }

  // Stamp the owning Space. A 'space' scope stamps the CHOSEN space (already ownership-checked
  // above, so it goes live there instantly); every other flow defaults to the root space, so the
  // single-tenant path keeps behaving exactly as today.
  const spaceId = await stampEventSpaceId(spaceIdForPlacement)

  // THE PLAN THIS PRODUCTION COMES FROM (ADR-1386, PROG-CAL3) — resolved and AUTHORIZED here,
  // BEFORE the insert, exactly like the Journey link above it. `planId` used to be read off the
  // form, tested for a UUID SHAPE alone, and written with the service-role client, so it was never
  // checked against the Space at all. `resolvePlanLink` reads the Plan through the caller's own
  // session (RLS on space_plans decides) and requires it to belong to the Space this event is
  // landing in; a link the caller may not make fails the create rather than being dropped in
  // silence, which is the ADR-883 doctrine this file already follows for Journeys.
  //
  // ⚠️ AGAINST THE HOSTING SPACE, NOT `spaceId`. `stampEventSpaceId` stamps the ROOT tenant onto
  // every event that names no Space (lib/events/store.ts), so `spaceId` is "Frequency" for every
  // personal event — passing it here would authorize the ROOT Space's Plans onto a personal event
  // and point the retire + stage writes below at the platform tenant. `resolveHostingSpaceId` is
  // the one door that applies the root guard (lib/events/host-space.ts, LIVE-075: ten call sites
  // hand-rolled the host-then-space fallback and every one of them read root as a real host).
  // Personal event -> null -> no Plan link, which is the honest answer: a Plan lives on a Space.
  const hostSpaceIdForEvent = scopeChoice === 'space' && spaceIdForPlacement ? spaceIdForPlacement : null
  // Upcoming events per Space (space_events, LIVE-750). Personal events keep event_create above.
  if (hostSpaceIdForEvent) {
    const meter = await checkSpaceEventMeter(hostSpaceIdForEvent)
    if (!meter.ok) return fail(meter.error)
  }
  // THE LOCKED LOOK (lib/events/locked-allowance.ts). The two checks above count in one request and
  // the insert below writes in another, so two creates for the last place both pass them. When a
  // limit applies, the insert goes through one database function that counts and writes under a
  // lock. Null (gates not live, no cap, a failed read) keeps the plain insert, exactly as before.
  const lockedLimit = await eventCreateLimit({ hostProfileId: myProfileId, hostSpaceId: hostSpaceIdForEvent })
  const requestKey = eventCreateRequestKey(formData.get('requestKey'), myProfileId, [
    title, startsIso, endsIso, scopeChoice, formScopeId ?? null, recurrenceType,
  ])
  const replay: { eventId: string | null } = { eventId: null }
  const planSpaceId = await resolveHostingSpaceId({ spaceId, hostSpaceId: hostSpaceIdForEvent })

  const planLink = await resolvePlanLink(formData.get('planId'), planSpaceId)
  if (!planLink.ok) return fail(planLink.message)

  // Paid tickets come with Business (LIVE-753). Against the HOSTING Space, root excluded.
  const createPriceRefusal = await priceRefusal(priceCents, planSpaceId)
  if (createPriceRefusal) return fail(createPriceRefusal)

  // The Pencil this Production was opened from, if any. Authorized by the same rule: the read is
  // space-scoped and on the caller's session, so an entry id belonging to another Space simply
  // comes back null and the create carries on without a back-link rather than touching a row the
  // caller has no business touching.
  const pencilIdRaw = (formData.get('pencilId') as string | null)?.trim() || ''
  const pencilId =
    planSpaceId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pencilIdRaw)
      ? pencilIdRaw
      : null

  // Cast: capacity/visibility/category/energy_tag/space_id are newer than the generated
  // DB types (lib/database.types.ts) — repo convention for not-yet-regenerated
  // columns (see lib/billing/*).
  //
  // 🔴 THE INSERT RUNS ON THE ADMIN CLIENT, ON PURPOSE. This write used to go through the SESSION
  // client, and live RLS on `events` carries a policy PAIR that no ordinary caller can satisfy:
  //   • PERMISSIVE  `get_my_role() >= 'host' AND host_id = me`  — every `member` profile fails it;
  //   • RESTRICTIVE `events_space_writable_ins` = `private.can_write_space_content(space_id)` — the
  //     root arm of that helper is staff-only, and `stampEventSpaceId` stamps the ROOT space for
  //     every non-Space create above, so every `host` profile fails it too.
  // Only platform staff could create an event from /events/new; everyone else got "Could not
  // create the event" from a page that says creation is open to any signed-in member. The
  // sibling create paths (lib/circles/events.ts, lib/journeys/runs.ts,
  // app/(main)/admin/events/actions.ts) already write through the admin client for the same
  // reason. The authority is the app-level checks above, not the row policy: `host_id` is the
  // VERIFIED caller (getMyProfileId), `space_id` / `host_space_id` come from the re-derived
  // ownership (circle.editSettings / canCreateSpaceEvent), `scope_id` from the caller's own
  // region, and the Journey link is authorized before we get here. Nothing in this payload is
  // taken from the form as an identity, so the service role widens nothing a caller can write.
  //
  // THE GOVERNED WRITE (ADR-988, ADR-1249). The host filled the form and tapped Create, so the
  // insert runs as the commit of a proposal this call records, claims and closes out, and the
  // row lands in the audit log the autonomy ladder is read from. The payload is untouched.
  const governed = await proposeAndConfirmCreate<{ id: string }>({
    entity: 'event',
    draft: {
      title,
      description: description ?? '',
      location: location ?? '',
      startsAt: startsIso,
      endsAt: endsIso ?? '',
      recurrenceType,
      recurrenceRule: recurrenceRule ?? '',
      recurrenceUntil: recurrenceUntil ?? '',
      timeZone,
      capacity,
      visibility,
      category,
      energyTag: energyTag ?? '',
      coverImagePath: headerCover ?? '',
      galleryImagePaths: galleryWithCover,
      priceCents,
      scopeId,
    },
    spaceId: spaceIdForPlacement,
    rationale: 'Event builder: the host filled the form and tapped Create.',
    commit: async () => {
      const payload = {
          title,
          description,
          location,
          scope_id: scopeId,
          scope_type: scopeType,   // 'circle' (a circle's event) or 'public' (a standalone local event)
          starts_at: startsIso,
          ends_at: endsIso,
          host_id: myProfileId,
          slug,
          recurrence_type: recurrenceType,
          recurrence_rule: recurrenceRule,
          recurrence_until: recurrenceUntil,
          capacity,
          visibility,
          category,
          energy_tag: energyTag,
          cover_image_path: headerCover,
          gallery_image_paths: galleryWithCover,
          // Ticket price (null = free RSVP event). Setting it turns the event into a paid-ticket event.
          price_cents: priceCents,
          // Event's IANA zone (newer than the generated DB types → cast). Refined from the geocoded
          // venue point in geocodeEventOnCreate; this seed keeps it non-null for online events too.
          time_zone: timeZone,
          // Practical host notes, folded into the details JSONB (only when provided).
          ...(specialInstructions ? { details: { specialInstructions } } : {}),
          // space_id is newer than the generated DB types — cast the payload to reach the column
          // (ADR-246); omit when the root row is missing (the backfill sweeps the NULL to root).
          ...(spaceId ? { space_id: spaceId } : {}),
          ...(hostSpaceIdForEvent ? { host_space_id: hostSpaceIdForEvent } : {}),
          ...journeyLink.patch,
          // The Plan link, authorized above rather than trusted from the form.
          ...planLink.patch,
      }
      if (lockedLimit != null) {
        const locked = await createEventWithinAllowance({
          hostProfileId: myProfileId,
          hostSpaceId: hostSpaceIdForEvent,
          limit: lockedLimit,
          requestKey,
          row: payload,
        })
        if (locked.status === 'over_allowance') {
          // Someone took the last place between the check above and this write. Same words as that check.
          const again = hostSpaceIdForEvent ? await checkSpaceEventMeter(hostSpaceIdForEvent) : null
          throw new Error(
            hostSpaceIdForEvent
              ? again && !again.ok
                ? again.error
                : 'This Space has every upcoming event its plan includes. As one finishes you can add the next.'
              : EVENT_CREATE_CAP_MESSAGE,
          )
        }
        if (locked.status === 'created') return { id: locked.id }
        if (locked.status === 'replayed') {
          replay.eventId = locked.id
          return { id: locked.id }
        }
        if (locked.status === 'failed') {
          console.error('createEvent error', locked.error)
          throw new Error('Could not create the event. Please try again.')
        }
        // 'unavailable': the function is not installed, so today's insert runs.
      }
      const { data: row, error } = await admin
        .from('events').insert(payload as never).select('id').single()
      if (error || !row) {
        console.error('createEvent error', error)
        throw new Error('Could not create the event. Please try again.')
      }
      return row as { id: string }
    },
  })
  if ('error' in governed) return fail(governed.error)
  const inserted = governed.data

  // The same request arrived twice (a retry after a lost answer). The first one made the event and
  // ran everything below, so this one only answers with that event's own address.
  if (replay.eventId) {
    const { data: first } = await admin.from('events').select('slug').eq('id', replay.eventId).maybeSingle()
    return ok({ slug: (first as { slug: string } | null)?.slug ?? slug })
  }

  // Persist the structured address + geocode the venue to a map point (best-effort;
  // never blocks or fails the create). Awaited so the event lands on its page with
  // its address columns + geog already set.
  if (inserted) {
    await geocodeEventOnCreate(inserted.id, formData)
    if (planSpaceId) await closeProductionSeam(planSpaceId, inserted.id, pencilId, planLink.planId)
    // On a Network's chapter the event waits for a yes; the people who give it are told.
    if (planSpaceId) scheduleNetworkEventWaitingNotice(inserted.id, myProfileId)
  }

  // For recurring events, materialise the first batch of occurrences right
  // away so users see them immediately (cron also runs daily as a backstop).
  if (recurrenceType !== 'none' && inserted) {
    generateOccurrencesForAnchor(inserted.id).catch((e) =>
      console.error('[createEvent] occurrence generation:', e)
    )
  }

  // Embed the event for the matching engine (fire-and-forget; no-ops if AI off).
  if (inserted) {
    embedEvent(inserted.id).catch((e) => console.error('[events embed]', e))
  }

  processGamificationEvent({ type: 'event_host', profileId: myProfileId }).catch((e) => console.error('[events gamification]', e))
  // Hosting an in-person gathering is external/organizing → zaps (not gems).
  awardZapsForAction(myProfileId, 'event_host').catch((e) => console.error('[events gamification]', e))
  recordStreakActivity(myProfileId, 'hosting').catch((e) => console.error('[events gamification]', e))

  // Creation token (Rewards Economy v3, ADR-305): creating an event is its first publish.
  // The host gets the small Gem token, idempotent per event id + best-effort (never blocks
  // the create). Fired only when the insert succeeded (inserted.id exists).
  if (inserted) {
    import('@/lib/rewards/creation')
      .then(({ awardCreationToken }) => awardCreationToken(myProfileId, 'event', inserted.id))
      .catch((e) => console.error('[events creation token]', e))
  }

  revalidatePath('/events')
  revalidatePath('/feed')
  revalidatePath('/circles', 'layout')
  // A space event surfaces on its Space's Calendar console, public Calendar tab, and .ics
  // feed — refresh those too so a create/edit/cancel/delete shows up there without a wait.
  revalidatePath('/spaces', 'layout')
  // A linked event shows on its Journey, so refresh that tree when the link was touched.
  if (Object.keys(journeyLink.patch).length > 0) revalidatePath('/journeys', 'layout')
  // Navigation happens client-side off this result (a server redirect would
  // short-circuit returning the ActionResult).
  return ok({ slug })
}

// Edit an existing event's details (EVENTS host self-service). Gated by the same
// `event.editSettings` capability the admin editor + /manage use, so the host, a circle
// manager, OR a community admin can edit — re-checked server-side. The event's circle,
// host, and slug are NOT changed here (moving circles is a separate concern); everything
// else the create form sets is editable, including the recurrence cadence (changing it
// re-materialises the occurrence window; the daily cron is the backstop). The structured
// address re-geocodes on save (best-effort).
// Returns ActionResult so the editor can SHOW a failure (lib/action-result). Every guard
// (and the DB write error itself) used to be a silent `return`: the popup stayed open, the
// button flipped back to "Save changes", and nothing persisted — the "save ran but my
// content is gone" bug. Navigation moved client-side (the form redirects on ok).
export async function updateEvent(eventId: string, formData: FormData): Promise<ActionResult<{ slug: string }>> {
  const caps = await getEventCapabilities(eventId)
  if (!caps.has('event.editSettings')) return fail('You do not have permission to edit this event.')

  const title = (formData.get('title') as string | null)?.trim()
  const startsAt = formData.get('startsAt') as string | null
  if (!title || !startsAt) return fail('Give the event a title and a start time.')

  const description = (formData.get('description') as string | null)?.trim() || null
  const location = (formData.get('location') as string | null)?.trim() || null
  const endsAt = (formData.get('endsAt') as string | null) || null
  // Reject a negative-duration edit (the form blocks it too; this is the server guard).
  if (endsAt && new Date(endsAt) < new Date(startsAt)) return fail('The end time must be after the start.')

  // UTC-naive: keep the picked wall-clock literally (lib/events/datetime), not tz-shifted.
  const startsIso = wallClockToIso(startsAt)
  const endsIso = endsAt ? wallClockToIso(endsAt) : null
  if (!startsIso) return fail('That start time did not read as a valid date.')

  // Recurrence (additive, validated). Only an ANCHOR row (parent_event_id IS NULL) may
  // carry a cadence — a DB CHECK forbids a materialised occurrence from itself recurring,
  // so for a child occurrence we leave recurrence untouched (read below before persisting).
  const submittedRepeatEdit = resolveSubmittedRepeat(formData.get('recurrenceRule') as string | null)
  const recurrenceRuleEdit = submittedRepeatEdit.rule
  const recurrenceTypeEdit: RecurrenceType = (VALID_RECURRENCE as string[]).includes(submittedRepeatEdit.type)
    ? submittedRepeatEdit.type
    : 'none'
  const recurrenceUntilEdit = submittedRepeatEdit.untilDate
    ? dateToWallClockIso(submittedRepeatEdit.untilDate)
    : null
  if (validateRecurrenceUntil(recurrenceTypeEdit, startsIso, recurrenceUntilEdit)) {
    return fail('The repeat end date must be after the start.')
  }

  const capacity = parseGroupSize(formData.get('capacity'))
  if (capacity === 'too-big') return fail(GROUP_SIZE_ERROR)

  const visibilityRaw = (formData.get('visibility') as string | null) || 'circle_only'
  // Validated here, COERCED below once the row's scope_type is in hand: circle_only on a
  // non-circle scope steps down to unlisted (ADR-883), exactly like createEvent. Without the
  // coercion an edit that picked "My circle" on a public-scoped event made it readable by its
  // host alone (the RLS circle_only branch only matches circle scopes) while staying link-open.
  const visibilityRequested = VALID_VISIBILITY.includes(visibilityRaw) ? visibilityRaw : 'circle_only'
  const category = (formData.get('category') as string | null)?.trim() || 'gathering'
  const energyRaw = (formData.get('energyTag') as string | null) || ''
  const energyTag = VALID_ENERGY.includes(energyRaw) ? energyRaw : null
  const coverImagePath = (formData.get('coverImagePath') as string | null)?.trim() || null
  const galleryImagePaths = parseGalleryPaths(formData.get('galleryImagePaths') as string | null)
  // Unified gallery: the FIRST gallery image IS the header/cover. Lead the gallery with the cover and
  // set cover_image_path = gallery[0], so the editor + event-page invariant holds from creation.
  const galleryWithCover =
    coverImagePath && !galleryImagePaths.includes(coverImagePath)
      ? [coverImagePath, ...galleryImagePaths]
      : galleryImagePaths
  const headerCover = galleryWithCover[0] ?? null
  // Price: the edit form always sends `priceCents` (the cents for a paid event, or '0' for Free,
  // which parsePriceCents turns into null so the price is cleared). We still guard on the field
  // being present so any other caller that omits it leaves price_cents untouched rather than wiping it.
  const priceFieldSent = formData.get('priceCents') !== null
  const priceCents = priceFieldSent ? parsePriceCents(formData.get('priceCents') as string | null) : null

  // Special instructions: only sent when non-empty (a blank edit never wipes a stored note,
  // mirroring the price field). When present, MERGE into the existing details JSONB so Vera's
  // structured harvest (lineup / schedule / tickets / links) survives an edit untouched.
  const siRaw = formData.get('specialInstructions')
  const specialInstructions = typeof siRaw === 'string' ? siRaw.trim() : null

  // Attach / detach the Journey (events.journey_id). Absent field = leave the link alone; blank =
  // detach; an id = attach, gated on the one Journey authority. Resolved BEFORE the write so a
  // rejected link fails the whole save rather than persisting the other edits without it.
  const editorId = await getMyProfileId()
  const journeyLink = await resolveJourneyLink(formData, editorId)
  if (!journeyLink.ok) return fail(journeyLink.message)

  const admin = createAdminClient()
  const { data: ev } = await admin
    .from('events')
    // host_id + the two Space axes come along for the payments gate below (LIVE-753): the tier that matters
    // is the PAYEE's, not the editor's (a cohost may edit an event they are not paid for).
    .select('slug, parent_event_id, details, scope_type, host_id, space_id, host_space_id, title, starts_at, time_zone, ends_at, location, capacity, price_cents')
    .eq('id', eventId)
    .maybeSingle()
  const evRow = ev as {
    slug: string; parent_event_id: string | null; details: unknown; scope_type: string | null
    host_id: string | null; space_id: string | null; host_space_id: string | null
    title: string | null; starts_at: string | null; time_zone: string | null; ends_at: string | null; location: string | null; capacity: number | null; price_cents: number | null
  } | null
  const slug = evRow?.slug
  if (!slug) return fail('This event could not be found.')
  // Recurrence is an anchor-only concern (a child occurrence cannot itself recur).
  const isAnchor = !evRow?.parent_event_id
  // The scope is fixed on edit, so the row's own scope_type is the authority the
  // visibility coercion (ADR-883 step-down) keys on.
  const visibility = coerceVisibilityForScope(visibilityRequested, evRow?.scope_type)

  // Merge the note into whatever details the event already carries (object only; anything else
  // resets to a fresh object). Only computed when a note was actually submitted.
  const existingDetails =
    evRow?.details && typeof evRow.details === 'object' && !Array.isArray(evRow.details)
      ? (evRow.details as Record<string, unknown>)
      : {}
  const mergedDetails = { ...existingDetails, specialInstructions }

  // Attach / detach the PLAN (events.plan_id), the same three-state contract as the Journey link
  // above: absent field = leave it alone, blank = detach, an id = attach once authorized. This link
  // was create-only until PROG-CAL3 — `updateEvent` never touched the column and no surface could
  // put an event back on its Plan, so one wrong link could only be repaired in SQL. Resolved
  // BEFORE the write against the Space that HOSTS this event, so a Plan from another Space fails
  // the save instead of being written by a service-role update nobody checked.
  // Against the HOSTING Space, through the one resolver: a hand-rolled host-then-space fallback
  // here would resolve the ROOT tenant for every personal event (see createEvent's note).
  const planLink = await resolvePlanLink(
    formData.get('planId'),
    await resolveHostingSpaceIdFromRow(evRow),
  )
  if (!planLink.ok) return fail(planLink.message)

  // Paid tickets come with Business (LIVE-753), asked of the Space that HOSTS this event (the payee's
  // side, not the editor's). Clearing a price is always allowed.
  if (priceFieldSent) {
    // SCAN-819: Frequency's own events are hosted by the root Space, which resolveHostingSpaceIdFromRow
    // collapses to null (personal). The ticket buy path and the tier editor keep root as the payee, so
    // this check does too, or staff get the personal-seller upgrade message on a root event.
    const root = await loadRootSpaceId()
    const payeeSpaceId = root && evRow.host_space_id === root ? root : await resolveHostingSpaceIdFromRow(evRow)
    const editPriceRefusal = await priceRefusal(priceCents, payeeSpaceId, evRow.price_cents)
    if (editPriceRefusal) return fail(editPriceRefusal)
  }

  const { error } = await admin
    .from('events')
    .update({
      title,
      description,
      location,
      starts_at: startsIso,
      ends_at: endsIso,
      capacity,
      visibility,
      category,
      energy_tag: energyTag,
      cover_image_path: headerCover,
      gallery_image_paths: galleryWithCover,
      // Only overwrite the ticket price when the form actually sent one (see priceFieldSent above),
      // so a free-mode edit never clears a price the editor did not surface.
      ...(priceFieldSent ? { price_cents: priceCents } : {}),
      // Only touch details when a note was submitted, merging so nothing else in the blob is lost.
      ...(specialInstructions ? { details: mergedDetails } : {}),
      // Only stamp recurrence on an anchor row; a child occurrence keeps recurrence_type 'none'.
      ...(isAnchor
        ? {
            recurrence_type: recurrenceTypeEdit,
            recurrence_rule: recurrenceRuleEdit,
            recurrence_until: recurrenceUntilEdit,
          }
        : {}),
      // The Journey association (journey_id), authorized above. Empty when the form sent no link,
      // so an editor that does not surface the field can never wipe one.
      ...journeyLink.patch,
      // The Plan this Production belongs to (plan_id), on the same absent/blank/id contract.
      ...planLink.patch,
    } as never)
    .eq('id', eventId)
  if (error) {
    console.error('updateEvent error', error)
    return fail('Could not save your changes. Please try again.')
  }
  await queueDateChangeNotice(eventId, { starts_at: evRow.starts_at, time_zone: evRow.time_zone })
  // A Network's yes or no was given on the title, time and place the event had (SCAN-983). When an edit
  // changes any of them the decision is forgotten and the event queues again (LIVE-939). Best effort:
  // the save is done, so a miss here is logged, never a failed save. A chapter-less event has no rows.
  if (approvalResetOnEdit(evRow, { title, starts_at: startsIso, ends_at: endsIso, location })) {
    const reset = await clearEventDecisions(eventId)
    if (!reset) console.error('[updateEvent] network decision reset failed', { eventId })
    // Only an event that had an answer is waiting again; one still in the queue rang when it arrived.
    if (reset === 'cleared' && editorId) scheduleNetworkEventWaitingNotice(eventId, editorId)
  }

  // RETIRE the dates the rule no longer produces, THEN materialise the ones it now does
  // (ADR-1304). Both are best-effort and the anchor is already saved, so a failure in either must
  // not report the save as failed; they are chained rather than fired in parallel so the log reads
  // in the order the work happened.
  //
  // 🔴 RETIREMENT RUNS FOR ANY ANCHOR, GENERATION ONLY FOR A RECURRING ONE. Turning a series off is
  // exactly the case where the future dates it already minted have to go, so gating the retirement
  // on "still recurring" would leave the worst version of this bug in place. `retireStaleOccurrences`
  // never touches a date a human is attached to, and never touches the past.
  if (isAnchor) {
    retireStaleOccurrences(eventId)
      .then(() =>
        recurrenceTypeEdit !== 'none' ? generateOccurrencesForAnchor(eventId) : 0,
      )
      .catch((e) => console.error('[updateEvent] occurrence reconciliation:', e))
  }

  // PROPAGATE the edit onto occurrences that already exist (ADR-884). generateOccurrencesForAnchor
  // above only MINTS missing occurrences and dedupes with ignoreDuplicates, so on its own an edit
  // changed the anchor and left every materialised child holding whatever it was born with. That
  // was visible in production as an anchor titled "Meld - Community Cowork" whose seven children
  // still read "MELD - A Community Cowork".
  //
  // Runs for ANY anchor, not just a still-recurring one: turning a series off must not strand the
  // occurrences it already made. Upcoming rows only (a past occurrence is a record of what
  // happened), and best-effort, because the anchor is already saved and a propagation failure must
  // not report the save as failed.
  const propagated = isAnchor
    ? propagateAnchorEditsToOccurrences(eventId).catch((e) =>
        console.error('[updateEvent] occurrence propagation:', e),
      )
    : null
  // A bigger room is a seat opening up: the people waiting move up, on every date this edit reached.
  if (capacityRose(evRow.capacity, capacity)) {
    fillWaitlistsLater(admin, eventId, propagated ? { anchorId: eventId, written: propagated } : undefined)
  }

  // Re-persist the structured address + re-geocode the venue (best-effort; never fails the save).
  await geocodeEventOnCreate(eventId, formData)
  // Edits kept for the dates not made yet follow the first date too (LIVE-4816).
  if (isAnchor) {
    keepSeriesEdit(admin, eventId, null).catch((e) => console.error('[updateEvent] dates not made yet:', e))
  }
  // Re-embed for the matching engine (fire-and-forget; no-ops if AI off).
  embedEvent(eventId).catch((e) => console.error('[events embed]', e))

  revalidatePath('/events')
  revalidatePath(`/events/${slug}`)
  revalidatePath(`/events/${slug}/manage`)
  revalidatePath('/feed')
  revalidatePath('/circles', 'layout')
  // A space event surfaces on its Space's Calendar console, public Calendar tab, and .ics
  // feed — refresh those too so a create/edit/cancel/delete shows up there without a wait.
  revalidatePath('/spaces', 'layout')
  // A linked event shows on its Journey, so refresh that tree when the link was touched.
  if (Object.keys(journeyLink.patch).length > 0) revalidatePath('/journeys', 'layout')
  // Navigation happens client-side off this result (a server redirect would
  // short-circuit returning the ActionResult).
  return ok({ slug })
}

// The "when" line for RSVP confirmations + reminders. starts_at stores the event's
// wall-clock as UTC PARTS, so we render those parts (timeZone:'UTC') to get the event's
// own local time, then label it with the event's REAL zone abbrev (PST/PDT/EST…) via
// lib/time/zone — not the literal "UTC" the old formatter printed. Reads identically to
// "Wed Jul 22 · 7:00 AM PDT".
function formatEventWhen(iso: string, tz: string = HOME_TZ): string {
  const base = new Date(iso)
    .toLocaleString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit',
      timeZone: 'UTC',
    })
    .replace(',', '')
    .replace(' at ', ' · ')
  const abbr = zoneAbbrev(iso, tz)
  return abbr ? `${base} ${abbr}` : base
}

// Best-effort, non-blocking RSVP confirmation email. Mirrors the reminder cron's
// send path exactly: events-category email preference gate (`shouldSend`) +
// suppression guard (inside sendRawEmail) + enqueueEmail outbox. Never throws into
// the RSVP action — any failure is swallowed and logged. Only called on a real
// transition into 'going'/'waitlist' (the action's own branches), so it can't
// double-send on a repeat toggle within the same status.
async function sendRsvpConfirmation(
  eventId: string,
  profileId: string,
  status: 'going' | 'waitlist',
): Promise<void> {
  const admin = createAdminClient()

  // time_zone is newer than the generated DB types, so selecting it yields a
  // SelectQueryError type — read untyped and cast to the shape we use (repo convention).
  const { data: evRaw } = await admin
    .from('events')
    .select('title, starts_at, ends_at, location, slug, description, scope_id, scope_type, is_cancelled, time_zone, host:profiles!host_id ( display_name )')
    .eq('id', eventId)
    .maybeSingle()
  const ev = evRaw as unknown as {
    title: string; starts_at: string; ends_at: string | null; location: string | null
    slug: string; description: string | null; scope_id: string | null; scope_type: string | null
    is_cancelled: boolean; time_zone: string | null; host: { display_name: string | null } | null
  } | null
  if (!ev || ev.is_cancelled) return
  const evTz = resolveZone(ev.time_zone)

  // The SMS leg is independent of the email leg (a member may want one and not the
  // other), so it runs in its own gated, self-contained try/catch below.
  void sendRsvpConfirmationSms(eventId, profileId, status, ev.title, ev.starts_at, evTz)

  try {
    const { data: profile } = await admin
      .from('profiles')
      .select('display_name, auth_user_id')
      .eq('id', profileId)
      .maybeSingle()
    if (!profile?.auth_user_id) return

    const { data: { user } } = await admin.auth.admin.getUserById(profile.auth_user_id)
    if (!user?.email) return

    // The ONE seam (ADR-169), not the bare preference read it replaced, which skipped suppression
    // (meta-scan B9 H6). Address first so suppression can see it. No subject on purpose: this is
    // the receipt for the member's own RSVP, seconds after they made it, not the Circle talking.
    if (!(await resolveSendGate(profileId, 'email', 'events', { email: user.email })).allowed) return

    let circleName: string | null = null
    if (ev.scope_type === 'circle' && ev.scope_id) {
      const { data: c } = await admin.from('circles').select('name').eq('id', ev.scope_id).maybeSingle()
      circleName = c?.name ?? null
    }

    const host = (ev as unknown as { host: { display_name: string | null } | null }).host
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
    const eventUrl = `${appUrl}/events/${ev.slug}`

    await sendEventRsvpConfirmationEmail({
      to:                 user.email,
      recipientName:      profile.display_name ?? 'there',
      recipientProfileId: profileId,
      eventTitle:         ev.title,
      whenAbsolute:       formatEventWhen(ev.starts_at, evTz),
      location:           ev.location,
      hostName:           host?.display_name ?? null,
      circleName,
      eventUrl,
      // Add-to-calendar reuses the same ICS route + Google URL builder the event
      // page uses; only sent for confirmed seats.
      icsUrl:             status === 'going' ? `${appUrl}/events/${ev.slug}/event.ics` : null,
      googleCalUrl:       status === 'going'
        ? buildGoogleCalendarUrl({
            title: ev.title, startsAt: ev.starts_at, endsAt: ev.ends_at,
            description: ev.description, location: ev.location, timeZone: evTz,
          })
        : null,
      status,
    })
  } catch (e) {
    console.error('[events rsvp confirmation email]', e)
  }
}

// Best-effort RSVP confirmation TEXT — the SMS sibling of the email leg above. Routes
// through sendSms, which enforces the FULL per-member gate (provisioning -> consent ->
// SMS prefs -> quiet hours), so it sends nothing until the A2P legal track is live AND
// the member opted in. Records an outbound 'sms' touch on the timeline only when the
// gate allowed the send. Never throws into the RSVP action. Carries sender identity +
// a STOP line (carrier requirement + the registered A2P samples).
async function sendRsvpConfirmationSms(
  eventId: string,
  profileId: string,
  status: 'going' | 'waitlist',
  eventTitle: string,
  startsAt: string,
  eventTimeZone: string,
): Promise<void> {
  try {
    const admin = createAdminClient()
    // home_timezone drives the quiet-hours check (cast: not in generated types yet).
    const { data: profile } = await admin
      .from('profiles')
      .select('home_timezone')
      .eq('id', profileId)
      .maybeSingle()
    const timeZone = (profile as { home_timezone?: string | null } | null)?.home_timezone ?? null

    // The event's OWN zone labels the when-line (a New York event must never read "PDT");
    // `timeZone` below is the MEMBER's home zone and only drives the quiet-hours gate.
    const when = formatEventWhen(startsAt, eventTimeZone)
    const body =
      status === 'going'
        ? `Frequency: You're going to ${eventTitle} on ${when}. Reply STOP to opt out.`
        : `Frequency: You're on the waitlist for ${eventTitle} on ${when}. We'll text if a spot opens. Reply STOP to opt out.`

    const decision = await sendSms({ profileId, category: 'events', body, timeZone })
    if (decision.allowed) {
      await recordContactInteraction({
        ownerProfileId: profileId,
        subjectKind: 'profile',
        subjectId: profileId,
        channel: 'sms',
        direction: 'outbound',
        summary: body,
        source: 'engagement',
        metadata: { kind: 'event_rsvp_confirmation', event_id: eventId, status },
        // Scope spine (ADR-827): first-class event scope, dual-written next to the legacy
        // metadata.kind + event_id convention.
        scope: { kind: 'event', id: eventId },
      })
    }
  } catch (e) {
    console.error('[events rsvp confirmation sms]', e)
  }
}

// Validated creation (Rewards Economy v3, ADR-305): an RSVP 'going' is the "use" that
// validates an event. The event's HOST (the beneficiary) is paid off the RSVPer's (the
// actor's) use when the RSVPer is an established member. Idempotent per event id + best-
// effort: pays the host exactly once across all attendees, never blocks the RSVP. Reads the
// host_id, then defers to the creation module (which runs the established-member gate).
async function fireEventValidation(eventId: string, rsvperId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data: ev } = await admin.from('events').select('host_id').eq('id', eventId).maybeSingle()
    const hostId = (ev as { host_id: string | null } | null)?.host_id
    if (!hostId) return
    const { awardValidatedCreation } = await import('@/lib/rewards/creation')
    await awardValidatedCreation(hostId, 'event', eventId, rsvperId)
  } catch (e) {
    console.error('[events creation validation]', e)
  }
}

// Re-read the PERSISTED RSVP status for a row after a write. The DB capacity trigger
// (enforce_event_rsvp_capacity, migration 20260610030000) silently coerces a 'going'
// write to 'waitlist' when the event is full, so the app's intended status can diverge
// from what actually landed. Side-effects (gems, host payout, confirmation + ICS) must
// branch on THIS value, never the intent — otherwise a demoted guest is paid + emailed
// as if confirmed. Best-effort: a read failure returns null so the caller falls back.
//
// 🔴 CORRECTION 2026-09-05 (scan-2 L5-01): the caller no longer falls back. "Fall back to the
// intent" meant that when NO row existed (an insert the DB refused, e.g. a suspended member's
// via trg_event_rsvps_block_suspended), `null` was read as "going": gems paid, streak ticked,
// the "You're going" email + SMS sent and a CRM lead captured, for an RSVP that was never
// stored. Every write now reads its own `error` first, and a null here after a write that
// reported success is treated as "the row cannot be read", which fires NOTHING. A missing
// confirmation email is recoverable; a paid gem for a seat that does not exist is not.
async function readRsvpStatus(eventId: string, profileId: string): Promise<string | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('event_rsvps')
    .select('status')
    .eq('event_id', eventId)
    .eq('profile_id', profileId)
    .maybeSingle()
  if (error) {
    console.error('[events rsvp status read]', error)
    return null
  }
  return (data as { status: string } | null)?.status ?? null
}

// Member-facing copy for a refused RSVP write. The DB's own reason stays in the server log; the
// member sees one plain sentence. The suspension trigger (migration 20270344000000) is the one
// refusal a member can do something about, so it gets its own line.
const RSVP_WRITE_FAILED = 'Could not save your RSVP. Please try again.'
// SEC-027: the database refuses a free seat on an event that sells tickets.
const RSVP_TICKETED = 'This one sells tickets. Grab a ticket to save your seat.'
const RSVP_SUSPENDED = 'Your account is suspended, so you cannot RSVP right now.'

/**
 * The locked yes (lib/events/locked-allowance.ts). When the app is about to write `going` and a guest
 * limit applies, the member's own session calls one database function that counts the people going
 * and writes the seat under the event's lock: going, or waitlist once the limit is reached. Not
 * handled (no limit, gates not live, function not installed) means the caller's own write runs,
 * exactly as before.
 */
async function lockedYes(
  session: unknown,
  eventId: string,
  next: 'going' | 'waitlist',
  pending: boolean,
): Promise<{ handled: true; error: { message?: string } | null } | { handled: false }> {
  if (next !== 'going') return { handled: false }
  const limit = await eventGuestLimit(eventId)
  if (limit == null) return { handled: false }
  const result = await sayYesWithinGuestAllowance(session, { eventId, limit, pending })
  if (result.status === 'unavailable') return { handled: false }
  if (result.status === 'failed') return { handled: true, error: result.error ?? { message: 'The seat was not written.' } }
  return { handled: true, error: null }
}

function rsvpWriteFailure(error: { message?: string } | null | undefined): ActionResult<never> {
  console.error('[events rsvp write]', error)
  const msg = error?.message ?? ''
  if (/sells tickets/i.test(msg)) return fail(RSVP_TICKETED)
  return fail(/suspend/i.test(msg) ? RSVP_SUSPENDED : RSVP_WRITE_FAILED)
}

// `event.rsvp` — the final step of the `circle_to_rsvp` funnel (lib/analytics/journeys.ts), and
// LIVE-189. The taxonomy has registered this event since ADR-070 while NOTHING emitted it, so the
// funnel's last step read 0 and meant "not measured", never "nobody went". RSVP is the conversion
// this product exists to produce, so that was the most expensive hole in the readout.
//
// EXACTLY ONCE PER (profile, event), the same shape `account.created` uses in
// app/auth/callback/route.ts: `recordEngagementEvent` upserts on `idempotency_key` with
// `ignoreDuplicates`, so a STABLE key means a withdraw-and-re-RSVP, a second device, a double tap
// or a QR door scan on top of an existing seat all re-attempt the same row and the ledger drops
// it. Nothing to reconcile, no window to miss, and the funnel counts people rather than taps.
//
// WHERE it fires: only from `onGoing`, i.e. only when a CONFIRMED seat persisted. A waitlisted or
// host-pending row is not an RSVP conversion, and neither branch calls onGoing. A host RSVPing to
// their own event does count here — the reward paths exclude that for anti-farming reasons, which
// is about payouts, not about whether an RSVP happened.
//
// FAIL-SAFE: `track()` already swallows its ledger write, and the work is registered with
// `after()` (LIVE-2307), so it finishes inside the request without delaying the RSVP. An
// analytics row never delays or breaks an RSVP.
function recordRsvpConversion(eventId: string, profileId: string): void {
  scheduleConfirmedRsvp(eventId, profileId)
}

// Does this event make people wait for the host? Reads `events.rsvp_requires_approval`
// (20270303000000) and FAILS CLOSED: an error, or no row at all, answers `true`.
//
// 🔴 CORRECTION 2026-09-05 (scan-2 L5-15). This replaces `eventRequiresApproval` from
// lib/events/rsvp-depth.ts at every RSVP write in this file. That reader's comment calls
// admitting on a failed read "the fail-safe direction". It is not, for the one thing the gate
// exists to protect: an approval-gated event hides its venue until the host says yes, and an
// admission cannot be un-seen. A request that lands as pending on a flaky read can be approved a
// minute later; a member admitted past the host's gate has already been told they are in and
// shown the address. The row's own `eventOpenForRsvp` read has just confirmed the event exists,
// so a null row here IS a read failure, not an unknown event.
async function eventRequiresApprovalOrClosed(eventId: string): Promise<boolean> {
  const admin = createAdminClient()
  // rsvp_requires_approval postdates the generated types (ADR-246), so the read is untyped.
  // eslint-disable-next-line no-restricted-syntax -- events.rsvp_requires_approval not in generated types yet (ADR-246 exception)
  const { data, error } = await (admin as unknown as SupabaseClient)
    .from('events')
    .select('rsvp_requires_approval')
    .eq('id', eventId)
    .maybeSingle()
  if (error || !data) {
    console.error('[events approval gate read]', error ?? 'no row')
    return true
  }
  return (data as { rsvp_requires_approval: boolean | null }).rsvp_requires_approval === true
}

// The RSVP gate for the actions in this file (ADR-1174, ADR-1175). The read and the cancelled /
// finished checks live in lib/events/rsvp-gate.ts, shared with the depth sheet (SCAN-697); the
// host's booking window is enforced HERE, in the action, and not only in the page, because a
// control that merely hides a button is not a window (SCAN-528 pins this line to this file).
async function rsvpGate(eventId: string): Promise<RsvpGate> {
  const loaded = await loadRsvpEvent(createAdminClient(), eventId)
  if (!loaded) return CLOSED_FOR_RSVP
  const { ev, zone } = loaded
  return { open: true, windowOpen: rsvpWindowStateFromDetails(ev.details, zone) === 'open' }
}

// The event's host. Used to deny attendance gamification credit to the host of
// the event itself (anti-farming: no self-attendance rewards). Best-effort: a
// read failure returns null, so the caller treats it as "not the host" and the
// normal (other-attendee) reward path runs.
async function readEventHostId(eventId: string): Promise<string | null> {
  const admin = createAdminClient()
  const { data } = await admin.from('events').select('host_id').eq('id', eventId).maybeSingle()
  return (data as { host_id: string | null } | null)?.host_id ?? null
}

// Drop / update / remove the "<Name> RSVP'd" entry in the event's activity feed
// (event_posts) when someone RSVPs going (EVENTS activity loop). One entry per
// (event, profile) — the partial unique index (kind='rsvp') keeps a changed RSVP
// from spamming the feed, so this UPSERTS rather than appends. A member's optional
// note (item: leave a comment when you RSVP) rides as the entry's body.
//
//   • going = true  → ensure the entry exists; when `note` is provided, set the body.
//                     A plain re-RSVP (note undefined) never wipes an earlier note.
//   • going = false → remove the entry (they moved to maybe / waitlist / not_going).
//
// Best-effort by construction: wrapped so a feed hiccup never blocks or breaks the
// RSVP itself. `event_posts.kind` reaches the DB through the untyped-client cast below
// (repo convention). ⚠️ CORRECTED 2026-09-06 (HYG-054): this said migration 20261125000000
// was "not yet applied — until then this quietly no-ops". It IS applied. The Supabase
// migration ledger carries version 20261125000000 (event_posts_kind) and the live schema
// has `event_posts.kind`, both re-read 2026-09-06; the ledger table records no apply
// timestamp, so the version's presence is the only date evidence there is. The path is
// live, not a no-op, and the column is in lib/database.types.ts, so the cast above it is
// now avoidable rather than necessary.
const MAX_RSVP_NOTE = 500

async function syncRsvpActivityPost(
  eventId: string,
  profileId: string,
  going: boolean,
  note?: string | null,
): Promise<void> {
  try {
    const admin = createAdminClient()
    // eslint-disable-next-line no-restricted-syntax -- event_posts.kind not in generated types yet (ADR-246 exception)
    const db = admin as unknown as SupabaseClient

    const { data: existing } = await db
      .from('event_posts')
      .select('id')
      .eq('event_id', eventId)
      .eq('profile_id', profileId)
      .eq('kind', 'rsvp')
      .maybeSingle()
    const existingId = (existing as { id: string } | null)?.id ?? null

    if (!going) {
      if (existingId) await db.from('event_posts').delete().eq('id', existingId)
      return
    }

    const body = (note ?? '').trim().slice(0, MAX_RSVP_NOTE)
    if (existingId) {
      // Only rewrite the body when a note was explicitly supplied — a plain Going
      // tap (note undefined) leaves any earlier note intact.
      if (note !== undefined) {
        await db.from('event_posts').update({ body }).eq('id', existingId)
      }
      return
    }
    await db
      .from('event_posts')
      .insert({ event_id: eventId, profile_id: profileId, body, kind: 'rsvp' })
  } catch (e) {
    console.error('[events rsvp activity post]', e)
  }
}

// SEGMENT the guest into the HOSTING Space's CRM (owner directive 2026-07-26): an RSVP to a
// space-hosted event captures the guest through the 'event' lead door, labeled with the event
// and tiered going-vs-maybe — so the Space can segment guests for future marketing + follow-up
// and the guest shows on its Resonance timeline. Consent-honest by the door's own rule
// (attendance is NOT mail consent; bulk marketing still needs an opt-in; 1:1 outreach works).
// Never captures into the ROOT space (its lane is the platform CRM). Fire-and-forget, fail-safe.
async function captureRsvpLead(
  eventId: string,
  profileId: string,
  tier: 'rsvp' | 'rsvp_maybe',
): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data: ev } = await admin
      .from('events')
      .select('title, space_id, host_space_id')
      .eq('id', eventId)
      .maybeSingle()
    const evRow = ev as unknown as {
      title: string
      space_id: string | null
      host_space_id: string | null
    } | null
    // This site ALREADY had the root guard, spelled by hand on the next two lines. It now asks the
    // one resolver instead: same answer, one rule, and nothing left for the next reader to copy.
    const spaceId = await resolveHostingSpaceIdFromRow(evRow)
    if (!evRow || !spaceId) return

    const { data: prof } = await admin
      .from('profiles')
      .select('display_name, auth_user_id')
      .eq('id', profileId)
      .maybeSingle()
    if (!prof?.auth_user_id) return
    const { data: { user } } = await admin.auth.admin.getUserById(prof.auth_user_id)
    if (!user?.email) return

    const captured = await captureEventLead({
      spaceId,
      email: user.email,
      displayName: prof.display_name,
      eventTitle: evRow.title,
      tier,
      capturedByProfileId: profileId,
    })

    // EMAIL-131: a CONFIRMED seat is a moment the Space can follow up on (its rsvp.created rules).
    // Read from the stored row, not the caller's intent: a waitlist spot, a maybe or a request the
    // host has not approved yet starts nothing.
    if (tier === 'rsvp' && captured?.contactId) {
      const { data: seat } = await admin
        .from('event_rsvps')
        .select('status, approval_status')
        .eq('event_id', eventId)
        .eq('profile_id', profileId)
        .maybeSingle()
      const row = seat as { status?: string | null; approval_status?: string | null } | null
      if (row?.status === 'going' && row.approval_status !== 'pending') {
        await signalSpaceRsvp({ spaceId, contactId: captured.contactId, eventId, eventTitle: evRow.title })
      }
    }
  } catch (e) {
    console.error('[events rsvp lead capture]', e)
  }
}

/** Tell the host a member asked to join, or is going (LIVE-2360). A request the host must approve
 *  used to land with no notice at all, so the guest waited on a host who never knew. Rides the
 *  `event.notice` row, so the host's own inapp_events switch decides. Best-effort, never throws. */
async function notifyHostOfRsvp(eventId: string, actorId: string, kind: HostRsvpNotice): Promise<void> {
  try {
    const db = createAdminClient()
    const { data: ev, error } = await db.from('events').select('host_id, host_space_id, space_id, title').eq('id', eventId).maybeSingle()
    if (error) throw error
    if (!ev) return
    const recipient = await rsvpRecipient(db, ev)
    if (!recipient || recipient === actorId) return
    await notifyEventPeople([recipient], actorId, kind, eventId, hostRsvpLine(kind, ev.title))
  } catch (e) {
    console.error('[events rsvp host notice]', e)
  }
}

export async function toggleRSVP(eventId: string) {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return
  const gate = await rsvpGate(eventId)
  if (!gate.open) return

  const admin = createAdminClient()
  const supabase = await createClient()

  const { data: existing } = await admin
    .from('event_rsvps')
    .select('id, status, approval_status')
    .eq('event_id', eventId)
    .eq('profile_id', myProfileId)
    .maybeSingle()

  // A members-only Circle gathering takes a seat only from someone still inside the Circle. This
  // toggle is also the WITHDRAW, so a seat they already hold can always be given up.
  const holdingSeat = existing?.status === 'going' || existing?.status === 'waitlist'
  if (!holdingSeat && !(await canAnswerCircleEvent(admin, eventId, myProfileId))) return

  // Side-effects for an intent-to-attend RSVP (only when truly 'going', never on
  // waitlist). Gems are the first-RSVP web reward; attendance zaps come at
  // check-in. We keep the streak/achievement tick that already lived here.
  const onGoing = (firstTime: boolean) => {
    if (firstTime) {
      // Attendance credit (achievement + streak + gem) is a FIRST-RSVP reward,
      // and never for your own event (anti-farming: a host can't farm attendance
      // by RSVPing to events they host, nor by un/re-RSVPing to repeat the tick).
      void (async () => {
        const isOwnEvent = (await readEventHostId(eventId)) === myProfileId
        if (isOwnEvent) return
        processGamificationEvent({ type: 'event_attend', profileId: myProfileId }).catch((e) => console.error('[events gamification]', e))
        recordStreakActivity(myProfileId, 'attendance').catch((e) => console.error('[events gamification]', e))
        // One row per (event, profile); the gem fires once on the first RSVP.
        awardGems(myProfileId, 'event_rsvp').catch((e) => console.error('[events gamification]', e))
      })()
    }
    // Validated creation pays the host (idempotent per event, so any 'going' is safe).
    fireEventValidation(eventId, myProfileId).catch((e) => console.error('[events creation validation]', e))
    // The funnel's RSVP conversion (LIVE-189). Outside the `firstTime` arm on purpose: a re-join
    // is still this member's RSVP to this event, and the stable idempotency key is what makes it
    // count once rather than the caller's guess about which tap was the first.
    recordRsvpConversion(eventId, myProfileId)
  }

  if (existing) {
    if (existing.status === 'going' || existing.status === 'waitlist') {
      // Withdraw. If we freed a confirmed seat, pull the next person off the
      // waitlist (warm proof of momentum, never fake scarcity).
      const { freed, error } = await leaveSeat(supabase, existing.id, existing, { status: 'not_going' })
      // A refused withdrawal leaves the seat held: nothing below may pretend it was freed. This
      // is a <form action> with no channel back to the page, so the outcome is logged, not shown.
      if (error) { rsvpWriteFailure(error); return }
      // Withdrawing pulls their "RSVP'd" entry out of the activity feed.
      await syncRsvpActivityPost(eventId, myProfileId, false)
      if (freed) {
        // The promoted seat is returned so its holder can be TOLD (scan-2 L5-02): every waitlist
        // email promises "we'll let you know", and a silent promotion breaks that promise.
        const promoted = await promoteFromWaitlist(eventId).catch((e) => { console.error('[events waitlist]', e); return null })
        if (promoted) await notifyPromotedSeat(promoted, eventId).catch((e) => console.error('[events waitlist notify]', e))
      }
    } else {
      // Re-join is a JOIN, so the host's booking window applies to it. Withdrawing above never
      // consults the window: closing RSVPs must not trap the people who already answered.
      if (!gate.windowOpen) return
      // Re-join: honour real capacity — waitlist only when genuinely full.
      const { isFull } = await getCapacityInfo(eventId)
      // A re-join is a new yes, so it asks the guest allowance too (it used to ask only the room).
      const next = isFull || !(await checkEventGuestMeter(eventId)).ok ? 'waitlist' : 'going'
      // The approval gate applies to a RE-join too. The row reaching this branch is
      // maybe/not_going — NOT currently in — so "an existing row already cleared the gate"
      // does not hold: a withdrawn 'pending' request must stay a request (re-joining is not
      // the host saying yes), and a maybe row never consulted the gate at all. Only a row
      // the host already 'approved' skips the queue.
      const needsApproval =
        existing.approval_status === 'approved'
          ? false
          : existing.approval_status === 'pending'
            ? true
            : await eventRequiresApprovalOrClosed(eventId)
      const locked = await lockedYes(supabase, eventId, next, needsApproval)
      const { error } = locked.handled
        ? locked
        : await supabase
        .from('event_rsvps')
        .update({
          status: next,
          ...(needsApproval && existing.approval_status !== 'pending'
            ? { approval_status: 'pending' }
            : {}),
        })
        .eq('id', existing.id)
      // A refused write is the end of the story: no gems, no feed line, no email, no lead
      // (scan-2 L5-01). Logged only; a <form action> has nowhere to show the message.
      if (error) { rsvpWriteFailure(error); return }
      // The capacity trigger has the final say (a concurrent fill demotes 'going' →
      // 'waitlist'), so branch the side-effects on the PERSISTED status, not the
      // app's intent — otherwise a waitlisted guest gets gems / a host payout / a
      // "you're going" confirmation they shouldn't.
      const stored = await readRsvpStatus(eventId, myProfileId)
      // On a read failure (null) fall back to the intent; otherwise trust the row.
      // CORRECTION 2026-09-05 (scan-2 L5-01): no fallback. A row that cannot be read back is
      // not a seat, and nothing that means "you are in" may fire on the intent alone.
      if (!stored) { console.error('[events rsvp] row unreadable after update', { eventId, myProfileId }); return }
      const effective: 'going' | 'waitlist' = stored === 'going' ? 'going' : 'waitlist'
      // Nothing that means "you are in" fires while the request is pending (mirrors the
      // first-RSVP arm below): no gems/payout, no feed line, no "you're going" email.
      if (needsApproval) await notifyHostOfRsvp(eventId, myProfileId, 'rsvp_request')
      else if (effective === 'going') await notifyHostOfRsvp(eventId, myProfileId, 'rsvp_going')
      if (!needsApproval) {
        if (effective === 'going') onGoing(false)
        // Post the "RSVP'd" activity entry only for a confirmed seat (never waitlist).
        await syncRsvpActivityPost(eventId, myProfileId, effective === 'going')
        // Fire-and-forget confirmation — never blocks/breaks the RSVP (best-effort,
        // self-contained try-catch + pref/suppression gating inside the helper).
        sendRsvpConfirmation(eventId, myProfileId, effective).catch((e) =>
          console.error('[events rsvp confirmation email]', e)
        )
      }
      // Segment into the hosting Space's CRM for follow-up (fire-and-forget).
      void captureRsvpLead(eventId, myProfileId, 'rsvp')
    }
  } else {
    // A first RSVP is a join, so the booking window applies.
    if (!gate.windowOpen) return
    const { isFull } = await getCapacityInfo(eventId)
    // Guests per event on the host's plan (LIVE-750): past it, a new yes joins the waitlist, the
    // same way a full room does. Nobody already going is moved.
    const next = isFull || !(await checkEventGuestMeter(eventId)).ok ? 'waitlist' : 'going'
    // The host's approval gate (20270303000000). A pending seat is a REQUEST, not an admission,
    // so it is written the same way a guest's is (capture_guest_rsvp keys on the same column) and
    // the side-effects below are held back until the host says yes.
    const needsApproval = await eventRequiresApprovalOrClosed(eventId)
    const locked = await lockedYes(supabase, eventId, next, needsApproval)
    const { error } = locked.handled
      ? locked
      : await supabase.from('event_rsvps').insert({
          event_id: eventId,
          profile_id: myProfileId,
          status: next,
          approval_status: needsApproval ? 'pending' : 'none',
        })
    // The insert the DB refuses (a suspended member, a constraint) used to fall through to the
    // side-effects below with no row behind them (scan-2 L5-01). It stops here now.
    if (error) { rsvpWriteFailure(error); return }
    // Branch on the PERSISTED status (the trigger may demote to waitlist), not intent.
    const stored = await readRsvpStatus(eventId, myProfileId)
    // CORRECTION 2026-09-05 (scan-2 L5-01): a null here used to fall back to `next`. It no longer
    // does; an unreadable row fires nothing.
    if (!stored) { console.error('[events rsvp] row unreadable after insert', { eventId, myProfileId }); return }
    const effective: 'going' | 'waitlist' = stored === 'going' ? 'going' : 'waitlist'
    // Nothing that means "you are in" fires while a request is pending: no seat-confirming email,
    // no feed line, no gems. Telling someone they are going and then making them wait for a host
    // is worse than either outcome on its own.
    if (needsApproval) await notifyHostOfRsvp(eventId, myProfileId, 'rsvp_request')
    else if (effective === 'going') await notifyHostOfRsvp(eventId, myProfileId, 'rsvp_going')
    if (!needsApproval) {
      if (effective === 'going') onGoing(true)
      await syncRsvpActivityPost(eventId, myProfileId, effective === 'going')
      sendRsvpConfirmation(eventId, myProfileId, effective).catch((e) =>
        console.error('[events rsvp confirmation email]', e)
      )
    }
    // Segment into the hosting Space's CRM for follow-up (fire-and-forget). A request still
    // signals intent, so this runs either way.
    void captureRsvpLead(eventId, myProfileId, 'rsvp')
  }

  revalidatePath('/events', 'layout')
  revalidatePath('/feed')
  revalidatePath('/circles', 'layout')
  // A space event surfaces on its Space's Calendar console, public Calendar tab, and .ics
  // feed — refresh those too so a create/edit/cancel/delete shows up there without a wait.
  revalidatePath('/spaces', 'layout')
}

// Explicit RSVP intent (going / maybe / not_going). Unlike `toggleRSVP` (which
// flips between attend/withdraw), this lets a member move directly between the
// three states the RSVP control offers — Going, Interested (maybe), and Can't go.
// This is the FREE-event / RSVP path — entirely independent of the ticket branch
// (a priced event with a payouts-ready host renders TicketButton instead). A free
// event never routes through Stripe; the member just lands in `event_rsvps` here.
// Self-authorized: only ever touches the caller's own RSVP row.
//
//   • 'going'      → honours real capacity (full ⇒ 'waitlist'); fires the
//                    confirmation email + the going side-effects, exactly like
//                    toggleRSVP. Never double-sends within the same status.
//   • 'maybe'      → soft interest. Does NOT consume capacity and NEVER emails.
//                    If the member was holding a confirmed seat, leaving it frees
//                    it, so we promote the next person off the waitlist.
//   • 'not_going'  → withdraw. Frees a seat + promotes from waitlist if needed.
//
// `opts.slug` (when the caller knows it — the detail control passes it) revalidates
// the specific /events/[slug] page so the RSVP reflects immediately, not only via
// the broader /events layout sweep. `opts.message` is the member's optional note,
// which rides along as the body of their "RSVP'd" activity-feed entry (a Going
// RSVP posts / updates that entry; anything else removes it).
//
// Returns (added 2026-09-05, scan-2 L5-01): `{ error }` when a write was attempted and the DB
// refused it (the member's row did NOT change and NO side-effect fired), `{ data: undefined }`
// when the request was honoured (a write landed, or the row already said so), and void when
// nobody is signed in. A closed event is an `{ error }` too since LIVE-4628, with the reason to
// show; isRsvpClosed tells it from a failed write. The QR door and the RSVP control show the
// refusal instead of a lit "Going" over an absent row.
export async function setRsvpStatus(
  eventId: string,
  intent: 'going' | 'maybe' | 'not_going',
  opts?: { slug?: string; message?: string; /** Internal: a sibling seat of a Run (lib/events/run-series.ts). */ fromRun?: boolean },
): Promise<ActionResult<void> | void> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return
  const gate = await rsvpGate(eventId)
  const keepsSeat = async () =>
    opts?.message === undefined && ['going', 'waitlist'].includes((await readRsvpStatus(eventId, myProfileId)) ?? '')
  if (!gate.open) return fail(RSVP_EVENT_CLOSED)
  // The booking window stops people taking a SEAT. Every move that gives one up ('maybe' frees it,
  // 'not_going' withdraws) stays available, so a host closing RSVPs does not lock anyone into a
  // seat they no longer want.
  // Somebody already in keeps their seat, so pressing Going again (or scanning in at the door) is still a yes.
  if (!gate.windowOpen && intent === 'going') return (await keepsSeat()) ? ok() : fail(RSVP_WINDOW_CLOSED)

  const admin = createAdminClient()
  const supabase = await createClient()
  // Members-only Circle gatherings answer to the Circle, even from a tab opened before a removal.
  // Going and maybe are answers and need a place in the Circle (private.can_answer_event says the
  // same). Not going is never refused: leaving must always work.
  if ((intent === 'going' || intent === 'maybe') && !(await canAnswerCircleEvent(admin, eventId, myProfileId))) {
    return fail('This one is for members of its Circle.')
  }

  const { data: existing } = await admin
    .from('event_rsvps')
    .select('id, status, approval_status')
    .eq('event_id', eventId)
    .eq('profile_id', myProfileId)
    .maybeSingle()

  const prevStatus = existing?.status ?? 'not_going'
  // Set by the write itself (leaveSeat): did THIS call take a confirmed seat out of the room?
  let freedSeat = false

  // Side-effects for a true intent-to-attend (mirrors toggleRSVP's onGoing).
  const onGoing = (firstTime: boolean) => {
    if (firstTime) {
      // Attendance credit (achievement + streak + gem) is a FIRST-RSVP reward,
      // and never for your own event (anti-farming: a host can't farm attendance
      // by RSVPing to events they host, nor by un/re-RSVPing to repeat the tick).
      void (async () => {
        const isOwnEvent = (await readEventHostId(eventId)) === myProfileId
        if (isOwnEvent) return
        processGamificationEvent({ type: 'event_attend', profileId: myProfileId }).catch((e) => console.error('[events gamification]', e))
        recordStreakActivity(myProfileId, 'attendance').catch((e) => console.error('[events gamification]', e))
        awardGems(myProfileId, 'event_rsvp').catch((e) => console.error('[events gamification]', e))
      })()
    }
    // Validated creation pays the host (idempotent per event, so any 'going' is safe).
    fireEventValidation(eventId, myProfileId).catch((e) => console.error('[events creation validation]', e))
    // The funnel's RSVP conversion (LIVE-189). Outside the `firstTime` arm on purpose: a re-join
    // is still this member's RSVP to this event, and the stable idempotency key is what makes it
    // count once rather than the caller's guess about which tap was the first.
    recordRsvpConversion(eventId, myProfileId)
  }

  if (intent === 'going') {
    // No-op if already confirmed (going/waitlist) — avoids a redundant email.
    if (prevStatus !== 'going' && prevStatus !== 'waitlist') {
      const { isFull } = await getCapacityInfo(eventId)
      const next = isFull || !(await checkEventGuestMeter(eventId)).ok ? 'waitlist' : 'going'
      // The gate applies to every transition INTO going, not just a new row. "An existing row
      // already cleared the gate" only holds for a row the host approved: any row reaching this
      // branch is currently maybe/not_going (see the prevStatus guard above), so a 'pending'
      // request stays a request on the upgrade, and a maybe/not_going row — which never
      // consulted the gate — is derived against the event's setting. The already-in rule the
      // old comment protected still holds: going/waitlist rows never reach this branch, so
      // turning approval on later cannot retroactively suspend anyone on the roster.
      const needsApproval =
        existing?.approval_status === 'approved'
          ? false
          : existing?.approval_status === 'pending'
            ? true
            : await eventRequiresApprovalOrClosed(eventId)
      // 🔴 Both writes read their `error` (scan-2 L5-01). They used to be awaited and discarded,
      // so a refused insert (the suspended-member trigger, a constraint, a future policy) fell
      // straight through to readRsvpStatus, which found no row, and the `stored ?? next`
      // fallback below then treated the INTENT as the seat: gems, streak, "You're going" email
      // + SMS and a CRM lead, with no RSVP row and the page still showing the member as not
      // going. Repeatable per tap, capped only by the daily gem cap.
      const locked = await lockedYes(supabase, eventId, next, needsApproval)
      const { error: writeError } = locked.handled
        ? locked
        : existing
        ? await supabase
            .from('event_rsvps')
            .update({
              status: next,
              ...(needsApproval && existing.approval_status !== 'pending'
                ? { approval_status: 'pending' }
                : {}),
            })
            .eq('id', existing.id)
        : await supabase.from('event_rsvps').insert({
            event_id: eventId,
            profile_id: myProfileId,
            status: next,
            approval_status: needsApproval ? 'pending' : 'none',
          })
      if (writeError) return rsvpWriteFailure(writeError)
      // Branch the side-effects on the PERSISTED status: the capacity trigger may have
      // demoted this 'going' write to 'waitlist', and a waitlisted guest must not get
      // the gems / host payout / "you're going" confirmation. Fall back to intent on a
      // read failure.
      // CORRECTION 2026-09-05 (scan-2 L5-01): there is no fallback any more. A row that cannot
      // be read back after a write that reported success is a server fault, and the honest
      // answer to the member is "try again", not a lit Going with gems behind it.
      const stored = await readRsvpStatus(eventId, myProfileId)
      if (!stored) {
        console.error('[events rsvp] row unreadable after write', { eventId, myProfileId })
        return fail(RSVP_WRITE_FAILED)
      }
      const effective: 'going' | 'waitlist' = stored === 'going' ? 'going' : 'waitlist'
      // The host hears about it once (LIVE-4810): this branch only runs for somebody who was not
      // already in. A whole Run is one yes, but each session that needs approval is its own request.
      if (needsApproval) await notifyHostOfRsvp(eventId, myProfileId, 'rsvp_request')
      else if (effective === 'going' && !opts?.fromRun) await notifyHostOfRsvp(eventId, myProfileId, 'rsvp_going')
      if (!needsApproval) {
        if (effective === 'going') onGoing(!existing)
        // Post the "RSVP'd" entry (with the note) only for a confirmed seat.
        await syncRsvpActivityPost(eventId, myProfileId, effective === 'going', opts?.message)
        // A Run's sibling seats ride on the first session's confirmation: one email, not four.
        if (!opts?.fromRun) {
          sendRsvpConfirmation(eventId, myProfileId, effective).catch((e) =>
            console.error('[events rsvp confirmation email]', e)
          )
        }
      }
      // ONE SEAT FOR THE WHOLE RUN (lib/events/run-series.ts): saving a seat for one session of a Run
      // saves it for every upcoming session of the same Run, each through this same function, so every
      // gate (window, capacity, approval) applies per session. Siblings never recurse.
      if (!opts?.fromRun) {
        const siblings = await runSiblings(admin, eventId).catch((e) => {
          console.error('[events run siblings]', e)
          return []
        })
        for (const s of siblings) {
          await setRsvpStatus(s.id, 'going', { slug: s.slug, fromRun: true }).catch((e) =>
            console.error('[events run sibling rsvp]', { eventId: s.id, e }),
          )
        }
      }
      // Segment into the hosting Space's CRM for follow-up (fire-and-forget).
      void captureRsvpLead(eventId, myProfileId, 'rsvp')
    } else if (opts?.message !== undefined) {
      // Already confirmed (going/waitlist) and just adding or editing the note — no
      // status transition, so skip the email/gems above but still sync the feed entry.
      // A waitlisted member has no going entry, so this only writes when truly going.
      await syncRsvpActivityPost(eventId, myProfileId, prevStatus === 'going', opts.message)
    }
  } else {
    // maybe / not_going: a soft state, no email, no capacity consumed.
    const db = supabase
    if (existing) {
      if (existing.status !== intent) {
        // plus_ones only mean anything for a confirmed seat — clear on stepping back.
        const { freed, error } = await leaveSeat(db, existing.id, existing, { status: intent, plus_ones: 0 })
        // A refused step-back means the seat is STILL HELD: promoting the next waitlisted person
        // on top of it would overbook the room (scan-2 L5-01).
        if (error) return rsvpWriteFailure(error)
        freedSeat = freed
      }
    } else {
      const { error } = await db.from('event_rsvps').insert({
        event_id: eventId,
        profile_id: myProfileId,
        status: intent,
        plus_ones: 0,
      })
      if (error) return rsvpWriteFailure(error)
    }
    // Moving to maybe / not_going is no longer "going" → pull their feed entry.
    await syncRsvpActivityPost(eventId, myProfileId, false)
    // Freed a confirmed seat → pull the next person off the waitlist.
    if (freedSeat) {
      // And TELL them (scan-2 L5-02): promoteFromWaitlist returns the seat it moved precisely so
      // the holder, member or signed-out guest, can be notified. Both call sites dropped it.
      const promoted = await promoteFromWaitlist(eventId).catch((e) => { console.error('[events waitlist]', e); return null })
      if (promoted) await notifyPromotedSeat(promoted, eventId).catch((e) => console.error('[events waitlist notify]', e))
    }
    // A MAYBE is buying intent: segment into the hosting Space's CRM for the follow-up
    // funnel (fire-and-forget). An explicit Can't go just files — no capture.
    if (intent === 'maybe') void captureRsvpLead(eventId, myProfileId, 'rsvp_maybe')
  }

  revalidatePath('/events', 'layout')
  revalidatePath('/feed')
  revalidatePath('/circles', 'layout')
  // A space event surfaces on its Space's Calendar console, public Calendar tab, and .ics
  // feed — refresh those too so a create/edit/cancel/delete shows up there without a wait.
  revalidatePath('/spaces', 'layout')
  // Reflect the change on the event's own detail page right away when we know its slug.
  if (opts?.slug) revalidatePath(`/events/${opts.slug}`)
  return ok()
}

// Capacity-neutral headcount the host cares about: how many guests a confirmed
// attendee is bringing. Self-authorized (only the caller's own row), clamped to
// [0, MAX_PLUS_ONES] (lib/events/rsvp-gate.ts), and only meaningful for a 'going' RSVP — we
// no-op otherwise so it can't inflate a maybe/waitlist row. Does NOT consume seats (the
// capacity trigger counts 'going' rows, not plus_ones) and never emails.

export async function setRsvpPlusOnes(eventId: string, plusOnes: number) {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return

  const n = Number.isFinite(plusOnes) ? Math.max(0, Math.min(MAX_PLUS_ONES, Math.trunc(plusOnes))) : 0

  const admin = createAdminClient()
  const supabase = await createClient()

  const { data: existing } = await admin
    .from('event_rsvps')
    .select('id, status, plus_ones')
    .eq('event_id', eventId)
    .eq('profile_id', myProfileId)
    .maybeSingle()

  // Only a confirmed attendee can bring guests — guard rather than create rows.
  if (!existing || existing.status !== 'going') return

  // Adding a plus-one adds a head to the room, so it obeys the same two gates a fresh RSVP does:
  // a finished or cancelled event takes nothing, and a closed booking window takes no new seats.
  // REDUCING the count is always allowed, for the same reason a withdrawal is.
  const gate = await rsvpGate(eventId)
  const current = (existing as { plus_ones?: number | null }).plus_ones ?? 0
  if (n > current && (!gate.open || !gate.windowOpen)) return
  if (n > current && !(await canAnswerCircleEvent(admin, eventId, myProfileId))) return

  const { error } = await supabase
    .from('event_rsvps')
    .update({ plus_ones: n })
    .eq('id', existing.id)
  // Nothing changed, so nothing to refresh (scan-2 L5-01: every event_rsvps write reads its error).
  if (error) { rsvpWriteFailure(error); return }

  revalidatePath('/events', 'layout')
  revalidatePath('/feed')
  revalidatePath('/circles', 'layout')
  // A space event surfaces on its Space's Calendar console, public Calendar tab, and .ics
  // feed — refresh those too so a create/edit/cancel/delete shows up there without a wait.
  revalidatePath('/spaces', 'layout')
}

/** Why a check-in was refused (added 2026-09-05, scan-2 L5-21). `checkInEvent` used to answer a
 *  bare `{ ok: false }` for five different situations, so the QR door (app/q/[slug]/route.ts)
 *  could only redirect in silence. The reason is a fixed token, never copy: each surface writes
 *  its own sentence in the member's voice. */
export type CheckInFailReason =
  | 'signed_out'
  | 'unavailable'
  | 'window_closed'
  | 'checkin_off'
  | 'not_going'
  | 'pending'

export interface CheckInResult {
  ok: boolean
  alreadyCheckedIn?: boolean
  zapsAwarded?: number
  /** Present only when `ok` is false. */
  reason?: CheckInFailReason
}

// Verified-practice check-in (the North-Star `practice.verified` event). Server-
// authoritative: the event must be real, started, not cancelled, and the viewer
// must hold a seat — an RSVP of 'going' or a succeeded ticket (LIVE-317). Idempotent
// per (event, profile); the first check-in records the ledger event, awards zaps,
// and ticks the attendance streak.
// (RSVP = gems web-action; check-in = zaps verified practice; see ADR-021/024.)
export async function checkInEvent(eventId: string): Promise<CheckInResult> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return { ok: false, reason: 'signed_out' }

  const admin = createAdminClient()
  // time_zone is newer than the generated DB types, so a plain typed select of it yields a
  // SelectQueryError type — read the row untyped and cast (repo convention). The column is
  // still returned at runtime.
  const { data: evRaw } = await admin
    .from('events')
    .select('starts_at, ends_at, is_cancelled, time_zone, theme')
    .eq('id', eventId)
    .maybeSingle()
  const ev = evRaw as unknown as {
    starts_at: string
    ends_at: string | null
    is_cancelled: boolean
    time_zone: string | null
    theme: unknown
  } | null
  // THE WINDOW (lib/events/checkin-window.ts). It opens once the event has actually STARTED in its
  // own zone — comparing the raw wall clock to now unlocked it, and awarded Zaps, ~7h early for a
  // PT event — and it SHUTS four hours past the end. There used to be no upper bound at all, so a
  // member marked going could check in to a gathering that ended in March and collect Zaps, a
  // streak tick and verified-member standing for it (ADR-1175).
  const evCheckInTz = resolveZone(ev?.time_zone)
  if (!ev || ev.is_cancelled) return { ok: false, reason: 'unavailable' }
  if (!checkInWindowOpen(ev.starts_at, ev.ends_at, evCheckInTz)) return { ok: false, reason: 'window_closed' }
  // The host's switch (lib/events/checkin-enabled.ts). Enforced HERE and not only in the UI:
  // a control that hides the button while the action still records attendance and pays Zaps is
  // not a switch, it is a coat of paint. Defaults on, so no existing event changes.
  if (!readEventCheckInEnabled(ev.theme)) return { ok: false, reason: 'checkin_off' }

  // 🔴 `status` ALONE IS NOT A SEAT. The host's approval gate writes a pending request as
  // status='going' + approval_status='pending' (see the insert above), so selecting `status` only
  // let an unapproved requester check in through the printed QR door (app/q/[slug]/route.ts) and
  // collect practice.verified, Zaps, an attendance-streak tick and permanent verified-member
  // standing — the exact side effects the approval gate holds back everywhere else. Same rule, same
  // module, as the venue disclosure on the event page: lib/events/admission.ts.
  const { data: rsvp } = await admin
    .from('event_rsvps')
    .select('status, approval_status')
    .eq('event_id', eventId)
    .eq('profile_id', myProfileId)
    .maybeSingle()
  const seatedByRsvp = rsvp?.status === 'going' && !isPendingApproval(rsvp)
  if (!seatedByRsvp) {
    // A TICKET IS A SEAT (LIVE-317). `claim_guest_tickets()` sets `buyer_profile_id` and mints no
    // RSVP row, and a member who pays on a tickets-mode event has no RSVP row either. Refusing
    // `not_going` here meant nobody holding a ticket could ever check in, on either door. Same
    // read as lib/billing/tickets.hasTicket, kept inline so the action does not pull Stripe in:
    // a succeeded ticket bought by THIS profile for THIS event.
    const { data: ticket } = await admin
      .from('event_tickets')
      .select('id')
      .eq('event_id', eventId)
      .eq('buyer_profile_id', myProfileId)
      .eq('status', 'succeeded')
      .limit(1)
      .maybeSingle()
    if (!ticket) {
      if (rsvp?.status === 'going' && isPendingApproval(rsvp)) return { ok: false, reason: 'pending' }
      return { ok: false, reason: 'not_going' }
    }
  }

  // "Showed up" verification (ADR-420): physically checking in at a real event is the
  // baseline real-person signal. Idempotent (only sets verified_at once) + fail-safe.
  // Runs for any valid check-in, so a member already counted as attending still verifies.
  await markVerifiedByAttendance(myProfileId)

  const { recorded } = await recordEngagementEvent({
    idempotencyKey: `event_checkin:${eventId}:${myProfileId}`,
    source: 'web',
    eventType: 'practice.verified',
    actorProfileId: myProfileId,
    context: { eventId, kind: 'event_checkin' },
    verifiedAt: new Date(),
  })
  if (!recorded) return { ok: true, alreadyCheckedIn: true }
  // 2026-09-05 (scan2 L4-01, ADR-1212): the Automations form offers event_attend; nothing recorded that
  // string, so a rule on it could never fire. A verified check-in is the attendance moment.
  recordEngagementEvent({
    idempotencyKey: `event_attend:${eventId}:${myProfileId}`,
    source: 'web',
    eventType: 'event_attend',
    actorProfileId: myProfileId,
    context: { eventId },
  }).catch(() => {})

  // Verified practice always earns zaps (regardless of channel) + a streak tick.
  let zapsAwarded = 0
  try {
    zapsAwarded = (await awardZapsForAction(myProfileId, 'event_attend')).amount
  } catch {
    // never let a reward read break the check-in
  }
  await recordStreakActivity(myProfileId, 'attendance').catch((e) => console.error('[events gamification]', e))
  // Connector loop (ADR-154 / ADR-777): if this attendee was captured as a guest for
  // THIS event by an inviter, that inviter earns the attend ⚡⚡ — their invitee showed up.
  // Fire-and-forget + fail-safe: a reward failure never affects the member's check-in.
  rewardConnectorAttendanceForCheckin(eventId, myProfileId).catch((e) => console.error('[connector]', e))
  // A first check-in changes the event's going/check-in counts the detail + manage
  // pages render, so refresh them (the 'going' branches already revalidate; this path didn't).
  revalidatePath('/events', 'layout')
  return { ok: true, zapsAwarded }
}

/** Host self-cancel. Returns `{}` on success and `{ error }` on a refusal or a failed write, so the
 *  Manage button and the Space calendar manager can tell a cancel that happened from one that did
 *  not (SCAN-700). Before this it returned nothing on every path and never read the update error,
 *  so a host was sent back to the event as if it were cancelled while nothing had been written. */
export async function cancelEvent(eventId: string): Promise<{ error?: string }> {
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return { error: 'Sign in to cancel this event.' }

  // AUTHORIZATION: the host, platform staff, or whoever manages the event's parent
  // scope (its circle or owning Space) may cancel — same authority that gates every
  // other management action (event.editSettings). Gating on host_id alone silently
  // no-op'd for a space/circle manager who is not the original host.
  const caps = await getEventCapabilities(eventId)
  if (!caps.has('event.editSettings')) return { error: 'Only the host or a manager can cancel this event.' }

  // Use the admin client (RLS-bypassing) AFTER the capability gate, mirroring the admin
  // cancel path. The events UPDATE RLS policy only permits the host or a guide+ circle
  // manager, so an RLS-bound update would silently flip zero rows for a legitimate non-host
  // SPACE manager — the exact bug this change fixes. getEventCapabilities is the authority.
  const admin = createAdminClient()
  // IDEMPOTENCY in the write: `.eq('is_cancelled', false)` means a re-cancel affects
  // zero rows, and `.select('id')` returns the affected row, so `firstCancel` is true
  // ONLY on the live → cancelled transition — the sole condition under which we fan out
  // refunds. Authorization is enforced by the capability check above, so this update is
  // keyed on id (the manager need not be the host_id).
  const { data: flipped, error } = await admin
    .from('events')
    .update(cancelAudit(myProfileId, null))
    .eq('id', eventId)
    .eq('is_cancelled', false)
    .select('id')
  if (error) {
    log.error('events.cancel.update_failed', { eventId, error: briefError(error) })
    return { error: 'Could not cancel the event. Try again.' }
  }

  const firstCancel = (flipped ?? []).length > 0

  revalidatePath('/events')
  revalidatePath('/feed')
  revalidatePath('/circles', 'layout')
  // A space event surfaces on its Space's Calendar console, public Calendar tab, and .ics
  // feed — refresh those too so a create/edit/cancel/delete shows up there without a wait.
  revalidatePath('/spaces', 'layout')

  // Only refund paid tickets + notify attendees on the host-driven live → cancelled
  // transition. Mirrors the admin path (refundAndNotifyForCancelledEvent is idempotent
  // per-charge, and this guard prevents a double-refund on repeated cancels).
  if (firstCancel) {
    await refundAndNotifyForCancelledEvent(eventId)
  }
  return {}
}

// ── Edit re-entry: the redraw (ADR-450 §2 · ADR-994 · ADR-996) ────────────────────────────────
//
// The Guided section of an Event's Inspector rail: the Spark's dials run over the LIVE event.
// Same four steps as every other entity (lib/studio/kernel/redraw.ts): resolve the pins, DELETE
// them from the patch, diff what is left, write only what moved.
//
// TWO THINGS ARE HONESTLY DIFFERENT ABOUT AN EVENT:
//
//   1. THERE IS NO LOCK TO OFFER. The Event manifest declares `steer: { mood, directions }` and
//      no `lock` (lib/studio/entities/event.ts), so `declaredLockKeys` resolves every requested
//      pin to nothing and the rail renders no pins at all. That is not a gap here: the redraw is
//      bounded to the two PROSE fields below, and everything a host would want to pin (the date,
//      the place, the price, the tiers, the lineup) is outside that boundary already and cannot
//      be touched by any redraw. Widening the redraw later means declaring `lock` on the
//      manifest first, which is an entity change, not an action change.
//   2. THERE IS NO "edit this event" VERA PATH. Events have a Spark and a poster scan, not an
//      edit planner, so the redraw re-runs the entity's own declared Spark (draftEventSpark)
//      over the event's own facts. That is exactly what "draft it again" means, and the Spark
//      already carries the mood dial natively.
//
// The write is deliberately narrow: TITLE and DESCRIPTION only. A model re-reading its own draft
// must never be able to move a date, a venue, or a price on a live event that people have
// already booked.

/** The manifest paths an Event redraw may touch. The rest of the flyer is the host's own fact. */
const EVENT_REDRAW_PATHS = ['title', 'description'] as const

/** What one Event redraw did: what moved, what the pins held (nothing today: the manifest
 *  declares no lock), and the previous values, for a one-tap put-it-back. */
export interface EventRedrawResult {
  changes: FieldChange[]
  kept: string[]
  before: { title?: string; description?: string }
}

/** The gate: event.editSettings, the same capability the rail is gated on. Returns the event's
 *  current copy plus the caller. */
async function authorEventCopy(eventId: string): Promise<
  | {
      profileId: string
      slug: string
      title: string
      description: string
      startsAt: string | null
      location: string | null
      category: string | null
    }
  | { error: string }
> {
  const profileId = await getMyProfileId()
  if (!profileId) return { error: 'Not signed in' }
  const caps = await getEventCapabilities(eventId)
  if (!caps.has('event.editSettings')) return { error: 'You do not manage this event.' }
  const admin = createAdminClient()
  const { data } = await admin
    .from('events')
    .select('slug, title, description, starts_at, location, category')
    .eq('id', eventId)
    .maybeSingle()
  const row = data as {
    slug: string
    title: string | null
    description: string | null
    starts_at: string | null
    location: string | null
    category: string | null
  } | null
  if (!row) return { error: 'Event not found.' }
  return {
    profileId,
    slug: row.slug,
    title: row.title ?? '',
    description: row.description ?? '',
    startsAt: row.starts_at,
    location: row.location,
    category: row.category,
  }
}

/** Write the two copy columns and refresh everything that shows them. ONE writer for the redraw
 *  and the undo, so an undo can only ever restore what a redraw was allowed to touch. */
async function writeEventCopy(
  eventId: string,
  slug: string,
  patch: { title?: string; description?: string },
): Promise<void> {
  if (Object.keys(patch).length === 0) return
  const admin = createAdminClient()
  const update: { title?: string; description?: string } = {}
  if (patch.title !== undefined) update.title = patch.title.trim().slice(0, 200)
  if (patch.description !== undefined) update.description = patch.description.trim().slice(0, 8000)
  await admin.from('events').update(update).eq('id', eventId)
  // Re-embed for the matching engine (fire-and-forget; no-ops if AI off), same as updateEvent.
  embedEvent(eventId).catch((e) => console.error('[events embed]', e))
  revalidatePath('/events')
  revalidatePath(`/events/${slug}`)
  revalidatePath(`/events/${slug}/manage`)
}

/** Re-steer an event that already exists: pick a mood, say how to approach it, and draft the
 *  copy again. Owner-gated (event.editSettings), bounded to the title and the description. */
export async function redrawEventAction(
  eventId: string,
  input: { mood?: string | null; directions?: string | null; locked?: readonly string[] },
): Promise<ActionResult<EventRedrawResult>> {
  const gate = await authorEventCopy(eventId)
  if ('error' in gate) return fail(gate.error)

  const pins = declaredLockKeys(EVENT_MANIFEST, input.locked ?? [])
  await saveSteer('event', eventId, gate.profileId, {
    mood: input.mood,
    directions: input.directions,
    locked: pins,
  })

  const brief = redrawBrief({
    manifest: EVENT_MANIFEST,
    lead: 'This event is already live. Write its name and its description again, keeping every fact it already states exactly as true as it is now. Invent nothing.',
    mood: input.mood,
    directions: input.directions,
    locked: pins,
  })

  const drafted = await draftEventSpark({
    answers: {
      what: `${gate.title}\n\n${gate.description}`.trim().slice(0, 500) || gate.title,
      when: gate.startsAt ?? '',
      where: gate.location ?? '',
      details: brief,
      mood: normalizeSeedMood(input.mood),
    },
    profileId: gate.profileId,
  })
  if (!drafted) return fail('Vera is offline right now. Try again in a moment, or edit by hand.')

  // THE GUARANTEE: pinned paths are deleted from the proposal before it is compared or written.
  // The Event manifest declares no lock today, so this resolves to a no-op delete rather than a
  // promise nobody keeps; the moment `lock` is declared, the delete starts biting with no change here.
  const proposal: Record<string, unknown> = {}
  if (drafted.title) proposal.title = drafted.title
  if (drafted.description) proposal.description = drafted.description
  const safe = applyLock(EVENT_MANIFEST, pins, proposal)

  const settled = settleRedraw({
    manifest: EVENT_MANIFEST,
    locked: pins,
    current: { title: gate.title, description: gate.description },
    proposed: displayRecord(safe),
  })
  const paths = settled.changedPaths.filter((p) => (EVENT_REDRAW_PATHS as readonly string[]).includes(p))
  if (paths.length === 0) {
    return fail('Vera kept this one as it is. Give her a direction and try again.')
  }

  const patch: { title?: string; description?: string } = {}
  const before: { title?: string; description?: string } = {}
  for (const change of settled.changes) {
    if (change.path === 'title') {
      patch.title = change.after
      before.title = gate.title
    } else if (change.path === 'description') {
      patch.description = change.after
      before.description = gate.description
    }
  }

  await writeEventCopy(eventId, gate.slug, patch)
  return ok({
    changes: settled.changes.filter((c) => paths.includes(c.path)),
    kept: settled.kept,
    before,
  })
}

/** Put it back: restore the pre-redraw copy the diff handed the rail. */
export async function restoreEventAction(
  eventId: string,
  before: { title?: string; description?: string },
): Promise<ActionResult> {
  const gate = await authorEventCopy(eventId)
  if ('error' in gate) return fail(gate.error)
  const patch: { title?: string; description?: string } = {}
  if (typeof before.title === 'string') patch.title = before.title
  if (typeof before.description === 'string') patch.description = before.description
  if (Object.keys(patch).length === 0) return fail('Nothing to put back.')
  await writeEventCopy(eventId, gate.slug, patch)
  return ok()
}
