import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { FocusTemplate } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { getCallerProfile } from '@/lib/auth'
import { loadHealthPayOrder } from '@/lib/commerce/health-pay'
import { formatPriceCents } from '@/lib/commerce/types'
import { HealthPayForm } from './pay-form'

// PAY FOR A HEALTH-LINE ORDER (LIVE-4985). Health, holistic and supplement products never go through
// Stripe (lib/commerce/providers/index.ts routeCart). createCommerceCheckout writes the pending order and
// sends the buyer here: one page that lists what they are buying, takes the shipping address when it
// ships, and hands them to the Space's OWN gateway (OpenNode Bitcoin today; NMI card with LIVE-4984).
// The order settles from the gateway's webhook (app/api/webhooks/opennode), never from this page.
//
// Focus shell: a single task. Buyer only; anyone else gets a 404, so an order id leaks nothing.

export const metadata = { title: 'Pay for your order', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function HealthPayPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { orderId } = await params
  const caller = await getCallerProfile()
  if (!caller) redirect(`/sign-in?next=${encodeURIComponent(`/orders/pay/${orderId}`)}`)
  const order = await loadHealthPayOrder(orderId, caller.id)
  if (!order) notFound()
  const justPaid = (await searchParams).paid === '1'
  const total = formatPriceCents(order.amountCents, order.currency)
  const from = order.spaceName ? `From ${order.spaceName}` : undefined

  if (order.status !== 'pending' || justPaid) {
    const paid = order.status === 'paid' || order.status === 'fulfilled'
    return (
      <FocusTemplate title={paid ? 'Paid. Thank you.' : justPaid ? 'Payment on its way' : 'This order is closed'} description={from} width="narrow">
        <p className="text-body-sm text-muted">
          {paid
            ? 'Your receipt is in your email and your order is in Orders.'
            : justPaid
              ? 'Bitcoin payments take a few minutes to confirm. Your receipt arrives by email as soon as it does, and the order shows in Orders.'
              : 'It is no longer waiting for payment. Add the items to your cart again to start a new order.'}
        </p>
        <Link href="/orders" className={`mt-4 inline-block ${buttonClasses('secondary', 'sm')}`}>
          Go to Orders
        </Link>
      </FocusTemplate>
    )
  }

  return (
    <FocusTemplate title="Pay for your order" description={from} width="narrow">
      <ul className="mb-4 divide-y divide-border rounded-card border border-border bg-surface">
        {order.lines.map((l, i) => (
          <li key={i} className="flex items-center justify-between gap-3 px-4 py-2 text-body-sm">
            <span className="text-text">
              {l.title}
              {l.qty > 1 ? ` × ${l.qty}` : ''}
            </span>
            <span className="text-muted">{formatPriceCents(l.subtotalCents, order.currency)}</span>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 px-4 py-2 text-body-sm font-semibold text-text">
          <span>Total</span>
          <span>{total}</span>
        </li>
      </ul>
      {order.providers.length === 0 ? (
        <p className="text-body-sm text-muted">This shop cannot take payment for these items right now. Please try again later.</p>
      ) : (
        <HealthPayForm orderId={order.id} needsShipping={order.needsShipping} providers={order.providers} />
      )}
    </FocusTemplate>
  )
}
