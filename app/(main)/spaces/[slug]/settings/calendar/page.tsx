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
import type { ManagedEvent } from './space-events-manager'
import { CalendarDeskPanels, resolveCalendarDesk } from './calendar-desk'
import { SpaceTodosPanel } from './space-todos-panel'
import { calendarViewCookieName } from '@/lib/calendar/admin-views'
import { CalendarSuite } from '@/components/calendar-suite/calendar-suite'
import { consoleBack } from '@/lib/spaces/console-back'

// THE SPACE CALENDAR CONSOLE (Events EC2/EC3/EC5, upgraded 2026-07-25). The MANAGEMENT calendar for a
// space's events: the month grid AND the chronological list (the calendar's own toggle), every item
// clickable through to the editor, drafts and past events included, co-hosted events labeled, and the
// pending co-host requests inline. Gated on the `events` function (universal, editor+). The public
// Calendar tab stays the view-only surface; THIS one is where a Collective or studio actually runs its
// calendar. Mirrors the offerings/collaborators pattern: a no-rail Focus surface, gated server-side.

export const metadata = { title: 'Calendar' }

const firstOf = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)

export default async function SpaceCalendarConsolePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ plan?: string | string[]; view?: string | string[]; y?: string | string[]; m?: string | string[]; desk?: string | string[] }>
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  const desk = resolveCalendarDesk(firstOf(query.desk), Boolean(firstOf(query.plan)))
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
  const todos = loaded?.todos ?? []

  // The deep-management table below the calendar: duplicate / cancel / delete per event.
  const managedEvents: ManagedEvent[] = (loaded?.ownedRows ?? []).map((ev) => ({
    id: ev.id,
    slug: ev.slug,
    title: ev.title,
    whenLabel: formatEventWhen(ev.starts_at, ev.time_zone, { style: 'full' }),
    isPast: ev.starts_at < nowIso,
    isCancelled: !!ev.is_cancelled,
  }))

  return (
    <ConsoleFocusTemplate
      back={consoleBack(slug, 'programs')}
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
          {loaded ? (
            <SuiteFullscreen label={`${brandName} calendar`}>
              <CalendarSuite {...loaded.suite} />
            </SuiteFullscreen>
          ) : null}

          <CalendarDeskPanels
            teamTools={canManage}
            desk={desk}
            slug={space.slug}
            spaceId={space.id}
            query={Object.fromEntries(
              (['y', 'm', 'view'] as const).flatMap((k) => {
                const v = firstOf(query[k])
                return v ? [[k, v]] : []
              }),
            )}
            todosPanel={desk === 'todos' ? <SpaceTodosPanel slug={space.slug} tasks={todos} viewerId={viewerProfileId} /> : null}
            openTodos={todos.filter((t) => t.status === 'open').length}
            shared={{ slug: space.slug, incoming: loaded?.incomingShares ?? [], sharedPlans: loaded?.sharedPlans ?? [] }}
            plans={{
              slug: space.slug,
              spaceId: space.id,
              plans: loaded?.plans ?? [],
              playbooks: loaded?.playbooks ?? [],
              pencilByPlan: loaded?.pencilByPlan ?? {},
              initialPlanId: firstOf(query.plan),
            }}
            events={managedEvents}
          />
        </div>
      )}
    </ConsoleFocusTemplate>
  )
}
