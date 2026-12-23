import 'server-only'
import type { SlowReadWatch } from '@/lib/perf/slow-read'
import { listCalendarEngagement, listEventsForSpace, listSpaceCalendarEvents } from '@/lib/events/store'
import { formatEventWhen, eventInstant, dayInZone, HOME_TZ } from '@/lib/time/zone'
import { eventDayKey } from '@/lib/events/calendar-grid'
import { listStaffCalendarItems } from './entries-store'
import { listDayNotes } from './day-notes-store'
import { listDueDateItems } from './due-dates-store'
import { listBookingCalendarItems } from './bookings-store'
import { adminEventCeilingDay, adminEventFloorDay, monthGridWindow } from './month-window'
import { listSpacePlans } from './plans-store'
import type { DayNote } from './day-notes'
import type { CalendarEvent } from './item'
import type { SpacePlan } from './plans'

// THE ADMIN CALENDAR, loaded once (ADR-1385, ADR-1389, ADR-1467). What a Space's team sees: every event under the
// Space (drafts, past and cancelled included), the events other hosts co-host here, the private layer for
// the year window, and the day notes. Shared by the Calendar settings console and the operator Calendar
// tab so the two never disagree about what the team's calendar holds.
//
// 🔴 Call this ONLY for a viewer who manages the Space (or platform staff previewing it). It reads
// unpublished events; the private layer and day notes are additionally locked by RLS. Unsigned
// visitors never reach this function.

type OwnedRow = Awaited<ReturnType<typeof listEventsForSpace>>[number]

/** The 200 events under the Space that matter to its team, soonest first (LIVE-467). */
const OWNED_EVENT_LIMIT = 200

/**
 * THE SPACE'S OWN EVENTS FOR EVERY TEAM SURFACE. One read behind the Admin grid, the List, Workflow,
 * the console's count and the Plan drawer's "Link an event" picker, so the five never disagree.
 *
 * 🔴 BOUNDED AT BOTH ENDS, AND THE NEXT DATES ARE NEVER THE ONES CUT (LIVE-467, LIVE-480).
 * `listEventsForSpace` caps at 200. With no floor that was the OLDEST 200 events the Space ever ran,
 * so past 200 the upcoming ones fell off every one of those surfaces (LIVE-467). With a floor and no
 * ceiling, read newest-first, it was the 200 FURTHEST-FUTURE events instead, so a Space that had
 * scheduled past the cap lost next month while dates two years out stayed on (LIVE-480): the same
 * cut from the other end.
 *
 * So the window is [floor, ceiling) from lib/calendar/month-window.ts, thirteen months back and
 * fifteen forward, and it is filled from today outward: the upcoming half first, soonest first, so
 * the cap can only ever cut the far end of the season; then the past half, most recent first, with
 * whatever room is left, so the cap can only ever cut the oldest context. Two bounded reads instead
 * of one is the price of a cap that never lands on next month, whichever half of the window is the
 * heavy one. Handed back soonest first because every consumer reads them that way.
 */
async function listOwnedEventRows(spaceId: string, now: Date): Promise<OwnedRow[]> {
  // The split is the start of today in the community's own wall clock, the same floor every
  // "upcoming" read uses (lib/events/upcoming-floor.ts), so tonight's date is upcoming until midnight.
  const today = dayInZone(now, HOME_TZ)
  const upcoming = await listEventsForSpace(spaceId, {
    limit: OWNED_EVENT_LIMIT,
    includeUnpublished: true,
    fromDay: today,
    toDay: adminEventCeilingDay(now),
  })
  const room = OWNED_EVENT_LIMIT - upcoming.length
  const past =
    room > 0
      ? await listEventsForSpace(spaceId, {
          limit: room,
          includeUnpublished: true,
          fromDay: adminEventFloorDay(now),
          toDay: today,
          newestFirst: true,
        })
      : []
  return [...past, ...upcoming].sort((a, b) => (a.starts_at < b.starts_at ? -1 : a.starts_at > b.starts_at ? 1 : 0))
}

interface AdminCalendar {
  events: CalendarEvent[]
  /** Every event under the Space, for the console's counts and its manage table. */
  ownedRows: OwnedRow[]
  dayNotes: DayNote[]
  plans: SpacePlan[]
}

export async function loadAdminCalendar(
  spaceId: string,
  opts: {
    canManage: boolean
    year: number
    month1: number
    now: Date
    /** The clock on the team grid can differ from the schedule used by the booking picker. */
    calendarTimeZone?: string
    /** Wider than the visible month for List and Projects. Default is the month grid window. */
    entryWindow?: { fromDay: string; toDay: string }
    /** False when the caller reads the Space's plans itself and does not want them read again (LIVE-4099). */
    withPlans?: boolean
    /** Times each read by name for the slow-read line (LIVE-4064). */
    watch?: Pick<SlowReadWatch, 'time'>
  },
): Promise<AdminCalendar> {
  const { canManage, year, month1, now, entryWindow } = opts
  const time = <T,>(name: string, read: Promise<T>): Promise<T> => (opts.watch ? opts.watch.time(`cal.${name}`, read) : read)
  const nowIso = now.toISOString()

  // includeUnpublished: the team's calendar badges drafts on purpose. Every public reader takes the gated
  // default of listEventsForSpace (lib/events/store.ts).
  // ONE ROUND (LIVE-4056): the events and THE PRIVATE LAYER (this window's entries, read on the caller's own
  // session so RLS decides what a viewer sees) do not wait on each other, so they leave together. Only the
  // engagement read below needs the event ids. Booked sessions (BOOK-011) answer only someone who may edit.
  const grid = entryWindow ?? monthGridWindow(year, month1)
  const [ownedRows, coHostedRows, entryItems, dayNotes, dueItems, plans, bookingItems] = await Promise.all([
    time('owned', listOwnedEventRows(spaceId, now)),
    time('coHosted', listSpaceCalendarEvents(spaceId, { fromDay: `${year - 1}-01-01` })),
    time('entries', listStaffCalendarItems(spaceId, grid.fromDay, grid.toDay, { editable: canManage })),
    time('dayNotes', listDayNotes(spaceId)),
    time('due', listDueDateItems(spaceId, grid.fromDay, grid.toDay)),
    // The team suite reads the plans itself, so it asks this loader to leave them out (LIVE-4099): the list
    // is the slowest read on the page and was being read twice.
    time('plans', canManage && opts.withPlans !== false ? listSpacePlans(spaceId) : Promise.resolve([])),
    time('bookings', canManage ? listBookingCalendarItems(spaceId, grid.fromDay, grid.toDay, opts.calendarTimeZone) : Promise.resolve([])),
  ])
  const ownedIds = new Set(ownedRows.map((r) => r.id))
  const sharedRows = coHostedRows.filter((r) => !ownedIds.has(r.id))
  const engagement =
    ownedRows.length || sharedRows.length
      ? await time('engagement', listCalendarEngagement([...ownedRows.map((r) => r.id), ...sharedRows.map((r) => r.id)]))
      : new Map()

  // Only a manager gets the click-to-edit affordance; a staff preview stays read-only.
  const editHrefFor = (evSlug: string) => (canManage ? `/events/${evSlug}/manage?section=settings` : null)

  const events: CalendarEvent[] = [
    ...ownedRows.map((ev): CalendarEvent | null => {
      const dayKey = eventDayKey(ev.starts_at)
      if (!dayKey) return null
      const eng = engagement.get(ev.id)
      const isPast = ev.starts_at < nowIso
      return {
        slug: ev.slug,
        title: ev.title,
        dayKey,
        endDayKey: ev.ends_at ? eventDayKey(ev.ends_at) : null,
        timeLabel: formatEventWhen(ev.starts_at, ev.time_zone, { style: 'time', withZone: false }),
        endTimeLabel: ev.ends_at ? formatEventWhen(ev.ends_at, ev.time_zone, { style: 'time', withZone: false }) : null,
        whenLabel: formatEventWhen(ev.starts_at, ev.time_zone, { style: 'full' }),
        startInstantIso: eventInstant(ev.starts_at, ev.time_zone)?.toISOString() ?? null,
        location: ev.location,
        goingCount: eng?.going ?? 0,
        coverUrl: eng?.coverUrl ?? null,
        coverFocus: eng?.coverFocus ?? null,
        statusLabel: ev.status === 'draft' ? 'Draft' : isPast ? 'Past' : null,
        editHref: editHrefFor(ev.slug),
        isCancelled: !!ev.is_cancelled,
        eventId: ev.id,
        publicationState: ev.status === 'published' ? 'published' : 'unpublished',
        planId: ev.plan_id ?? null,
      }
    }),
    ...sharedRows.map((ev): CalendarEvent | null => {
      const dayKey = eventDayKey(ev.starts_at)
      if (!dayKey) return null
      const eng = engagement.get(ev.id)
      return {
        slug: ev.slug,
        title: ev.title,
        dayKey,
        endDayKey: ev.ends_at ? eventDayKey(ev.ends_at) : null,
        timeLabel: formatEventWhen(ev.starts_at, ev.time_zone, { style: 'time', withZone: false }),
        endTimeLabel: ev.ends_at ? formatEventWhen(ev.ends_at, ev.time_zone, { style: 'time', withZone: false }) : null,
        whenLabel: formatEventWhen(ev.starts_at, ev.time_zone, { style: 'full' }),
        startInstantIso: eventInstant(ev.starts_at, ev.time_zone)?.toISOString() ?? null,
        location: ev.location,
        goingCount: eng?.going ?? 0,
        coverUrl: eng?.coverUrl ?? null,
        coverFocus: eng?.coverFocus ?? null,
        sourceLabel: 'Co-hosted here',
        isCancelled: !!ev.is_cancelled,
        eventId: ev.id,
        publicationState: 'published',
        planId: ev.plan_id ?? null,
      }
    }),
  ].filter((e): e is CalendarEvent => e !== null)

  events.push(...entryItems, ...dueItems, ...bookingItems)

  return { events, ownedRows, dayNotes, plans }
}

/** THE SPACE'S EVENTS FOR ONE PROGRAM YEAR (LIVE-862), for the Leadership page's yearly calendar
 *  (app/(main)/spaces/[slug]/manage/leadership). Past and future alike over [fromDay, toDay), drafts
 *  included and badged there, soonest first. It lives HERE for the same reason as the picker below: this
 *  module is the one the publication gate test names as allowed to opt out. Same manager-only contract:
 *  the caller gates on managing the Space before calling. */
export async function listProgramYearEventRows(
  spaceId: string,
  window: { fromDay: string; toDay: string },
): Promise<OwnedRow[]> {
  return listEventsForSpace(spaceId, {
    limit: 400,
    includeUnpublished: true,
    fromDay: window.fromDay,
    toDay: window.toDay,
  })
}

/** THE SPACE'S EVENTS FOR THE PLAN PICKER (PROG-CAL3): id, title, when, and the Plan each already
 *  belongs to. The repair door in the Plan drawer lists these so a broken `events.plan_id` can be
 *  fixed in the app rather than in SQL.
 *
 *  🔴 IT LIVES HERE, AND NOT IN plan-actions.ts, BECAUSE OF THE PUBLICATION GATE. `listEventsForSpace`
 *  reads through the service-role client, so its own query is the only gate there is (the 2026-08-20
 *  regression: drafts and private events rendered on public Space profiles). `includeUnpublished` is
 *  the named opt-out, and lib/events/space-events-gate.test.ts freezes the set of files allowed to
 *  pass it to exactly ONE — this one. A second opt-out elsewhere is how that list stops meaning
 *  anything, so the unsafe read stays in the module the gate already names.
 *
 *  Drafts are the POINT here, not an oversight: a Production is draft until a person presses publish
 *  in the Spark (ADR-1386's invariant), so the events most likely to need their Plan link repaired
 *  are precisely the unpublished ones. Same manager-only contract as `loadAdminCalendar` above —
 *  the caller gates on managing the Space before calling. */
export async function listPlanLinkableEventRows(
  spaceId: string,
  now: Date = new Date(),
): Promise<{ id: string; title: string; whenLabel: string; planId: string | null }[]> {
  // The same bounded read the team calendar makes, so the picker offers exactly the events the grid
  // shows (LIVE-467): before, an unbounded ascending read of 100 could hold none of the upcoming ones.
  const rows = await listOwnedEventRows(spaceId, now)
  return rows.map((ev) => ({
    id: ev.id,
    title: ev.title,
    whenLabel: formatEventWhen(ev.starts_at, ev.time_zone, { style: 'date' }),
    planId: ev.plan_id ?? null,
  }))
}

/** THE DAYS THIS SPACE'S OWN EVENTS OCCUPY, for Vera's date suggestion (PROG-CAL6): the stored
 *  wall clock of every upcoming event under the Space, drafts included, because a draft Production
 *  on a date is a date the team is holding. Same gate story as `listPlanLinkableEventRows` above:
 *  the publication opt-out stays in this one file, and the caller is a manager of the Space. Only
 *  times leave here (no title, no location); lib/calendar/availability.ts turns them into day keys. */
export async function listSpaceEventSpans(
  spaceId: string,
): Promise<{ starts_at: string | null; ends_at: string | null; is_cancelled: boolean | null }[]> {
  const rows = await listEventsForSpace(spaceId, { limit: 500, upcomingOnly: true, includeUnpublished: true })
  return rows.map((ev) => ({ starts_at: ev.starts_at, ends_at: ev.ends_at, is_cancelled: ev.is_cancelled }))
}
