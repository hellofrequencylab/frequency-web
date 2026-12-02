import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { loadTeamCalendarSuite } from '@/lib/calendar/team-suite'
import { SuiteFullscreen } from '@/components/calendar-suite/suite-fullscreen'
import { openingMonth } from '@/lib/calendar/open-month'
import { cookies } from 'next/headers'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { formatEventWhen } from '@/lib/time/zone'
import { SpaceEventsManager, type ManagedEvent } from './space-events-manager'
import { SharedPlansPanel } from './shared-plans-panel'
import { CalendarDoors, type CalendarDoor, type CalendarDoorKey } from './calendar-doors'
import { SpaceTodosPanel } from './space-todos-panel'
import { EventShareApprovals } from '@/components/events/event-share-approvals'
import { listIncomingShareRequestsForSpace } from '@/lib/events/event-share'
import { calendarViewCookieName } from '@/lib/calendar/admin-views'
import { CalendarSuite } from '@/components/calendar-suite/calendar-suite'
import { CalendarTodayLine } from '@/components/calendar-suite/calendar-today-line'
import { consoleBack } from '@/lib/spaces/console-back'
import { SpaceCalendarViews } from '@/components/calendar-suite/space-calendar-views'
import { CalendarWorkspace } from '@/components/spaces/calendar-workspace'
import { asksForPublicCalendar } from '@/lib/calendar/audience'
import { loadPublicCalendar } from '../../(profile)/calendar/public-calendar'

// THE SPACE CALENDAR CONSOLE (Events EC2/EC3/EC5, upgraded 2026-07-25). The MANAGEMENT calendar for a
// space's events: the month grid AND the chronological list (the calendar's own toggle), every item
// clickable through to the editor, drafts and past events included, co-hosted events labeled, and the
// pending co-host requests inline. Gated on the `events` function (universal, editor+). The public
// Calendar tab stays the view-only surface; THIS one is where a Collective or studio actually runs its
// calendar. Mirrors the offerings/collaborators pattern: a no-rail Focus surface, gated server-side.
//
// ONLY A CALENDAR (SCAN-1397, ADR-1994 "four places"). The four-tab desk under it left: To-dos are on
// Today and Plans at the Plans place once those land (SCAN-1399, SCAN-1403); until then, and for
// Shared with you and Manage events for good, each is one door on the line under the calendar that
// opens its panel in a side drawer (calendar-doors.tsx). Plans left this line for the Plans place
// (2026-12-01); a `?plan=` link opens the calendar's own Plan sheet.

export const metadata = { title: 'Calendar' }

const firstOf = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)

export default async function SpaceCalendarConsolePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ plan?: string | string[]; view?: string | string[]; y?: string | string[]; m?: string | string[]; desk?: string | string[]; as?: string | string[] }>
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  // An old desk link (`?desk=todos` and the rest) opens that door's drawer; a `?plan=` link opens Plans.
  // A `?plan=` link opens that Plan in the calendar's own Plan sheet and nothing else (owner 2026-12-01:
  // two drawers stacked on one Plan). Plans live at the Plans place, Templates on its Templates view, and
  // the private team feed in the calendar's settings, so the old Plans drawer is gone from this line.
  const askedDesk = firstOf(query.desk)
  const initialDoor: CalendarDoorKey | null =
    askedDesk === 'todos' || askedDesk === 'shared' || askedDesk === 'events' ? askedDesk : null
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if (!canManage && !staffViewing) notFound()
  setActiveSpace(space)

  const brandName = space.brandName ?? space.name
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  const featureLocked = !staffViewing && !spaceFunctionAccess(space, 'events', caps.role)

  const now = new Date()
  const { year: initialYear, month1: initialMonth1 } = openingMonth(now, space.timeZone, query)
  const nowIso = now.toISOString()
  const jar = await cookies()
  const asked = firstOf(query.view)
  const initialView = asked ?? jar.get(calendarViewCookieName(slug))?.value ?? null

  // THE CALENDAR (components/calendar-suite/), read through the one loader the Space tab's Admin view
  // shares (lib/calendar/team-suite.ts), so the two always draw the same team calendar.
  const loaded = featureLocked
    ? null
    : await loadTeamCalendarSuite(space, {
        canManage,
        initialYear,
        initialMonth1,
        initialView,
        initialPlanId: firstOf(query.plan),
        // A create started from this calendar comes back to it once the event is published (LIVE-2319).
        returnPath: `/spaces/${slug}/settings/calendar`,
        now,
      })
  // Public view, read through the same loader the Space's Calendar tab uses (public-calendar.tsx).
  // Its sky is the team calendar's own (lib/calendar/team-suite.ts computes it on the server over the
  // months the console can reach), so astronomy-engine stays inside the files the ephemeris test names.
  const publicCalendar = featureLocked || !loaded ? null : (
    <CalendarWorkspace {...(await loadPublicCalendar(space, query, now)).workspace} skyMarkers={loaded.suite.sky} showTeamLink={false} />
  )
  const todos = loaded?.todos ?? []
  // The line above the calendar is Today's own count (one rule, not two), streamed in beside the calendar.
  const needs =
    canManage && viewerProfileId ? (
      <Suspense fallback={null}>
        <CalendarTodayLine space={{ id: space.id, slug: space.slug, name: brandName, timeZone: space.timeZone }} viewerId={viewerProfileId} />
      </Suspense>
    ) : null
  const coHostRequests = featureLocked ? [] : await listIncomingShareRequestsForSpace(space.id)

  // The deep-management table below the calendar: duplicate / cancel / delete per event.
  const managedEvents: ManagedEvent[] = (loaded?.ownedRows ?? []).map((ev) => ({
    id: ev.id,
    slug: ev.slug,
    title: ev.title,
    whenLabel: formatEventWhen(ev.starts_at, ev.time_zone, { style: 'full' }),
    isPast: ev.starts_at < nowIso,
    isCancelled: !!ev.is_cancelled,
  }))

  // One door per job the desk used to hold. Staff looking in without manage rights get the two that
  // need no team tools: the co-host requests and the events list.
  const incomingShares = loaded?.incomingShares ?? []
  const sharedPlans = loaded?.sharedPlans ?? []
  const sharedCount = coHostRequests.length + (canManage ? incomingShares.length + sharedPlans.length : 0)
  const doors: CalendarDoor[] = [
    ...(canManage
      ? [
          {
            key: 'todos' as const,
            label: 'To-dos',
            count: todos.filter((t) => t.status === 'open').length,
            body: <SpaceTodosPanel slug={space.slug} tasks={todos} viewerId={viewerProfileId} />,
          },
          // A link to the Plans place, never a drawer: a Plan opens in the calendar's own Plan sheet.
          { key: 'plans' as const, label: 'Projects', count: (loaded?.plans ?? []).length, href: `/spaces/${space.slug}/settings/plans` },
        ]
      : []),
    ...(sharedCount || initialDoor === 'shared'
      ? [
          {
            key: 'shared' as const,
            label: 'Shared with you',
            count: sharedCount,
            body: (
              <>
                <EventShareApprovals spaceId={space.id} requests={coHostRequests} />
                {canManage ? <SharedPlansPanel slug={space.slug} incoming={incomingShares} sharedPlans={sharedPlans} /> : null}
              </>
            ),
          },
        ]
      : []),
    ...(managedEvents.length || initialDoor === 'events'
      ? [{ key: 'events' as const, label: 'Manage events', count: managedEvents.length, body: <SpaceEventsManager events={managedEvents} /> }]
      : []),
  ]

  return (
    // No back link and no bar over the calendar (owner 2026-11-30: "Remove breadcrumb / fullscreen button
    // head area ... fill that space with Calendar"): the console sidebar already says where you are, and
    // Fullscreen sits in the calendar's own header. A locked page keeps its back link.
    <ConsoleFocusTemplate
      back={featureLocked ? consoleBack(slug, 'programs') : undefined}
      eyebrow={brandName}
      title="Calendar"
      description="Run your space's calendar. Your public events, plus private entries and unavailable time only your team can see."
      width={featureLocked ? undefined : 'wide'}
      consoleMeasure={featureLocked ? 'focus' : 'full'}
      headless={!featureLocked}
    >
      {featureLocked ? (
        <FeatureLockedNotice
          brandName={brandName}
          slug={space.slug}
          type={space.type}
          label="Calendar"
          reason={spaceFunctionAccess(space, 'events', 'admin') ? 'role' : 'disabled'}
          canManageMembers={caps.canManageMembers}
        />
      ) : (
        <div className="space-y-4">
          {loaded && publicCalendar ? (
            // TEAM VIEW AND PUBLIC VIEW, BOTH HERE (owner 2026-11-30: "Public / Team views should always be on
            // the same page with different views of the calendar. Make sure console links stay in the
            // console."): the switch flips in place, so Public view never sends the team to the member side.
            <SpaceCalendarViews
              suite={{ ...loaded.suite, needs }}
              team={
                <SuiteFullscreen label={`${brandName} calendar`}>
                  <CalendarSuite {...loaded.suite} needs={needs} />
                </SuiteFullscreen>
              }
              publicView={publicCalendar}
              initial={asksForPublicCalendar(query) ? 'public' : 'team'}
              label={`${brandName} calendar`}
            />
          ) : null}

          <CalendarDoors doors={doors} initial={initialDoor} />
        </div>
      )}
    </ConsoleFocusTemplate>
  )
}
