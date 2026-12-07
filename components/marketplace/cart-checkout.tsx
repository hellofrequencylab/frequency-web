'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { trackClient } from '@/components/analytics/track-provider'
import { clearCartAction, startCartCheckoutAction } from '@/app/(main)/marketplace/cart-actions'
import { settleCommerceOrderAction } from '@/app/(main)/marketplace/commerce-actions'

// Pay for the saved cart (DEF-ETSY P5, /cart). Same shape as the single-item Buy control: take the card right here,
// or hand off to hosted checkout when the form cannot be offered. The cart is emptied only after the payment
// settles, so closing the form leaves it as it was. A buyer who pays on the hosted page gets the same: the paid
// lines leave the cart when the order is confirmed paid, on the server.
export function CartCheckout({ priceLabel }: { priceLabel?: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [collectShipping, setCollectShipping] = useState(false)

  async function pay() {
    setError(null)
    trackClient('commerce.checkout_started', { kind: 'commerce_order' })
    warmStripeBrowser()
    const res = await startCartCheckoutAction()
    if (res.clientSecret) {
      setSessionId(res.sessionId ?? null)
      setCollectShipping(!!res.collectShipping)
      setClientSecret(res.clientSecret)
    } else if (res.url) window.location.href = res.url
    else {
      setError(res.error ?? 'Could not start checkout.')
      // A refusal can mean the saved cart was just brought up to date; show the lines as they are now.
      router.refresh()
    }
  }

  function fallBackToHosted() {
    setClientSecret(null)
    setSessionId(null)
    setError('Opening secure checkout…')
    start(async () => {
      const res = await startCartCheckoutAction({ forceHosted: true })
      if (res.url) window.location.href = res.url
      else setError('Could not start checkout. Please try again.')
    })
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending || !!clientSecret}
        className={clientSecret ? 'btn pa lg wide fq-co-quiet' : 'btn pa lg wide'}
        onClick={() => start(pay)}
        onPointerEnter={warmStripeBrowser}
        onFocus={warmStripeBrowser}
        onTouchStart={warmStripeBrowser}
      >
        {pending ? 'Starting…' : clientSecret ? 'Paying below' : priceLabel ? `Pay ${priceLabel}` : 'Check out'}
      </button>
      {error ? <p className="mk-cline-err">{error}</p> : null}
      {clientSecret ? (
        <div className="mk-csum-layer">
          <CheckoutPanel
            layer
            clientSecret={clientSecret}
            priceLabel={priceLabel}
            collectShipping={collectShipping}
            onFellBack={fallBackToHosted}
            onPaid={async () => {
              if (sessionId) await settleCommerceOrderAction(sessionId)
              await clearCartAction()
            }}
            onClose={() => router.push('/orders')}
            doneTitle="Order placed."
            doneBody="A receipt is on its way to your email. You can follow each order from Orders."
          />
        </div>
      ) : null}
    </div>
  )
}
