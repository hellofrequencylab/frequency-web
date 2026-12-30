import Link from 'next/link'
import { dealsForReview } from '@/lib/crm/deal-review'
import { Briefcase } from 'lucide-react'
import { guestInquiries } from '@/lib/crm/relay-sales'
import { readPipelineDeals, getStages } from '@/lib/crm/pipeline'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { StageEditor } from './stage-editor'
import { DealsBoard } from '@/app/(main)/admin/crm/pipeline-board'
import { moveSpaceDeal, createSpaceDeal } from '@/app/(main)/spaces/[slug]/crm/stage-actions'

// PER-SPACE PIPELINE (ENTITY-SPACES-BUILD Phase 2; stages made EDITABLE by ADR-517 Phase F2). A self-
// fetching server component that renders THIS Space's deals grouped by stage, scoped by space_id.
//
// ONE DEALS BOARD (SCAN-1406): the columns are the same DealsBoard the Console Pipeline draws
// (app/(main)/admin/crm/pipeline-board.tsx). For a manager (`editable` + `slug`, SCAN-1390) it is a
// working board: add a deal, drag it between stages or tap the arrows. Each change is a manage-gated,
// space-scoped server action (moveSpaceDeal / createSpaceDeal in lib/crm/stages.ts), bound to the slug
// here. Everyone else gets the same board with no actions, so it is read-only.
//
// EDITABLE STAGES (F2): when `editable` + `slug` are passed (the board's Pipeline view, for a manager),
// an owner-only "Edit stages" control mounts above the columns — add / rename / set kind / reorder /
// delete, each persisted through the owner-gated, space-scoped server actions (lib/crm/stages.ts). The
// read-only column render stays for a non-manager and for the lighter Focus CRM surface (no `editable`).
// Composes kit primitives only (SectionHeader, EmptyState). No em/en dashes (CONTENT-VOICE §10).

export async function SpacePipeline({
  spaceId,
  slug,
  editable = false,
}: {
  spaceId: string
  /** The Space slug — required to mount the editor (the stage actions re-resolve + re-gate by slug). */
  slug?: string
  /** Mount the owner-only "Edit stages" control (a manager on the board's Pipeline view). */
  editable?: boolean
}) {
  const [stages, deals, inquiries] = await Promise.all([
    getStages(spaceId), readPipelineDeals(spaceId), slug && editable ? guestInquiries(spaceId, slug) : [],
  ])
  if (!deals) return <EmptyState icon={Briefcase} title="Sales Flow couldn’t load." description="Refresh to see the full pipeline and its values." />

  const review = slug && editable ? dealsForReview(deals) : []
  const showEditor = editable && !!slug
  const dealCounts: Record<string, number> = {}
  for (const d of deals) if (d.stage_id) dealCounts[d.stage_id] = (dealCounts[d.stage_id] ?? 0) + 1

  // Nothing to show and nothing to edit: the calm empty state (a manager with stages still gets the
  // editor below, so this only fires for an un-seeded / read-only surface with no deals).
  if (deals.length === 0 && !showEditor) {
    return (
      <section>
        <SectionHeader title="Pipeline" />
        <EmptyState
          icon={Briefcase}
          title="No deals yet."
          description="Deals you track for this space show here, grouped by stage."
        />
      </section>
    )
  }

  return (
    <section>
      <SectionHeader title="Pipeline" count={deals.length} />

      {slug && review.length > 0 && (
        <details className="mb-3 rounded-control border border-border bg-surface p-3">
          <summary className="cursor-pointer text-body-sm font-semibold">Deals to review ({review.length})</summary>
          <p className="mt-1 text-meta text-muted">Open deals past their expected close or unchanged for two weeks. Check recent messages before following up.</p>
          <ul className="mt-2 max-h-64 divide-y divide-border overflow-y-auto">
            {review.map(({ deal, reason }) => (
              <li key={deal.id}>
                <Link href={`/spaces/${slug}/crm/deals/${deal.id}`} prefetch={false} className="flex flex-wrap items-center justify-between gap-1 py-3 text-body-sm hover:underline">
                  <span className="font-medium">{deal.title}</span>
                  <span className="text-meta text-muted">{reason} · {deal.owner?.display_name || 'Unassigned'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      {showEditor && (
        <div className="mb-3">
          <StageEditor
            slug={slug!}
            stages={stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind, sort_order: s.sort_order }))}
            dealCounts={dealCounts}
          />
        </div>
      )}

      {/* The early return above already caught a read-only board with no deals, so here there is
          either a deal to show or a manager who can add the first one. */}
      {inquiries === null && <p role="alert" className="mb-3 text-body-sm text-danger">We couldn’t load guest inquiries. Refresh to try again.</p>}
      <DealsBoard
        inquiries={inquiries ?? []}
        stages={stages}
        deals={deals}
        // Each deal opens its own page (SCAN-1407), which runs the same CRM gate as this board.
        dealHrefBase={slug ? `/spaces/${slug}/crm/deals` : null}
        {...(showEditor
          ? { moveDeal: moveSpaceDeal.bind(null, slug!), addDeal: createSpaceDeal.bind(null, slug!) }
          : {})}
      />
    </section>
  )
}
