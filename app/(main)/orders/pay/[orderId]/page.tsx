import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { FocusTemplate } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { getCallerProfile } from '@/lib/auth'
import { loadHealthPayOrder } from '@/lib/commerce/health-pay'
import { formatPriceCents } from '@/lib/commerce/types'
import { COLLECTJS_SRC } from '@/lib/commerce/providers/nmi'
import { HealthPayForm } from './pay-form'

// PAY FOR A HEALTH-LINE ORDER (LIVE-4985). Health, holistic and supplement products never go through
// Stripe (lib/commerce/providers/index.ts routeCart). createCommerceCheckout writes the pending order and
// sends the buyer here: one page that lists what they are buying, takes the shipping address when it
// ships, and pays on the Space's OWN gateway: Bitcoin on OpenNode's hosted page, or card in NMI's
// Collect.js fields right here (LIVE-4984). Bitcoin settles from app/api/webhooks/opennode; a card settles
// as soon as NMI approves the sale, with app/api/webhooks/nmi as the backstop. An ordinary order the buyer
// chose to pay with PayPal or Venmo (LIVE-4992) shows PayPal's own buttons instead, on the Space's own
// PayPal account, settled on capture with app/api/webhooks/paypal as the backstop.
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
              ? 'Your payment is confirming. Bitcoin, and some PayPal payments, take a few minutes. Your receipt arrives by email as soon as it is done, and the order shows in Orders.'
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
        <HealthPayForm
          orderId={order.id}
          needsShipping={order.needsShipping}
          providers={order.providers}
          card={order.nmiTokenizationKey ? { src: COLLECTJS_SRC, tokenizationKey: order.nmiTokenizationKey } : null}
          paypal={order.paypal}
          currency={order.currency}
        />
      )}
    </FocusTemplate>
  )
}
