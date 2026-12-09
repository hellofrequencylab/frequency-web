import { marketGroupForKind, type CommerceProduct } from '@/lib/commerce/types'

// THE SHOP CATALOG LIST VIEW (LIVE-3293). The Space console's Catalog is a product list, the shape every
// seller admin uses (Shopify's product index, Square's item library, Etsy's listings manager): view tabs
// by status with counts, a search box, a type filter and a sort, all in the URL so a view can be linked
// and the server renders it. A Space holds tens of items, not thousands, so the page reads the whole
// catalog once and narrows it here. PURE: no I/O, so the rules are tested without a database.

export type CatalogStatusView = 'all' | 'live' | 'hidden' | 'archived'
export type CatalogTypeFilter = 'all' | 'products' | 'services' | 'tickets'
export type CatalogSort = 'newest' | 'edited' | 'name' | 'price_low' | 'price_high'

export interface CatalogQuery {
  view: CatalogStatusView
  type: CatalogTypeFilter
  sort: CatalogSort
  q: string
}

export const CATALOG_VIEW_LABEL: Record<CatalogStatusView, string> = {
  all: 'All',
  live: 'Live',
  hidden: 'Hidden',
  archived: 'Archived',
}

export const CATALOG_TYPE_LABEL: Record<CatalogTypeFilter, string> = {
  all: 'All types',
  products: 'Products',
  services: 'Services',
  tickets: 'Tickets',
}

export const CATALOG_SORT_LABEL: Record<CatalogSort, string> = {
  newest: 'Newest first',
  edited: 'Recently edited',
  name: 'Name A to Z',
  price_low: 'Price, low to high',
  price_high: 'Price, high to low',
}

function one(raw: string | string[] | undefined): string {
  return (Array.isArray(raw) ? raw[0] : raw) ?? ''
}

function pick<T extends string>(raw: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

/** Narrow the console's search params to a CatalogQuery. Anything unknown falls back to the default view. */
export function readCatalogQuery(params: Record<string, string | string[] | undefined>): CatalogQuery {
  return {
    view: pick(one(params.view), ['all', 'live', 'hidden', 'archived'] as const, 'all'),
    type: pick(one(params.type), ['all', 'products', 'services', 'tickets'] as const, 'all'),
    sort: pick(one(params.sort), ['newest', 'edited', 'name', 'price_low', 'price_high'] as const, 'newest'),
    q: one(params.q).trim().slice(0, 80),
  }
}

/** Which status tab an item belongs to. Sold out is still a live listing. */
export function statusViewOf(p: Pick<CommerceProduct, 'status'>): Exclude<CatalogStatusView, 'all'> {
  if (p.status === 'archived') return 'archived'
  if (p.status === 'draft') return 'hidden'
  return 'live'
}

/** The count per status tab, always over the whole catalog (a tab's count never shrinks with the search). */
export function catalogCounts(items: Pick<CommerceProduct, 'status'>[]): Record<CatalogStatusView, number> {
  const counts: Record<CatalogStatusView, number> = { all: 0, live: 0, hidden: 0, archived: 0 }
  for (const p of items) {
    counts[statusViewOf(p)] += 1
    // Archived items leave "All", the way Shopify keeps archived products out of the main list.
    if (p.status !== 'archived') counts.all += 1
  }
  return counts
}

/** Apply the view, type, search and sort. */
export function applyCatalogQuery<T extends Pick<CommerceProduct, 'status' | 'productKind' | 'title' | 'tags' | 'priceCents' | 'createdAt' | 'updatedAt'>>(
  items: T[],
  query: CatalogQuery,
): T[] {
  const needle = query.q.toLowerCase()
  const out = items.filter((p) => {
    if (query.view === 'all' ? p.status === 'archived' : statusViewOf(p) !== query.view) return false
    if (query.type !== 'all' && marketGroupForKind(p.productKind) !== query.type) return false
    if (needle && !p.title.toLowerCase().includes(needle) && !p.tags.some((t) => t.toLowerCase().includes(needle))) return false
    return true
  })
  const time = (iso: string) => new Date(iso).getTime() || 0
  const sorted = [...out]
  switch (query.sort) {
    case 'edited':
      sorted.sort((a, b) => time(b.updatedAt) - time(a.updatedAt))
      break
    case 'name':
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }))
      break
    case 'price_low':
      sorted.sort((a, b) => a.priceCents - b.priceCents)
      break
    case 'price_high':
      sorted.sort((a, b) => b.priceCents - a.priceCents)
      break
    default:
      sorted.sort((a, b) => time(b.createdAt) - time(a.createdAt))
  }
  return sorted
}

/** Build a console URL for a query, dropping defaults so the bare URL stays the default view. */
export function catalogHref(base: string, query: CatalogQuery, patch: Partial<CatalogQuery> = {}): string {
  const next = { ...query, ...patch }
  const sp = new URLSearchParams()
  if (next.view !== 'all') sp.set('view', next.view)
  if (next.type !== 'all') sp.set('type', next.type)
  if (next.sort !== 'newest') sp.set('sort', next.sort)
  if (next.q) sp.set('q', next.q)
  const s = sp.toString()
  return s ? `${base}?${s}` : base
}
