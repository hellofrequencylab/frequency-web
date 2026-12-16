import Link from 'next/link'
import { notFound } from 'next/navigation'
import { buttonClasses } from '@/components/ui/button'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { EmptyState } from '@/components/ui/empty-state'
import { getCallerProfile } from '@/lib/auth'
import { buildBoard } from '@/lib/calendar/planner/board'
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
import { dealIsCurrent, projectDeals } from '@/lib/crm/project-deals'
import { dealIdsByPlan } from '@/lib/crm/client-plan'
import { statusBoard } from '@/lib/calendar/project-status-board'
import { projectRuns } from '@/lib/calendar/project-bars'
import { loadDealsPace } from '@/lib/crm/deals-pace'
import { loadDealFacts } from '@/lib/crm/pipeline'
import { HOME_TZ } from '@/lib/time/home-zone'
import { dealsPaceLine } from '@/lib/crm/deals-pace-core'
import { PlansPlace, StartPlanButton } from './plans-place'
import { TriageDesk } from './triage-desk'
import { listTriagePlans } from '@/lib/calendar/plans-store'
import { mayTriage, triageTabLabel } from '@/lib/calendar/triage'
import { needsDeals } from '@/lib/calendar/plans-place'
import { slowReadWatch } from '@/lib/perf/slow-read'
import type { PlanHeldDate } from '../calendar/plan-drawer'

// PROJECTS, ITS OWN PLACE (SCAN-1403, ADR-1994, ADR-2001). One of the places a Space team works in (Today,
// Calendar, Projects). Deals are a kind of project, not a place (owner 2026-12-01): every Plan the Space is working, on a Board by stage or a compact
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
  // WHICH READ WAS SLOW (LIVE-4064): a slow load writes one line naming each read's time.
  const watch = slowReadWatch(`projects-page ${slug}`)
  const caller = await watch.time('caller', getCallerProfile())
  const viewerProfileId = caller?.id ?? null

  const space = await watch.time('space', getVisibleSpaceBySlug(slug, viewerProfileId))
  if (!space) notFound()

  const [{ canManage, staffViewing }, caps] = await Promise.all([
    watch.time('access', resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)),
    watch.time('caps', getSpaceCapabilities(space, viewerProfileId)),
  ])
  if (!canManage && !staffViewing) notFound()
  setActiveSpace(space)

  const brandName = space.brandName ?? space.name
  const featureLocked = !staffViewing && !spaceFunctionAccess(space, 'events', caps.role)

  const now = new Date()
  const { year: initialYear, month1: initialMonth1 } = openingMonth(now, space.timeZone, query)
  const open = !featureLocked && canManage
  // DEALS LOAD WHEN ASKED FOR (LIVE-4045): the plain view hides them, so it neither reads nor sends them.
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null
  const withDeals = needsDeals({ kind: one(query.kind), view: one(query.view), plan: one(query.plan), deal: one(query.deal) })
  // ONE ROUND OF READS (LIVE-4042): the calendar suite, the CRM's rows and the Triage desk do not wait on
  // each other, so they leave together. Read in a row they made the page take three seconds to fill.
  // TRIAGE (build brief 2026-12-15, step 5): Feature requests nobody has answered wait on their own desk,
  // out of every other view. Admins and Editors see the tab and its count; a Collaborator does not.
  const canTriage = open && caps.canEditProfile && mayTriage(caps.role, caps.isAdmin)
  const [loaded, crm, waiting, paceLine] = await Promise.all([
    watch.time('suite', open
      ? loadTeamCalendarSuite(space, {
          canManage,
          initialYear,
          initialMonth1,
          initialView: null,
          returnPath: `/spaces/${slug}/settings/plans`,
          now,
        })
      : null),
    watch.time('crm', open ? readCrm(space, caps.role, now, withDeals) : null),
    watch.time('triage', canTriage ? listTriagePlans(space.id) : []),
    // THE DEALS PACE (LIVE-2722): Frequency's own line, read beside the rest and drawn only with the deals.
    open ? (async () => (space.type === 'root' ? dealsPaceLine(await loadDealsPace(space.id, now)) : null))() : null,
  ])

  // This Space's own Plans, open and called off lately. A Plan another Space shares in is worked from the
  // calendar's Shared with you desk, where the drawer opens it read-only.
  const everyPlan = loaded ? [...loaded.plans, ...loaded.cancelledPlans] : []
  const ownPlans = withDeals ? everyPlan : everyPlan.filter((p) => p.targetKind !== 'client')
  const heldDeals = everyPlan.length - ownPlans.length
  const ownIds = new Set(ownPlans.map((p) => p.id))
  const ownData = loaded ? { ...loaded.suite.data, plans: loaded.suite.data.plans.filter((p) => ownIds.has(p.id)) } : null
  // THE BOARD BY STATUS (owner 2026-12-01 23:01Z: Active, Deferred, Done): the one board model's cards,
  // regrouped by each project's status (lib/calendar/project-status-board.ts).
  const columns = loaded && ownData ? statusBoard(buildBoard(ownData, loaded.suite.todayKey, space.id), ownPlans, loaded.suite.todayKey) : []
  const kindById = Object.fromEntries(ownPlans.map((p) => [p.id, p.targetKind]))
  // THE TIMELINE'S BARS (owner 2026-12-15): each project's own days, else the run of its dates and to-dos.
  const runs = loaded && ownData ? projectRuns(ownPlans, loaded.suite.todayKey, ownData) : {}
  // Each Pencil's candidate dates (Option A, B...), so the drawer can keep one (SCAN-1404).
  const heldByPlan: Record<string, PlanHeldDate[]> = {}
  for (const i of loaded?.suite.data.items ?? []) {
    if (!i.plan || !i.option || !i.entryId || !ownIds.has(i.plan)) continue
    ;(heldByPlan[i.plan] ??= []).push({ entryId: i.entryId, option: i.option, date: i.date })
  }
  for (const list of Object.values(heldByPlan)) list.sort((a, b) => a.option.localeCompare(b.option))

  // DEALS ARE PROJECTS (owner 2026-12-01: "roll everything into Projects. Deals are just a thing you can do
  // with Projects"; ADR-2001). Where this Space runs CRM, its current deals come in with the projects that
  // carry them (space_plans.deal_id): a deal with a project shows once, as that project; a deal without one
  // waits first on the Deals board. The rows are the CRM's own (getDeals, getStages, getSpaceTasks), read
  // with this Space's id; writes go through the Space deal actions, which re-check the gate.
  // The root Space's deals open on the Console Pipeline's deal page (lib/crm/deal-href.ts).
  const rootId = space.type === 'root' ? space.id : null
  const deals =
    loaded && crm && crm.rows
      ? {
          list: projectDeals(crm.rows.crmDeals, crm.rows.tasks, (id) => dealHref(id, space, rootId)).filter((d) => dealIsCurrent(d, now)),
          stages: [...crm.rows.stages].sort((a, b) => a.sort_order - b.sort_order).map((s) => ({ id: s.id, name: s.name })),
          readOnly: !caps.canEditProfile,
          dealByPlan: crm.rows.dealByPlan,
          facts: crm.rows.facts,
          timeZone: space.timeZone ?? HOME_TZ,
        }
      : null
  const onTriage = canTriage && query.desk === 'triage'
  watch.done()

  // THE DEALS PACE (LIVE-2722): on Frequency's own Projects, one line counts this week's creator calls
  // and the Founding Year money against the December goal. Other Spaces never see it.
  const pace = crm ? paceLine : null

  return (
    <ConsoleFocusTemplate
      back={consoleBack(slug, 'programs')}
      eyebrow={brandName}
      title="Projects"
      description="Everything your team is working on, who owns it and when it is due."
      width={featureLocked ? undefined : 'wide'}
      consoleMeasure={featureLocked ? 'focus' : 'full'}
      actions={
        loaded ? (
          <div className="flex flex-wrap items-center gap-2">
            {/* TO-DOS, the list across every project (Projects redesign build brief, step 2). */}
            <Link href={`/spaces/${space.slug}/settings/todos`} className={buttonClasses('secondary', 'md')}>
              To-dos
            </Link>
            {canTriage ? (
              <Link href={onTriage ? `/spaces/${space.slug}/settings/plans` : `/spaces/${space.slug}/settings/plans?desk=triage`} className={buttonClasses('secondary', 'md')} aria-current={onTriage ? 'page' : undefined} data-triage-tab>
                {onTriage ? 'Back to Projects' : triageTabLabel(waiting.length)}
              </Link>
            ) : null}
            <StartPlanButton slug={space.slug} playbooks={loaded.playbooks} team={loaded.suite.team} viewerId={viewerProfileId}>Start a project</StartPlanButton>
          </div>
        ) : undefined
      }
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
      ) : onTriage ? (
        <TriageDesk
          slug={space.slug}
          viewerId={viewerProfileId}
          team={loaded.suite.team.map((m) => ({ id: m.id, name: m.name }))}
          requests={waiting.map((p) => ({
            id: p.id,
            title: p.title,
            notes: p.notes,
            askedBy: loaded.suite.team.find((m) => m.id === p.createdBy)?.name ?? null,
            askedOn: p.createdAt,
          }))}
        />
      ) : (
        <>
        {pace && <p className="mb-3 text-meta text-muted">{pace}</p>}
        <PlansPlace
          slug={space.slug}
          columns={columns}
          kindById={kindById}
          plans={ownPlans}
          pencilByPlan={loaded.pencilByPlan}
          team={loaded.suite.team}
          heldByPlan={heldByPlan}
          deals={deals}
          heldDeals={crm && !crm.rows ? heldDeals : 0}
          dealsHeld={Boolean(crm && !crm.rows)}
          runs={runs}
          today={loaded.suite.todayKey}
          viewerId={viewerProfileId}
        />
        </>
      )}
    </ConsoleFocusTemplate>
  )
}

type Space = NonNullable<Awaited<ReturnType<typeof getVisibleSpaceBySlug>>>

/** The CRM's rows for a Space that runs CRM, read together; null when it does not (or has no stages yet).
 *  `rows` is null while the address has not asked for the deals (LIVE-4045): the Space runs CRM, and its
 *  deals wait for the Deals chip. Each deal's source, email, what they do and its dates come sorted by stage
 *  then next date (LIVE-3195). */
async function readCrm(space: Space, role: Parameters<typeof spaceFunctionAccessLive>[2], now: Date, withDeals: boolean) {
  if (!(await spaceFunctionAccessLive(space, 'crm', role, space.plan))) return null
  if (!withDeals) return (await getStages(space.id)).length === 0 ? null : { rows: null }
  const [crmDeals, stages, tasks, dealByPlan] = await Promise.all([
    getDeals(space.id),
    getStages(space.id),
    getSpaceTasks(space.id),
    dealIdsByPlan(space.id, { includeArchived: true }),
  ])
  if (stages.length === 0) return null
  const facts = await loadDealFacts(space.id, crmDeals, stages, now)
  return { rows: { crmDeals, stages, tasks, dealByPlan, facts } }
}
