import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { getDeal, getStages, getActivities, getVeraHolder } from '@/lib/crm/pipeline'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { listSpaceTeam } from '@/lib/spaces/membership'
import { listInteractionsForPerson } from '@/lib/crm/interactions'
import { buildTimeline } from '@/lib/crm/timeline'
import { DealDetail } from './deal-detail'
import { resolveDetailHero } from '@/lib/layout/detail-hero'

export const metadata = { title: 'Deal · Admin' }

export const dynamic = 'force-dynamic'

export default async function PipelineCardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // Staff axis (web_role admin or janitor, ADR-208; Site Admins since SCAN-1381), matching the board. The
  // platform Pipeline reads scope to the root Space so a card, its stages, and its activity all resolve
  // from the same tenant the board shows.
  await requireAdmin('admin')

  const rootId = (await loadRootSpaceId()) ?? undefined
  // The standard entity cover (PROG-P5, ADR-1136), resolved here because DealDetail is a client
  // island. /admin/crm is deliberately UNMAPPED (an operator work surface), so this is a no-op
  // until a section row exists.
  const [deal, stages, activities, hero, team, vera] = await Promise.all([
    getDeal(id, rootId),
    getStages(rootId),
    getActivities(id, rootId),
    resolveDetailHero(`/admin/crm/pipeline/${id}`),
    // Who a follow-up can be handed to (SCAN-1379): the Frequency Space team.
    rootId ? listSpaceTeam(rootId) : Promise.resolve([]),
    // Vera can hold a lead and draft its next touch (SCAN-1391).
    getVeraHolder(),
  ])
  if (!deal) notFound()

  // The person's conversation timeline (SCAN-1386): every email, campaign, call and event touch
  // logged for the deal's contact and member profile, newest first. Kept to Frequency's own touches
  // and platform-level ones (no Space); another Space's history with this person never shows here.
  const interactions = (await listInteractionsForPerson([deal.contact_id, deal.profile_id], 200)).filter(
    (i) => !i.spaceId || i.spaceId === rootId,
  )
  const timeline = buildTimeline({ interactions }, 40)

  return (
    <DealDetail deal={deal} stages={stages} activities={activities} hero={hero} team={team} timeline={timeline} vera={vera} />
  )
}
