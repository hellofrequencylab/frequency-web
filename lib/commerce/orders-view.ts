// THE SHOP CONSOLE ORDERS VIEW (LIVE-3311): the tabs and search over the Orders tab's mixed list of shop
// orders, tickets and donations. PURE: it reads a few facts off each row and never touches the database.
// "Needs shipping" is the one queue a seller works: a paid order with something to send that has not
// gone out yet. Refunded is anything handed back. Search matches the item and the buyer.

export type OrdersView = 'all' | 'ship' | 'refunded'
export interface OrdersQuery {
  view: OrdersView
  q: string
  /** Browse independent windows of direct orders, split shares, tickets and donations. */
  history?: true
  page?: number
  source?: SaleSource
}

export type SaleSource = 'orders' | 'tickets' | 'donations'
export const SALES_PAGE_SIZE = 50
export const SALES_SOURCES: Record<SaleSource, string> = {
  orders: 'Shop',
  tickets: 'Tickets',
  donations: 'Donations',
}

export function salesPage(value: string | number | undefined): number {
  return /^[1-9]\d{0,5}$/.test(String(value)) ? Number(value) : 1
}

/** Each source has its own slice. A run of ticket sales cannot hide an older donation. */
export function salesRange(page: number) {
  const start = (salesPage(page) - 1) * SALES_PAGE_SIZE
  return { start, end: start + SALES_PAGE_SIZE }
}

export const ORDERS_VIEW_LABEL: Record<OrdersView, string> = {
  all: 'All',
  ship: 'Needs shipping',
  refunded: 'Refunded',
}

/** How a ticket or gift stands, in the seller's words. */
export const SALE_STATUS_LABEL = {
  paid: 'Paid',
  refunded: 'Refunded',
  disputed: 'On hold while the buyer’s bank decides a chargeback',
} as const

/** What a host reads when they try to refund a payment a bank already took back. */
export const DISPUTED_REFUND = 'The buyer’s bank is deciding a chargeback on this payment, so it cannot be refunded here. We will record the outcome when the bank decides.'

/** The facts the view needs from one row, whatever kind of sale it is. */
export interface OrdersViewRow {
  reference?: string
  partiallyRefunded?: boolean
  ships?: boolean
  title: string
  buyer: string
  status: string
  /** Something physical is owed to the buyer (a shop order with a shipped line). */
  needsFulfilment: boolean
  fulfillmentStatus: string | null
}

const OPEN_STEPS = new Set(['none', 'pending'])

function needsShipping(r: OrdersViewRow): boolean {
  return r.needsFulfilment && r.ships !== false && (r.status === 'paid' || r.status === 'fulfilled') && OPEN_STEPS.has(r.fulfillmentStatus ?? 'none')
}

function inView(r: OrdersViewRow, view: OrdersView): boolean {
  if (view === 'ship') return needsShipping(r)
  if (view === 'refunded') return r.status === 'refunded' || r.partiallyRefunded === true
  return true
}

export function readOrdersQuery(params: Record<string, string | string[] | undefined>): OrdersQuery {
  const one = (k: string) => {
    const v = params[k]
    return (Array.isArray(v) ? v[0] : v) ?? ''
  }
  const view = one('view')
  const history = one('history') === '1'
  const page = salesPage(one('page'))
  const source = one('source') as SaleSource
  return {
    view: view === 'ship' || view === 'refunded' ? view : 'all',
    q: one('q').trim().slice(0, 80),
    ...(history ? { history: true as const } : {}),
    ...(history && page > 1 ? { page } : {}),
    ...(history && Object.hasOwn(SALES_SOURCES, source) ? { source } : {}),
  }
}

export function ordersCounts(rows: OrdersViewRow[]): Record<OrdersView, number> {
  return {
    all: rows.length,
    ship: rows.filter(needsShipping).length,
    refunded: rows.filter((r) => inView(r, 'refunded')).length,
  }
}

// Let sellers type a buyer's name or product title without matching its accents or apostrophe style.
function searchText(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'")
}

/** What the buyer typed, as the words every match must contain. */
export function searchWords(q: string): string[] {
  return searchText(q).split(/\s+/).filter(Boolean)
}

export function applyOrdersQuery<T>(rows: T[], facts: (row: T) => OrdersViewRow, query: OrdersQuery): T[] {
  const words = searchWords(query.q)
  return rows.filter((row) => {
    const f = facts(row)
    if (!inView(f, query.view)) return false
    if (words.length === 0) return true
    const hay = searchText(`${f.title} ${f.buyer} ${f.reference ?? ''} #${f.reference ?? ''}`)
    return words.every((w) => hay.includes(w))
  })
}

/** The Orders tab URL for a query. `base` is the console URL; the tab rides along as ?tab=orders. */
export function ordersHref(base: string, query: OrdersQuery, patch: Partial<OrdersQuery> = {}): string {
  const next = { ...query, ...patch }
  const sp = new URLSearchParams({ tab: 'orders' })
  if (next.view !== 'all') sp.set('view', next.view)
  if (next.q) sp.set('q', next.q)
  if (next.history) {
    sp.set('history', '1')
    if (next.source) sp.set('source', next.source)
    if (salesPage(next.page) > 1) sp.set('page', String(next.page))
  }
  return `${base}?${sp.toString()}`
}

/** Keep the sources independent. A run of ticket sales must never push an open
 * shipment out of the queue. Only display a page of the filtered result. */
export function orderWindow<T extends { at: string }>(
  sources: T[][],
  facts: (row: T) => OrdersViewRow,
  query: OrdersQuery,
) {
  const limit = query.history ? 200 : 50
  const all = sources.flat().sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const matches = applyOrdersQuery(all, facts, query)
  return {
    all,
    rows: query.history ? matches : matches.slice(0, 50),
    more: sources.some((source) => source.length >= limit) || matches.length > 50,
    matchCount: matches.length,
  }
}

// Read a bounded batch through the same per-Space readers used for browsing.
// Continue until all sources end. Never represent a failed page as zero matches.
export const SEARCH_PAGES = 3
export async function readSalesWindow<T>(
  page: number, searching: boolean, read: (page:number)=>Promise<{rows:T[];more:boolean}|null>,
) {
  const pages = searching ? SEARCH_PAGES : 1
  const first = (salesPage(page)-1)*pages + 1
  const rows: T[] = []
  for (let i=0;i<pages;i++) {
    const index = first+i
    if (salesPage(index)!==index) return null
    let slice
    try { slice = await read(index) } catch { return null }
    if (!slice || !Array.isArray(slice.rows) || typeof slice.more !== 'boolean') return null
    rows.push(...slice.rows)
    if (!slice.more) return {rows,more:false}
  }
  return {rows,more:true}
}
