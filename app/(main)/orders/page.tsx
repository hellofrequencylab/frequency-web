import { MyGifts } from './my-gifts'
import { formatDateMedium } from '@/lib/format-date'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import Link from 'next/link'
import { Download, ExternalLink, Receipt, Truck } from 'lucide-react'
import { MembersBody } from '@/components/frequency/members/shared/members-body'
import { MemberHead } from '@/components/frequency/members/shared/member-head'
import { EmptyState } from '@/components/ui/empty-state'
import '@/app/themes/active/members-market'
import { getMyProfileId } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import { deliveriesForOrders, recordCommerceOrderFromSessionId } from '@/lib/commerce/checkout'
import type { OrderDelivery } from '@/lib/commerce/digital-delivery'
import { DOWNLOAD_LINK_DAYS, hasExpiringDownload } from '@/lib/commerce/download-links'
import { listMyEventTickets, type MyTicket } from '@/lib/events/my-tickets'
import { formatEventDate } from '@/lib/utils'
import { showCount, showMoreHref } from '@/lib/marketplace/show-more'
import { listOrdersForBuyer, sellerNames, sellerNameKey, type CommerceOrder } from '@/lib/commerce/orders'
import { disputesForOrders, type CommerceDispute } from '@/lib/commerce/disputes'
import { DisputeButton } from '@/components/marketplace/dispute-button'
import { FULFILLMENT_LABEL, orderNeedsFulfilment, type OrderFulfilment } from '@/lib/commerce/fulfilment-state'
import type { FulfillmentStatus } from '@/lib/commerce/types'
import { cartEnabled } from '@/lib/commerce/cart-flag'
import { orderIsMessageable } from '@/lib/commerce/order-message'
import { OrderMessageButton } from '@/components/marketplace/order-message-button'
import { OrderReviewButton } from '@/components/marketplace/order-review-button'
import { myReviewsFor } from '@/lib/commerce/reviews'

// My Orders — a member's purchase history across Makers + Shop. Checkout's success_url
// lands here. Connect-only verticals (General / Housing) never create orders. An order that needs
// sending shows where it stands and the tracking link once the seller marks it shipped (LIVE-606).
// A split order (one payment, several sellers, LIVE-621) lists its lines under each seller's name, so
// the buyer can tell who is sending what (LIVE-624), and each seller's group says where THAT
// seller's share stands, since each ships their own (LIVE-705). Behind COMMERCE_CART_ENABLED each
// seller's lines carry a Message button that opens the 1:1 thread about this order (DEF-ETSY P6).

export const dynamic = 'force-dynamic'
export const metadata = { title: 'My orders' }

function usd(cents: number, currency = 'usd') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100)
}

/** The order's status pill (design_handoff_marketplace_redesign §6): a word and its tone. PURE. */
function orderPill(order: CommerceOrder, dispute: CommerceDispute | null): { label: string; tone: string } {
  if (dispute && (dispute.status === 'open' || dispute.status === 'reviewing')) return { label: 'Dispute open', tone: 'live' }
  if (order.status === 'refunded') return { label: 'Refunded', tone: 'muted' }
  if (order.status === 'cancelled') return { label: 'Cancelled', tone: 'muted' }
  if (order.status === 'failed') return { label: 'Not paid', tone: 'muted' }
  if (order.ships && (order.fulfillmentStatus === 'delivered' || order.fulfillmentStatus === 'completed')) return { label: 'Delivered', tone: 'sand' }
  if (order.ships && order.fulfillmentStatus === 'shipped') return { label: 'Shipped', tone: '' }
  if (order.status === 'fulfilled') return { label: 'Complete', tone: 'sand' }
  return { label: 'Paid', tone: 'reward' }
}

/** Paid, Shipped, Delivered: how far a shipped good has come, 1 to 3. PURE. */
function shipStep(status: FulfillmentStatus): number {
  if (status === 'delivered' || status === 'completed') return 3
  if (status === 'shipped') return 2
  return 1
}

type Line = CommerceOrder['items'][number]

/** The order's lines, one group per seller on a split order and one unlabelled group otherwise. PURE. */
function lineGroups(order: CommerceOrder, names: Map<string, string>): { key: string; label: string | null; items: Line[] }[] {
  if (order.fundsFlow !== 'separate') return [{ key: 'all', label: null, items: order.items }]
  const groups = new Map<string, { key: string; label: string; items: Line[] }>()
  for (const it of order.items) {
    const key = it.seller ? sellerNameKey(it.seller) : 'unknown'
    const label = it.seller ? names.get(key) ?? (it.seller.kind === 'space' ? 'A Space' : 'A maker') : 'A seller'
    const g = groups.get(key) ?? { key, label, items: [] }
    g.items.push(it)
    groups.set(key, g)
  }
  return [...groups.values()]
}

/** A paid digital order's download or link, signed afresh on every visit (SCAN-1495), so an expired
 *  link in the receipt email costs the buyer one visit here. */
function HandoverLines({ deliveries }: { deliveries: OrderDelivery[] }) {
  const links = deliveries.filter((d) => (d.mode === 'download' || d.mode === 'link') && d.url)
  if (!links.length) return null
  return (
    <>
      {links.map((d, i) => (
        <p key={`${d.title}-${i}`} data-order-handover={d.mode} className="mk-order-info">
          {d.mode === 'download' ? <Download className="h-4 w-4 shrink-0" aria-hidden /> : <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />}
          <a href={d.url} target="_blank" rel="noreferrer">
            {d.mode === 'download' ? `Download ${d.title}` : d.label || `Open ${d.title}`}
          </a>
        </p>
      ))}
      {hasExpiringDownload(links) && (
        <p className="mk-order-info">This download link works for {DOWNLOAD_LINK_DAYS} days. Come back here for a fresh one.</p>
      )}
    </>
  )
}

/** Where a shipment stands, with its carrier and tracking link. */
function ShippingLine({ status, f }: { status: FulfillmentStatus; f: OrderFulfilment }) {
  return (
    <p data-order-fulfilment={status} className="mk-order-info">
      <Truck className="h-4 w-4 shrink-0" aria-hidden />
      <strong>{FULFILLMENT_LABEL[status]}</strong>
      {f.carrier && <span>via {f.carrier}</span>}
      {f.tracking &&
        (f.trackingUrl ? (
          <a href={f.trackingUrl} target="_blank" rel="noreferrer">
            Track {f.tracking}
          </a>
        ) : (
          <span>{f.tracking}</span>
        ))}
    </p>
  )
}

function OrderCard({
  order,
  dispute,
  names,
  messaging,
  reviews,
  deliveries,
}: {
  order: CommerceOrder
  dispute: CommerceDispute | null
  /** What a paid digital order hands over, signed afresh for this visit (SCAN-1495). */
  deliveries: OrderDelivery[]
  names: Map<string, string>
  /** Order messages are on (the cart switch, DEF-ETSY P6). */
  messaging: boolean
  /** The buyer's own reviews by product id, so a reviewed line reads "Edit your review" (LIVE-3316). */
  reviews: Map<string, { rating: number; body: string }>
}) {
  const when = formatDateMedium(order.createdAt)
  // A dispute makes sense on a completed purchase, not a failed / cancelled checkout.
  const disputable = order.status === 'paid' || order.status === 'fulfilled'
  // Shipping state only for a settled order with something to send: a booking or a Journey is never
  // "not sent yet", and a refunded order is not on its way anywhere.
  const shippingState = disputable && order.needsFulfilment
  // A split order says where each seller's share stands under that seller's lines (LIVE-705). If the
  // shares could not be read, the order's roll-up line below stands in for them.
  const byShare = order.fundsFlow === 'separate' && order.sellerFulfilments
    ? new Map(order.sellerFulfilments.map((s) => [sellerNameKey(s.seller), s]))
    : null
  const canMessage = messaging && orderIsMessageable(order.status)
  /** The seller key a line group messages: the group's own on a split order, the one seller otherwise. */
  const messageKey = (g: { key: string; items: Line[] }): string | null => {
    if (g.key !== 'all') return g.key === 'unknown' ? null : g.key
    const seller = g.items.find((it) => it.seller)?.seller
    return seller ? sellerNameKey(seller) : null
  }
  const pill = orderPill(order, dispute)
  const first = order.items[0]
  const title = first ? (order.items.length > 1 ? `${first.title} and ${order.items.length - 1} more` : first.title) : 'Order'
  const step = shipStep(order.fulfillmentStatus)
  return (
    <article className="mk-order">
      <div className="mk-order-h">
        <div className="mk-order-hd">
          <h2 className="mk-order-t">{title}</h2>
          <p className="mk-order-m">
            {when} · {usd(order.amountCents, order.currency)} · Order {order.id.slice(0, 8).toUpperCase()}
          </p>
        </div>
        <span className={pill.tone ? `mk-pill ${pill.tone}` : 'mk-pill'}>{pill.label}</span>
      </div>
      {!!order.partialRefundCents && (
        <p className="mk-order-m">Partial refund · {usd(order.partialRefundCents, order.currency)} returned · {usd(order.amountCents - order.partialRefundCents, order.currency)} remaining</p>
      )}
      {shippingState && order.ships && !byShare ? (
        <ol className="mk-order-steps" aria-label="Where it stands">
          {['Paid', 'Shipped', 'Delivered'].map((label, i) => (
            <li key={label} className={i < step ? 'on' : undefined}>
              {label}
            </li>
          ))}
        </ol>
      ) : null}
      {lineGroups(order, names).map((g) => (
        <div key={g.key} data-order-seller={g.label ? g.key : undefined} className="mk-order-group">
          {g.label && <p className="mk-order-from">From {g.label}</p>}
          <ul className="mk-order-lines">
            {g.items.map((it) => (
              <li key={it.id} className="flex-wrap">
                <span>
                  {it.title}
                  {it.qty > 1 && <span className="mk-order-qty"> × {it.qty}</span>}
                </span>
                <span>{usd(it.subtotalCents, order.currency)}</span>
                {disputable && it.productId && (
                  <span className="basis-full">
                    <OrderReviewButton productId={it.productId} title={it.title} mine={reviews.get(it.productId) ?? null} />
                  </span>
                )}
              </li>
            ))}
          </ul>
          {byShare && disputable && orderNeedsFulfilment(g.items.map((it) => it.productKind)) && byShare.get(g.key) && (
            <ShippingLine status={byShare.get(g.key)!.fulfillmentStatus} f={byShare.get(g.key)!.fulfilment} />
          )}
          {canMessage && messageKey(g) && <OrderMessageButton orderId={order.id} sellerKey={messageKey(g)!} sellerLabel={names.get(g.key) ?? null} />}
        </div>
      ))}
      {shippingState && !byShare && <ShippingLine status={order.fulfillmentStatus} f={order.fulfilment} />}
      {disputable && <HandoverLines deliveries={deliveries} />}
      <div className="mk-order-total">
        <span>Total</span>
        <span>{usd(order.amountCents, order.currency)}</span>
      </div>
      {(disputable || dispute) && (
        <div className="mk-order-actions">
          <DisputeButton
            orderId={order.id}
            existing={dispute ? { id: dispute.id, status: dispute.status } : null}
          />
        </div>
      )}
    </article>
  )
}

/** Orders per step of "Show older orders". */
const STEP = 50

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; booked?: string; session_id?: string; view?: string; page?: string; show?: string }>
}) {
  const params = await searchParams
  const profileId = await getMyProfileId()
  if (!profileId) redirect(params.view === 'giving' ? '/sign-in?next=%2Forders%3Fview%3Dgiving' : '/sign-in?next=/orders')
  if (params.view === 'giving' && !params.session_id) return <MyGifts profileId={profileId} page={params.page} />
  if (params.view === 'library' && !params.session_id) redirect('/apps/listen')
  const justPaid = params.ok === '1'
  const justBooked = params.booked === '1'

  // SCAN-711: hosted Checkout lands here with ?ok=1&session_id=cs_… BEFORE the webhook has usually
  // arrived, and the list hides pending rows, so a buyer who had just been charged read "No orders
  // yet" with no confirmation. Settle the session on the way in, the same backstop the on-page form
  // runs (settleCommerceOrderAction): rate-limited per IP, fails open when the limiter is unwired
  // because this runs after a successful charge, and never fatal, since the webhook still owes the
  // order. The flip is guarded by status = pending, so a second visit is a no-op.
  const sessionId = params.session_id ?? ''
  if (sessionId.startsWith('cs_')) {
    const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    if (await rateLimitOk('settle_commerce_order', ip, 30, '1 m', { whenUnconfigured: 'allow' })) {
      try {
        await recordCommerceOrderFromSessionId(sessionId)
      } catch (e) {
        console.error('[orders] settle on return failed; the webhook still owes the order', { sessionId, e })
      }
    }
  }
  const show = showCount(params.show, STEP)
  // One extra row answers "is there more".
  const found = await listOrdersForBuyer(profileId, { limit: show + 1 })
  const orders = found.slice(0, show)
  const moreHref = showMoreHref('/orders', {}, show, STEP, found.length > show)
  const messaging = cartEnabled()
  const [disputes, names, tickets, reviews, handovers] = await Promise.all([
    disputesForOrders(orders.map((o) => o.id)),
    // Seller names only for split orders, the one card that labels its lines by seller.
    sellerNames(orders.filter((o) => o.fundsFlow === 'separate').flatMap((o) => o.items.flatMap((it) => (it.seller ? [it.seller] : [])))),
    // Event tickets live in event_tickets, not commerce_orders (SCAN-884), so they are read beside them.
    listMyEventTickets(profileId),
    // The buyer's own reviews of what they bought, so each line offers "Edit your review" (LIVE-3316).
    myReviewsFor(profileId, orders.flatMap((o) => o.items.flatMap((it) => (it.productId ? [it.productId] : [])))),
    // Downloads and links on paid digital orders, signed afresh on every visit (SCAN-1495).
    deliveriesForOrders(
      orders
        .filter((o) => (o.status === 'paid' || o.status === 'fulfilled') && o.items.some((it) => it.productKind === 'digital'))
        .map((o) => o.id),
    ),
  ])

  const count = orders.length + tickets.length

  // The redesign's orders (design_handoff_marketplace_redesign §6): one card per order on the member kit.
  return (
    <MembersBody className="fqm-market mk-history">
      <MemberHead
        kicker="Orders"
        title={<>What you&apos;ve <span className="serif">picked up.</span></>}
        meta={
          count > 0
            ? found.length > show
                ? `Your latest ${count} orders. Receipts are in your email too.`
                : `${count} ${count === 1 ? 'order' : 'orders'}. Receipts are in your email too.`
            : "Everything you've bought: event tickets, the Market and the Frequency Store."
        }
      />
      <Link href="/orders?view=giving" className="btn txt">My donations</Link>
      <Link href="/apps/listen" className="btn txt">Open my digital library</Link>
      {(justPaid || justBooked) && (
        <div role="status" className="mk-cnote ok">
          {justBooked ? 'You’re booked. Your booking is below.' : 'Payment received. Your order is below.'}
        </div>
      )}
      {tickets.length > 0 && (
        <section className="mk-orders" aria-labelledby="orders-tickets">
          <h2 id="orders-tickets" className="mk-orders-h">
            Event tickets
          </h2>
          {tickets.map((t) => (
            <TicketCard key={t.id} ticket={t} />
          ))}
        </section>
      )}
      {orders.length === 0 && tickets.length > 0 ? null : orders.length === 0 ? (
        <EmptyState
          icon={Receipt}
          variant="first-use"
          title="No orders yet."
          description="When you buy from the Market or the Frequency Store, your orders show up here."
          action={
            <Link href="/market" className="btn pa">
              Browse the Market
            </Link>
          }
        />
      ) : (
        <section className="mk-orders" aria-label="Orders">
          {tickets.length > 0 ? <h2 className="mk-orders-h">Orders</h2> : null}
          {orders.map((o) => (
            <OrderCard key={o.id} order={o} dispute={disputes.get(o.id) ?? null} names={names} messaging={messaging} reviews={reviews} deliveries={handovers.get(o.id) ?? []} />
          ))}
          {moreHref && (
            <Link href={moreHref} scroll={false} className="btn sm">
              Show older orders
            </Link>
          )}
        </section>
      )}
    </MembersBody>
  )
}

/** One paid event ticket: the event, its date, the seats and what it cost (SCAN-884). */
function TicketCard({ ticket }: { ticket: MyTicket }) {
  const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: ticket.currency }).format(ticket.amountCents / 100)
  return (
    <article className="mk-order">
      <div className="mk-order-h">
        <div className="mk-order-hd">
          {ticket.event ? (
            <Link href={`/events/${ticket.event.slug}`} className="mk-order-t">
              {ticket.event.title}
            </Link>
          ) : (
            <span className="mk-order-t">Event ticket</span>
          )}
          <p className="mk-order-m">
            {ticket.event ? formatEventDate(ticket.event.startsAt) : null}
            {ticket.event ? ' · ' : null}
            {ticket.qty} {ticket.qty === 1 ? 'ticket' : 'tickets'} · {amount}
          </p>
        </div>
        <span className={ticket.refunded || ticket.onHold ? 'mk-pill muted' : 'mk-pill accent'}>{ticket.refunded ? 'Refunded' : ticket.onHold ? 'On hold' : 'Booked'}</span>
      </div>
      {ticket.onHold && <p className="mk-order-m">Your bank is reviewing this payment. The ticket will not open the door until the bank decides.</p>}
    </article>
  )
}
