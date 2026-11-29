import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { SITE_URL } from '@/lib/site'
import { loadPublicSpaceWindow, loadSpaceUpcomingFeed } from '@/lib/calendar/public-month'
import { guestFeedState } from '@/lib/calendar/guest-live'
import { memberLayerChoices } from '@/lib/calendar/member-calendar'
import { SpaceUpcomingFeed } from '@/components/spaces/space-upcoming-feed'
import { openingMonth } from '@/lib/calendar/open-month'
import { dayInZone } from '@/lib/time/zone'
import { astroMarkersInRange, widenDayRange } from '@/lib/calendar/astro-markers'
import { readSkyMarkersEnabled } from '@/lib/spaces/sky-markers'
import { monthGridWindow } from '@/lib/calendar/month-window'
import { loadSpaceCalendarMonth } from './actions'
import { CalendarSeo } from './calendar-seo'
import { CalendarSubscribeMenu } from '@/components/events/calendar-subscribe-menu'
import { spaceProfileMetadata } from '@/lib/spaces/profile-metadata'
import { getSpaceCapabilities, resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { CalendarWorkspace } from '@/components/spaces/calendar-workspace'
import { calendarViewCookieName, firstSearchParam } from '@/lib/calendar/admin-views'
import { asksForPublicCalendar, audienceHref } from '@/lib/calendar/audience'
import { cookies } from 'next/headers'
import { loadTeamCalendarSuite } from '@/lib/calendar/team-suite'
import { CalendarSuite } from '@/components/calendar-suite/calendar-suite'
import { SuiteFullscreen } from '@/components/calendar-suite/suite-fullscreen'
import dynamic from 'next/dynamic'
import { CalendarAudienceToggle } from '@/components/calendar-suite/audience-toggle'
import { CALENDAR_NAME } from '@/lib/calendar/name'

// THE MERGED CALENDAR AND EVENTS PAGE (Events EC2, ADR-1385, ADR-1464, ADR-1467; merged by
// LIVE-520 on the owner's ask, "Calendar & Events should be all one page").
//
// Calendar and Events were two menu rows over one subject: this tab, and the Home page's `#events`
// section anchor beside it. They are one page now. This page composes, top to bottom:
//   · the Up next band  — what is next at this Space, soonest first, as a feed (SpaceUpcomingFeed).
//   · the control bar   — WHEN (month, paging, jump), HOW (Grid or List), WHAT (the layer filter,
//                         when there is more than one layer), ACTIONS (Subscribe, and for the team
//                         one "Open team calendar" button).
//   · the month grid, or the month's agenda.
//
// ONE CALENDAR FOR EVERYONE (SCAN-1344, owner ruling 2026-11-25, "Public only, link to team";
// supersedes the 2026-10-29 ruling that kept team tools on this tab). This tab is the guest calendar
// for every viewer, the Space's team included. The team plans, pencils and runs events on the team
// calendar at /spaces/<slug>/settings/calendar, and this page links there. An old operator link
// (`?view=`, `?plan=`, `?item=`, `?console=`, `?look=`) still lands where it meant to go: an operator
// is sent on to the team calendar, carrying `?plan=` when the link named one. Nobody's request on
// this tab reads the team's records.

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const base = await spaceProfileMetadata(slug, {
    segment: 'calendar',
    label: CALENDAR_NAME,
    describe: (brandName) => `What's happening at ${brandName}: upcoming events with dates and times, on one calendar you can add to Google or Apple Calendar.`,
  })
  // The feed is the machine-readable twin of this page; point calendar apps and crawlers at it.
  return { ...base, alternates: { ...base.alternates, types: { 'text/calendar': `${SITE_URL}/spaces/${slug}/calendar.ics` } } }
}

export default async function SpaceCalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{
    view?: string | string[]
    as?: string | string[]
    item?: string | string[]
    plan?: string | string[]
    console?: string | string[]
    look?: string | string[]
    y?: string | string[]
    m?: string | string[]
  }>
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()
  setActiveSpace(space)

  const { canManage, staffViewing } = viewerProfileId
    ? await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
    : { canManage: false, staffViewing: false }
  const adminAllowed =
    staffViewing ||
    (canManage && spaceFunctionAccess(space, 'events', (await getSpaceCapabilities(space, viewerProfileId)).role))

  const now = new Date()
  // The month in the link, else the CURRENT month in the Space's own day (lib/calendar/open-month.ts),
  // never the month of its first or its most events.
  const { year: initialYear, month1: initialMonth1, pinned: monthPinned } = openingMonth(now, space.timeZone, query)
  const brandName = space.brandName ?? space.name
  const httpsUrl = `${SITE_URL}/spaces/${slug}/calendar.ics`
  const webcalUrl = httpsUrl.replace(/^https?:\/\//, 'webcal://')
  const subscribe = (
    <CalendarSubscribeMenu
      httpsUrl={httpsUrl}
      webcalUrl={webcalUrl}
      title={`${brandName} in your calendar`}
      description={`Subscribe once and ${brandName}'s events show up in Google or Apple Calendar, and stay current on their own.`}
    />
  )

  // An old operator deep link into the team views this tab used to carry goes to the team calendar.
  if (adminAllowed && asksForTeamView(query)) {
    const plan = firstSearchParam(query.plan)
    redirect(plan ? `${audienceHref(slug, 'team')}?plan=${encodeURIComponent(plan)}` : audienceHref(slug, 'team'))
  }

  // ── ADMIN VIEW (owner 2026-11-29: "Public / Admin View on space. Admin can view all events / hide them
  // to see what it looks like to the public.") ─────────────────────────────────────────────────────────
  //
  // A viewer who may run this Space's events opens the tab on the team calendar itself: the same suite
  // the console draws, read through the same loader (lib/calendar/team-suite.ts), so every event, Pencil,
  // Plan and private date is on it and editable where the console would let them edit. "Public view"
  // (`?as=public`) hides all of that and shows exactly what a visitor sees. Fullscreen lifts the same
  // calendar over the whole window. Everyone else only ever gets the public calendar below.
  if (adminAllowed && !asksForPublicCalendar(query)) {
    const jar = await cookies()
    const [loaded, upcomingRows] = await Promise.all([
      loadTeamCalendarSuite(space, {
        canManage,
        initialYear,
        initialMonth1,
        initialView: jar.get(calendarViewCookieName(slug))?.value ?? null,
        returnPath: `/spaces/${slug}/calendar`,
        now,
      }),
      loadSpaceUpcomingFeed(space.id, dayInZone(now, space.timeZone)),
    ])
    return (
      <>
        <CalendarSeo slug={slug} brandName={brandName} timeZone={space.timeZone} rows={upcomingRows} />
        <div data-calendar-admin-view>
          <ConsoleSheet />
          <SuiteFullscreen label={`${brandName} calendar`}>
            <CalendarSuite {...loaded.suite} home="tab" />
          </SuiteFullscreen>
        </div>
      </>
    )
  }

  const grid = monthGridWindow(initialYear, initialMonth1)
  // THE BAND'S FLOOR IS THE SPACE'S OWN DAY (LIVE-520), never UTC's. `starts_at` holds the wall
  // clock as UTC parts, so a UTC floor drops tonight's 7 PM gathering from 5 PM Pacific onward --
  // the family of defect LIVE-514 and LIVE-516 both belong to. `dayInZone` falls back to the home
  // zone when a Space has never said.
  const spaceDay = dayInZone(now, space.timeZone)
  // The Guest feed (ADR-1457): loadPublicSpaceWindow folds every month, this first one and each
  // browsed one, through guestLiveItems, so pencil and planning never reach a guest. Applying it
  // again here changed nothing and read as a second gate (LIVE-468).
  // Two reads, in parallel and over the same gated reader: the MONTH the grid opens on, and the
  // next few gatherings whatever month they fall in. The band deliberately has no month ceiling --
  // it answers "what is next" on a Space whose current month happens to be empty, which is the
  // whole point of featuring it.
  const [guestEvents, upcomingRows] = await Promise.all([
    loadPublicSpaceWindow(space.id, grid.fromDay, grid.toDay),
    loadSpaceUpcomingFeed(space.id, spaceDay),
  ])
  const feed = guestFeedState(guestEvents)
  const upcoming = <SpaceUpcomingFeed rows={upcomingRows} />
  // The filter a member can reach, and only when it would filter something: derived from the window
  // the page actually loaded, so the chips describe this Space rather than the model's full set.
  const memberLayers = memberLayerChoices(guestEvents)

  // ── THE SKY (LIVE-526) ────────────────────────────────────────────────────────────────────────
  //
  // Computed on the SERVER over a window WIDER than the opening month, and handed down whole. Both
  // halves of that are size decisions rather than style ones:
  //
  //   • On the server, because astronomy-engine is 116 KB minified in the browser build, while a
  //     26-month window of markers is 9.3 KB of JSON. Computing them in the grid (which is
  //     `'use client'`) would put the library on every phone that opens a Space calendar, straight
  //     into the budgets AGENTS.md keeps.
  //   • Wider than the month, because the grid browses months on its own through `loadGuestMonth`.
  //     One generous window means a reader can page a year either way and the sky is already there,
  //     with no change to `loadMonth`'s signature and no second round trip per month.
  //
  // OPT-IN, default off (owner decision): moon phases and zodiac ingresses suit some Spaces and
  // would read as noise on a coworking or trades Space. Gated on the `events` function too, the way
  // the public Shop tab is gated on BOTH `storefront.published` and the `shop` function.
  const skyOn = readSkyMarkersEnabled(space.preferences)
  const skyWindow = widenDayRange(grid.fromDay, grid.toDay, 13)
  const skyMarkers = skyOn ? astroMarkersInRange(skyWindow[0], skyWindow[1], space.timeZone) : []


  return (
    <>
      <CalendarSeo slug={slug} brandName={brandName} timeZone={space.timeZone} rows={upcomingRows} />
      {/* An admin looking at the public view gets the switch back to the Admin view. */}
      {adminAllowed ? (
        <div data-calendar-public-preview className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-body-sm text-muted">This is what the public sees.</p>
          <CalendarAudienceToggle slug={slug} audience="public" home="tab" />
        </div>
      ) : null}
      <CalendarWorkspace
        slug={slug}
        brandName={brandName}
        showTeamLink={adminAllowed}
        initialYear={initialYear}
        initialMonth1={initialMonth1}
        monthPinned={monthPinned}
        guestEvents={guestEvents}
        guestFirstUse={feed.isFirstUse}
        subscribe={subscribe}
        upcoming={upcoming}
        memberLayers={memberLayers}
        skyMarkers={skyMarkers}
        loadGuestMonth={loadSpaceCalendarMonth.bind(null, slug)}
      />
    </>
  )
}

// The suite's console stylesheet, loaded only when the Admin view renders (LIVE-2570).
const ConsoleSheet = dynamic(() => import('@/components/calendar-suite/console-sheet'))

const PUBLIC_VIEW = 'guest'

/** True when the link names one of the old operator views on this tab. `?view=guest` was the Guest
 *  preview, which is simply this page now, so it stays. */
function asksForTeamView(query: {
  view?: string | string[]
  item?: string | string[]
  plan?: string | string[]
  console?: string | string[]
  look?: string | string[]
}): boolean {
  const view = firstSearchParam(query.view)
  return Boolean(
    (view && view !== PUBLIC_VIEW) ||
      firstSearchParam(query.plan) ||
      firstSearchParam(query.item) ||
      firstSearchParam(query.console) ||
      firstSearchParam(query.look),
  )
}
