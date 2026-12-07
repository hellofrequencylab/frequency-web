import Link from 'next/link'
import { CartLineControls } from '@/components/marketplace/cart-line-controls'
import type { CartBlock } from '@/lib/commerce/cart-plan'
import type { CartView, CartViewLine } from '@/lib/commerce/cart-view'

// The saved cart, laid out by who sells what (DEF-ETSY P5 slice 6, /cart). Each seller's lines sit under
// that seller's name with a subtotal, and the buyer is told before paying what checkout will do: that
// several sellers are paid in one go, that an address is asked for on the secure payment page, or that
// this cart cannot be paid as it stands and what to take out. Display only: the plan it reads
// (lib/commerce/cart-plan.ts) asks the same seams the checkout door asks, and the door still decides.

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100)

/** The one sentence for a cart the door would refuse, said before the buyer presses anything. */
const CART_BLOCK_COPY: Record<CartBlock, string> = {
  mixed_currency:
    'These items are priced in different currencies, and a cart pays in one. Remove the items in one currency, check out, then come back for the rest.',
  store_with_others:
    'Frequency Store items check out on their own. Remove the Store items or the others, check out, then come back for the rest.',
  contact_only:
    'One seller here takes contact only. Open their listing to message them, and remove it from your cart to check out the rest.',
  shipping_not_charged:
    'A seller here charges shipping, and checkout cannot add it yet. Your cart is saved for when it can.',
}

/** The name a seller is shown under: the Store, the looked-up name, or a plain fallback. */
function cartSellerName(
  seller: { kind: string; profileId: string | null; spaceId: string | null },
  names: ReadonlyMap<string, string>,
): string {
  if (seller.kind === 'platform') return 'Frequency Store'
  const name = names.get(seller.kind === 'space' ? `space:${seller.spaceId}` : `profile:${seller.profileId}`)
  return name ?? (seller.kind === 'space' ? 'A Space shop' : 'A member')
}

function Line({ l }: { l: CartViewLine }) {
  return (
    <li data-cart-line={l.key} className="mk-cline">
      {l.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- storage URL already resolved by the catalog
        <img src={l.image} alt="" className="mk-cline-thumb" />
      ) : (
        <span className="mk-cline-thumb" aria-hidden />
      )}
      <div className="mk-cline-body">
        <Link href={`/market/${l.productId}`} className="mk-cline-t">
          {l.title}
        </Link>
        <p className="mk-cline-m">
          {l.variantName ? `${l.variantName} · ` : ''}
          {money(l.unitCents, l.currency)} each
        </p>
        <CartLineControls lineKey={l.key} qty={l.qty} max={l.max} title={l.title} />
      </div>
      <span className="mk-cline-total">{money(l.lineCents, l.currency)}</span>
    </li>
  )
}

export function CartSellers({ view, names }: { view: CartView; names: ReadonlyMap<string, string> }) {
  const byKey = new Map(view.lines.map((l) => [l.key, l]))
  const { sellers, blocked, needsShipping } = view.checkout
  const many = sellers.length > 1
  return (
    <div className="mk-cgroups">
      {blocked ? (
        <p role="status" data-cart-blocked={blocked} className="mk-cnote warn">
          {CART_BLOCK_COPY[blocked]}
        </p>
      ) : many ? (
        <p role="status" data-cart-sellers={sellers.length} className="mk-cnote">
          {sellers.length} sellers are in this cart. You pay once, and each seller sends their own items.
        </p>
      ) : null}
      {sellers.map((s) => {
        const name = cartSellerName(s, names)
        return (
          <section key={s.key} data-cart-seller={s.key} className="mk-cgroup">
            <div className="mk-cgroup-h">
              <span className="mk-av" aria-hidden>
                {name.charAt(0).toUpperCase()}
              </span>
              <h2 className="mk-cgroup-t">Sold by {name}</h2>
              {many ? <span className="mk-cgroup-sum">{s.totals.map((t) => money(t.cents, t.currency)).join(' + ')}</span> : null}
            </div>
            {s.contactOnly ? <p className="mk-cgroup-note">Contact only. Message this seller to arrange payment and pickup.</p> : null}
            <ul className="mk-clines">
              {s.lineKeys.map((k) => {
                const l = byKey.get(k)
                return l ? <Line key={k} l={l} /> : null
              })}
            </ul>
          </section>
        )
      })}
      {needsShipping && !blocked ? (
        <p data-cart-shipping className="mk-cgroup-note">
          Something here ships. You enter your address on the secure payment page.
        </p>
      ) : null}
    </div>
  )
}
