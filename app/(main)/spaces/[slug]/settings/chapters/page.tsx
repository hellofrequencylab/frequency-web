import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { buttonClasses } from '@/components/ui/button'
import { isCollectivePlan, isNetworkPlan } from '@/lib/collective/member-spaces'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getCallerProfile } from '@/lib/auth'
import { EmptyState } from '@/components/ui/empty-state'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { getSpaceBySlug, getSpaceVisibility } from '@/lib/spaces/store'
import { formatEventWhen } from '@/lib/time/zone'
import { NETWORK_PLAN, SPACE_PLAN_LABEL, asSpacePlan } from '@/lib/pricing/plans'
import { collectiveNetworkOpen } from '@/lib/collective/network'
import { loadChaptersArea, networkToolsAccess } from '@/lib/collective/network-tools-store'
import { chapterSiteRecords, localChapterSiteRecord } from '@/lib/collective/chapter-settings'
import { ChaptersEditor } from './editor'

export const metadata = { title: 'Locations' }

// SCAN-983: the Network parent's Locations area (called Chapters until ADR-2041; the route keeps /chapters). The owner and the central admins run it; a chapter leader
// is an admin of their own chapter only and gets a 404 here, the same as any visitor.
export default async function ChaptersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const [caller, space] = await Promise.all([getCallerProfile(), getSpaceBySlug(slug)])
  const callerId = caller?.id ?? null
  if (!space) notFound()
  const access = await networkToolsAccess(space.id, callerId)
  const localSite = !access && space.parentId ? await localChapterSiteRecord(space, callerId) : null
  if (localSite) {
    return (
      <ConsoleFocusTemplate title="Location settings" description="Local choices stay in place when your Network updates its site."
        back={{ href: `/spaces/${slug}/manage?section=settings`, label: 'Settings' }}>
        <p className="text-body-sm text-text">{localSite}</p>
      </ConsoleFocusTemplate>
    )
  }
  // The menu row (LIVE-939) opens this page on every plan, so an owner below Network reads what the plan
  // adds, and a Collective owner is sent to its member Spaces. Anyone else still finds nothing here.
  const ownerBelowNetwork = !access && !!callerId && callerId === space.ownerProfileId && !isNetworkPlan(space.plan)
  if (ownerBelowNetwork && isCollectivePlan(space.plan)) redirect(`/spaces/${slug}/settings/billing`)
  if (ownerBelowNetwork) {
    return (
      <ConsoleFocusTemplate title="Locations" description="Locations come with the Network plan: three member Spaces to start, up to 25 under one home, location leaders, central admins, one membership that works everywhere, and an approval queue before a location's event goes network-wide."
        back={{ href: `/spaces/${slug}/manage?section=settings`, label: 'Settings' }}>
        <p className="text-body-sm text-muted">Your Space is on the {SPACE_PLAN_LABEL[asSpacePlan(space.plan)]} plan. Pick Network under Plan and billing and your locations appear here.</p>
        <Link href={`/spaces/${slug}/settings/billing`} className={buttonClasses('primary', 'sm')}>See plans</Link>
      </ConsoleFocusTemplate>
    )
  }
  // LIVE-2609: the console shows the Chapters row to the whole team, so a teammate or a staff previewer of a
  // Space they cannot run chapters for is told who does, not handed a not-found. Anyone else still gets the 404.
  const teammate = !access && !!caller && (await resolveSpaceManageAccess(space, caller.id, caller.webRole).then((a) => a.canManage || a.staffViewing))
  if (teammate) {
    return (
      <ConsoleFocusTemplate title="Locations" back={{ href: `/spaces/${slug}/manage?section=settings`, label: 'Settings' }}>
        <EmptyState variant="permission" title="Locations are run by the owner" description={isNetworkPlan(space.plan) ? 'The owner of this Network and the central admins they name run its locations. Ask the owner if you need to help.' : 'Locations come with the Network plan, and the owner of this Space decides on the plan. Ask them if you want locations.'} />
      </ConsoleFocusTemplate>
    )
  }
  if (!access) notFound()
  const area = await loadChaptersArea(access.parent)
  const siteRecords = await chapterSiteRecords(access.parent, area.chapters)
  // The public Network page 404s when the Network is off-network, and visitors cannot open a private Space.
  const homeOpen = collectiveNetworkOpen(space)
  const publicPage = homeOpen && await getSpaceVisibility(slug) === 'network'
  return (
    <ConsoleFocusTemplate title="Locations" description="Your locations and their leaders, the central admins who help run every location, and the location events waiting for a yes before they go network-wide."
      back={homeOpen ? { href: `/spaces/${slug}/network`, label: 'Network home' } : { href: `/spaces/${slug}/manage?section=settings`, label: 'Settings' }}
      // LIVE-2607: Client websites (ADR-1816) had no door inside the console, only a button on the public
      // Network home. The owner runs them from here too; the page itself still refuses anyone else.
      actions={publicPage || access.isOwner ? <>
        {publicPage && <Link href={`/spaces/${slug}/network`} className={buttonClasses('secondary', 'sm')}>Public Network page</Link>}
        {access.isOwner && <Link href={`/spaces/${slug}/settings/websites`} className={buttonClasses('secondary', 'sm')}>Client websites</Link>}
      </> : undefined}>
      <ChaptersEditor siteRecords={siteRecords} parentId={space.id} isOwner={access.isOwner} centralAdminLimit={NETWORK_PLAN.centralAdmins}
        area={{ ...area, pending: area.pending.map(row => ({ ...row, when: formatEventWhen(row.starts_at, row.time_zone) })), decided: area.decided.map(row => ({ ...row, when: formatEventWhen(row.starts_at, row.time_zone) })) }} />
    </ConsoleFocusTemplate>
  )
}
