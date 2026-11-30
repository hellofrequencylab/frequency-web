import { SITE_URL } from '@/lib/site'
import type { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { loadPublicSpaceWindow, loadSpaceUpcomingFeed } from '@/lib/calendar/public-month'
import { guestFeedState } from '@/lib/calendar/guest-live'
import { memberLayerChoices, type UpcomingFeedRow } from '@/lib/calendar/member-calendar'
import { SpaceUpcomingFeed } from '@/components/spaces/space-upcoming-feed'
import { openingMonth } from '@/lib/calendar/open-month'
import { dayInZone, formatEventWhen } from '@/lib/time/zone'
import { monthGridWindow } from '@/lib/calendar/month-window'
import { CalendarSubscribeMenu } from '@/components/events/calendar-subscribe-menu'
import type { CalendarWorkspaceProps } from '@/components/spaces/calendar-workspace'
import { loadSpaceCalendarMonth } from './actions'
import { CalendarSeo } from './calendar-seo'

// THE PUBLIC CALENDAR, LOADED ONCE FOR TWO PAGES (owner 2026-11-30: "Public / Team views should always be on
// the same page ... Make sure console links stay in the console"). The Space's Calendar tab and the console's
// Calendar both draw Public view, so both read it here: the month the grid opens on, the next few
// gatherings whatever month they fall in, the sky, and the summary a crawler reads. Every row comes through
// the same gated readers (loadPublicSpaceWindow, loadSpaceUpcomingFeed), so pencil, planning, private and
// cancelled dates never reach it: the Guest feed goes through guestLiveItems once, inside the public reader
// (ADR-1457, LIVE-468), and nothing here gates it again. The caller adds `showTeamLink`, since only it
// knows who is looking.

type VisibleSpace = NonNullable<Awaited<ReturnType<typeof getVisibleSpaceBySlug>>>

export async function loadPublicCalendar(
  space: VisibleSpace,
  query: { y?: string | string[]; m?: string | string[] },
  now: Date,
): Promise<{
  workspace: Omit<CalendarWorkspaceProps, 'showTeamLink'>
  upcomingRows: UpcomingFeedRow[]
  /** The days the opening grid spans, for a caller that draws the sky over it. */
  grid: { fromDay: string; toDay: string }
}> {
  const slug = space.slug
  const brandName = space.brandName ?? space.name
  // The month in the link, else the CURRENT month in the Space's own day (lib/calendar/open-month.ts).
  const { year: initialYear, month1: initialMonth1, pinned: monthPinned } = openingMonth(now, space.timeZone, query)
  const httpsUrl = `${SITE_URL}/spaces/${slug}/calendar.ics`
  const webcalUrl = httpsUrl.replace(/^https?:\/\//, 'webcal://')

  const grid = monthGridWindow(initialYear, initialMonth1)
  // The band's floor is the Space's own day (LIVE-520), never UTC's.
  const spaceDay = dayInZone(now, space.timeZone)
  const [guestEvents, upcomingRows] = await Promise.all([
    loadPublicSpaceWindow(space.id, grid.fromDay, grid.toDay),
    loadSpaceUpcomingFeed(space.id, spaceDay),
  ])

  // THE SKY (LIVE-526) is not read here: astronomy-engine stays inside the few server route files the
  // ephemeris test names (owner 2026-11-30, "No, leave the test"). Each caller hands its own markers in.

  // What the empty-month line points at: the first gathering ahead, with the month it falls in. `starts_at`
  // holds the wall clock as UTC parts, so its own year and month are the Space's.
  const first = upcomingRows[0]
  const nextUp = first
    ? {
        title: first.title,
        when: formatEventWhen(first.starts_at, space.timeZone),
        year: Number(first.starts_at.slice(0, 4)),
        month1: Number(first.starts_at.slice(5, 7)),
      }
    : null

  return {
    upcomingRows,
    grid: { fromDay: grid.fromDay, toDay: grid.toDay },
    workspace: {
      slug,
      brandName,
      initialYear,
      initialMonth1,
      monthPinned,
      guestEvents,
      guestFirstUse: guestFeedState(guestEvents).isFirstUse,
      subscribe: (
        <CalendarSubscribeMenu
          httpsUrl={httpsUrl}
          webcalUrl={webcalUrl}
          title={`${brandName} in your calendar`}
          description={`Subscribe once and ${brandName}'s events show up in Google or Apple Calendar, and stay current on their own.`}
        />
      ),
      upcoming: upcomingRows.length > 0 ? <SpaceUpcomingFeed rows={upcomingRows} /> : null,
      summary: <CalendarSeo slug={slug} brandName={brandName} timeZone={space.timeZone} rows={upcomingRows} />,
      nextUp,
      memberLayers: memberLayerChoices(guestEvents),
      skyMarkers: [],
      loadGuestMonth: loadSpaceCalendarMonth.bind(null, slug),
    },
  }
}
