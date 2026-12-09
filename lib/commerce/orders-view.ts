// THE SHOP CONSOLE ORDERS VIEW (LIVE-3311): the tabs and search over the Orders tab's mixed list of shop
// orders, tickets and donations. PURE: it reads a few facts off each row and never touches the database.
// "Needs shipping" is the one queue a seller works: a paid order with something to send that has not
// gone out yet. Refunded is anything handed back. Search matches the item and the buyer.

export type OrdersView = 'all' | 'ship' | 'refunded'
export interface OrdersQuery {
  view: OrdersView
  q: string
}

export const ORDERS_VIEW_LABEL: Record<OrdersView, string> = {
  all: 'All',
  ship: 'Needs shipping',
  refunded: 'Refunded',
}

/** The facts the view needs from one row, whatever kind of sale it is. */
export interface OrdersViewRow {
  title: string
  buyer: string
  status: string
  /** Something physical is owed to the buyer (a shop order with a shipped line). */
  needsFulfilment: boolean
  fulfillmentStatus: string | null
}

const OPEN_STEPS = new Set(['none', 'pending'])

function needsShipping(r: OrdersViewRow): boolean {
  return r.needsFulfilment && (r.status === 'paid' || r.status === 'fulfilled') && OPEN_STEPS.has(r.fulfillmentStatus ?? 'none')
}

function inView(r: OrdersViewRow, view: OrdersView): boolean {
  if (view === 'ship') return needsShipping(r)
  if (view === 'refunded') return r.status === 'refunded'
  return true
}

export function readOrdersQuery(params: Record<string, string | string[] | undefined>): OrdersQuery {
  const one = (k: string) => {
    const v = params[k]
    return (Array.isArray(v) ? v[0] : v) ?? ''
  }
  const view = one('view')
  return {
    view: view === 'ship' || view === 'refunded' ? view : 'all',
    q: one('q').trim().slice(0, 80),
  }
}

export function ordersCounts(rows: OrdersViewRow[]): Record<OrdersView, number> {
  return {
    all: rows.length,
    ship: rows.filter(needsShipping).length,
    refunded: rows.filter((r) => r.status === 'refunded').length,
  }
}

export function applyOrdersQuery<T>(rows: T[], facts: (row: T) => OrdersViewRow, query: OrdersQuery): T[] {
  const words = query.q.toLowerCase().split(/\s+/).filter(Boolean)
  return rows.filter((row) => {
    const f = facts(row)
    if (!inView(f, query.view)) return false
    if (words.length === 0) return true
    const hay = `${f.title} ${f.buyer}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}

/** The Orders tab URL for a query. `base` is the console URL; the tab rides along as ?tab=orders. */
export function ordersHref(base: string, query: OrdersQuery, patch: Partial<OrdersQuery> = {}): string {
  const next = { ...query, ...patch }
  const sp = new URLSearchParams({ tab: 'orders' })
  if (next.view !== 'all') sp.set('view', next.view)
  if (next.q) sp.set('q', next.q)
  return `${base}?${sp.toString()}`
}
