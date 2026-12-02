import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { loadPublicCalendar } from './public-calendar'
import { astroMarkersInRange, widenDayRange } from '@/lib/calendar/astro-markers'
import { readSkyMarkersEnabled } from '@/lib/spaces/sky-markers'
import { SITE_URL } from '@/lib/site'
import { spaceProfileMetadata } from '@/lib/spaces/profile-metadata'
import { getSpaceCapabilities, resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { CalendarWorkspace } from '@/components/spaces/calendar-workspace'
import { calendarViewCookieName, firstSearchParam } from '@/lib/calendar/admin-views'
import { asksForPublicCalendar, audienceHref } from '@/lib/calendar/audience'
import { cookies } from 'next/headers'
import { loadTeamCalendarSuite } from '@/lib/calendar/team-suite'
import { Suspense } from 'react'
import { SpaceCalendarViews } from '@/components/calendar-suite/space-calendar-views'
import { CalendarTodayLine } from '@/components/calendar-suite/calendar-today-line'
import dynamic from 'next/dynamic'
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
  const brandName = space.brandName ?? space.name

  // An old operator deep link into the team views this tab used to carry goes to the team calendar.
  if (adminAllowed && asksForTeamView(query)) {
    const plan = firstSearchParam(query.plan)
    redirect(plan ? `${audienceHref(slug, 'team')}?plan=${encodeURIComponent(plan)}` : audienceHref(slug, 'team'))
  }

  // THE PUBLIC CALENDAR (public-calendar.tsx): the month, the Up next list, the sky and the crawler's
  // summary, read once through the gated readers the console's Public view reads too.
  const { workspace, grid } = await loadPublicCalendar(space, query, now)
  const { initialYear, initialMonth1 } = workspace

  // THE SKY (LIVE-526): computed here on the server, over a window wider than the month, so the grid can
  // page a year either way without astronomy-engine reaching a phone. Opt-in per Space.
  const skyWindow = widenDayRange(grid.fromDay, grid.toDay, 13)
  const skyMarkers = readSkyMarkersEnabled(space.preferences) ? astroMarkersInRange(skyWindow[0], skyWindow[1], space.timeZone) : []
  const publicCalendar = <CalendarWorkspace {...workspace} skyMarkers={skyMarkers} showTeamLink={adminAllowed} />

  if (!adminAllowed) {
    return (
      // Everyone else gets the public calendar, and the team's records are never read for them.
      <>{publicCalendar}</>
    )
  }

  // ── TEAM VIEW AND PUBLIC VIEW, ON THIS PAGE (owner 2026-11-29: "Public / Admin View on space. Admin can
  // view all events / hide them to see what it looks like to the public", "The Admin / Public view should
  // not change pages, just views on that page"; the switch reads Team view since SCAN-1398) ─────────────
  //
  // A viewer who may run this Space's events gets both calendars, loaded here, and one switch that flips
  // between them in place. Team view is the team calendar itself: the same suite the console draws, read
  // through the same loader (lib/calendar/team-suite.ts), so every event, Pencil, Plan and private date is
  // on it and editable where the console would let them edit, with Fullscreen lifting that same calendar
  // over the whole window. Public view is exactly what a visitor sees, summary included, and only there:
  // "Nothing is scheduled" over a full team calendar read as a contradiction (SCAN-1398).
  // `?as=public` opens on Public view.
  const jar = await cookies()
  const loaded = await loadTeamCalendarSuite(space, {
    canManage,
    initialYear,
    initialMonth1,
    initialView: jar.get(calendarViewCookieName(slug))?.value ?? null,
    returnPath: `/spaces/${slug}/calendar`,
    now,
  })
  return (
    <>
      <ConsoleSheet />
      <SpaceCalendarViews
        suite={{
          ...loaded.suite,
          // Today's own count above the team calendar, for someone who runs it (one rule, not two).
          needs:
            canManage && viewerProfileId ? (
              <Suspense fallback={null}>
                <CalendarTodayLine space={{ id: space.id, slug: space.slug, name: space.brandName ?? space.name, timeZone: space.timeZone }} viewerId={viewerProfileId} />
              </Suspense>
            ) : null,
        }}
        publicView={publicCalendar}
        initial={asksForPublicCalendar(query) ? 'public' : 'team'}
        label={`${brandName} calendar`}
      />
    </>
  )
}

// The suite's console stylesheet, loaded only when the Team view renders (LIVE-2570).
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
