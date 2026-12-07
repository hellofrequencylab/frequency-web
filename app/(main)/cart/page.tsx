import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ShoppingCart } from 'lucide-react'
import { MembersBody } from '@/components/frequency/members/shared/members-body'
import { MemberHead } from '@/components/frequency/members/shared/member-head'
import '@/app/themes/active/members-market'
import { EmptyState } from '@/components/ui/empty-state'
import { CartSellers } from '@/components/marketplace/cart-sellers'
import { getMyProfileId } from '@/lib/auth'
import { CartCheckout } from '@/components/marketplace/cart-checkout'
import { cartCheckoutEnabled } from '@/lib/commerce/cart-checkout-flag'
import { cartEnabled } from '@/lib/commerce/cart-flag'
import { loadCartView } from '@/lib/commerce/cart-load'
import { sellerNames } from '@/lib/commerce/orders'

// Your cart (DEF-ETSY P5). Dark until COMMERCE_CART_ENABLED is set: the page answers 404, like any route that
// does not exist yet. It lists the saved lines with today's price read fresh from the product rows, says plainly
// what is no longer for sale, lays the lines out by seller and says what checkout will do, and changes only the saved lines. Paying for it sits behind its own switch, COMMERCE_CART_CHECKOUT_ENABLED.

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Your cart' }

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100)

/** Subtotal plus shipping, per currency (DEF-ETSY P3). */
function addTotals(...lists: { currency: string; cents: number }[][]): { currency: string; cents: number }[] {
  const by = new Map<string, number>()
  for (const t of lists.flat()) by.set(t.currency.toLowerCase(), (by.get(t.currency.toLowerCase()) ?? 0) + t.cents)
  return [...by].map(([currency, cents]) => ({ currency, cents }))
}

export default async function CartPage() {
  if (!cartEnabled()) notFound()
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in?next=/cart')

  const view = await loadCartView(profileId)
  // Names are decoration: sellerNames answers an empty map on a failed read and each seller falls back to a plain label.
  const names = await sellerNames(view.checkout.sellers)
  const dropped = view.removed.length
  const reduced = view.reduced.length

  const sellerCount = view.checkout.sellers.length
  const shipping = view.shipping.totals.length > 0
  const priceLabel = view.totals.length === 1 ? money(view.totals[0].cents, view.totals[0].currency) : undefined
  // The Pay button names the amount only when it is the amount charged: an estimated shipping line
  // is settled on the payment page, so that cart reads "Check out" instead of a figure.
  const totalLabel = !shipping
    ? priceLabel
    : view.shipping.estimate || view.totals.length !== 1
      ? undefined
      : addTotals(view.totals, view.shipping.totals).map((t) => money(t.cents, t.currency))[0]

  // The redesign's cart (design_handoff_marketplace_redesign §5): seller groups on the left and a
  // "Before you pay" glass summary on the right, with the on-page checkout layer opening inside it.
  return (
    <MembersBody className="fqm-market">
      <MemberHead
        kicker="Cart"
        title={<>Ready when <span className="serif">you are.</span></>}
        meta="Saved from the Market. Prices are checked again when you pay."
      />
      {dropped > 0 || reduced > 0 ? (
        <div role="status" className="mk-cnote">
          {dropped > 0 ? `${dropped === 1 ? 'One item is' : `${dropped} items are`} no longer for sale and left out. ` : ''}
          {reduced > 0 ? `${reduced === 1 ? 'One line was' : `${reduced} lines were`} lowered to what is in stock.` : ''}
        </div>
      ) : null}

      {view.lines.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          variant="first-use"
          title="Your cart is empty."
          description="Add something from the Market and it waits for you here."
          action={
            <Link href="/market" className="btn pa">
              Browse the Market
            </Link>
          }
        />
      ) : (
        <div className="mk-cart">
          <CartSellers view={view} names={names} />
          <aside className="mk-csum" aria-labelledby="cart-summary">
            <h2 id="cart-summary" className="mk-csum-t">
              Before you pay
            </h2>
            <dl className="mk-csum-rows">
              {view.totals.map((t) => (
                <div key={t.currency} className="mk-csum-row">
                  <dt>Items</dt>
                  <dd>{money(t.cents, t.currency)}</dd>
                </div>
              ))}
              {view.shipping.totals.map((t) => (
                <div key={`ship-${t.currency}`} data-cart-shipping={t.cents} className="mk-csum-row">
                  <dt>
                    {view.shipping.estimate ? 'Estimated shipping' : 'Shipping'}
                    {sellerCount > 1 ? `, ${sellerCount} sellers` : ''}
                  </dt>
                  <dd>{money(t.cents, t.currency)}</dd>
                </div>
              ))}
              {shipping
                ? addTotals(view.totals, view.shipping.totals).map((t) => (
                    <div key={`total-${t.currency}`} className="mk-csum-row total">
                      <dt>{view.shipping.estimate ? 'Estimated total' : 'Total'}</dt>
                      <dd>{money(t.cents, t.currency)}</dd>
                    </div>
                  ))
                : null}
            </dl>
            <p className="mk-csum-note">
              {shipping
                ? "Shipping is estimated from each seller's rates until your address is known."
                : 'Shipping and fees are added when you pay.'}
            </p>
            {cartCheckoutEnabled() && !view.checkout.blocked ? <CartCheckout priceLabel={totalLabel} /> : null}
          </aside>
        </div>
      )}
    </MembersBody>
  )
}
