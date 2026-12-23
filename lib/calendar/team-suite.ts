import 'server-only'
import type { CalendarSuiteProps } from '@/components/calendar-suite/calendar-suite'
import { envFlag } from '@/lib/env/string'
import { SITE_URL } from '@/lib/site'
import { HOME_TZ } from '@/lib/time/home-zone'
import { withReturnPath } from '@/lib/events/return-path'
import { countSeries, type SeriesRow } from '@/lib/events/series'
import { upcomingEventFloor } from '@/lib/events/upcoming-floor'
import { readSkyMarkersEnabled } from '@/lib/spaces/sky-markers'
import { getSpaceTeam } from '@/lib/spaces/content-data'
import { readSpaceTeamRoomHref } from '@/lib/spaces/team-room-link'
import type { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { slowReadWatch } from '@/lib/perf/slow-read'
import { loadAdminCalendar } from './admin-calendar'
import { astroMarkersInRange, widenDayRange } from './astro-markers'
import { dayKeyIn } from './day-grid-nav'
import { operatorHorizonWindow } from './month-window'
import { adaptCalendar } from './planner/adapters'
import { wallMinutes } from './planner/now'
import { listSpacePlans, listRecentlyCancelledPlans, listPlaybooks, listPlanPencilEntryIds, listIncomingPlanShareRows, listPlansSharedWith } from './plans-store'
import { resolveShareSubjects } from './plan-share-subjects'
import { incomingFromRow, type ShareSubject, type SharedPlanView } from './plan-shares'
import { listTasksWithShared } from './shared-tasks'
import { loadSharedLayer } from './shared-layer-store'

// THE TEAM CALENDAR, LOADED ONCE (owner 2026-11-29: "Public / Admin View on space", "Fullscreen Popup ...
// Display the same view as the fullscreen", "Console Calendar view - Max viewing / edits").
//
// The console (/spaces/<slug>/settings/calendar) and the Admin view of the Space's own Calendar tab draw
// the SAME calendar suite. This is the one read behind both, so the two can never drift into two team
// calendars that share data but not behaviour (the reason SCAN-1344 pulled the old team mode off the tab).
// The console adds its desk (To-dos, Plans, Shared, Manage events) under the suite; the tab does not.

type Space = NonNullable<Awaited<ReturnType<typeof getVisibleSpaceBySlug>>>

export async function loadTeamCalendarSuite(
  space: Space,
  opts: {
    canManage: boolean
    initialYear: number
    initialMonth1: number
    initialView: string | null
    initialPlanId?: string
    /** Where a new event comes back to once it is published (LIVE-2319). */
    returnPath: string
    now?: Date
  },
) {
  const { canManage, initialYear, initialMonth1 } = opts
  const now = opts.now ?? new Date()
  const slug = space.slug
  const brandName = space.brandName ?? space.name
  // The month scroll reads the operator horizon (3 months back, 15 forward), so every month the calendar
  // can scroll to has its rows.
  const horizon = operatorHorizonWindow(now)

  // ONE ROUND OF READS (LIVE-4042). Nothing below waits on another, so they leave together: read one after
  // the other they were ten round trips in a row and the Projects page took three seconds to fill.
  // The team's calendar: every event under this Space, co-hosted events, the private layer and day notes.
  // Plans called off in the last 90 days feed the Kanban's Cancelled column; the pencil ids say which date
  // each Plan opens its Production from (PROG-CAL3); the share rows are SHARED WITH YOU (PROG-CAL7, LIVE-541),
  // read on the session so RLS decides which shares it may see; the to-dos are Plan to-dos and CRM follow-ups
  // alike (PROG-CAL4, ADR-1386 owner ruling 3).
  // WHICH READ WAS SLOW (LIVE-4064): each read is timed by name, and a slow load writes one line saying so.
  const watch = slowReadWatch(`calendar-suite ${slug}`)
  const [{ events, ownedRows, dayNotes }, plans, cancelledPlans, playbooks, pencilRead, shareRows, todos, team, teamRoomHref] = await Promise.all([
    watch.time('calendar', loadAdminCalendar(space.id, { canManage, year: initialYear, month1: initialMonth1, now, entryWindow: horizon, calendarTimeZone: space.timeZone || HOME_TZ, watch, withPlans: false })),
    watch.time('plans', canManage ? listSpacePlans(space.id) : []),
    watch.time('cancelled', canManage ? listRecentlyCancelledPlans(space.id, now) : []),
    watch.time('playbooks', canManage ? listPlaybooks(space.id) : []),
    watch.time('pencils', canManage ? listPlanPencilEntryIds(space.id) : {}),
    watch.time('shareRows', canManage ? listIncomingPlanShareRows(space.id) : []),
    watch.time('todos', canManage ? listTasksWithShared(space.id) : []),
    watch.time('team', getSpaceTeam(space.id)),
    watch.time('teamRoom', readSpaceTeamRoomHref(space.id)),
  ])
  const pencilByPlan = plans.length === 0 ? {} : pencilRead

  // The same sky the members see, over a window wider than the opening month (astronomy-engine stays on
  // the server: 116 KB in the browser build against 9.3 KB of markers).
  const skyOn = readSkyMarkersEnabled(space.preferences)
  const skyWindow = widenDayRange(horizon.fromDay, horizon.toDay, 1)
  const sky = skyOn ? astroMarkersInRange(skyWindow[0], skyWindow[1], space.timeZone) : []

  // THE SECOND ROUND: what needs the plans or the share rows. SHARED WITH SPACES (P7) is the collaborators'
  // and the Network's public dates for the sixth Show tile.
  const [subjects, sharedPlanRows, sharedLayer] = await Promise.all([
    watch.time('subjects', shareRows.length ? resolveShareSubjects(shareRows.map((r) => r.plan_id)) : new Map<string, ShareSubject>()),
    watch.time('sharedPlans', shareRows.some((r) => r.status === 'accepted') ? listPlansSharedWith(space.id) : []),
    watch.time(
      'sharedLayer',
      canManage
        ? loadSharedLayer(space, { planIds: plans.map((p) => p.id), year: initialYear, month1: initialMonth1, fromDay: horizon.fromDay, toDay: horizon.toDay })
        : null,
    ),
  ])
  const incomingShares = shareRows.filter((r) => r.status === 'pending').map((r) => incomingFromRow(r, subjects.get(r.plan_id)))
  const sharedPlans: SharedPlanView[] = sharedPlanRows.map((plan) => ({ plan, hostName: subjects.get(plan.id)?.hostName ?? null }))

  // "N upcoming events." GATHERINGS, not materialised occurrences (LIVE-198 / SERIES-COUNT).
  const upcomingCount = countSeries(ownedRows as SeriesRow[], { upcomingFrom: upcomingEventFloor(now) })

  const httpsUrl = `${SITE_URL}/spaces/${slug}/calendar.ics`
  const webcalUrl = httpsUrl.replace(/^https?:\/\//, 'webcal://')
  const newEventHref = withReturnPath(`/events/new?space=${space.id}`, opts.returnPath)

  const todayKey = dayKeyIn(space.timeZone, now)
  const openYm = `${initialYear}-${String(initialMonth1).padStart(2, '0')}`
  const ymOf = (day: string) => day.slice(0, 7)
  const zoneLabel = (() => {
    try {
      return (
        new Intl.DateTimeFormat('en-US', { timeZone: space.timeZone || HOME_TZ, timeZoneName: 'long' })
          .formatToParts(now)
          .find((p) => p.type === 'timeZoneName')?.value ?? 'Local time'
      )
    } catch {
      return 'Local time'
    }
  })()
  // The now line: the minute on the Space's own clock, and the zone's short name for the time grid.
  const clockZone = space.timeZone || HOME_TZ
  const nowMin = wallMinutes(now, clockZone)
  const zoneShort = (() => {
    try {
      return new Intl.DateTimeFormat('en-US', { timeZone: clockZone, timeZoneName: 'short' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? ''
    } catch {
      return ''
    }
  })()
  const data = adaptCalendar({
    ownSpaceId: space.id,
    events,
    plans: [...plans, ...cancelledPlans],
    todos: canManage ? todos : [],
    incoming: incomingShares,
    sharedPlans,
    hostShares: sharedLayer?.hostShares,
    sharedSources: sharedLayer?.sources,
  })

  watch.done()

  const suite: CalendarSuiteProps = {
    slug,
    teamRoomHref,
    spaceId: space.id,
    brandName,
    todayKey,
    openYm,
    minYm: ymOf(horizon.fromDay),
    maxYm: ymOf(horizon.toDay),
    zoneLabel,
    data,
    team: team.map((m) => ({ id: m.profileId, name: m.name, avatarUrl: m.avatarUrl })),
    dayNotes,
    sky,
    initialView: opts.initialView,
    initialPlanId: opts.initialPlanId,
    upcomingCount,
    newEventHref,
    httpsUrl,
    webcalUrl,
    skyOn,
    syncOn: envFlag('CALENDAR_SYNC_ENABLED'),
    // THE SPACE'S OWN ZONE (LIVE-471): what a new Pencil is written in.
    storedZone: space.timeZone,
    canEdit: canManage,
    collaborators: sharedLayer?.collaborators,
    networkNoun: sharedLayer?.networkNoun,
    nowMin,
    zoneShort,
    timeZone: space.timeZone || undefined,
  }

  return { suite, ownedRows, plans, cancelledPlans, playbooks, pencilByPlan, incomingShares, sharedPlans, todos }
}
