import { notFound } from 'next/navigation'
import Link from 'next/link'
import { Gauge, Lock } from 'lucide-react'
import { ConsoleDashboardTemplate } from '@/components/templates/console-templates'
import { EmptyState } from '@/components/ui/empty-state'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities, resolveSpaceManageAccess, spaceHasEntitlement } from '@/lib/spaces/entitlements'
import { spaceFunctionAccessLive } from '@/lib/spaces/function-access'
import { conversationPath, dealFollowUpThreads } from '@/lib/crm/space-conversation-follow-up'
import { personThreads } from '@/lib/crm/relay-history'
import { isConsoleSpaceType, spaceManageHref } from '@/lib/spaces/types'
import { listSpaceTeam } from '@/lib/spaces/membership'
import { getDeal, getStages, getActivities } from '@/lib/crm/pipeline'
import { listInteractionsForPerson } from '@/lib/crm/interactions'
import { buildTimeline } from '@/lib/crm/timeline'
import { DealDetail } from '@/app/(main)/admin/crm/pipeline/[id]/deal-detail'
import { moveSpaceDeal } from '../../stage-actions'
import {
  updateSpaceDeal,
  deleteSpaceDeal,
  addSpaceDealActivity,
  toggleSpaceDealTask,
  deleteSpaceDealActivity,
  loadSpaceClientPlan,
  openSpaceClientPlan,
  saveSpaceClientPlanRoles,
} from '../../deal-actions'

// ONE SPACE DEAL (SCAN-1407): /spaces/<slug>/crm/deals/<id>. The same deal page the Console Pipeline
// opens (DealDetail), for a deal on this Space's own board: its fields, its to-dos and logged touches,
// the person's timeline with this Space, and the client Plan card (Start a Client Plan).
//
// GATE: exactly the Space CRM page's (app/(main)/spaces/[slug]/crm/page.tsx). A missing or hidden Space
// 404s; a viewer or plan that cannot use CRM (spaceFunctionAccessLive 'crm') gets the calm locked note.
// The deal is then read WITH this Space's id, so a deal id from another Space is a 404, never a leak.
// Writes show only for someone who can edit the Space (caps.canEditProfile, what the board uses), and
// each write re-checks the manage gate and the deal's Space on the server (lib/crm/space-deal-writes.ts).
// Everyone else on the CRM sees the deal read-only, without the client Plan card (its doors need edit).

export const metadata = { title: 'Deal' }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function SpaceDealPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  const brandName = space.brandName ?? space.name
  const caps = await getSpaceCapabilities(space, viewerProfileId, { freshMembership: true })
  const canUseCrm = await spaceFunctionAccessLive(space, 'crm', caps.role, space.plan)
  if (!canUseCrm) {
    const hasCrm = spaceHasEntitlement(space, 'crm')
    return (
      <ConsoleDashboardTemplate eyebrow={brandName} title="Deal" description="One deal on this space's pipeline." width="default">
        <EmptyState
          icon={hasCrm ? Lock : Gauge}
          variant="permission"
          title={hasCrm ? 'This is a team tool' : 'Do more with your Space CRM'}
          description={
            hasCrm
              ? 'Deals are for the people who run this space. Ask an admin to bring you onto the team, or open the space.'
              : 'Deals come with your Space CRM: a pipeline of the people you are working with, each with its own to-dos.'
          }
          action={
            <Link
              href={hasCrm ? `/spaces/${space.slug}` : spaceManageHref(space.type, space.slug)}
              className="inline-flex items-center gap-1.5 rounded-control bg-primary px-4 py-2 text-body-sm font-semibold text-on-primary hover:bg-primary-hover"
            >
              {hasCrm ? `Open ${brandName}` : `Manage ${brandName}`}
            </Link>
          }
        />
      </ConsoleDashboardTemplate>
    )
  }

  if (!UUID_RE.test(id)) notFound()
  const [deal, stages, activities, team] = await Promise.all([
    getDeal(id, space.id),
    getStages(space.id),
    getActivities(id, space.id),
    listSpaceTeam(space.id),
  ])
  if (!deal) notFound()

  // The person's timeline with THIS Space only: another Space's, or the platform's own, history with
  // them never shows here.
  const interactions = (await listInteractionsForPerson([deal.contact_id, deal.profile_id], 200)).filter(
    (i) => i.spaceId === space.id,
  )
  const timeline = buildTimeline({ interactions }, 40)

  const editable = caps.canEditProfile
  const s = space.slug
  const canReadInbox = editable && deal.contact_id && isConsoleSpaceType(space.type)
    && (await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)).canManage
    && await spaceFunctionAccessLive(space, 'inbox', caps.role, space.plan)
  // Threads this deal's own follow-ups name come first, then the person's other threads with this Space,
  // so a deal that began as a question always leads back to it.
  const [named, recent] = canReadInbox && deal.contact_id
    ? await Promise.all([
        dealFollowUpThreads({ spaceId: space.id, slug: s, dealId: id, contactId: deal.contact_id }),
        personThreads(space.id, deal.contact_id),
      ])
    : [[], []]
  const followUpThreads = [
    ...named,
    ...recent.map(({ id: threadId, ref }) => ({ href: conversationPath(s, threadId), ref }))
      .filter(row => !named.some(known => known.href === row.href)),
  ]

  return (
    <DealDetail
      deal={deal}
      stages={stages}
      activities={activities}
      team={team}
      timeline={timeline}
      followUpThreads={followUpThreads}
      board={{ href: `/spaces/${s}/crm?view=pipeline`, label: 'Pipeline' }}
      lanes={false}
      readOnly={!editable}
      actions={{
        updateDeal: updateSpaceDeal.bind(null, s),
        moveDeal: moveSpaceDeal.bind(null, s),
        deleteDeal: deleteSpaceDeal.bind(null, s),
        addActivity: addSpaceDealActivity.bind(null, s),
        toggleTask: toggleSpaceDealTask.bind(null, s),
        deleteActivity: deleteSpaceDealActivity.bind(null, s),
      }}
      clientPlanActions={{
        load: loadSpaceClientPlan.bind(null, s),
        open: openSpaceClientPlan.bind(null, s),
        saveRoles: saveSpaceClientPlanRoles.bind(null, s),
      }}
    />
  )
}
