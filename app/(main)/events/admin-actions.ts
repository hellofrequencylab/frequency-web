'use server'

import { GROUP_SIZE_ERROR, parseGroupSize } from '@/lib/events/group-size'
import { refreshSpaceWebsites } from '@/lib/sites/source-refresh'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Json } from '@/lib/database.types'
import { getEventCapabilities } from '@/lib/core/load-capabilities'
import { loadEventCoreStats, type EventCoreStats } from '@/lib/events/event-stats'
import { getMyProfileId } from '@/lib/auth'
import { journeyLinkPatch, listLinkableJourneys, resolveJourneyRef } from '@/lib/events/placement'
import { canEditJourney } from '@/lib/journeys/authoring'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { getConnectStatus } from '@/lib/billing/connect'
import { capacityRose, fillWaitlistsLater } from '@/lib/events/waitlist-fill'
import { cancelAudit } from '@/lib/events/event-lifecycle'
import {
  refundAndNotifyForCancelledEvent,
  cancelSeries,
  countTicketsToRefund,
  loadSeriesCancelPlan,
  reinstateCancelledEvent,
} from '@/lib/events/cancellation'
import { countEventTicketsHoldingMoney, loadEventDeletePlan } from '@/lib/events/deletion'
import {
  UNKNOWN_DELETE_PLAN,
  deleteRefusal,
  deleteReachesOtherDates,
  ticketDeleteRefusal,
  type EventDeletePlan,
} from '@/lib/events/delete-plan'
import { logAdminAction } from '@/lib/admin/audit'
import { slugify } from '@/lib/utils'
import { saveEventLocation, type EventAddress } from '@/lib/events/geocode'
import { nominatimGeocoder } from '@/lib/events/geocode-provider'
import {
  CATEGORY_VALUES,
  VISIBILITY_VALUES,
  coerceEnergyTag,
  coerceAttendanceMode,
  coerceVisibilityForScope,
} from '@/lib/events/options'
import {
  retireStaleOccurrences,
  generateOccurrencesForAnchor,
  propagateEditsForward,
} from '@/lib/event-recurrence'
import { parseSeriesScope, seriesWritePlan } from '@/lib/events/series-scope'
import { wallClockToIso, dateToWallClockIso } from '@/lib/events/datetime'
import { resolveSubmittedRepeat, validateRecurrenceUntil, type RecurrenceType } from '@/lib/events/recurrence'
import { isValidTimeZone } from '@/lib/time/zone'
import { posterSignedUrl } from '@/lib/events/poster-media'
import { writeEventHeroHeight, type EventHeroHeight } from '@/lib/events/hero-height'
import { writeEventCoverFocus } from '@/lib/events/cover-focus'
import { normalizeCoverAspect, writeEventCoverAspect } from '@/lib/events/cover-aspect'
import { writeEventMarketListed } from '@/lib/events/market-listing'
import { writeEventCheckInEnabled } from '@/lib/events/checkin-enabled'
import { pointFromGeog } from '@/lib/events/geo'
// The poster harvest's allow-list. Used here on the EDITED keys only, never on the whole bag — see
// the comment at its call site (ADR-1309).
import { queueDateChangeNotice } from '@/lib/events/date-change'
import { carryTimesForward, readEventTimes } from '@/lib/events/series-times'
import { keepSeriesEdit } from '@/lib/events/series-edits'
import { coerceEventDetails } from '@/lib/events/normalize'
import { SPECIAL_INSTRUCTIONS_MAX } from '@/lib/events/special-instructions'
import { approveRsvpById, declineRsvpById } from '@/lib/events/rsvp-depth'
import { sendRsvpApprovedNotice, sendRsvpDeclinedNotice } from '@/lib/events/guest-rsvp-email'
import {
  copyEventMediaToProfileLoom,
  resolveProfileLoomSpaceId,
  getPickableLoomImage,
} from '@/lib/library/event-loom'
import { searchSpaceLibraryImages, type LibraryImagePick } from '@/lib/library/store'
import {
  loadRoster,
  loadAnalytics,
  loadPendingApprovals,
  type ManageGuest,
  type PendingGuest,
} from '@/app/(main)/events/[slug]/manage/load'
import { safeErrorMessage } from '@/lib/action-result'

/** The untyped update surface (ADR-246), for columns that lib/database.types.ts predates. */
type UntypedUpdate = {
  from: (table: string) => {
    update: (patch: Record<string, unknown>) => {
      eq: (col: string, val: unknown) => Promise<{ error: { message: string } | null }>
    }
  }
}

const RECURRENCE_VALUES: ReadonlySet<string> = new Set(['none', 'daily', 'weekly', 'monthly', 'yearly'])

const MAX_GALLERY_IMAGES = 12

/**
 * The signed-in viewer's home {lat,lng} from their profile, or null. Used to DEFAULT the venue
 * autocomplete's location bias when an event has no pin yet (Event settings overhaul: local-first
 * address search). People almost always post events near home, so biasing the first, local-bounded
 * Photon pass to the host's home surfaces the right local address instead of a far-flung same-named
 * street. Best-effort — a viewer with no saved home just gets the unbiased worldwide search.
 */
export async function getViewerHome(): Promise<{ lat: number; lng: number } | null> {
  const profileId = await getMyProfileId().catch(() => null)
  if (!profileId) return null
  const admin = createAdminClient()
  const { data } = await admin
    .from('profiles')
    .select('home_lat, home_lng')
    .eq('id', profileId)
    .maybeSingle()
  const row = data as { home_lat?: number | null; home_lng?: number | null } | null
  const lat = row?.home_lat != null ? Number(row.home_lat) : NaN
  const lng = row?.home_lng != null ? Number(row.home_lng) : NaN
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
}

// In-place "Event settings" admin module (EMBEDDED-ADMIN.md / ADR-133). Read +
// write both re-resolve event.editSettings server-side (the dock's role gate is UX;
// this is the authority — the admin client bypasses RLS). Cancel/reinstate lives
// here too (the header kebab is gone; Settings is the one host surface).

// Almost every events column used below is covered by the regenerated DB types, so reads and
// writes go through the typed admin client. The rows below keep their app-facing shapes (join_mode
// narrowed to its vocabulary, details as a plain record) via a narrowing assertion on the typed read.
//
// ONE EXCEPTION, and it reopens ADR-246 for this file: `rsvp_requires_approval` (20270303000000)
// is live in the database and absent from lib/database.types.ts, so the typed Update types it as
// `never` and rejects the write. The update call therefore goes through `UntypedUpdate` above. The
// cast is on the CALL rather than on the patch object, so every other field in that patch stays
// fully checked — and it comes back out the moment the types are regenerated.

export async function getEventAdminData(slug: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('events')
    .select(
      'id, slug, title, description, location, starts_at, ends_at, is_cancelled, cover_image_path, poster_path, gallery_image_paths, capacity, attendance_mode, online_url, venue_name, street, city, region, country, postal_code, category, visibility, energy_tag, theme, price_cents, currency, time_zone, recurrence_type, recurrence_until, recurrence_rule, parent_event_id, details, geog, hide_address, join_mode, scope_type, rsvp_requires_approval, journey_id, host_id, host_space_id',
    )
    .eq('slug', slug)
    .maybeSingle()
  const event = data as EventAdminRow | null
  if (!event) return null

  const caps = await getEventCapabilities(event.id)
  if (!caps.has('event.editSettings')) return null

  // 🔴 A DATE OF A SERIES CARRIES NO RULE OF ITS OWN (LIVE-381). The database forbids one
  // (`events_occurrence_not_recurring`), so this row's recurrence columns are always empty, and the
  // repeat picker used to open blank on every date of a series: "it doesn't show the setting from last
  // time". Worse, under "this and all future dates" that blank was posted back as the series' rule. The
  // rule lives on the ANCHOR, so the picker reads it from there.
  const series = event.parent_event_id
    ? ((
        await admin
          .from('events')
          .select('starts_at, recurrence_type, recurrence_rule, recurrence_until')
          .eq('id', event.parent_event_id)
          .is('parent_event_id', null)
          .maybeSingle()
      ).data as Pick<EventAdminRow, 'starts_at' | 'recurrence_type' | 'recurrence_rule' | 'recurrence_until'> | null)
    : null

  // Cover lives as a storage PATH in the public `event-media` bucket (mirrors
  // event-activity / recap-album; see index-data.ts ~400). Resolve it to a public
  // URL for InlineCover to display — the stored value stays a path.
  const coverUrl = event.cover_image_path
    ? admin.storage.from('event-media').getPublicUrl(event.cover_image_path).data.publicUrl
    : null

  // The original scanned poster lives in the PRIVATE poster bucket → short-lived signed
  // URL for the Photos manager to preview. Uploaded gallery images are public.
  const posterUrl = await posterSignedUrl(event.poster_path)
  // Unified gallery (event image editor rework): the FIRST gallery image IS the header/cover. Seed
  // the editor's gallery so the cover LEADS it — for events created before the unification (a cover
  // set separately from the gallery), the cover surfaces as the first tile with no migration. The
  // next gallery save normalises the row (setEventGalleryImages keeps cover_image_path = gallery[0]).
  const rawGallery = event.gallery_image_paths ?? []
  const galleryPaths =
    event.cover_image_path && !rawGallery.includes(event.cover_image_path)
      ? [event.cover_image_path, ...rawGallery]
      : rawGallery
  const galleryItems = galleryPaths.map((p) => ({
    path: p,
    url: admin.storage.from('event-media').getPublicUrl(p).data.publicUrl,
  }))

  // Decode the saved geog point (PostgREST serialises a PostGIS geography as GeoJSON,
  // {type, coordinates:[lng,lat]}) so the editor's draggable pin can seed from it.
  // Same decode the dispatch-audience resolver uses; null when never geocoded.
  const point = pointFromGeog(event.geog)
  // The viewer's home, to DEFAULT the venue autocomplete bias when this event has no pin yet
  // (local-first address search). Null for a viewer with no saved home.
  const viewerHome = await getViewerHome()
  // Booking window rides in events.details.rsvpWindow (no dedicated column).
  const window = readRsvpWindow(event.details)

  // THE JOURNEYS THE RAIL MAY OFFER (LIVE-237; the rule the retired edit page applied). The list is
  // exactly what `canEditJourney` admits for this viewer (ADR-883 §3: the offer and the gate are one
  // rule), and the event's CURRENT Journey is added when it is not already there, which happens
  // whenever a Journey's author linked someone else's event. Without it the control could not show
  // the link, and a host's very next autosave would carry a blank and silently detach a Journey
  // the host never chose. The action below refuses to MOVE the event onto a Journey the viewer
  // does not run; keeping or dropping the one it is on needs no Journey authority.
  const viewerId = await getMyProfileId().catch(() => null)
  const journeys = viewerId ? await listLinkableJourneys(viewerId, await loadRootSpaceId()) : []
  if (event.journey_id && !journeys.some((j) => j.id === event.journey_id)) {
    const current = await resolveJourneyRef(event.journey_id)
    if (current) journeys.push(current)
  }
  journeys.sort((a, b) => a.title.localeCompare(b.title))
  const journeyOptions = journeys.map((j) => ({ value: j.id, label: j.title }))

  // PAYOUT READINESS at the price control (LIVE-126; it rode on the retired edit page until
  // LIVE-237). Resolved the way lib/billing/tickets.ts resolves it before a sale, so the price hint
  // and the buy path can never tell a host two different stories about the same event: a
  // space-hosted event pays the space OWNER (ADR-819), a personal one pays the host. No payee reads
  // as not ready, which is the direction `ticketSellerVerdict` fails.
  let payeeProfileId: string | null = event.host_id
  if (event.host_space_id) {
    const { data: hs } = await admin
      .from('spaces')
      .select('owner_profile_id')
      .eq('id', event.host_space_id)
      .maybeSingle()
    payeeProfileId = (hs as { owner_profile_id: string | null } | null)?.owner_profile_id ?? null
  }
  const payoutsReady = payeeProfileId ? (await getConnectStatus(payeeProfileId)).ready : false

  return {
    ...event,
    /** The series' own rule when this row is one date of it (null for an anchor or a one-off). */
    series_starts_at: series?.starts_at ?? null,
    series_recurrence_type: series?.recurrence_type ?? null,
    series_recurrence_rule: series?.recurrence_rule ?? null,
    series_recurrence_until: series?.recurrence_until ?? null,
    journeyOptions,
    payoutsReady,
    coverUrl,
    posterUrl,
    galleryPaths,
    galleryItems,
    lat: point?.lat ?? null,
    lng: point?.lng ?? null,
    viewerHome,
    rsvpOpensAt: window.opensAt,
    rsvpClosesAt: window.closesAt,
  }
}

type EventAdminRow = {
  id: string
  slug: string
  title: string
  description: string | null
  location: string | null
  starts_at: string | null
  ends_at: string | null
  is_cancelled: boolean
  cover_image_path: string | null
  poster_path: string | null
  gallery_image_paths: string[] | null
  capacity: number | null
  attendance_mode: string | null
  online_url: string | null
  venue_name: string | null
  street: string | null
  city: string | null
  region: string | null
  country: string | null
  postal_code: string | null
  category: string | null
  visibility: string | null
  energy_tag: string | null
  theme: unknown
  price_cents: number | null
  currency: string | null
  time_zone: string | null
  recurrence_type: string | null
  recurrence_until: string | null
  recurrence_rule: string | null
  /** Set when this row is one materialised DATE of a series rather than the series itself. The rail
   *  reads it to know whether it has a scope question to ask at all (ADR-1307). */
  parent_event_id: string | null
  details: Record<string, unknown> | null
  geog: unknown
  /** ADR-825: exact address renders only for registered viewers / managers. */
  hide_address: boolean | null
  /** 20270303000000. Newer than lib/database.types.ts, so it rides the untyped read/write. */
  rsvp_requires_approval: boolean | null
  /** The Journey ASSOCIATION (journey_plans), or null (LIVE-237). Never a placement. */
  journey_id: string | null
  /** Who the ticket money goes to: a SPACE-hosted event pays the space owner, a personal one pays the
   *  host (ADR-819), the resolution lib/billing/tickets.ts makes before every sale. */
  host_id: string | null
  host_space_id: string | null
  /** ADR-826: how people join — auto / rsvp (first come first served) / tickets. */
  join_mode: 'auto' | 'rsvp' | 'tickets' | null
  /** The event's ONE home (ADR-883). The settings module needs it so the "My circle"
   *  visibility option is only offered when there IS a circle to scope to. */
  scope_type: string | null
}

/** Cancel or reinstate the event — the host control that used to live in the
 *  header kebab. Same capability gate as the rest of this module. */
export async function setEventCancelled(id: string, slug: string, cancelled: boolean) {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) throw new Error('Unauthorized')

  const admin = createAdminClient()
  if (cancelled) {
    // The GUARDED live → cancelled transition, same as cancelEvent (events/actions.ts):
    // `.eq('is_cancelled', false)` + `.select('id')` makes the fan-out fire exactly once.
    // This path used to flip the flag bare, which stranded every paid ticket un-refunded,
    // told nobody (guests have no other way to find out), and — because the flag was then
    // already true — made the refunding path unreachable forever after (firstCancel=false).
    const { data: flipped, error } = await admin
      .from('events')
      .update(cancelAudit(await getMyProfileId(), null))
      .eq('id', id)
      .eq('is_cancelled', false)
      .select('id')
    if (error) throw new Error(error.message)
    if ((flipped ?? []).length > 0) {
      await refundAndNotifyForCancelledEvent(id)
    }
  } else {
    const { error } = await reinstateCancelledEvent(id)
    if (error) throw new Error(error)
  }

  revalidatePath(`/events/${slug}`)
  revalidatePath('/events')
  revalidatePath('/feed')
}

// ── Cancel a whole series (SERIES-CANCEL, LIVE-198) ────────────────────────────────────────────
//
// Recurrence is materialised, so before this existed "cancel the weekly sit" meant opening nine
// separate dates and cancelling each one, each of which independently refunds its tickets. The
// rulings this is built on (future dates only, an already-cancelled date is a no-op, idempotent,
// per-occurrence and reported rather than all-or-nothing) live with the code in
// lib/events/cancellation.ts. Everything money-shaped stays there; these two actions add the authz
// gate and the revalidation, exactly like setEventCancelled above.

export interface SeriesCancelSummary {
  /** Dates this call took off the calendar. */
  cancelled: number
  /** Dates that were already cancelled. No refund was queued for them, by design. */
  alreadyCancelled: number
  /** Dates the caller may not edit (a host transfer can split a series). */
  skipped: number
  /** Dates whose cancel was refused. Nothing moved for these; they are still live. */
  failed: number
  /** 🔴 Cancelled, but the refund/notify fan-out failed. A re-run will not pick these up; the refund
   *  sweep does, and the event's Manage page shows what is owed until it has. */
  needsAttention: number
  /** The series was longer than one run handles; run it again to finish. */
  truncated: boolean
}

/** How many dates of this event's series are still to come, for the confirm copy. Returns a
 *  non-recurring answer (recurring: false) rather than throwing when the viewer may not edit it. */
export async function getSeriesCancelPlan(
  id: string,
): Promise<{ recurring: boolean; cancellable: number; truncated: boolean }> {
  const none = { recurring: false, cancellable: 0, truncated: false }
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) return none
  try {
    const plan = await loadSeriesCancelPlan(id)
    return { recurring: plan.recurring, cancellable: plan.cancellable, truncated: plan.truncated }
  } catch {
    // An unreadable series must not render a button that claims to know how many dates it will
    // cancel. Offering nothing is the safe direction for a bulk money action.
    return none
  }
}

/** How many paid tickets a cancel would refund, for the sentence shown before it is confirmed (LIVE-4623). NULL when
 *  it could not be counted or the viewer may not cancel this event. */
export async function getCancelRefundCount(id: string, scope: EventDeleteScope = 'thisDate'): Promise<number | null> {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) return null
  if (scope === 'thisDate') return countTicketsToRefund([id])
  try {
    const plan = await loadSeriesCancelPlan(id)
    if (plan.truncated) return null
    // SEC-062: count only the dates this viewer may cancel, the same per-date check cancelEventSeries
    // runs, so the sentence never reveals ticket counts for dates that are not theirs.
    const mine: string[] = []
    for (const o of plan.upcoming) {
      if (o.isCancelled) continue
      if (o.id === id || (await getEventCapabilities(o.id)).has('event.editSettings')) mine.push(o.id)
    }
    return await countTicketsToRefund(mine)
  } catch {
    return null
  }
}

/** Cancel every date of this event's series that is still to come. */
export async function cancelEventSeries(id: string, slug: string): Promise<SeriesCancelSummary> {
  // AUTHORIZATION, twice. Once for the date the operator invoked it from — the gate that decides
  // whether this action runs at all — and then once PER OCCURRENCE inside cancelSeries, because
  // the right to cancel tonight's date is not the right to cancel next month's.
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) throw new Error('Unauthorized')

  const actorId = await getMyProfileId()
  const result = await cancelSeries({
    eventId: id,
    actorProfileId: actorId,
    canCancel: async (occurrenceId) =>
      occurrenceId === id || (await getEventCapabilities(occurrenceId)).has('event.editSettings'),
  })

  await logAdminAction({
    actorId,
    action: 'event.cancelSeries',
    targetType: 'event',
    targetId: id,
    detail: {
      slug,
      seriesKey: result.seriesKey,
      cancelled: result.cancelled,
      alreadyCancelled: result.alreadyCancelled.length,
      unauthorized: result.unauthorized.length,
      failed: result.failed,
      fanoutFailed: result.fanoutFailed,
      truncated: result.truncated,
    },
  }).catch((e) => console.error('[cancelEventSeries] audit log failed', e))

  revalidatePath(`/events/${slug}`)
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

/** What a settings save reports back to the rail (LIVE-279). */
export type EventSettingsSaveResult = {
  /** Future dates the (possibly changed) repeat rule no longer produces that were LEFT on the
   *  calendar because somebody is attached to them: an RSVP, a ticket, an invite, an update. Zero
   *  whenever the save reconciled nothing (the narrow series scope) or retired everything stale. */
  occurrencesKept: number
  /** Set when the save was REFUSED for a reason the host can fix (end before start, no title, a repeat rule that
   *  does not fit). Returned, not thrown, because a thrown server-action message is redacted in production and
   *  the rail would say only "Could not save" (SCAN-1621). Nothing was written, except when it says that this date
   *  is saved and the later ones need a look (LIVE-4643). */
  error?: string
}

const refuse = (error: string): EventSettingsSaveResult => ({ occurrencesKept: 0, error })

export async function updateEventSettings(
  id: string,
  slug: string,
  fd: FormData,
): Promise<EventSettingsSaveResult> {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) throw new Error('Unauthorized')

  const admin = createAdminClient()
  const startsAt = fd.get('starts_at') as string
  const endsAt = fd.get('ends_at') as string
  if (startsAt && endsAt && new Date(endsAt) < new Date(startsAt)) {
    return refuse('End time must be after the start time.')
  }

  // Empty clears to null (unlimited).
  const capacity = parseGroupSize(fd.get('capacity'))
  if (capacity === 'too-big') return refuse(GROUP_SIZE_ERROR)

  const attendanceMode = coerceAttendanceMode(fd.get('attendance_mode'))

  // Title is required and must not be blank — guard before deref (a malformed POST may have
  // no 'title' field, and createEvent/updateEvent both reject an empty title).
  const title = ((fd.get('title') as string | null) ?? '').trim()
  if (!title) return refuse('Title is required.')

  // Category / visibility are CHECK-constrained enums — only write a recognised value (an
  // unlisted string would 500 on the constraint), otherwise leave the column unchanged.
  const categoryRaw = ((fd.get('category') as string) ?? '').trim()
  const visibilityRaw = ((fd.get('visibility') as string) ?? '').trim()
  const category = CATEGORY_VALUES.has(categoryRaw) ? categoryRaw : undefined
  const visibility = VISIBILITY_VALUES.has(visibilityRaw) ? visibilityRaw : undefined
  const energyTag = coerceEnergyTag(fd.get('energy_tag'))

  // Ticket price (folded in from the retired Engage module): whole currency units → cents; blank /
  // non-positive clears back to a free RSVP event. Purchases still move only through the
  // service-role checkout — this only sets the price column.
  const priceRaw = ((fd.get('price') as string) ?? '').trim()
  const priceAmount = priceRaw ? Number(priceRaw) : NaN
  const priceCents = Number.isFinite(priceAmount) && priceAmount > 0 ? Math.round(priceAmount * 100) : null

  // Time zone (folded in from Place & Time): only a valid IANA zone is written, else left unchanged.
  const zoneRaw = ((fd.get('time_zone') as string) ?? '').trim()
  const timeZone = isValidTimeZone(zoneRaw) ? zoneRaw : undefined

  // The row as it stands. Read BEFORE the recurrence block, because whether this id is a series
  // ANCHOR or one materialised DATE of a series decides where the repeat rule may be written at all
  // (see below), and the answer is a column on this row.
  const { data: currentBags } = await admin
    .from('events')
    .select('details, theme, scope_type, parent_event_id, starts_at, recurrence_type, journey_id, time_zone')
    .eq('id', id)
    .maybeSingle()

  // THE JOURNEY LINK (events.journey_id; LIVE-237, the rule updateEvent's resolveJourneyLink kept
  // on the retired edit page). An association, never a placement: this write moves nothing.
  // Three outcomes: a form that does not SEND `journey_id` leaves the link alone (the rail always
  // sends it; the poster scanner and Vera's spark never do); a value equal to the row's is not a
  // change at all, and asks no authority, so a host whose event a Journey author linked can save
  // the rest of the form without being told they do not run that Journey; a NEW id must pass
  // `canEditJourney`, the one Journey gate, re-derived here because the rail's list is a
  // convenience and never an authority. Blank on a row that has one detaches, which needs no
  // Journey authority: the caller holds event.editSettings, and taking their own event back out
  // of someone's Journey is their business.
  const journeyRaw = fd.get('journey_id')
  let journeyPatch: Record<string, unknown> = {}
  if (journeyRaw != null) {
    const nextJourney = (typeof journeyRaw === 'string' ? journeyRaw.trim() : '') || null
    const currentJourney = (currentBags as { journey_id?: string | null } | null)?.journey_id ?? null
    if (nextJourney !== currentJourney) {
      if (nextJourney && !(await canEditJourney(nextJourney, await getMyProfileId().catch(() => null)))) {
        return refuse('You can only add an event to a Journey you run.')
      }
      journeyPatch = journeyLinkPatch(nextJourney)
    }
  }

  // 🔴 A MATERIALISED OCCURRENCE MAY NOT ITSELF RECUR, AND THE DATABASE SAYS SO. The CHECK
  // `events_occurrence_not_recurring` (20240208000000) is `parent_event_id IS NULL OR
  // recurrence_type = 'none'`, and this action wrote `recurrence_type` by id with no idea which
  // kind of row it had. So a host who opened ONE DATE of a series and set a repeat on it got a
  // 500: "new row for relation events violates check constraint". Three of them reached production
  // on 2026-09-10 from one host, on /events/[slug], and they are almost certainly the first reason
  // a reported weekly-to-fortnightly change never landed.
  //
  // The rule belongs to the SERIES, not to the date. Every occurrence page says "Part of a
  // recurring series", and a host changing "how often" from one of them means the series, the same
  // way every calendar app treats it. So the recurrence columns are written to the ANCHOR, and
  // everything else on this form still writes to the row the host opened.
  const parentEventId =
    (currentBags as { parent_event_id?: string | null } | null)?.parent_event_id ?? null

  // WHAT THE HOST CHOSE (ADR-1307). "This event" or "This and all future dates", asked by the rail
  // whenever the row belongs to a series and defaulted NARROW: a missing or malformed field must
  // never silently rewrite dates that are off screen. `seriesWritePlan` is the one place the answer
  // is decided, so the control that disables the repeat editor and the action that refuses to write
  // it read the same function rather than agreeing by hand.
  //
  // ⚠️ `isAnchor` is read from the row AS IT STANDS, never from the rule being submitted. A
  // standalone event turning its first repeat ON is not yet in a series, so it must not be asked a
  // question about one, and it must be allowed to write the rule to itself.
  const plan = seriesWritePlan(
    {
      id,
      parentEventId,
      isAnchor:
        parentEventId === null &&
        ((currentBags as { recurrence_type?: string | null } | null)?.recurrence_type ?? 'none') !== 'none',
    },
    parseSeriesScope(fd.get('series_scope')),
  )
  // The series' own start, which is what an "ends on" date is validated against. Validating a
  // series-wide rule against ONE DATE's start would reject an end that is perfectly valid for the
  // series (any date between the anchor and the occurrence the host happens to be looking at).
  const anchorRow = parentEventId
    ? ((
        await admin
          .from('events')
          .select('starts_at, recurrence_type, recurrence_rule, recurrence_until')
          .eq('id', parentEventId)
          .maybeSingle()
      ).data as { starts_at: string | null; recurrence_type: string | null; recurrence_rule: string | null; recurrence_until: string | null } | null)
    : null
  const anchorStartsAt = anchorRow?.starts_at ?? null

  // Recurrence (folded in from Place & Time). ONE field carries the whole answer (ADR-1299): the
  // rail's repeat picker posts an RRULE value plus, when the host chose an end date,
  // `UNTIL=YYYYMMDD`. The resolver validates and canonicalises it, splits the end back into
  // `recurrence_until`, and derives the coarse `recurrence_type` mirror the CHECK-constrained
  // column, the partial index and the occurrence cron's anchor filter all read. The repeat-until is
  // still validated against the start so a zero-occurrence series cannot save.
  const submittedRepeat = resolveSubmittedRepeat(fd.get('recurrence_rule') as string | null)
  const recurrenceRule = submittedRepeat.rule
  const recurrence = RECURRENCE_VALUES.has(submittedRepeat.type)
    ? (submittedRepeat.type as RecurrenceType)
    : 'none'
  const startIsoForRec = parentEventId ? anchorStartsAt : startsAt ? wallClockToIso(startsAt) : null
  const untilIso = submittedRepeat.untilDate ? dateToWallClockIso(submittedRepeat.untilDate) : null
  const recurrenceError = validateRecurrenceUntil(recurrence, startIsoForRec, untilIso)
  if (recurrenceError) return refuse(recurrenceError)

  // 🔴 A SAVE FROM ONE DATE MUST NOT REWRITE THE SERIES BY ACCIDENT (LIVE-381). Under "this and all
  // future dates" every autosave of ANY field posted the picker's value as the series' rule, and the
  // picker on a date used to open blank. A blank rule written to the anchor reads as "stopped
  // repeating", and the reconcile below then retires every future date nobody is attached to. Two
  // guards: an unchanged rule is not written or reconciled at all, and a date may not switch the whole
  // series off (that is done from the series' first date, where the picker is the series' own).
  const ruleFromDate = plan.ruleTarget !== null && plan.ruleTarget !== id && anchorRow !== null
  const sameInstant = (a: string | null, b: string | null) =>
    (a ?? null) === (b ?? null) || (!!a && !!b && new Date(a).getTime() === new Date(b).getTime())
  const seriesRuleUnchanged =
    ruleFromDate &&
    (anchorRow.recurrence_type ?? 'none') === recurrence &&
    (anchorRow.recurrence_rule ?? null) === (recurrenceRule ?? null) &&
    sameInstant(anchorRow.recurrence_until, untilIso)
  if (ruleFromDate && !seriesRuleUnchanged && recurrence === 'none' && (anchorRow.recurrence_type ?? 'none') !== 'none') {
    throw new Error(
      'That would stop the whole series repeating and remove its future dates. To stop a series, open its first date and turn Repeat off there.',
    )
  }

  // Booking window (folded in from Place & Time; no dedicated column): read-merge-write into
  // events.details.rsvpWindow so the poster-harvest keys survive. Both blank clears the window.
  const opensAt = wallClockToIso(fd.get('rsvp_opens_at') as string)
  const closesAt = wallClockToIso(fd.get('rsvp_closes_at') as string)
  const baseDetails = ((currentBags as { details?: Record<string, unknown> | null } | null)?.details ?? {}) as Record<
    string,
    unknown
  >
  const nextDetails: Record<string, unknown> = { ...baseDetails }
  if (opensAt || closesAt) nextDetails.rsvpWindow = { opensAt, closesAt }
  else delete nextDetails.rsvpWindow

  // ── THE `details` BAG THE SETTINGS RAIL NOW EDITS (ADR-1309) ─────────────────────────────────
  //
  // Everything Vera harvests off a flyer lives here: the Good to know list, the sponsors, the
  // ticket tiers, the schedule, the links, the other details. Each renders as its own movable
  // block on the event page and, until now, could be changed on no surface at all.
  //
  // 🔴 NEVER ROUND-TRIP THE WHOLE BAG THROUGH `coerceEventDetails`. That function is an ALLOW-LIST
  // over the poster harvest: it keeps the eight keys it knows and DROPS everything else, which is
  // right for untrusted model JSON and catastrophic here — `rsvpWindow` (read by two SQL RPCs, the
  // guest-RSVP gate among them), `specialInstructions` and `media` (the poster crop paths) are all
  // outside its list. So only the keys this form actually edited are coerced, and the result is
  // MERGED onto what was already stored. A key the form did not carry is untouched; a key it
  // carried and emptied is deleted, which is how a host clears a collection.
  //
  // Each key is read with a LITERAL `fd.get('...')` rather than through a loop over a key list,
  // because the rail plan's test holds every key it sends against this function's source. A key
  // assembled at runtime is a key that guard cannot see.
  const editedDetails: Record<string, unknown> = {}
  /** A comma-joined list (the tag control's own separator), or null when the form omitted the key. */
  const detailsList = (raw: FormDataEntryValue | null) =>
    typeof raw === 'string'
      ? raw
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean)
      : null
  /** A JSON table of rows, or null when the form omitted the key OR sent something unparseable -
   *  a malformed payload is a bug in the caller, not an instruction to wipe a host's collection. */
  const detailsRows = (raw: FormDataEntryValue | null) => {
    if (typeof raw !== 'string') return null
    try {
      const parsed: unknown = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : null
    } catch {
      return null
    }
  }

  const features = detailsList(fd.get('details_features'))
  if (features) editedDetails.features = features
  const sponsors = detailsList(fd.get('details_sponsors'))
  if (sponsors) editedDetails.sponsors = sponsors
  const tickets = detailsRows(fd.get('details_tickets'))
  if (tickets) editedDetails.tickets = tickets
  const schedule = detailsRows(fd.get('details_schedule'))
  if (schedule) editedDetails.schedule = schedule
  const links = detailsRows(fd.get('details_links'))
  if (links) editedDetails.links = links
  const otherDetails = detailsRows(fd.get('details_other'))
  if (otherDetails) editedDetails.other = otherDetails

  // ONE pass of the allow-list, over the edited keys only, then merged key by key. A key that
  // coerced away entirely (an emptied list, rows the coercion rejected) is DELETED rather than
  // written as an empty array, so the JSONB stays clean and the blocks self-hide the way they do
  // for an event that never had one.
  if (Object.keys(editedDetails).length > 0) {
    const coerced = coerceEventDetails(editedDetails) as Record<string, unknown>
    for (const key of Object.keys(editedDetails)) {
      if (coerced[key] === undefined) delete nextDetails[key]
      else nextDetails[key] = coerced[key]
    }
  }

  // The door note. `coerceEventDetails` STRIPS this key, so it is handled on its own rather than
  // laundered through it. Written only when the form carries it, cleared when it carries an empty
  // one, capped so a paste cannot bloat the row.
  const instructionsRaw = fd.get('special_instructions')
  if (typeof instructionsRaw === 'string') {
    const note = instructionsRaw.trim().slice(0, SPECIAL_INSTRUCTIONS_MAX)
    if (note) nextDetails.specialInstructions = note
    else delete nextDetails.specialInstructions
  }

  // The replay (owner 2026-11-18, Journeys rework): a link to the recording, which the replay cron
  // (app/api/cron/event-replays) mails once to everyone who saved a seat. Handled on its own for the same
  // reason as the door note. https only; an empty value clears it.
  const replayRaw = fd.get('replay_url')
  if (typeof replayRaw === 'string') {
    const url = replayRaw.trim().slice(0, 500)
    if (url && /^https:\/\/[^\s]+$/i.test(url)) nextDetails.replayUrl = url
    else if (!url) delete nextDetails.replayUrl
  }

  // Public listing (ADR-844): read-merge-write into events.theme beside coverFocus/heroHeight, and
  // ONLY when the form carries the control ('on'/'off'), so a form without it can never silently
  // relist an event the host took out of the listings.
  // Both theme-bag switches read-merge-write onto the SAME base in sequence, so saving one never
  // drops the other (writing them independently off `currentBags` would make the second clobber
  // the first). Each is applied ONLY when the form carries its control, so a form without it can
  // never silently flip a host's choice back on.
  const listingRaw = fd.get('market_listed')
  const checkInRaw = fd.get('checkin_enabled')
  const baseTheme = (currentBags as { theme?: unknown } | null)?.theme
  let mergedTheme: unknown = baseTheme
  let themeTouched = false
  if (listingRaw != null) {
    mergedTheme = writeEventMarketListed(mergedTheme, listingRaw === 'on')
    themeTouched = true
  }
  if (checkInRaw != null) {
    mergedTheme = writeEventCheckInEnabled(mergedTheme, checkInRaw === 'on')
    themeTouched = true
  }
  const nextTheme = themeTouched ? (mergedTheme as Record<string, unknown>) : null

  // The size as it was, read last so the raise below is measured against what this save replaces.
  const { data: sizeBefore } = await admin.from('events').select('capacity').eq('id', id).maybeSingle()
  const carryTimes = plan.propagateForward && !!startsAt
  const timesBefore = carryTimes ? await readEventTimes(admin, id) : null

  // Untyped update handle (ADR-246): `rsvp_requires_approval` is a live column that
  // lib/database.types.ts has not been regenerated for, so the typed Update rejects it as `never`.
  // The cast is on the CALL, not on the patch, so every other field in this object stays checked.
  const { error } = await (admin as unknown as UntypedUpdate)
    .from('events')
    .update({
      title,
      description: ((fd.get('description') as string) ?? '').trim() || null,
      location: ((fd.get('location') as string) ?? '').trim() || null,
      // UTC-naive: keep the picked wall-clock literally, not tz-shifted (lib/events/datetime).
      starts_at: startsAt ? (wallClockToIso(startsAt) ?? undefined) : undefined,
      ends_at: endsAt ? wallClockToIso(endsAt) : null,
      capacity,
      energy_tag: energyTag,
      price_cents: priceCents,
      // Written HERE only when the plan says this row is the rule's home: a standalone event, or a
      // series anchor under the wide scope. On a date OF a series the DB CHECK forbids it outright
      // (ADR-1306) and the rule is the series' property anyway; under the narrow scope the host
      // said "this event", so the pattern is not theirs to move.
      ...(plan.ruleTarget === id
        ? {
            recurrence_type: recurrence,
            recurrence_rule: recurrenceRule,
            recurrence_until: untilIso,
          }
        : {}),
      details: nextDetails as Json,
      ...(timeZone ? { time_zone: timeZone } : {}),
      ...(category ? { category } : {}),
      // circle_only on a non-circle scope steps down to unlisted (ADR-883) — the same
      // coercion createEvent/updateEvent apply, so /manage cannot strand an event either.
      ...(visibility
        ? {
            visibility: coerceVisibilityForScope(
              visibility,
              (currentBags as { scope_type?: string | null } | null)?.scope_type,
            ),
          }
        : {}),
      // Hidden address (ADR-825): written ONLY when the form carries the field (a controlled
      // hidden input, 'on'/'off'), so a form without the control can never silently reset it.
      ...(fd.get('hide_address') != null
        ? { hide_address: fd.get('hide_address') === 'on' }
        : {}),
      // Approval required (20270303000000): same write-only-when-present rule as hide_address.
      // Turning it on does NOT retroactively suspend anyone already holding a seat — the column is
      // read when an RSVP is created, so existing rows keep the status they were admitted with.
      ...(fd.get('rsvp_requires_approval') != null
        ? { rsvp_requires_approval: fd.get('rsvp_requires_approval') === 'on' }
        : {}),
      // Join mode (ADR-826): same write-only-when-present rule; only a recognised value writes
      // (the column is CHECK-constrained).
      ...(['auto', 'rsvp', 'tickets'].includes((fd.get('join_mode') as string) ?? '')
        ? { join_mode: fd.get('join_mode') as string }
        : {}),
      ...(nextTheme ? { theme: nextTheme as Json } : {}),
      ...journeyPatch,
    })
    .eq('id', id)
  if (error) throw new Error(error.message)
  if (startsAt || timeZone) {
    await queueDateChangeNotice(id, { starts_at: currentBags?.starts_at ?? null, time_zone: currentBags?.time_zone ?? null })
  }

  // Structured address + online link + attendance mode go through the shared geocode-on-save
  // hook (createEvent uses the same): it persists the address columns + online_url +
  // attendance_mode, and resolves events.geog when a geocoder is wired. Best-effort, so a geo
  // miss never fails the save. Hidden inputs (e.g. address on an online event) arrive empty →
  // cleared, which is the intended behaviour.
  const address: EventAddress = {
    venueName: ((fd.get('venue_name') as string) ?? '').trim() || null,
    street: ((fd.get('street') as string) ?? '').trim() || null,
    city: ((fd.get('city') as string) ?? '').trim() || null,
    region: ((fd.get('region') as string) ?? '').trim() || null,
    country: ((fd.get('country') as string) ?? '').trim() || null,
    postalCode: ((fd.get('postal_code') as string) ?? '').trim() || null,
    // Free-text fallback: geocode the one-line `location` when the structured fields are empty
    // (e.g. a Vera-scanned or onboarding-entered address), so the map pin still populates.
    query: ((fd.get('location') as string) ?? '').trim() || null,
  }
  const onlineUrl = ((fd.get('online_url') as string) ?? '').trim() || null

  // Manual map pin (Event settings overhaul §5): the editor submits the dragged
  // marker's lat/lng as hidden inputs. A valid pair OVERRIDES the best-effort
  // geocode — the host placed it, so it's the truth. Empty/NaN → fall back to
  // geocode-on-save (no behaviour change for events without a pin).
  const latRaw = ((fd.get('lat') as string) ?? '').trim()
  const lngRaw = ((fd.get('lng') as string) ?? '').trim()
  const latNum = latRaw ? Number(latRaw) : NaN
  const lngNum = lngRaw ? Number(lngRaw) : NaN
  const point =
    Number.isFinite(latNum) && Number.isFinite(lngNum) && Math.abs(latNum) <= 90 && Math.abs(lngNum) <= 180
      ? { lat: latNum, lng: lngNum }
      : null

  // A manual pin wins; otherwise geocode-on-save resolves the point from the address (the edit
  // path previously passed NO geocoder, so an address with no dragged pin never set events.geog).
  await saveEventLocation(id, { address, attendanceMode, onlineUrl, point, geocoder: nominatimGeocoder })

  // ── THE SERIES, AFTER A SETTINGS SAVE (ADR-1304) ───────────────────────────────────────────────
  //
  // 🔴 THIS PATH DID NONE OF IT, AND IT IS THE PATH THE UI USES. `updateEvent` (the /edit form) has
  // materialised and propagated since ADR-884; this action — the Manage/Studio settings rail, which
  // is where a host actually changes the repeat rule — wrote `recurrence_rule` onto the anchor and
  // stopped there. So changing a series' cadence from the rail did nothing at all to its dates
  // until the next daily cron, which then minted the NEW rule's dates alongside the old rule's.
  // That asymmetry is what the owner photographed: "I changed Meld from weekly to bi weekly but it
  // still shows all the repeating events that were configured originally."
  //
  // WHEN THE RULE'S HOME IS A DIFFERENT ROW — the host opened one date of the series and chose
  // "this and all future dates" — it is written there. Everything else they changed stays on the
  // date they opened.
  const rulePush = async (): Promise<void> => {
    if (plan.ruleTarget === null || plan.ruleTarget === id || seriesRuleUnchanged) return
    const { error: e } = await admin
      .from('events')
      .update({
        recurrence_type: recurrence,
        recurrence_rule: recurrenceRule,
        recurrence_until: untilIso,
      } as never)
      // Belt and braces: only ever an anchor, never another occurrence.
      .is('parent_event_id', null)
      .eq('id', plan.ruleTarget)
    if (e) console.error('[updateEventSettings] series rule write:', e.message)
  }

  // 🔴 EVERY ONE OF THESE IS THE HOST'S CHOICE NOW, not a default. Under "this event" the plan
  // reconciles nothing and propagates nothing, so a save touches exactly the row on screen. Under
  // "this and all future" the rule lands on the anchor, the schedule is reconciled against it
  // (ADR-1304), and the content moves FORWARD from the date the host actually edited rather than
  // from the series' beginning, which is what "future" means and what ADR-884 could not say.
  //
  // THE RETIREMENT IS AWAITED, THE REST IS NOT (LIVE-279). `retireStaleOccurrences` refuses to
  // retire a date somebody has RSVP'd to, bought a ticket for, been invited to, or posted on, and
  // reports how many it left that way as `kept`. Until this line the whole block was fire-and-forget,
  // so that count was computed AFTER the save had already returned and reached nothing but the log:
  // a host who moved a series from weekly to fortnightly was never told that three Wednesdays
  // survived the change and are still taking RSVPs. Awaiting the retire (a handful of reads and one
  // delete, best-effort by its own contract, never a throw) is what lets the rail say so. Minting the
  // new rule's dates and pushing content forward still run behind the return, exactly as before.
  let occurrencesKept = 0
  // The new time goes to the later dates that had the old one, before the rule is read (LIVE-4643).
  let laterDatesError: string | null = null
  if (carryTimes) {
    try {
      await carryTimesForward(admin, id, timesBefore)
    } catch (e) {
      console.error('[updateEventSettings] later dates:', e)
      laterDatesError = 'This date is saved, but the new time did not reach every later date. Open the later dates to check their times.'
    }
  }
  // And to the dates not made yet, which the nightly run makes from here on (LIVE-4816).
  if (plan.propagateForward) {
    try {
      await keepSeriesEdit(admin, id, timesBefore)
    } catch (e) {
      console.error('[updateEventSettings] dates not made yet:', e)
      laterDatesError ??= 'This date is saved, but dates added to the series later may not follow it. Save again to try once more.'
    }
  }
  try {
    await rulePush()
    if (plan.reconcile && !seriesRuleUnchanged) {
      occurrencesKept = (await retireStaleOccurrences(plan.reconcile)).kept
    }
  } catch (e) {
    console.error('[updateEventSettings] occurrence retirement:', e)
  }
  let seriesWritten = () => {}
  const written = new Promise<void>((resolve) => { seriesWritten = resolve })
  void (async () => {
    try {
      if (plan.reconcile && !seriesRuleUnchanged) await generateOccurrencesForAnchor(plan.reconcile)
      if (plan.propagateForward) await propagateEditsForward(id)
    } catch (e) {
      console.error('[updateEventSettings] occurrence reconciliation:', e)
    } finally {
      seriesWritten()
    }
  })()
  // A bigger room is a seat opening up: the people waiting move up, on every date this edit reached.
  if (capacityRose(sizeBefore?.capacity, capacity)) {
    const anchorId = currentBags?.parent_event_id ?? id
    fillWaitlistsLater(admin, id, plan.propagateForward ? { anchorId, written } : undefined)
  }

  revalidatePath(`/events/${slug}`)
  // The Manage hub mounts this same settings module on its Settings tab (ADR-828) and renders the
  // event title in its header, so it revalidates with the page.
  revalidatePath(`/events/${slug}/manage`)
  revalidatePath('/events')
  revalidatePath('/feed')

  if (laterDatesError) return { occurrencesKept, error: laterDatesError }
  return { occurrencesKept }
}

/**
 * Promote the original scanned poster (poster_path, in the PRIVATE network-contacts
 * bucket) to the public cover (cover_image_path, in event-media). Used when a host
 * captured the event by scanning a poster — it lands as the poster with no cover, so
 * this one tap reuses that image as the cover. Copies the bytes into the public
 * bucket (the poster bucket stays private) and persists the new path. Same gate.
 */
export async function useEventPosterAsCover(
  id: string,
  slug: string,
): Promise<{ url: string; paths: string[] } | { error: string }> {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) return { error: 'Unauthorized' }

  const admin = createAdminClient()
  const { data: ev } = await admin
    .from('events')
    .select('poster_path, gallery_image_paths')
    .eq('id', id)
    .maybeSingle()
  const posterPath = (ev as { poster_path?: string | null } | null)?.poster_path ?? null
  if (!posterPath) return { error: 'There is no poster to use.' }

  // Pull the poster bytes from the private bucket, write them into the public cover bucket.
  const { data: blob, error: dlErr } = await admin.storage.from('network-contacts').download(posterPath)
  if (dlErr || !blob) return { error: safeErrorMessage(dlErr, 'Could not read the poster.') }

  const ext = (posterPath.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `${id}/cover-from-poster-${Date.now()}.${ext}`
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const { error: upErr } = await admin.storage
    .from('event-media')
    .upload(path, bytes, { contentType: blob.type || 'image/jpeg', upsert: false })
  if (upErr) return { error: safeErrorMessage(upErr) }

  // Unified gallery: the poster becomes the HEADER by leading the one gallery. Prepend its new
  // event-media path and keep cover_image_path = gallery[0], so it is a normal reorderable tile from
  // here on (no separate cover control).
  const before = ((ev as { gallery_image_paths?: string[] | null } | null)?.gallery_image_paths ?? []) as string[]
  const paths = [path, ...before.filter((p) => p !== path)].slice(0, MAX_GALLERY_IMAGES)

  const { error: dbErr } = await admin
    .from('events')
    .update({ cover_image_path: path, gallery_image_paths: paths })
    .eq('id', id)
  if (dbErr) return { error: safeErrorMessage(dbErr) }

  const { data } = admin.storage.from('event-media').getPublicUrl(path)

  revalidatePath(`/events/${slug}`)
  revalidatePath('/events')
  revalidatePath('/feed')
  return { url: data.publicUrl, paths }
}

// Field-level patch for the inline tuning layer (ADR-138). Allowlisted; re-checks
// event.editSettings, same as the full settings form.
const INLINE_FIELDS = ['title', 'description'] as const
type InlineField = (typeof INLINE_FIELDS)[number]

export async function updateEventField(id: string, slug: string, field: InlineField, value: string) {
  if (!INLINE_FIELDS.includes(field)) throw new Error('Invalid field')

  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) throw new Error('Unauthorized')

  const trimmed = value.trim()
  if (field === 'title' && !trimmed) throw new Error('Title is required')

  const admin = createAdminClient()
  const { error } = await admin
    .from('events')
    .update(field === 'title' ? { title: trimmed } : { description: trimmed || null })
    .eq('id', id)
  if (error) throw new Error(error.message)

  revalidatePath(`/events/${slug}`)
  revalidatePath('/events')
  revalidatePath('/feed')
}


/** Set the event page's hero HEIGHT (Short / Standard / Tall). Stored on the events.theme jsonb
 *  bag under `heroHeight` (read-merge-write so other theme keys survive; the default is dropped so
 *  a plain event keeps an empty theme). Same event.editSettings gate. */
export async function updateEventHeroHeight(
  id: string,
  slug: string,
  height: EventHeroHeight,
): Promise<{ ok: true } | { error: string }> {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) return { error: 'Unauthorized' }

  const admin = createAdminClient()
  const { data: current } = await admin.from('events').select('theme').eq('id', id).maybeSingle()
  const nextTheme = writeEventHeroHeight((current as { theme?: unknown } | null)?.theme, height)

  const { error } = await admin
    .from('events')
    .update({ theme: nextTheme as Json })
    .eq('id', id)
  if (error) return { error: safeErrorMessage(error) }

  revalidatePath(`/events/${slug}`)
  return { ok: true }
}

/** Set the event cover FOCAL POINT (where the cover sits in its cropped hero), a CSS
 *  `object-position` string. Stored on events.theme.coverFocus (read-merge-write so other theme
 *  keys survive; the centered default is dropped so a plain event keeps a sparse theme). Same
 *  event.editSettings gate.
 *
 *  `aspect` is the cover's INTRINSIC width / height as the BROWSER measured it (ADR-1248, the
 *  header controls read it off the focal picker's decoded image). Omitted, the stored aspect is
 *  left alone, so a plain focus drag never disturbs it; a number is validated here and stored on
 *  events.theme.coverAspect; null drops it. The server never measures an image itself: that is
 *  `sharp`, and the fan-out rule in docs/DEPLOY-SAFETY.md is why this arrives as a number. */
export async function updateEventCoverFocus(
  id: string,
  slug: string,
  focus: string,
  aspect?: number | null,
): Promise<{ ok: true } | { error: string }> {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) return { error: 'Unauthorized' }

  const admin = createAdminClient()
  const { data: current } = await admin.from('events').select('theme').eq('id', id).maybeSingle()
  const focused = writeEventCoverFocus((current as { theme?: unknown } | null)?.theme, focus)
  const nextTheme =
    aspect === undefined ? focused : writeEventCoverAspect(focused, normalizeCoverAspect(aspect))

  const { error } = await admin
    .from('events')
    .update({ theme: nextTheme as Json })
    .eq('id', id)
  if (error) return { error: safeErrorMessage(error) }

  revalidatePath(`/events/${slug}`)
  return { ok: true }
}


/** Remove the original scanned poster image from the event (clears poster_path, so the
 *  header falls back to the uploaded cover or the date placeholder). Same capability gate. */
export async function removeEventPoster(id: string, slug: string) {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) throw new Error('Unauthorized')

  const admin = createAdminClient()
  const { error } = await admin
    .from('events')
    .update({ poster_path: null })
    .eq('id', id)
  if (error) throw new Error(error.message)

  revalidatePath(`/events/${slug}`)
  revalidatePath('/events')
  revalidatePath('/feed')
}

// Gallery upload accepts what the bucket accepts (migration 20261105000000 widened event-media
// to the formats phones actually shoot). SVG is deliberately excluded (it can carry script).
const GALLERY_MIME = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif', 'image/avif']

/**
 * Upload ONE gallery photo to the public `event-media` bucket through the SERVER (admin client),
 * returning its storage PATH. Mirrors uploadEventCover: the browser can't insert into event-media
 * directly (its RLS gates writes to `split_part(name,'/',1) = auth.uid()`, so a co-host — or the
 * host on an event scanned under another id — hit "new row violates row-level security policy").
 * Routing the write server-side, gated on event.editSettings, fixes that for every host/co-host and
 * lands the photo under the EVENT's path prefix (`${id}/…`), like the cover. The caller persists the
 * returned path into events.gallery_image_paths via setEventGalleryImages.
 */
export async function uploadEventGalleryImage(
  id: string,
  slug: string,
  formData: FormData,
): Promise<{ path: string } | { error: string }> {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) return { error: 'Unauthorized' }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'No file selected.' }
  if (file.size > 10 * 1024 * 1024) return { error: 'Image must be under 10MB.' }
  if (!GALLERY_MIME.includes(file.type)) {
    return { error: 'Use a JPEG, PNG, GIF, WebP, HEIC, or AVIF image.' }
  }

  const admin = createAdminClient()
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `${id}/gallery-${crypto.randomUUID()}.${ext}`
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { error: upErr } = await admin.storage
    .from('event-media')
    .upload(path, bytes, { contentType: file.type || 'image/jpeg', upsert: false })
  if (upErr) return { error: safeErrorMessage(upErr) }

  // Every event upload ALSO lands in the uploader's Loom, so the photo is reusable later. Best-effort:
  // a Loom miss (or a member who runs no space) never fails the event upload.
  const { data: pub } = admin.storage.from('event-media').getPublicUrl(path)
  const uploaderId = await getMyProfileId().catch(() => null)
  await copyEventMediaToProfileLoom({
    profileId: uploaderId,
    storagePath: path,
    url: pub.publicUrl,
    title: file.name.replace(/\.[^.]+$/, '') || null,
    mime: file.type || null,
    bytes: file.size,
  })

  return { path }
}

// The folders a not-yet-created event's photos may land in. An allowlist, because the folder arrives
// from the browser: without it a caller could steer the write anywhere under their own prefix.
const NEW_EVENT_FOLDERS = new Set(['event-covers', 'event-gallery'])

/**
 * Upload ONE photo for an event that DOES NOT EXIST YET — the create form's cover and gallery
 * controls, which run before there is an event id to hang the media on.
 *
 * WHY THIS EXISTS (LIVE-072). The create form's cover control had no server action, so it fell
 * through to the DIRECT BROWSER upload in components/ui/image-upload.tsx. On 2026-08-20 a member
 * on Safari/macOS got `POST 400 /storage/v1/object/event-media/<uid>/event-covers/…` and postgres
 * logged `new row violates row-level security policy for table "objects"` — twice, 50 minutes
 * apart. The path DID carry her uid, so the INSERT policy's `split_part(name,'/',1) = auth.uid()`
 * was satisfied; the request simply reached Storage WITHOUT a session and was denied as `anon`.
 * That is the same trap uploadEventMedia (social-actions) and uploadEventGalleryImage above each
 * hit and each fixed by routing the write server-side. The admin client cannot lose a session.
 *
 * THE GATE. There is no event id yet, so `getEventCapabilities` has nothing to ask about. The
 * authorization mirrors what the create flow itself requires: `createEvent` (events/actions.ts)
 * gates on `const myProfileId = await getMyProfileId()` → 'Sign in to create an event.', and
 * /events/new notFound()s a visitor with no session or no profile. Event creation is open to any
 * signed-in member (ADR-810) — the per-target stewardship checks in createEvent gate PLACEMENT
 * (which circle/space the event lands in), not whether a member may pick a photo, and none of them
 * can be evaluated before the event exists. So: a resolved profile, exactly like the create action.
 * The write lands under the CALLER's own profile prefix with a random id, so an upload can never
 * reach another member's or another event's media, and the returned path is the only handle to it.
 */
export async function uploadNewEventImage(
  formData: FormData,
): Promise<{ path: string } | { error: string }> {
  const profileId = await getMyProfileId()
  if (!profileId) return { error: 'Sign in to add a photo.' }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'No file selected.' }
  // The SAME limits the gallery action uses, so the bucket can never reject what this accepted.
  if (file.size > 10 * 1024 * 1024) return { error: 'Image must be under 10MB.' }
  if (!GALLERY_MIME.includes(file.type)) {
    return { error: 'Use a JPEG, PNG, GIF, WebP, HEIC, or AVIF image.' }
  }

  const folderRaw = formData.get('folder')
  const folder = typeof folderRaw === 'string' && NEW_EVENT_FOLDERS.has(folderRaw) ? folderRaw : 'event-covers'

  const admin = createAdminClient()
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `${profileId}/${folder}/${crypto.randomUUID()}.${ext}`
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { error: upErr } = await admin.storage
    .from('event-media')
    .upload(path, bytes, { contentType: file.type || 'image/jpeg', upsert: false })
  if (upErr) return { error: safeErrorMessage(upErr) }

  // Like the gallery upload: the photo also lands in the uploader's Loom so it is reusable later.
  // Best-effort — a Loom miss never fails the upload.
  const { data: pub } = admin.storage.from('event-media').getPublicUrl(path)
  await copyEventMediaToProfileLoom({
    profileId,
    storagePath: path,
    url: pub.publicUrl,
    title: file.name.replace(/\.[^.]+$/, '') || null,
    mime: file.type || null,
    bytes: file.size,
  })

  // The create form stores a PATH (events.cover_image_path / gallery_image_paths), not a URL.
  return { path }
}

/** Replace the event's uploaded gallery images (events.gallery_image_paths). Used by the
 *  Photos manager to add or delete photos. Validates + caps the array; same gate. Any image
 *  DROPPED from the array (a removed photo) has its bytes deleted from event-media too, so
 *  removing a photo cleans up storage instead of orphaning it (best-effort; only event-scoped
 *  paths are touched). */
export async function setEventGalleryImages(
  id: string,
  slug: string,
  paths: string[],
): Promise<{ ok: true } | { error: string }> {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) return { error: 'Unauthorized' }

  const clean = (Array.isArray(paths) ? paths : [])
    .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    .map((p) => p.trim())
    .slice(0, MAX_GALLERY_IMAGES)

  const admin = createAdminClient()

  // What was there before, so a removed photo's bytes can be cleaned up (delete works too).
  const { data: prev } = await admin.from('events').select('gallery_image_paths').eq('id', id).maybeSingle()
  const before = ((prev as { gallery_image_paths?: string[] | null } | null)?.gallery_image_paths ?? []) as string[]

  // Unified gallery: the FIRST image IS the header/cover, so keep cover_image_path = gallery[0]
  // (null when the gallery is emptied). The event page's hero reads cover_image_path, so this is
  // what makes reordering a photo to the front re-crown the header. Poster-derived covers stay
  // event-media paths, so cover and gallery are the same address space — no bucket mismatch.
  const nextCover = clean[0] ?? null

  const { error } = await admin
    .from('events')
    .update({ gallery_image_paths: clean, cover_image_path: nextCover })
    .eq('id', id)
  if (error) return { error: safeErrorMessage(error) }

  // Remove now-orphaned objects from storage. Only delete images under THIS event's own path
  // prefix (`${id}/…`) — a legacy user-prefixed path is left alone to avoid touching another
  // bucket owner's object. Best-effort: a storage miss never fails the save.
  const keep = new Set(clean)
  const orphans = before.filter((p) => !keep.has(p) && p.startsWith(`${id}/`))
  if (orphans.length) await admin.storage.from('event-media').remove(orphans).catch(() => {})

  revalidatePath(`/events/${slug}`)
  revalidatePath('/events')
  revalidatePath('/feed')
  return { ok: true }
}

/** The caller's own Loom images (their space's assets UNIONED with the shared/public library),
 *  for the "Select from Loom" picker in the event image editor. Resolves the caller's Loom space
 *  server-side (a space they own); a member with no space sees only the shared/public library.
 *  FAIL-SAFE to [] (no profile, no space, or any error). */
export async function listMyLoomImages(query?: string): Promise<LibraryImagePick[]> {
  const profileId = await getMyProfileId().catch(() => null)
  const spaceId = await resolveProfileLoomSpaceId(profileId)
  if (!spaceId) return []
  return searchSpaceLibraryImages(spaceId, query)
}

/**
 * Add a picked Loom image to the event gallery. The gallery stores event-media PATHS (so cover and
 * gallery share one address space), so this COPIES the Loom asset's bytes into event-media under the
 * event's prefix, appends the new path to the gallery, and keeps cover_image_path = gallery[0].
 * Gated on event.editSettings AND on the caller's authority to reuse that asset (their own Loom space
 * or a public shared-library asset). Returns the new full gallery array for the client to apply.
 */
export async function addEventImageFromLoom(
  id: string,
  slug: string,
  loomAssetId: string,
): Promise<{ paths: string[] } | { error: string }> {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) return { error: 'Unauthorized' }

  const profileId = await getMyProfileId().catch(() => null)
  const spaceId = await resolveProfileLoomSpaceId(profileId)
  const asset = await getPickableLoomImage(spaceId, loomAssetId)
  if (!asset) return { error: 'That image is not in your Loom.' }

  const admin = createAdminClient()

  // Read the bytes: prefer the source storage object (bucket + path); fall back to fetching the URL.
  let bytes: Uint8Array | null = null
  let contentType = asset.mime || 'image/jpeg'
  if (asset.storageBucket && asset.storagePath) {
    const { data: blob } = await admin.storage.from(asset.storageBucket).download(asset.storagePath)
    if (blob) {
      bytes = new Uint8Array(await blob.arrayBuffer())
      contentType = blob.type || contentType
    }
  }
  if (!bytes && isPublicHttpsUrl(asset.url)) {
    try {
      const res = await fetch(asset.url, { redirect: 'error' })
      if (res.ok) {
        bytes = new Uint8Array(await res.arrayBuffer())
        contentType = res.headers.get('content-type') || contentType
      }
    } catch {
      /* fall through to the error below */
    }
  }
  if (!bytes) return { error: 'Could not read that image. Try again.' }

  const ext = (asset.storagePath?.split('.').pop() || contentType.split('/').pop() || 'jpg')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `${id}/gallery-${crypto.randomUUID()}.${ext}`
  const { error: upErr } = await admin.storage
    .from('event-media')
    .upload(path, bytes, { contentType, upsert: false })
  if (upErr) return { error: safeErrorMessage(upErr) }

  const { data: cur } = await admin.from('events').select('gallery_image_paths').eq('id', id).maybeSingle()
  const before = ((cur as { gallery_image_paths?: string[] | null } | null)?.gallery_image_paths ?? []) as string[]
  const paths = [...before, path].slice(0, MAX_GALLERY_IMAGES)
  const nextCover = paths[0] ?? null

  const { error: dbErr } = await admin
    .from('events')
    .update({ gallery_image_paths: paths, cover_image_path: nextCover })
    .eq('id', id)
  if (dbErr) return { error: safeErrorMessage(dbErr) }

  revalidatePath(`/events/${slug}`)
  revalidatePath('/events')
  revalidatePath('/feed')
  return { paths }
}

/** Rename an event's permalink. Slugifies the input, rejects empty, and ensures the
 *  new slug is unique across events before writing. Returns the new slug so the
 *  client can redirect the page. Re-checks event.editSettings. */
export async function updateEventPermalink(
  id: string,
  slug: string,
  newSlug: string,
): Promise<{ slug: string } | { error: string }> {
  const caps = await getEventCapabilities(id)
  if (!caps.has('event.editSettings')) return { error: 'Unauthorized' }

  const next = slugify(newSlug ?? '')
  if (!next) return { error: 'Permalink cannot be empty.' }

  const admin = createAdminClient()

  if (next !== slug) {
    const { data: clash } = await admin
      .from('events')
      .select('id')
      .eq('slug', next)
      .neq('id', id)
      .maybeSingle()
    if (clash) return { error: 'That permalink is already taken.' }
  }

  const { error } = await admin
    .from('events')
    .update({ slug: next })
    .eq('id', id)
  if (error) return { error: safeErrorMessage(error) }

  revalidatePath(`/events/${slug}`)
  revalidatePath(`/events/${next}`)
  revalidatePath('/events')
  revalidatePath('/feed')
  return { slug: next }
}

/**
 * Permanently delete an event. Gated on event.editSettings (its host, a manager of
 * the parent circle, or staff) — the same gate as editing it; the re-check is the
 * FIRST statement. Distinct from cancelling (is_cancelled), which stays the everyday
 * host action. FK cascades clear RSVPs + check-in engagement. Irreversible; the UI
 * requires a confirm and warns about a recurring series.
 */
/** What the operator says they mean. `thisDate` is the DEFAULT and the safe one: it refuses to run
 *  when the row turns out to be the anchor of a series, because then it is not this date at all. Only
 *  a surface that has shown the person the count passes `series`. */
export type EventDeleteScope = 'thisDate' | 'series'

/**
 * How far a delete on this event would reach, for the confirm that is about to be shown.
 *
 * Authorization-gated like getSeriesCancelPlan, and on refusal it returns the UNKNOWN plan rather
 * than a local one: a surface must never be told "this is a safe one-date delete" on the strength of
 * a read that did not happen.
 */
export async function getEventDeletePlan(eventId: string): Promise<EventDeletePlan> {
  const caps = await getEventCapabilities(eventId)
  if (!caps.has('event.editSettings')) return UNKNOWN_DELETE_PLAN
  return loadEventDeletePlan(eventId)
}

/**
 * Delete an event.
 *
 * 🔴 THE ANCHOR GUARD (LIVE-535). `events.parent_event_id` is `REFERENCES events(id) ON DELETE
 * CASCADE`, so deleting the FIRST date of a materialised series deletes every other date of it, and
 * the RSVPs, tickets and check-ins that cascade off each of those. Three surfaces call this action
 * and one of them used to promise the operator, in the confirm itself, that "only this date is
 * deleted". So the guard lives HERE, in the one place all three go through, and not in a warning
 * string: a delete that reaches dates the caller did not name is REFUSED unless the caller passes
 * `scope: 'series'`, which only a surface that has shown the count does.
 *
 * The refusal is a plain `{ error }` the operator can act on, never a throw and never "Unauthorized":
 * they did not do anything wrong, and their next move depends on knowing what the press would have
 * taken. An unreadable plan refuses too (see loadEventDeletePlan).
 *
 * Deleting a child occurrence, or a one-off, is unchanged and needs no scope.
 */
export async function deleteEvent(
  eventId: string,
  slug: string,
  scope: EventDeleteScope = 'thisDate',
): Promise<{ error?: string }> {
  const caps = await getEventCapabilities(eventId)
  if (!caps.has('event.editSettings')) throw new Error('Unauthorized')

  const admin = createAdminClient()
  // `parent_event_id` is read here, beside the title, because a CHILD row can never trigger the
  // cascade below it and so never needs the count: the plan short-circuits on exactly this column.
  const { data: ev } = await admin
    .from('events')
    .select('title, parent_event_id, space_id, host_space_id')
    .eq('id', eventId)
    .maybeSingle()

  const plan = await loadEventDeletePlan(eventId)
  if (scope !== 'series' && deleteReachesOtherDates(plan)) {
    // THE GATE NOTICED IT FIRED (AGENTS.md). A refusal that leaves no trace is indistinguishable
    // from a delete that silently did nothing, and this one is expected to be rare.
    await logAdminAction({
      actorId: await getMyProfileId().catch(() => null),
      action: 'event.deleteRefused',
      targetType: 'event',
      targetId: eventId,
      detail: {
        slug,
        reason: plan.unknown ? 'delete_plan_unreadable' : 'series_anchor',
        otherDates: plan.otherDates,
        truncated: plan.truncated,
      },
    })
    return { error: deleteRefusal(plan) }
  }

  // PAID TICKETS (LIVE-4809). They cascade away with the event, and a ticket that is gone can never be refunded.
  const tickets = await countEventTicketsHoldingMoney(eventId)
  const ticketRefusal = ticketDeleteRefusal(tickets)
  if (ticketRefusal) {
    await logAdminAction({
      actorId: await getMyProfileId().catch(() => null),
      action: 'event.deleteRefused',
      targetType: 'event',
      targetId: eventId,
      detail: { slug, reason: tickets === null ? 'tickets_unreadable' : 'paid_tickets', tickets },
    })
    return { error: ticketRefusal }
  }

  const { error } = await admin.from('events').delete().eq('id', eventId)
  if (error) return { error: safeErrorMessage(error) }
  await refreshSpaceWebsites(admin, [ev?.space_id, ev?.host_space_id])

  const actorId = await getMyProfileId().catch(() => null)
  await logAdminAction({
    actorId,
    action: 'event.delete',
    targetType: 'event',
    targetId: eventId,
    detail: {
      slug,
      title: (ev as { title?: string } | null)?.title ?? null,
      // What this press actually took with it, so the trail can answer "where did the series go"
      // even when the answer is "an operator deleted the anchor on purpose".
      scope,
      cascadedDates: plan.isAnchor ? plan.otherDates : 0,
      cascadedRsvps: plan.isAnchor ? plan.rsvpsAtRisk : 0,
    },
  })

  revalidatePath('/events')
  revalidatePath('/admin/events')
  revalidatePath('/feed')
  // A space event surfaces on its Space's Calendar console + public Calendar tab + .ics feed.
  revalidatePath('/spaces', 'layout')
  return {}
}

// ─── The booking window ────────────────────────────────────────────────────────
// It has no dedicated column, so it rides in events.details.rsvpWindow as a read-merge-write
// that preserves the poster-harvest keys. Read by getEventAdminData above.
//
// ⚠️ THIS SECTION USED TO BE HEADED "Place & Time (the 'place' spine module)" and to say that
// when/where lived in its own admin module, event-place-time-module. No such module exists, and
// none ever did for events: `place` is a spine slot that only `circle.placeAndTime` fills
// (lib/admin/modules/registry.ts), and an event edits its when/where in event-settings-module.tsx
// against lib/studio/entities/event.ts's `when` / `where` sections. The heading also introduced a
// `PlaceTimeRow` type that nothing referenced — a strict subset of EventAdminRow above, kept in
// step with it by nobody. Both are gone; the one live thing under the heading was this helper.

/** The booking window persisted in events.details.rsvpWindow, or a blank pair. */
function readRsvpWindow(details: Record<string, unknown> | null): {
  opensAt: string | null
  closesAt: string | null
} {
  const w = details && typeof details === 'object' ? (details.rsvpWindow as unknown) : null
  if (!w || typeof w !== 'object') return { opensAt: null, closesAt: null }
  const o = w as Record<string, unknown>
  return {
    opensAt: typeof o.opensAt === 'string' ? o.opensAt : null,
    closesAt: typeof o.closesAt === 'string' ? o.closesAt : null,
  }
}


// ─── People (the 'people' spine module) ────────────────────────────────────────
// RSVP roster summary, the approval queue, waitlist, and capacity. Re-uses the host Manage
// Dashboard's read layer (loadRoster / loadAnalytics / loadPendingApprovals). Gated on
// event.editSettings (the same principals who moderate the event); the read returns null for
// anyone else so the module renders nothing.

export interface EventPeopleData {
  eventId: string
  analytics: Awaited<ReturnType<typeof loadAnalytics>>
  pending: PendingGuest[]
  guests: ManageGuest[]
}

export async function getEventPeopleData(slug: string): Promise<EventPeopleData | null> {
  const admin = createAdminClient()
  const { data: ev } = await admin.from('events').select('id').eq('slug', slug).maybeSingle()
  if (!ev) return null

  const caps = await getEventCapabilities(ev.id)
  if (!caps.has('event.editSettings')) return null

  const roster = await loadRoster(ev.id)
  const [analytics, pending] = await Promise.all([loadAnalytics(ev.id, roster), loadPendingApprovals(ev.id)])
  // The compact module shows the first slice of the roster; the full list lives on Manage.
  return { eventId: ev.id, analytics, pending, guests: roster.slice(0, 8) }
}

/** Host approves a seat waiting in the approval queue. Re-checks event.editSettings (the admin
 *  client bypasses RLS, so this action is the authority).
 *
 *  Keyed on the RSVP ROW, not the profile: a signed-out guest has no profile id, so the old
 *  predicate matched nothing and this button did nothing for guest requests. */
export async function approveEventRsvp(
  eventId: string,
  slug: string,
  rsvpId: string,
): Promise<{ ok: true } | { error: string }> {
  const caps = await getEventCapabilities(eventId)
  if (!caps.has('event.editSettings')) return { error: 'Unauthorized' }

  // 🔴 CORRECTION 2026-09-05 (scan-2 L5-10). The result used to be discarded and the notice sent
  // unconditionally, so a refused update told the person "you're in" over a row that still said
  // pending, and the button reported success. The notice and the success return now ride on `ok`.
  const approved = await approveRsvpById(eventId, rsvpId)
  if (!approved.ok) return { error: approved.error }
  // Same notice as the Manage console's approve path — a host admitting someone from either
  // surface must produce the same outcome for the person waiting.
  await sendRsvpApprovedNotice(eventId, rsvpId).catch(() => {})

  revalidatePath(`/events/${slug}`)
  revalidatePath(`/events/${slug}/manage`)
  return { ok: true }
}

/** Host turns down a seat waiting in the approval queue (LIVE-4626). Same gate as approving it. The
 *  person is told kindly, and may ask again later. */
export async function declineEventRsvp(
  eventId: string,
  slug: string,
  rsvpId: string,
): Promise<{ ok: true } | { error: string }> {
  const caps = await getEventCapabilities(eventId)
  if (!caps.has('event.editSettings')) return { error: 'Unauthorized' }
  const declined = await declineRsvpById(eventId, rsvpId)
  if (!declined.ok) return { error: declined.error }
  if (declined.tell) await sendRsvpDeclinedNotice(eventId, rsvpId).catch(() => {})

  revalidatePath(`/events/${slug}`)
  revalidatePath(`/events/${slug}/manage`)
  return { ok: true }
}

// ─── Engage (the 'engage' spine module) ────────────────────────────────────────
// Tickets, offerings, and check-in. A free RSVP event has no ticket price; adding one turns on
// paid tickets (events.price_cents). Sold-ticket + check-in counts are read for the summary.
// Read + write re-check event.editSettings.

/** Hydrate the in-rail Event settings stats box (event-settings-module) with the SAME
 *  core headline numbers the Manage dashboard shows — one shared read + shape
 *  (lib/events/event-stats). Resolves the event by slug, re-checks the host capability,
 *  and returns null on a miss so the rail simply hides the box (a hydration read like
 *  getEventAdminData, not a mutation, so it returns the value shape, not ActionResult). */
export async function getEventCoreStats(slug: string): Promise<EventCoreStats | null> {
  const admin = createAdminClient()
  const { data: ev } = await admin.from('events').select('id').eq('slug', slug).maybeSingle()
  if (!ev) return null

  const caps = await getEventCapabilities(ev.id)
  if (!caps.has('event.editSettings')) return null

  return loadEventCoreStats(ev.id)
}

/** The URL fallback only fetches a public https host: never localhost, a bare IP, or an internal name (SSRF, SEC-055). */
function isPublicHttpsUrl(raw: string | null | undefined): boolean {
  if (!raw) return false
  let u: URL
  try { u = new URL(raw) } catch { return false }
  if (u.protocol !== 'https:' || u.username || u.password) return false
  const host = u.hostname.toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return false
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host.startsWith('[')) return false
  return host.includes('.')
}
