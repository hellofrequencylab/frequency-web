import Link from 'next/link'
import { SEARCH_PAGES, ordersHref, type OrdersQuery } from '@/lib/commerce/orders-view'
import type { CommerceOrder } from '@/lib/commerce/orders'
import type { SpaceSale } from '@/lib/commerce/space-sales'

type Props = { base: string; query: OrdersQuery; orders: CommerceOrder[]; sales: SpaceSale[] }

/** A review of the loaded window. Never derive account-wide totals from one page.
 * A search reads a group of pages, so translate the current unfiltered page
 * before looking up a reference in the archive. */
export function SalesReview({ base, query, orders, sales }: Props) {
  const page = query.q ? query.page : Math.ceil((query.page ?? 1) / SEARCH_PAGES)
  const entries: { id: string; label: string; scope: 'orders' | 'donations' }[] = []
  for (const order of orders) {
    const label = order.share?.reversalPendingCents ? 'Payout reversal pending'
      : order.share?.transferStatus === 'failed' ? 'Delayed payout'
        : order.partialRefundCents ? 'Partial refund' : null
    if (label) entries.push({ id: order.id, label, scope: 'orders' })
  }
  for (const gift of sales) {
    if (gift.kind !== 'donation') continue
    const label = gift.ledgerPending ? 'Donation ledger pending' : gift.receiptNeedsAttention ? 'Check donation notices' : null
    if (label) entries.push({ id: gift.id, label, scope: 'donations' })
  }
  if (!entries.length) return null
  return (
    <details className="rounded-card border border-border bg-surface p-4 text-body-sm">
      <summary className="cursor-pointer font-semibold text-text">Payments to review · {entries.length}</summary>
      <p className="mt-2 text-muted">From the loaded sales before filters. Open a record to check it. A delayed payout or receipt does not require a second refund.</p>
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {entries.map(entry => (
          <li key={entry.scope + entry.id}>
            <Link className="flex min-h-11 items-center underline" prefetch={false}
              href={ordersHref(base, query, { q: entry.id, view: 'all', page, source: entry.scope })}>
              {entry.label} · #{entry.id.slice(0, 8)}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
