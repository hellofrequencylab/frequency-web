import Link from 'next/link'
import { CalendarClock, Package } from 'lucide-react'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'
import { ConfirmSubmitButton } from '@/components/ui/confirm-submit-button'
import { ProductCover } from '@/components/marketplace/product-cover'
import { listSpaceCatalog } from '@/lib/commerce/products'
import { listVariantsForProducts } from '@/lib/commerce/variants'
import { marketGroupForKind, type CommerceProduct, type ServiceConfig } from '@/lib/commerce/types'
import { cartEnabled } from '@/lib/commerce/cart-flag'
import { DELIVERY_LABEL, deliveryGap, readDelivery } from '@/lib/commerce/delivery'
import { ItemForm } from './item-form'
import { ShippingProfilesSection } from './shipping-profiles-section'
import {
  setSpaceProductStatusAction,
  deleteSpaceProductAction,
  setSpaceListingMarketPublishedAction,
  duplicateSpaceProductAction,
} from './shop-actions'

// The Catalog tab of the Shop console (ADR-596). Lists THIS space's commerce_products (owner_space_id
// scoped — never the operator-wide list) and CRUDs them through the Space-gated shop actions. Server
// component that renders the create/edit authoring form (the ItemForm client island: price model,
// policy, and Draft with Vera) plus a per-item row with status, edit, and delete controls. Reads from
// commerce_products (post-backfill), not the retiring JSON offerings. No em or en dashes.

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
/** The status pill tone on the cover — Live reads confident, everything else recedes. */
const STATUS_TONE: Record<CommerceProduct['status'], string> = {
  draft: 'bg-surface text-subtle',
  active: 'bg-success-bg text-success',
  sold_out: 'bg-surface text-subtle',
  archived: 'bg-surface text-subtle',
}

/** Where an item shows (design_handoff_marketplace_redesign §7, requirement 5): its own status, the
 *  Space's Shop tab and its own In the Market switch, each on its own. PURE. */
function whereItShows(p: CommerceProduct, shopTabPublished: boolean): { line: string; isPublic: boolean } {
  if (p.status === 'draft') return { line: 'Draft. Only you can see it.', isPublic: false }
  if (p.status === 'archived') return { line: 'Archived. Only you can see it.', isPublic: false }
  if (shopTabPublished && p.marketPublished) return { line: 'On your Shop tab and in the Market', isPublic: true }
  if (shopTabPublished) return { line: 'On your Shop tab only', isPublic: true }
  if (p.marketPublished) return { line: 'In the Market only. Your Shop tab is unpublished.', isPublic: true }
  return { line: 'Active, but not public anywhere yet', isPublic: false }
}

export async function CatalogTab({
  slug,
  spaceId,
  readOnly,
  shopTabPublished = false,
  canTakePayment = true,
}: {
  slug: string
  spaceId: string
  readOnly: boolean
  /** The Space's Shop tab is published (Storefront tab). */
  shopTabPublished?: boolean
  /** The Space's plan takes payment; below Business a public item reads as Message to buy. */
  canTakePayment?: boolean
}) {
  const items = await listSpaceCatalog(spaceId)
  // Seed each edit form's variants editor in one query (no N+1); products with none are simply absent.
  const variantsByProduct = await listVariantsForProducts(items.map((p) => p.id))

  return (
    <div className="mt-4 space-y-6">
      {!readOnly && (
        <div className="space-y-3">
          {/* A bookable service now has its own guided way in: the Service Spark (docs/STUDIO.md §0,
              ADR-986), which derives its fields from SERVICE_MANIFEST and files photos into this
              Space's Loom. The full item form below still creates products and tickets. */}
          <Link
            href={`/spaces/${slug}/settings/services/new`}
            className="flex items-start gap-3 rounded-card border border-primary/30 bg-primary-bg/10 p-4 transition-colors hover:bg-primary-bg/20"
          >
            <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-primary-strong" aria-hidden />
            <span className="min-w-0">
              <span className="block text-body-sm font-semibold text-text">Add a bookable service</span>
              <span className="block text-meta text-muted">
                A session, a class, a job. Photos, how you price it, and how long it runs, one step at a time.
              </span>
            </span>
          </Link>

          <details className="rounded-card border border-border bg-surface p-4">
            <summary className="cursor-pointer text-body-sm font-semibold text-text">+ New item</summary>
            <ItemForm slug={slug} mode="create" />
          </details>
        </div>
      )}

      {items.length > 0 && !readOnly && (
        <p className="text-meta text-muted">
          Four switches, each on its own: Publish or Hide per item, the Shop tab for the whole Space
          (Storefront tab), and Add to Market per item, which lists it in the community Market where
          anyone can find it.
        </p>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={Package}
          variant="first-use"
          title="Nothing listed yet."
          description="Add your first product, service, or ticket. It shows up here and, once you publish your storefront, on your Shop tab."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((p) => {
            const svc = serviceOf(p)
            const policy = svc ? servicePolicyLine(svc) : ''
            const group = marketGroupForKind(p.productKind)
            // How it reaches the buyer (SCAN-1460), and what is missing before it can (a download with no link).
            const delivery = readDelivery(p.productKind, p.metadata)
            const gap = delivery ? deliveryGap(delivery) : null
            const where = whereItShows(p, shopTabPublished)
            return (
              <div
                key={p.id}
                className="flex flex-col overflow-hidden rounded-card border border-border bg-surface lift-1"
              >
                {/* Header image — the listing's first photo, or a branded gradient + type icon. */}
                <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden bg-surface-elevated">
                  <ProductCover image={p.images[0]} group={group} sizes="(min-width:1024px) 33vw, 100vw" />
                  <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
                    <span className={`rounded-pill px-2 py-0.5 text-2xs font-semibold lift-1 ${STATUS_TONE[p.status]}`}>
                      {STATUS_LABEL[p.status]}
                    </span>
                    {p.marketPublished && (
                      <span className="rounded-pill bg-primary-bg px-2 py-0.5 text-2xs font-semibold text-primary-strong lift-1">
                        In Market
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-pill bg-surface-elevated px-2 py-0.5 text-2xs font-semibold text-muted">
                      {delivery ? DELIVERY_LABEL[delivery.mode] : GROUP_LABEL[group]}
                    </span>
                    <span className="text-body-sm font-bold text-text">{priceLabel(p)}</span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 font-semibold text-text">{p.title}</p>
                  {policy && <p className="mt-0.5 line-clamp-1 text-meta text-muted">{policy}</p>}
                  <p data-where-it-shows className="mt-1.5 flex items-center gap-1.5 text-meta text-muted">
                    <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${where.isPublic ? 'bg-primary' : 'bg-border'}`} />
                    <span>
                      {where.line}
                      {where.isPublic && !canTakePayment ? '. Shows as Message to buy' : ''}
                    </span>
                  </p>
                  {gap && !readOnly && <p className="mt-0.5 text-meta text-warning">{gap}</p>}

                  {!readOnly && (
                    <div className="mt-auto pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {p.status === 'active' ? (
                          <form action={setSpaceProductStatusAction.bind(null, slug, p.id, 'draft')}>
                            <button type="submit" className={buttonClasses('secondary', 'sm')}>
                              Hide
                            </button>
                          </form>
                        ) : (
                          <form action={setSpaceProductStatusAction.bind(null, slug, p.id, 'active')}>
                            <button type="submit" className={buttonClasses('primary', 'sm')}>
                              Publish
                            </button>
                          </form>
                        )}
                        {p.marketPublished ? (
                          <form action={setSpaceListingMarketPublishedAction.bind(null, slug, p.id, false)}>
                            <button type="submit" className={buttonClasses('ghost', 'sm')}>
                              Remove from Market
                            </button>
                          </form>
                        ) : (
                          <form action={setSpaceListingMarketPublishedAction.bind(null, slug, p.id, true)}>
                            <button type="submit" className={buttonClasses('ghost', 'sm')}>
                              Add to Market
                            </button>
                          </form>
                        )}
                        <form action={duplicateSpaceProductAction.bind(null, slug, p.id)}>
                          <button type="submit" className={buttonClasses('ghost', 'sm')}>
                            Duplicate
                          </button>
                        </form>
                        <form action={deleteSpaceProductAction.bind(null, slug, p.id)}>
                          <ConfirmSubmitButton confirm="Delete this item? This cannot be undone." label="Delete" />
                        </form>
                      </div>

                      {/* ── ONE AUTHOR FOR A JOURNEY'S COPY (LIVE-391) ──────────────────────
                          A Journey product's title, description and cover are DERIVED from the
                          Journey and re-synced whenever it is edited (updatePlan). Leaving this
                          form editable would ship a control whose saves silently stop sticking:
                          a manager types a new title, saves, and the next Journey rename wipes it.
                          The Journey editor is the one place those words are written. */}
                      {p.productKind === 'journey' ? (
                        <p className="mt-3 border-t border-border/60 pt-2 text-body-sm text-subtle">
                          This listing is a Journey. Its name, description and cover come from the
                          Journey itself and update whenever you edit it.
                        </p>
                      ) : (
                      <details className="mt-3 border-t border-border/60 pt-2">
                        <summary className="cursor-pointer text-body-sm font-medium text-text">Edit</summary>
                        <ItemForm
                          slug={slug}
                          mode="edit"
                          product={{
                            id: p.id,
                            title: p.title,
                            description: p.description,
                            priceCents: p.priceCents,
                            productKind: p.productKind,
                            condition: p.condition,
                            service: svc,
                            images: p.images,
                            category: p.category,
                            tags: p.tags,
                            marketPublished: p.marketPublished,
                            variants: variantsByProduct.get(p.id) ?? [],
                            metadata: p.metadata,
                          }}
                        />
                      </details>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Shipping profiles (DEF-ETSY P3): dark with the cart they price, and never on a staff preview. */}
      {!readOnly && cartEnabled() ? <ShippingProfilesSection slug={slug} spaceId={spaceId} items={items} /> : null}
    </div>
  )
}
