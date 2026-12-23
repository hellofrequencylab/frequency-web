import Link from 'next/link'
import { Flag } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'
import { Banner } from '@/components/admin/status'
import { listMarketplaceReports, reportedListings, reportStatusCounts, takenDownListings, type MarketplaceReport, type PutBackOutcome, type ReportedListing, type TakenDownListing } from '@/lib/commerce/reports'
import { moderateReportAction, putBackListingAction, takeDownListingAction } from '../actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Reports · Admin' }

const KIND_LABEL: Record<string, string> = { listing: 'Listing', product: 'Product', order: 'Order', profile: 'Profile' }

// What the staff member reads after pressing Put back.
const UNDO: Record<PutBackOutcome, { title: string; body: string }> = {
  active: { title: 'The listing is live again.', body: 'Its lister sees it as live in their own listings.' },
  claimed: { title: 'The listing is back, marked taken.', body: 'Its lister had marked it taken, so it was not reopened.' },
  closed: { title: 'The takedown is undone. The listing stays closed.', body: 'It was not live when it came down, or its lister has closed it since. They can reopen it now.' },
  changed: { title: 'Nothing changed.', body: 'Someone else on the team updated this listing first. The list below is current.' },
  gone: { title: 'Nothing to put back.', body: 'The lister has deleted this listing.' },
}

const RETURNS: Record<string, string> = { active: 'Goes back live', claimed: 'Goes back marked taken' }

function TakenDownRow({ l }: { l: TakenDownListing }) {
  const when = new Date(l.takenDownAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4">
      <div className="min-w-0">
        <p className="text-body-sm font-medium text-text">{l.title}</p>
        <p className="text-meta text-muted">{l.board} · Taken down {when} · {RETURNS[l.returnsTo] ?? 'Stays closed until its lister reopens it'}</p>
      </div>
      <form action={putBackListingAction.bind(null, l.id, l.takenDownAt)}>
        <button type="submit" aria-label={`Put back ${l.title}`} className={buttonClasses('ghost', 'sm')}>Put back</button>
      </form>
    </li>
  )
}

function ReportRow({ r, listing }: { r: MarketplaceReport; listing: ReportedListing | null }) {
  const when = new Date(r.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-pill bg-primary-bg px-2 py-0.5 text-2xs font-semibold uppercase tracking-wide text-primary-strong">
          {KIND_LABEL[r.targetKind] ?? r.targetKind}
        </span>
        <span className="text-meta text-subtle">{when} · {r.status}</span>
      </div>
      <p className="mt-2 text-body-sm font-medium text-text">{r.reason}</p>
      {r.detail && <p className="mt-1 text-body-sm text-muted">{r.detail}</p>}
      {listing ? (
        <p className="mt-1 text-body-sm text-muted">
          {listing.status === 'active' ? (
            <Link href={listing.path} className="font-medium text-text underline">{listing.title}</Link>
          ) : (
            <span className="font-medium text-text">{listing.title}</span>
          )}
          {' '}({listing.takenDown ? 'taken down' : listing.status})
        </p>
      ) : r.targetKind === 'listing' ? (
        <p className="mt-1 text-body-sm text-muted">The lister has deleted this listing. Dismiss the report to clear it.</p>
      ) : (
        <p className="mt-1 text-2xs text-muted">target {r.targetKind}:{r.targetId.slice(0, 8)}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {r.status !== 'reviewing' && (
          <form action={moderateReportAction.bind(null, r.id, 'reviewing')}>
            <button type="submit" className={buttonClasses('ghost', 'sm')}>Mark reviewing</button>
          </form>
        )}
        {listing && !listing.takenDown && (
          <form action={takeDownListingAction.bind(null, r.targetId)}>
            <button type="submit" className={buttonClasses('ghost', 'sm')}>Take listing down</button>
          </form>
        )}
        <form action={moderateReportAction.bind(null, r.id, 'actioned')}>
          <button type="submit" className={buttonClasses('ghost', 'sm')}>{listing ? 'Handled another way' : 'Actioned'}</button>
        </form>
        <form action={moderateReportAction.bind(null, r.id, 'dismissed')}>
          <button type="submit" className={buttonClasses('ghost', 'sm')}>Dismiss</button>
        </form>
      </div>
    </div>
  )
}

export default async function MarketplaceReportsPage({ searchParams }: { searchParams: Promise<{ undo?: string }> }) {
  await requireAdmin('admin', { staff: 'platform' })
  const [{ undo }, reports, counts, down] = await Promise.all([
    searchParams,
    listMarketplaceReports({ status: 'queue' }),
    reportStatusCounts(),
    takenDownListings(),
  ])
  const listings = await reportedListings(reports.filter((r) => r.targetKind === 'listing').map((r) => r.targetId))
  const notice = undo && Object.hasOwn(UNDO, undo) ? UNDO[undo as PutBackOutcome] : null
  const resolved = (counts.actioned ?? 0) + (counts.dismissed ?? 0)

  return (
    <AdminTemplate
      title="Market"
      eyebrow="Platform"
      description="Member-filed reports across listings, products, and profiles. Taking a listing down closes it and settles its reports. Its lister cannot reopen it, but you can put it back. Nothing is deleted."
      width="wide"
    >
      <AdminFamilyTabs page="/admin/marketplace/reports" />
      {notice && <Banner title={notice.title}>{notice.body}</Banner>}
      <AdminSection
        title="Open queue"
        description={resolved > 0 ? `${resolved} already resolved.` : undefined}
      >
        {reports.length === 0 ? (
          <EmptyState
            variant="cleared"
            icon={Flag}
            title="Nothing waiting here."
            description="No open marketplace reports. New ones show up here for review."
          />
        ) : (
          <div className="space-y-3">
            {reports.map((r) => (
              <ReportRow key={r.id} r={r} listing={listings.get(r.targetId) ?? null} />
            ))}
          </div>
        )}
      </AdminSection>
      <AdminSection title="Taken down" description="Listings the team has closed, latest first. Put one back if it came down by mistake.">
        {down.length === 0 ? (
          <p className="text-body-sm text-muted">No listings are taken down.</p>
        ) : (
          <ul className="space-y-3">
            {down.map((l) => (
              <TakenDownRow key={l.id} l={l} />
            ))}
          </ul>
        )}
      </AdminSection>
    </AdminTemplate>
  )
}
