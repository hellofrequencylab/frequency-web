import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { EmptyState } from '@/components/ui/empty-state'
import { getCallerProfile } from '@/lib/auth'
import { buildBoard, buildClientBoard } from '@/lib/calendar/planner/board'
import { openingMonth } from '@/lib/calendar/open-month'
import { loadTeamCalendarSuite } from '@/lib/calendar/team-suite'
import { consoleBack } from '@/lib/spaces/console-back'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { getDeals, getSpaceTasks, getStages } from '@/lib/crm/pipeline'
import { dealHref } from '@/lib/crm/deal-href'
import { buildDealColumns, projectDeals } from '@/lib/crm/project-deals'
import { WorkloadStrip } from '@/components/work/workload-strip'
import { PlansPlace, StartPlanButton } from './plans-place'
import type { PlanHeldDate } from '../calendar/plan-drawer'

// PLANS, ITS OWN PLACE (SCAN-1403, four places plan, ADR-1994). One of the four places a Space team works
// in (Today, Calendar, Plans, Deals): every Plan the Space is working, on a Board by stage or a compact
// List, filtered by kind, with the Templates that start one. Same shell and the same gate as the Calendar
// console (settings/calendar/page.tsx): a manager of the Space, or staff looking in, and the `events`
// function. The rows come from the one loader the calendar reads (lib/calendar/team-suite.ts), so a Plan's
// stage, dates and to-dos here are the ones the calendar shows. Every Plan opens in the one Plan drawer.

export const metadata = { title: 'Projects' }

export default async function SpacePlansPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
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
  const loaded =
    featureLocked || !canManage
      ? null
      : await loadTeamCalendarSuite(space, {
          canManage,
          initialYear,
          initialMonth1,
          initialView: null,
          returnPath: `/spaces/${slug}/settings/plans`,
          now,
        })

  // This Space's own Plans, open and called off lately. A Plan another Space shares in is worked from the
  // calendar's Shared with you desk, where the drawer opens it read-only.
  const ownPlans = loaded ? [...loaded.plans, ...loaded.cancelledPlans] : []
  const ownIds = new Set(ownPlans.map((p) => p.id))
  const ownData = loaded ? { ...loaded.suite.data, plans: loaded.suite.data.plans.filter((p) => ownIds.has(p.id)) } : null
  const columns = loaded && ownData ? buildBoard(ownData, loaded.suite.todayKey, space.id) : []
  // Client Plans in their own stages, Setup to Done (SCAN-1405), for the Clients chip.
  const clientColumns = loaded && ownData ? buildClientBoard(ownData, loaded.suite.todayKey, space.id) : []
  const kindById = Object.fromEntries(ownPlans.map((p) => [p.id, p.targetKind]))
  // Each Pencil's candidate dates (Option A, B...), so the drawer can keep one (SCAN-1404).
  const heldByPlan: Record<string, PlanHeldDate[]> = {}
  for (const i of loaded?.suite.data.items ?? []) {
    if (!i.plan || !i.option || !i.entryId || !ownIds.has(i.plan)) continue
    ;(heldByPlan[i.plan] ??= []).push({ entryId: i.entryId, option: i.option, date: i.date })
  }
  for (const list of Object.values(heldByPlan)) list.sort((a, b) => a.option.localeCompare(b.option))

  // DEALS ARE PROJECTS TOO (SCAN-1410, ADR-2001). Where this Space runs CRM, its deals sit on this page
  // under their own chip and below the Plans under All, and open in the same side drawer. The rows are
  // the CRM's own (getDeals, getStages, getSpaceTasks), read with this Space's id; writes go through the
  // Space deal actions, which re-check the gate. Without CRM there is no Deals chip at all.
  const canUseCrm = loaded ? await spaceFunctionAccessLive(space, 'crm', caps.role, space.plan) : false
  let deals = null
  if (loaded && canUseCrm) {
    const [crmDeals, stages, tasks] = await Promise.all([getDeals(space.id), getStages(space.id), getSpaceTasks(space.id)])
    // The root Space's deals open on the Console Pipeline's deal page (lib/crm/deal-href.ts).
    const rootId = space.type === 'root' ? space.id : null
    if (stages.length > 0) {
      const list = projectDeals(crmDeals, tasks, (id) => dealHref(id, space, rootId))
      deals = {
        columns: buildDealColumns(stages, list, now),
        stages: stages.map((s) => ({ id: s.id, name: s.name })),
        readOnly: !caps.canEditProfile,
      }
    }
  }

  return (
    <ConsoleFocusTemplate
      back={consoleBack(slug, 'programs')}
      eyebrow={brandName}
      title="Projects"
      description="Everything your team has on the way, from a first Pencil to opening night."
      width={featureLocked ? undefined : 'wide'}
      consoleMeasure={featureLocked ? 'focus' : 'full'}
      actions={loaded ? <StartPlanButton slug={space.slug}>Start a project</StartPlanButton> : undefined}
    >
      {featureLocked ? (
        <FeatureLockedNotice
          brandName={brandName}
          slug={space.slug}
          type={space.type}
          label="Projects"
          reason={spaceFunctionAccess(space, 'events', 'admin') ? 'role' : 'disabled'}
          canManageMembers={caps.canManageMembers}
        />
      ) : !loaded ? (
        <EmptyState
          variant="permission"
          title="Projects are for this Space's team"
          description="You can look at the calendar and its events. The Projects, their to-dos and the Templates stay with the people who run this Space."
        />
      ) : (
        <>
        {/* Team this week (Phase 5): who carries what, loaded on its own so the board never waits. */}
        <div className="mb-6 empty:hidden">
          <Suspense fallback={null}>
            <WorkloadStrip space={space} />
          </Suspense>
        </div>
        <PlansPlace
          slug={space.slug}
          columns={columns}
          clientColumns={clientColumns}
          kindById={kindById}
          plans={ownPlans}
          pencilByPlan={loaded.pencilByPlan}
          playbooks={loaded.playbooks}
          team={loaded.suite.team}
          heldByPlan={heldByPlan}
          deals={deals}
        />
        </>
      )}
    </ConsoleFocusTemplate>
  )
}
