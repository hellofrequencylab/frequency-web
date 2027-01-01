import { GatheringProgressCard } from '@/components/launch/gathering-progress'
import { Suspense } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { SegmentedLinks } from '@/components/ui/segmented-control'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { AddTodoButton, TodayBoard } from '@/components/work/today-board'
import { WorkloadStrip } from '@/components/work/workload-strip'
import { getCachedViewerProfile, getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { consoleBack } from '@/lib/spaces/console-back'
import { loadNeedsYou, type NeedsYouWho } from '@/lib/work/needs-you'
import { buttonClasses } from '@/components/ui/button'
import { getFoundingStatus } from '@/lib/founding/status'
import { bocYearNudge } from '@/lib/courses/boc-year-nudge'

// TODAY IN THE SPACE CONSOLE (SCAN-1399, the "four places" plan, ADR-1994). One to-do list for a Space's
// team: the decisions waiting on you (co-host offers, Pencils ending, Productions not public yet), then the
// to-dos by when they are due, then the ones nobody has. It reads the one needs-you model
// (lib/work/needs-you.ts), the same one the Console's Today reads, and writes through the calendar's own
// to-do actions. Rows open the Plan drawer or the deal, where the rest of the work lives.
//
// Gated exactly like its sibling, the Calendar console: a manager, or staff previewing (read only), and
// the `events` function, because every to-do action here is gated on it too. The console's whole width,
// because on a wide screen the coming week sits beside the list (components/work/today-week.tsx).

export const metadata = { title: 'Today' }

const firstOf = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)

export default async function SpaceTodayPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ who?: string | string[] }>
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  const who: NeedsYouWho = firstOf(query.who) === 'everyone' ? 'everyone' : 'mine'
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  if ((!canManage && !staffViewing) || !viewerProfileId) notFound()
  setActiveSpace(space)

  const brandName = space.brandName ?? space.name
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  const featureLocked = !staffViewing && !spaceFunctionAccess(space, 'events', caps.role)
  const back = consoleBack(slug, 'dashboard')

  if (featureLocked) {
    return (
      <ConsoleFocusTemplate back={back} eyebrow={brandName} title="Today">
        <FeatureLockedNotice
          brandName={brandName}
          slug={space.slug}
          type={space.type}
          label="Today"
          reason={spaceFunctionAccess(space, 'events', 'admin') ? 'role' : 'disabled'}
          canManageMembers={caps.canManageMembers}
        />
      </ConsoleFocusTemplate>
    )
  }

  const me = await getCachedViewerProfile()
  const viewer = { id: viewerProfileId, name: me?.display_name ?? 'You', avatarUrl: me?.avatar_url ?? null }
  const model = await loadNeedsYou({
    viewerId: viewerProfileId,
    scope: { space: { id: space.id, slug: space.slug, name: brandName, timeZone: space.timeZone } },
    who,
    viewer,
  })
  const canEdit = canManage && caps.canEditProfile
  // The course push (LIVE-4150): an owner without a Founding Year sees one card until January 31. Never in a staff
  // preview, and the founding read only runs while the offer does.
  const nudge =
    canManage && !staffViewing && bocYearNudge(space, false)
      ? bocYearNudge(space, Boolean((await getFoundingStatus({ spaceId: space.id }))?.foundingYear))
      : null
  const base = `/spaces/${space.slug}/settings/today`

  return (
    <ConsoleFocusTemplate
      back={back}
      eyebrow={brandName}
      title="Today"
      description={model.summary || "You're clear for today."}
      consoleMeasure="full"
      actions={canEdit ? <AddTodoButton spaces={model.spaces} /> : undefined}
    >
      <div className="flex flex-col gap-6">
        {canManage && !staffViewing && viewerProfileId === space.ownerProfileId && (
          <Suspense fallback={null}><GatheringProgressCard spaceId={space.id} ownerId={viewerProfileId} /></Suspense>
        )}
        {nudge ? (
          <section data-boc-year-nudge className="rounded-card border border-border bg-surface-elevated/50 px-4 py-3">
            <p className="text-body-sm font-semibold text-text">{nudge.title}</p>
            <p className="mt-1 text-body-sm text-muted">{nudge.body}</p>
            <Link href={nudge.href} className={buttonClasses('primary', 'sm', 'mt-2.5')}>
              {nudge.cta}
            </Link>
          </section>
        ) : null}
        <SegmentedLinks
          label="Whose to-dos"
          activeHref={who === 'everyone' ? `${base}?who=everyone` : base}
          links={[
            { href: base, label: 'Mine' },
            { href: `${base}?who=everyone`, label: 'Everyone' },
          ]}
        />
        {/* Team this week (Phase 5): on Everyone, who carries what before the list itself. */}
        {who === 'everyone' ? (
          <Suspense fallback={null}>
            <WorkloadStrip space={space} />
          </Suspense>
        ) : null}
        <TodayBoard
          model={model}
          viewerId={viewerProfileId}
          viewer={viewer}
          unclaimedHref={who === 'mine' ? `${base}?who=everyone` : undefined}
          canEdit={canEdit}
          emptyAction={{ href: `/spaces/${space.slug}/settings/calendar`, label: 'Open the calendar' }}
        />
      </div>
    </ConsoleFocusTemplate>
  )
}
