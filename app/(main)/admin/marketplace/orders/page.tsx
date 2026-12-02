import { Receipt } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'
import {
  listAllOrders,
  orderStatusCounts,
  sellerNameKey,
  sellerNames,
  shareView,
  splitShareFulfilments,
  type CommerceOrder,
  type ShareFulfilment,
} from '@/lib/commerce/orders'
import { listOrderTransfers, type OrderTransfer } from '@/lib/commerce/transfers'
import { OrderFulfilmentControl } from '@/components/marketplace/order-fulfilment-control'
import { OrderTransferLedger } from '@/components/marketplace/order-transfer-ledger'
import { refundOrderAction, retryOrderTransferAction, setOrderFulfillmentAction, setShareFulfillmentAction } from '../actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Orders · Admin' }

function usd(cents: number, currency = 'usd') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100)
}

const OWNER_LABEL: Record<string, string> = { platform: 'Shop', profile: 'Maker', space: 'Space', split: 'Split' }

/** A split order's transfer rows, or null when the ledger could not be read (shown as such, never as
 *  "no transfers"). Only split orders are asked; a destination order has no rows and no section. */
async function transfersFor(orders: CommerceOrder[]): Promise<Map<string, OrderTransfer[] | null>> {
  const split = orders.filter((o) => o.fundsFlow === 'separate')
  const entries = await Promise.all(
    split.map(async (o): Promise<[string, OrderTransfer[] | null]> => {
      try {
        return [o.id, await listOrderTransfers(o.id)]
      } catch (err) {
        console.error('[admin orders] transfer ledger unreadable', { orderId: o.id, error: err instanceof Error ? err.message : String(err) })
        return [o.id, null]
      }
    }),
  )
  return new Map(entries)
}

function OrderRow({
  o,
  transfers,
  shares,
  names,
}: {
  o: CommerceOrder
  /** Present only for a split order (LIVE-624): its transfer ledger, or null when unreadable. */
  transfers?: OrderTransfer[] | null
  /** Present only for a split order (LIVE-705): where each seller's share stands. */
  shares?: ShareFulfilment[]
  names: Map<string, string>
}) {
  const when = new Date(o.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const refundable = o.status === 'paid' || o.status === 'fulfilled'
  // Frequency is the seller on a Store order, so the operator holds its door; a Space's or a maker's
  // order shows where it stands and nothing more (their console is the door, LIVE-606).
  const platformOrder = o.ownerKind === 'platform'
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3">
      <div className="min-w-0 grow">
        <p className="truncate text-body-sm text-text">
          {o.items.map((it) => `${it.title}${it.qty > 1 ? ` ×${it.qty}` : ''}`).join(', ') || 'Order'}
        </p>
        <p className="text-meta text-subtle">
          {OWNER_LABEL[o.ownerKind] ?? o.ownerKind} · {when} · <span className="uppercase tracking-wide">{o.status}</span>
        </p>
        {o.fundsFlow === 'separate' ? (
          // Each seller ships their own share, so a split order carries one door per share, and an
          // operator can move any of them (LIVE-705, ADR-1652).
          (shares ?? []).map((s) => (
            <OrderFulfilmentControl
              key={s.shareId}
              order={shareView(o, s.seller, s.fulfillmentStatus, s.fulfilment)}
              action={setShareFulfillmentAction.bind(null, o.id, s.shareId)}
              label={names.get(sellerNameKey(s.seller)) ?? (s.seller.kind === 'space' ? 'A Space' : 'A maker')}
            />
          ))
        ) : (
          <OrderFulfilmentControl
            order={o}
            action={platformOrder ? setOrderFulfillmentAction.bind(null, o.id) : undefined}
            readOnly={!platformOrder}
          />
        )}
        {o.fundsFlow === 'separate' && (
          <OrderTransferLedger
            transfers={transfers ?? null}
            names={names}
            retry={(transferId) => retryOrderTransferAction.bind(null, transferId)}
          />
        )}
      </div>
      <div className="flex items-center gap-3">
        <span className="text-right text-body-sm">
          <span className="font-semibold text-text">{usd(o.amountCents, o.currency)}</span>
          {o.platformFeeCents > 0 && <span className="block text-2xs text-muted">fee {usd(o.platformFeeCents, o.currency)}</span>}
        </span>
        {refundable && (
          <form action={refundOrderAction.bind(null, o.id)}>
            <button type="submit" className={buttonClasses('ghost', 'sm')}>Refund</button>
          </form>
        )}
      </div>
    </div>
  )
}

export default async function MarketplaceOrdersPage() {
  await requireAdmin('admin', { staff: 'platform' })
  const [orders, counts] = await Promise.all([listAllOrders({ limit: 200 }), orderStatusCounts()])
  const [ledgers, shares] = await Promise.all([
    transfersFor(orders),
    splitShareFulfilments(orders.filter((o) => o.fundsFlow === 'separate').map((o) => o.id)),
  ])
  const names = await sellerNames(
    [...ledgers.values()].flatMap((ts) =>
      (ts ?? []).map((t) => ({ kind: t.ownerKind, profileId: t.ownerProfileId, spaceId: t.ownerSpaceId })),
    ),
  )
  // Gross / fees count only CAPTURED money (paid or fulfilled), matching the Space-side spaceEarningsSummary.
  // listAllOrders returns every status, so a `pending` (unpaid checkout), `cancelled`, `failed`, or already
  // `refunded` order must not pad these tiles (the prior `!== refunded && !== failed` filter let pending +
  // cancelled inflate both figures).
  const captured = orders.filter((o) => o.status === 'paid' || o.status === 'fulfilled')
  const gross = captured.reduce((s, o) => s + o.amountCents, 0)
  const fees = captured.reduce((s, o) => s + o.platformFeeCents, 0)

  return (
    <AdminTemplate
      title="Market"
      eyebrow="Platform"
      description="Every commerce order across the Frequency Store, the Market, and Space storefronts. Refund a paid order from here. A split order lists the transfer each seller is owed, and a stuck one can be sent again."
      width="wide"
    >
      <AdminFamilyTabs page="/admin/marketplace/orders" />
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Paid" value={counts.paid ?? 0} />
        <StatCard label="Refunded" value={counts.refunded ?? 0} />
        <StatCard label="Gross" value={usd(gross)} size="sm" />
        <StatCard label="Platform fees" value={usd(fees)} size="sm" />
      </div>

      <AdminSection>
        {orders.length === 0 ? (
          <EmptyState
            variant="first-use"
            icon={Receipt}
            title="No orders yet"
            description="Orders show up here once buyers start checking out. Checkout turns on with billing."
          />
        ) : (
          <div className="space-y-2">
            {orders.map((o) => (
              <OrderRow key={o.id} o={o} transfers={ledgers.get(o.id)} shares={shares.get(o.id)} names={names} />
            ))}
          </div>
        )}
      </AdminSection>
    </AdminTemplate>
  )
}
