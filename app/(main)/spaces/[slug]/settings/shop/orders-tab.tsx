import { formatDateMedium } from '@/lib/format-date'
import Link from 'next/link'
import { Receipt, Wallet, Landmark, RotateCcw, CreditCard, SearchX, Gift } from 'lucide-react'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { buttonClasses } from '@/components/ui/button'
import {
  ORDERS_VIEW_LABEL,
  SALES_PAGE_SIZE,
  SEARCH_PAGES,
  readSalesWindow,
  SALES_SOURCES,
  type SaleSource,
  orderWindow,
  ordersCounts,
  ordersHref,
  readOrdersQuery,
  type OrdersQuery,
  type OrdersView,
  SALE_STATUS_LABEL,
} from '@/lib/commerce/orders-view'
import { SalesReview } from './sales-review'
import { formatCentsFixed } from '@/lib/commerce/types'
import { OrdersSearch } from './orders-search'
import { EmptyState } from '@/components/ui/empty-state'
import { StatCard } from '@/components/ui/stat-card'
import { listSpaceOrders, readSpaceOrderPage, readCompleteSpaceEarnings, sellerNames, type CommerceOrder } from '@/lib/commerce/orders'
import { searchSpaceSales } from '@/lib/commerce/sales-search'
import { listSpaceTicketAndDonationSales, readTicketDonationPage, type SpaceSale } from '@/lib/commerce/space-sales'
import { OrderFulfilmentControl } from '@/components/marketplace/order-fulfilment-control'
import { OrderShareNote } from '@/components/marketplace/order-share-note'
import { setOrderFulfillmentAction } from './shop-actions'
import { RefundSaleButton, RetryDonationReceiptButton } from './refund-sale-button'
import { GiftCardDesk } from './gift-card-desk'
import { sellerFeesAt } from '@/lib/billing/card-fee'

/** Where a single-seller sale came from and what the seller keeps (design_handoff_marketplace_redesign
 *  §7). The order's own booked fee says it: a finder's fee only when Frequency introduced the buyer.
 *  A split order's share has its own note (OrderShareNote), so it is not drawn here. PURE. */
function orderSource(order: CommerceOrder): { pill: string; introduced: boolean; keepCents: number } | null {
  if (order.share || order.fundsFlow === 'separate' || order.partialRefundCents || order.refundedAt) return null
  if (order.status !== 'paid' && order.status !== 'fulfilled') return null
  const fees = sellerFeesAt(order.amountCents, order.platformFeeCents, order.paidAt ?? order.createdAt)
  const introduced = order.platformFeeCents > 0
  return {
    pill: introduced ? `Introduced by Frequency · finder’s fee ${usd(order.platformFeeCents)}` : 'Your audience · 0% fee',
    introduced,
    keepCents: Math.max(0, order.amountCents - fees.applicationFeeCents),
  }
}

// The Orders tab of the Shop console (ADR-596). A Space's sales + earnings, scoped by owner_space_id
// (listOrdersForSeller filters owner_profile_id, which is null for a Space, so a Space's orders are
// invisible through the maker path). Each order that needs sending carries the seller's fulfilment door
// (LIVE-606): mark it shipped with a carrier and tracking, then delivered, then complete. A staff
// preview (`readOnly`) sees the state and no door. While billing is gated OFF there are no settled
// orders, so this shows a calm "no orders yet" state. No em or en dashes.
//
// A split order that pays this Space (LIVE-624) is listed as the Space's SHARE of it: its lines, its
// gross in the amount column, and a share line with the net and where the payout stands. Its door
// moves the Space's OWN share (LIVE-705, ADR-1652): the writer finds the order through the Space's
// transfer row, and the step shown is the share's, not the other sellers'.
//
// TICKETS AND DONATIONS LIST HERE TOO (LIVE-2545). The money cards above this tab count shop orders,
// ticket sales and donations; the list used to read shop orders alone, so a ticket sale showed in the
// totals and nowhere else. Every sale now lists with who bought, what, how much, when and its status,
// newest first, so the list and the cards count the same sales.
//
// EVERY SALE THAT STANDS CAN BE REFUNDED HERE (LIVE-2550), by the owner or a Space admin. A split
// order (this Space's share of a charge that pays other sellers too) has no door: it stays with staff.

function usd(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

function when(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return formatDateMedium(d)
}

const STATUS_LABEL: Record<string, string> = {
  paid: 'Paid',
  fulfilled: 'Fulfilled',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
  failed: 'Failed',
}

/** The gift card desk behind a "Redeem a gift card" button. Renders nothing when there is no desk (a staff preview). */
function GiftCardFold({ children }: { children: React.ReactNode }) {
  if (!children) return null
  return (
    <details data-gift-card-desk className="group sm:relative sm:shrink-0">
      <summary className={`${buttonClasses('secondary', 'md')} list-none cursor-pointer`}>
        <Gift className="h-4 w-4" aria-hidden />
        <span className="ml-1.5">Redeem a gift card</span>
      </summary>
      <div className="mt-2 sm:absolute sm:right-0 sm:z-20 sm:w-[28rem]">{children}</div>
    </details>
  )
}

const KIND_LABEL: Record<SpaceSale['kind'], string> = { ticket: 'Ticket', donation: 'Donation', order: 'Order' }

type Row = { at: string; order: CommerceOrder; sale?: undefined } | { at: string; sale: SpaceSale; order?: undefined }

export async function OrdersTab({
  spaceId,
  slug,
  readOnly = false,
  canRefund = false,
  query = readOrdersQuery({}),
}: {
  spaceId: string
  slug: string
  readOnly?: boolean
  /** The viewer is the owner or a Space admin, so each sale that stands carries a Refund door. */
  canRefund?: boolean
  /** The tab, search and URL state (LIVE-3311): All, Needs shipping, Refunded. */
  query?: OrdersQuery
}) {
  const base = `/spaces/${slug}/settings/shop`
  const page = query.page ?? 1
  // A search of the archive reads all of it at once. The windowed search below stands in only until the
  // database function is applied.
  const found = query.history && query.q ? await searchSpaceSales(spaceId, query) : 'not-installed'
  const wholeArchive = found !== 'not-installed'
  const [shop, other, earnings] = await Promise.all([
    wholeArchive ? found?.shop
      : query.history
      ? query.source && query.source !== 'orders' ? { rows: [], more: false } : readSalesWindow(page, !!query.q, index=>readSpaceOrderPage(spaceId, index))
      : listSpaceOrders(spaceId, { limit: 50 }).then((rows) => ({ rows, more: false })),
    wholeArchive ? found?.other
      : query.history
      ? readSalesWindow(page, !!query.q, index=>readTicketDonationPage(spaceId, index, query.source))
      : listSpaceTicketAndDonationSales(spaceId, { limit: 50 }).then((rows) => ({ rows, more: false })),
    readCompleteSpaceEarnings(spaceId),
  ])
  const recent = ordersHref(base, query, { history: undefined })
  const unavailable = (
    <div className="mt-4 space-y-3">
      <p role="alert">Some sales or buyer names could not be loaded. Retry this page to see the full results.</p>
      <Link href={ordersHref(base, query)} className={buttonClasses('primarySoft', 'sm')}>Retry this page</Link>
      <Link href={recent} className={buttonClasses('secondary', 'sm')}>Recent sales</Link>
    </div>
  )
  if (!shop || !other) return unavailable
  const orders = shop.rows
  const sales = other.rows
  // A missing name during a search can conceal an otherwise matching sale.
  const buyerNames = new Map<string, string>()
  try {
    for (let start = 0; start < orders.length; start += SALES_PAGE_SIZE) {
      const refs = orders.slice(start, start + SALES_PAGE_SIZE).filter(o => o.buyerProfileId)
      const names = await sellerNames(refs.map(o => ({ kind: 'profile', profileId: o.buyerProfileId, spaceId: null })), !!query.history)
      names.forEach((value, key) => buyerNames.set(key, value))
    }
  } catch { return unavailable }
  const buyerOf = (o: CommerceOrder) =>
    (o.buyerProfileId && buyerNames.get(`profile:${o.buyerProfileId}`)) || o.guestEmail || 'Guest'
  const facts = (r: Row) =>
    r.sale
      ? { reference: r.sale.id, title: r.sale.title, buyer: r.sale.buyer ?? 'Guest', status: r.sale.status, needsFulfilment: false, fulfillmentStatus: null }
      : {
          reference: r.order.id,
          partiallyRefunded: !!(r.order.partialRefundCents || r.order.share?.reversalPendingCents || r.order.share?.reversedCents),
          ships: r.order.ships,
          title: r.order.items.map((i) => i.title).join(' '),
          buyer: buyerOf(r.order),
          status: r.order.status,
          needsFulfilment: r.order.needsFulfilment,
          fulfillmentStatus: r.order.fulfillmentStatus,
        }
  const { all: allRows, rows, matchCount } = orderWindow<Row>([
    orders.map((o) => ({ at: o.paidAt ?? o.createdAt, order: o })),
    sales.map((s) => ({ at: s.at, sale: s })),
  ], facts, query)
  const counts = ordersCounts(allRows.map(facts))
  const views: OrdersView[] = ['all', 'ship', 'refunded']

  if (allRows.length === 0 && !query.history && !earnings?.grossCents) {
    return (
      <div className="mt-4">
        <GiftCardFold>{!readOnly && <GiftCardDesk slug={slug} />}</GiftCardFold>
        <EmptyState
          icon={Receipt}
          variant="first-use"
          title="No orders yet."
          description="When someone buys a ticket, an item or a service, or gives a donation, it shows up here with what you earned. Payouts run straight to your connected account."
        />
      </div>
    )
  }

  return (
    <div className="mt-4 space-y-4">
      {/* The card fee is its own line once it passes through (LIVE-2422, ADR-1978); before the date it is 0 and hidden. */}
      <div className={`grid gap-3 ${earnings?.cardFeeCents ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3'}`}>
        <StatCard bordered size="sm" label="Net earned" value={earnings ? usd(earnings.netCents) : 'Unavailable'} icon={Wallet} />
        <StatCard bordered size="sm" label="Finder’s fee" value={earnings ? usd(earnings.feeCents) : 'Unavailable'} icon={Landmark} />
        {earnings?.cardFeeCents ? (
          <StatCard bordered size="sm" label="Card fee" value={usd(earnings.cardFeeCents)} icon={CreditCard} />
        ) : null}
        <StatCard bordered size="sm" label="Refunded" value={earnings ? usd(earnings.refundedCents) : 'Unavailable'} icon={RotateCcw} />
      </div>

      <SalesReview orders={orders} sales={sales} base={base} query={query} />
      <UnderlineTabs
        label="Order views"
        activeHref={ordersHref(base, query)}
        tabs={views.map((v) => ({ href: ordersHref(base, query, { view: v }), label: ORDERS_VIEW_LABEL[v], count: counts[v] }))}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <OrdersSearch base={base} query={query} />
        {/* The gift card desk (SCAN-1464), folded behind one button: most visits are not a redemption. */}
        <GiftCardFold>{!readOnly && <GiftCardDesk slug={slug} />}</GiftCardFold>
      </div>

      {query.history ? (
        <div className="space-y-3">
          <nav className="flex flex-wrap items-center gap-2" aria-label="Sale type">
            {([undefined, 'orders', 'tickets', 'donations'] as const).map((source: SaleSource | undefined) => (
              <Link
                key={source ?? 'all'}
                aria-current={source === query.source ? 'page' : undefined}
                className={buttonClasses(source === query.source ? 'primarySoft' : 'secondary', 'sm')}
                href={ordersHref(base, query, { source, page: undefined })}
              >
                {source ? SALES_SOURCES[source] : 'All sources'}
              </Link>
            ))}
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span role="status" className="text-meta text-muted">Page {page} · {matchCount} {matchCount === 1 ? 'match' : 'matches'}</span>
            <nav className="flex flex-wrap gap-2" aria-label="Sales history">
              <Link href={recent} className={buttonClasses('ghost', 'sm')}>Recent sales</Link>
              {page > 1 && (
                <Link href={ordersHref(base, query, { page: page - 1 })} className={buttonClasses('secondary', 'sm')}>Previous page</Link>
              )}
              {(shop.more || other.more) && (
                <Link href={ordersHref(base, query, { page: page + 1 })} className={buttonClasses('secondary', 'sm')}>Next page</Link>
              )}
            </nav>
          </div>
          <p className="text-meta text-muted">
            {wholeArchive ? 'Search covers every sale, newest first, up to '+SALES_PAGE_SIZE+' on a page. '+(shop.more ? 'Older matches are on the next page.' : 'There are no older matches.') :
              query.q ? 'Search covers up to '+(SALES_PAGE_SIZE*SEARCH_PAGES)+' records per source at a time. '+(shop.more||other.more ? 'Continue to the next page to search older sales.' : 'This is the end of the archive.') :
              'Each page includes up to '+SALES_PAGE_SIZE+' records per source.'}
            Shop orders and split sales are separate sources. Earnings above cover all sales.
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-muted">
          <span>{rows.length} of {matchCount} recent matches</span>
          <Link href={ordersHref(base, query, { history: true })} className={buttonClasses('secondary', 'sm')}>{query.q ? 'Search sales history' : 'Browse sales history'}</Link>
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState
          icon={SearchX}
          variant="no-results"
          title={query.history ? 'No matches on this page.' : query.view === 'ship' && !query.q ? 'Nothing to ship.' : 'Nothing matches.'}
          description={query.view === 'ship' && !query.q ? 'No physical orders in these results are waiting to ship.' : 'Try another word, or show all orders.'}
          action={
            <Link href={ordersHref(base, query, { view: 'all', q: '', source: undefined, page: undefined })} className={buttonClasses('secondary', 'sm')}>
              Show all orders
            </Link>
          }
        />
      ) : (
      <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
        {rows.map((r) =>
          r.sale ? (
            <li key={`${r.sale.kind}:${r.sale.id}`} className="p-4" data-sale-kind={r.sale.kind}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-body-sm font-medium text-text">
                    {r.sale.title}
                    {r.sale.qty > 1 ? ` ×${r.sale.qty}` : ''}
                  </p>
                  <p className="truncate text-meta text-muted">
                    {KIND_LABEL[r.sale.kind]} #{r.sale.id.slice(0, 8)} · {r.sale.buyer ?? 'Guest'} · {when(r.sale.at)} · {SALE_STATUS_LABEL[r.sale.status]}
                  </p>
                </div>
                <p className="shrink-0 text-body-sm font-semibold text-text">{formatCentsFixed(r.sale.amountCents, r.sale.currency)}</p>
              </div>
              {r.sale.ledgerPending && <p className="mt-2 text-meta text-muted">Refund recorded. The ledger update is pending.</p>}
              {canRefund && r.sale.receiptNeedsAttention && (
                <RetryDonationReceiptButton slug={slug} id={r.sale.id} />
              )}
              {canRefund && r.sale.status === 'paid' && r.sale.kind !== 'order' && r.sale.amountCents > 0 ? (
                <RefundSaleButton slug={slug} kind={r.sale.kind} id={r.sale.id} amountLabel={formatCentsFixed(r.sale.amountCents, r.sale.currency)} />
              ) : null}
            </li>
          ) : (
            <li key={r.order.id} className="p-4" data-order-fulfilment={r.order.needsFulfilment ? r.order.fulfillmentStatus : undefined}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-body-sm font-medium text-text">
                    {r.order.items[0]?.title ?? 'Order'}
                    {(r.order.items[0]?.qty ?? 0) > 1 ? ` ×${r.order.items[0].qty}` : ''}
                    {r.order.items.length > 1 ? ` +${r.order.items.length - 1}` : ''}
                  </p>
                  <p className="truncate text-meta text-muted">
                    Order #{r.order.id.slice(0, 8)} · {(r.order.buyerProfileId && buyerNames.get(`profile:${r.order.buyerProfileId}`)) || r.order.guestEmail || 'Guest'} ·{' '}
                    {when(r.order.paidAt ?? r.order.createdAt)} · {STATUS_LABEL[r.order.status] ?? r.order.status}
                  </p>
                </div>
                <p className="shrink-0 text-body-sm font-semibold text-text">{formatCentsFixed(r.order.amountCents, r.order.currency)}</p>
              </div>
              {r.order.items.length > 1 && (
                <details className="mt-2 text-body-sm">
                  <summary className="cursor-pointer font-medium text-primary-strong">View all {r.order.items.length} items</summary>
                  <ul className="mt-2 space-y-1 rounded-control bg-canvas p-3">
                    {r.order.items.map((item) => (
                      <li key={item.id} className="flex justify-between gap-3">
                        <span className="min-w-0 break-words">{item.title} ×{item.qty}</span>
                        <span className="shrink-0">{formatCentsFixed(item.subtotalCents, r.order.currency)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {(() => {
                const src = orderSource(r.order)
                return src ? (
                  <p data-order-source={src.introduced ? 'introduced' : 'own'} className="mt-2 flex flex-wrap items-center gap-2 text-meta text-muted">
                    <span className={`rounded-pill px-2 py-0.5 text-2xs font-semibold ${src.introduced ? 'bg-primary-bg text-primary-strong' : 'bg-success-bg text-success'}`}>
                      {src.pill}
                    </span>
                    <span>You keep {usd(src.keepCents)}</span>
                  </p>
                ) : null
              })()}
              {!!r.order.partialRefundCents && (
                <p className="mt-2 text-body-sm text-text">
                  Partial refund · {formatCentsFixed(r.order.partialRefundCents, r.order.currency)} returned · {formatCentsFixed(r.order.amountCents - r.order.partialRefundCents, r.order.currency)} remaining before fees
                </p>
              )}
              <OrderShareNote order={r.order} />
              {!!r.order.share?.reversalPendingCents && (
                <p className="mt-2 text-body-sm text-muted">Payout reversal pending · {formatCentsFixed(r.order.share.reversalPendingCents, r.order.currency)}</p>
              )}
              {canRefund && (r.order.partialRefundCents ?? 0) < r.order.amountCents && (!r.order.refundedAt || r.order.partialRefundCents) && !r.order.share && r.order.fundsFlow !== 'separate' && (r.order.status === 'paid' || r.order.status === 'fulfilled') ? (
                <RefundSaleButton slug={slug} kind="order" id={r.order.id} remainingCents={r.order.amountCents - (r.order.partialRefundCents ?? 0)} currency={r.order.currency} amountLabel={formatCentsFixed(r.order.amountCents - (r.order.partialRefundCents ?? 0), r.order.currency)} />
              ) : null}
              <OrderFulfilmentControl
                order={r.order}
                action={setOrderFulfillmentAction.bind(null, slug, r.order.id)}
                readOnly={readOnly}
              />
            </li>
          ),
        )}
      </ul>
      )}
      <p className="text-meta text-muted">
        Sales to your own people carry no Frequency fee. A buyer Frequency introduced carries a one-time finder’s fee on their first order only.
      </p>
    </div>
  )
}
