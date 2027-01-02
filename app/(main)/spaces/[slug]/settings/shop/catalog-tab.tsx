import Link from 'next/link'
import { CalendarClock, Package, SearchX } from 'lucide-react'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { lowStockWarnings } from '@/lib/commerce/variants'
import { listSpaceCatalog } from '@/lib/commerce/products'
import { marketGroupForKind, type CommerceProduct, type ServiceConfig } from '@/lib/commerce/types'
import { cartEnabled } from '@/lib/commerce/cart-flag'
import { DELIVERY_LABEL, deliveryGap, readDelivery } from '@/lib/commerce/delivery'
import {
  CATALOG_VIEW_LABEL,
  applyCatalogQuery,
  catalogCounts,
  catalogHref,
  readCatalogQuery,
  type CatalogQuery,
  type CatalogStatusView,
} from '@/lib/commerce/catalog-view'
import { CatalogList, CatalogToolbar, type CatalogRow } from './catalog-list'
import { ShippingProfilesSection } from './shipping-profiles-section'

// The Catalog tab of the Shop console (ADR-596). Lists THIS space's commerce_products (owner_space_id
// scoped, never the operator-wide list). LIVE-3293 made it a product list in the Shop Console design's
// row style: view tabs by status with counts, search, a type filter and a sort (all URL-driven, narrowed
// in lib/commerce/catalog-view.ts), each row's own Status select and In the Market switch, and a bulk
// bar. One item is edited on its own page (items/[id]); the form no longer folds inside each card.
// No em or en dashes.

function usd(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

/** Read the authored service quote + policy off the item (metadata.service), or null. */
function serviceOf(p: CommerceProduct): ServiceConfig | null {
  const s = (p.metadata as { service?: ServiceConfig } | null)?.service
  return s && typeof s === 'object' ? s : null
}

/** The price label, reflecting the authored price model (From / Free / Contact) so the operator sees
 *  exactly what a buyer will read. */
function priceLabel(p: CommerceProduct): string {
  switch (serviceOf(p)?.priceModel) {
    case 'free':
      return 'Free'
    case 'contact':
      return 'Contact for pricing'
    case 'from':
      return `From ${usd(p.priceCents)}`
    default:
      return usd(p.priceCents)
  }
}

/** The service policy line: duration, deposit, cancellation window, no-show fee — whatever is set. */
function servicePolicyLine(svc: ServiceConfig): string {
  const parts: string[] = []
  if (svc.durationMin) parts.push(`${svc.durationMin} min`)
  if (svc.depositCents) parts.push(`${usd(svc.depositCents)} deposit`)
  if (svc.cancellationWindowHours) parts.push(`Free cancellation up to ${svc.cancellationWindowHours}h before`)
  if (svc.noShowFeePct) parts.push(`No-show fee ${svc.noShowFeePct}%`)
  return parts.join(' · ')
}

const GROUP_LABEL: Record<string, string> = { products: 'Product', services: 'Service', tickets: 'Ticket' }
const STATUS_LABEL: Record<CommerceProduct['status'], string> = {
  draft: 'Hidden',
  active: 'Live',
  sold_out: 'Sold out',
  archived: 'Archived',
}
/** Where an item shows (design_handoff_marketplace_redesign §7, requirement 5): its own status, the
 *  Space's Shop tab and its own In the Market switch, each on its own. PURE. */
function whereItShows(p: CommerceProduct, shopTabPublished: boolean): { line: string; isPublic: boolean } {
  if (p.status === 'draft') return { line: 'Draft. Only you can see it.', isPublic: false }
  if (p.status === 'archived') return { line: 'Archived. Only you can see it.', isPublic: false }
  if (shopTabPublished && p.marketPublished) return { line: 'On your Shop tab and in the Market', isPublic: true }
  if (shopTabPublished) return { line: 'On your Shop tab, off the Market', isPublic: true }
  if (p.marketPublished) return { line: 'In the Market. Your Shop tab is unpublished.', isPublic: true }
  return { line: 'Off your Shop tab and the Market', isPublic: false }
}

export async function CatalogTab({
  slug,
  spaceId,
  readOnly,
  shopTabPublished = false,
  canTakePayment = true,
  query = readCatalogQuery({}),
}: {
  slug: string
  spaceId: string
  readOnly: boolean
  /** The Space's Shop tab is published (Storefront tab). */
  shopTabPublished?: boolean
  /** The Space's plan takes payment; below Business a public item reads as Message to buy. */
  canTakePayment?: boolean
  /** The list view from the URL (view tab, type, sort, search). */
  query?: CatalogQuery
}) {
  const all = await listSpaceCatalog(spaceId)
  const alerts = readOnly ? [] : await lowStockWarnings(all)
  const counts = catalogCounts(all)
  const items = applyCatalogQuery(all, query)
  const base = `/spaces/${slug}/settings/shop`

  const rows: CatalogRow[] = items.map((p) => {
    const svc = serviceOf(p)
    const group = marketGroupForKind(p.productKind)
    // How it reaches the buyer (SCAN-1460), and what is missing before it can (a download with no link).
    const delivery = readDelivery(p.productKind, p.metadata)
    const where = whereItShows(p, shopTabPublished)
    const detail = [svc ? servicePolicyLine(svc) : '', where.isPublic && !canTakePayment ? 'Shows as Message to buy' : '']
      .filter(Boolean)
      .join(' · ')
    return {
      id: p.id,
      title: p.title,
      image: p.images[0] ?? null,
      group,
      typeLabel: delivery ? `${GROUP_LABEL[group]} · ${DELIVERY_LABEL[delivery.mode]}` : GROUP_LABEL[group],
      priceLabel: priceLabel(p),
      detail,
      status: p.status,
      statusLabel: STATUS_LABEL[p.status],
      marketPublished: p.marketPublished,
      where: where.line,
      isPublic: where.isPublic,
      gap: delivery ? deliveryGap(delivery) : null,
      // ONE AUTHOR FOR A JOURNEY'S COPY (LIVE-391): a Journey listing's name, description and cover come
      // from the Journey and re-sync on every edit, so it has no editor page here.
      editHref: p.productKind === 'journey' ? null : `${base}/items/${p.id}`,
    }
  })

  const views: CatalogStatusView[] = ['all', 'live', 'hidden', 'archived']

  return (
    <div className="mt-4 space-y-4">
      {all.length === 0 ? (
        <EmptyState
          icon={Package}
          variant="first-use"
          title="Nothing listed yet."
          description="Add your first product, service, or ticket. It shows up here and, once you publish your storefront, on your Shop tab."
          action={
            readOnly ? undefined : (
              <div className="flex flex-wrap justify-center gap-2">
                <Link href={`${base}/items/new`} className={buttonClasses('primary', 'md')}>
                  Add an item
                </Link>
                <Link href={`/spaces/${slug}/settings/services/new`} className={buttonClasses('secondary', 'md')}>
                  <CalendarClock className="mr-1.5 h-4 w-4" aria-hidden />
                  Add a bookable service
                </Link>
              </div>
            )
          }
        />
      ) : (
        <>
          {!alerts ? (
            <p role="status" className="text-body-sm text-muted">Stock alerts are unavailable. Check inventory before selling.</p>
          ) : alerts.length > 0 && (
            <details className="rounded-card border border-border bg-surface p-4 text-body-sm">
              <summary className="cursor-pointer font-semibold">Low stock · {alerts.length}</summary>
              <p className="my-2 text-muted">Tracked items and options with three or fewer left, across the catalog. Open one to update inventory.</p>
              <ul className="max-h-80 divide-y divide-border overflow-y-auto">
                {alerts.map((item, index) => (
                  <li key={item.id + ':' + index}>
                    <Link prefetch={false} href={`${base}/items/${item.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2">
                      <span className="min-w-0 break-words underline">{item.name}</span>
                      <strong className="shrink-0">{item.left === 0 ? 'Out of stock' : item.left + ' left'}</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <UnderlineTabs
            label="Catalog views"
            activeHref={catalogHref(base, { ...query, view: query.view })}
            tabs={views.map((v) => ({
              href: catalogHref(base, query, { view: v }),
              label: CATALOG_VIEW_LABEL[v],
              count: counts[v],
            }))}
          />
          <CatalogToolbar base={base} query={query} />
          {items.some((p) => p.status === 'active' && (p.productKind === 'physical' || p.productKind === 'digital')) && (
            <p className="text-body-sm text-muted">Your website can show live products even when they’re off your Shop tab and the Market.</p>
          )}
          {rows.length === 0 ? (
            <EmptyState
              icon={SearchX}
              variant="no-results"
              title="Nothing matches."
              description="Try another word, or clear the filters."
              action={
                <Link href={base} className={buttonClasses('secondary', 'sm')}>
                  Clear filters
                </Link>
              }
            />
          ) : (
            <CatalogList slug={slug} rows={rows} readOnly={readOnly} />
          )}
        </>
      )}

      {/* Shipping profiles (DEF-ETSY P3): dark with the cart they price, and never on a staff preview. */}
      {!readOnly && cartEnabled() ? <ShippingProfilesSection slug={slug} spaceId={spaceId} items={all} /> : null}
    </div>
  )
}
