'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { ShoppingBag } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import Link from 'next/link'
import { Input, Label } from '@/components/ui/field'
import { startCheckoutAction, startGuestCheckoutAction, settleCommerceOrderAction } from './commerce-actions'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { OrderHandover } from '@/components/marketplace/order-handover'
import type { OrderDelivery } from '@/lib/commerce/digital-delivery'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { trackClient } from '@/components/analytics/track-provider'

// Buy control for a commerce product (maker / shop). Calls the checkout action and takes the card
// RIGHT HERE (LIVE-359) or, when the on-page form cannot be offered, hands off to Stripe Checkout;
// surfaces the friendly error inline when payments aren't on yet (billing off) or the seller isn't
// payout-ready.
export function BuyButton({
  productId,
  variantId,
  label = 'Buy now',
  disabled = false,
  priceLabel,
  doneTitle = 'Order placed.',
  doneBody = 'A receipt is on its way to your email. You can follow the order from Orders.',
  doneHref,
  doneExtra,
  triggerClassName,
  layer = false,
}: {
  productId: string
  /** Optional selected variant (Etsy-Grade Phase 2). Passed through to checkout. */
  variantId?: string | null
  /** Discovery classification is not a prop (LIVE-220). `proxy.ts` stamps an httpOnly cookie
   *  on `/market/<id>` and `/journeys/<slug>`; checkout reads that. `/store/[id]` is never
   *  stamped, so a seller's own link stays `self` at 0%. `classifyOrderSource` still runs the
   *  self-scan and the ADR-913 relationship check ABOVE the stamp, so an existing
   *  follower/member/CRM contact is still 0%. */
  label?: string
  disabled?: boolean
  /** Shown on the card form so the amount stays beside the fields the buyer is filling in. */
  priceLabel?: string
  /** What the confirmation says. Defaults are order copy; a Journey passes enrolment copy. */
  doneTitle?: string
  doneBody?: string
  /** Where the confirmation's close control goes. Defaults to reloading this page so it re-renders
   *  showing what was just bought; a Journey passes `/journeys/<slug>/learn` so the buyer lands in
   *  the thing they paid for rather than back on the sales page. */
  doneHref?: string
  /** Drawn under the confirmation, after what was delivered: the course page's next step (lib/courses/boc-ladder.ts). */
  doneExtra?: ReactNode
  /** The Marketplace listing panel draws the kit's full-width pill (design_handoff_marketplace_redesign §4). */
  triggerClassName?: string
  /** Open the card form as the Marketplace's checkout layer; the trigger goes quiet ("Paying below")
   *  while it is open (design_handoff_marketplace_redesign §4, states 4 and 5). */
  layer?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [collectShipping, setCollectShipping] = useState(false)
  // What a digital order hands over, shown in the confirmation (SCAN-1463).
  const [deliveries, setDeliveries] = useState<OrderDelivery[]>([])
  // THE GUEST DOOR (SCAN-1462): a signed-out buyer pays with just an email, like an event ticket.
  // The address is where the receipt (and a download, link or gift card code) is sent.
  const [guest, setGuest] = useState(false)
  const [email, setEmail] = useState('')
  const [company, setCompany] = useState('')
  const [signInHref, setSignInHref] = useState('/sign-in')

  async function buy() {
    if (pending || clientSecret || disabled) return
    setError(null)
    trackClient('commerce.checkout_started', { kind: 'commerce_order' })
    warmStripeBrowser()
    const res = await startCheckoutAction(productId, variantId)
    // 🔴 A SIGNED-OUT BUYER IS SENT SOMEWHERE, not told to go somewhere. The server cannot build
    // this URL -- it sees no calling path -- so the return leg is appended here, from the page the
    // buyer is actually reading. Without it this branch printed "Sign in to buy." and stopped,
    // which on a paid Journey is the whole signed-out path.
    if (res.signInRequired) {
      // SCAN-1462: open the email field instead of leaving the page. Signing in stays one tap away.
      const back = `${window.location.pathname}${window.location.search}`
      setSignInHref(`/sign-in?next=${encodeURIComponent(back)}`)
      setGuest(true)
      return
    }
    handOff(res)
  }

  /** Mount the on-page form, or follow a hosted URL, or say why not. */
  function handOff(res: { clientSecret?: string; sessionId?: string; collectShipping?: boolean; url?: string; error?: string }) {
    // Branch on what CAME BACK, never on what was asked for: the server declines the on-page path
    // whenever it cannot be honoured, and the url branch catches that.
    if (res.clientSecret) {
      setSessionId(res.sessionId ?? null)
      setCollectShipping(!!res.collectShipping)
      setClientSecret(res.clientSecret)
    } else if (res.url) window.location.href = res.url
    else setError(res.error ?? 'Could not start checkout.')
  }

  async function buyAsGuest(e: React.FormEvent) {
    e.preventDefault()
    if (pending || clientSecret || disabled) return
    setError(null)
    warmStripeBrowser()
    const res = await startGuestCheckoutAction({ productId, variantId, email, company })
    if (!res.clientSecret && !res.url && !res.error) return // honeypot: claim nothing
    if (res.clientSecret || res.url) setGuest(false)
    handOff(res)
  }

  /** The LAST line of defence: if the form cannot mount or confirm, ask again and take the URL.
   *  A commerce retry writes a SECOND pending order; the first is swept by the
   *  `checkout.session.expired` arm this path already has (abandonCommerceOrderFromSession). */
  function fallBackToHosted() {
    setClientSecret(null)
    setSessionId(null)
    setError('Opening secure checkout…')
    start(async () => {
      const guestRetry = guest || !!email
      const res = guestRetry
        ? await startGuestCheckoutAction({ productId, variantId, email, forceHosted: true })
        : await startCheckoutAction(productId, variantId, { forceHosted: true })
      if (res.url) window.location.href = res.url
      else {
        setGuest(guestRetry)
        setError(res.error ?? 'Could not start checkout. Please try again.')
      }
    })
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending || disabled || !!clientSecret || guest}
        className={layer && clientSecret ? `${triggerClassName ?? ''} fq-co-quiet` : (triggerClassName ?? buttonClasses('primary', 'md'))}
        onClick={() => start(buy)}
        onPointerEnter={warmStripeBrowser}
        onFocus={warmStripeBrowser}
        onTouchStart={warmStripeBrowser}
      >
        <ShoppingBag className="h-4 w-4" aria-hidden />
        {pending ? 'Starting…' : layer && clientSecret ? 'Paying below' : label}
      </button>
      {guest && !clientSecret && (
        <form onSubmit={(e) => start(() => buyAsGuest(e))} className="mt-3 space-y-2">
          <Label htmlFor={`guest-email-${productId}`}>Your email</Label>
          <Input
            id={`guest-email-${productId}`}
            type="email"
            autoComplete="email"
            disabled={pending || disabled}
            inputMode="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {/* Honeypot: hidden from sight, the accessibility tree and tab order. */}
          <Input
            variant="seamless"
            type="text"
            name="company"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
          <p className="text-meta text-muted">Your receipt and anything you buy are sent here. No account needed.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={pending || disabled} className={buttonClasses('primary', 'md')}>
              {pending ? 'Starting…' : 'Continue to payment'}
            </button>
            <Link href={signInHref} className="text-body-sm text-muted underline-offset-2 hover:underline">
              Sign in instead
            </Link>
          </div>
        </form>
      )}
      {error && <p className="mt-2 text-body-sm text-warning">{error}</p>}
      {clientSecret && (
        <div className="mt-3">
          <CheckoutPanel
            layer={layer}
            clientSecret={clientSecret}
            priceLabel={priceLabel}
            collectShipping={collectShipping}
            onFellBack={fallBackToHosted}
            // 🔴 SETTLE FROM OUR OWN SUCCESS HANDLER. `confirm({ redirect: 'if_required' })` means
            // the card path never navigates, so the success URL's reconcile never runs and the
            // webhook was the only thing that could flip this order to `paid` -- and, for a
            // Journey, the only thing that grants the enrolment. The panel waits for this before
            // it says the purchase is done, so the confirmation is true when it appears. It can
            // never fail the payment: a rejection is logged and the confirmation shows anyway.
            onPaid={sessionId ? async () => {
              const r = await settleCommerceOrderAction(sessionId)
              if (r.deliveries?.length) setDeliveries(r.deliveries)
            } : undefined}
            doneExtra={deliveries.length || doneExtra ? <>{deliveries.length ? <OrderHandover deliveries={deliveries} /> : null}{doneExtra}</> : undefined}
            // Closing after a completed payment either lands the buyer in what they bought, or
            // reloads so this page re-renders showing it.
            onClose={() => {
              if (doneHref) router.push(doneHref)
              else window.location.reload()
            }}
            doneTitle={doneTitle}
            // A guest has no Orders page yet: name the address everything was sent to instead.
            doneBody={email && !doneHref ? `A receipt is on its way to ${email}. Sign in with that address any time to see the order.` : doneBody}
          />
        </div>
      )}
    </div>
  )
}
