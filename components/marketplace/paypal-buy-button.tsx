'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { startPayPalCheckoutAction } from '@/app/(main)/marketplace/commerce-actions'

// PAY WITH PAYPAL OR VENMO (LIVE-4992). Shown beside Buy only when the selling Space has connected its own
// PayPal account and PayPal is switched on. One press writes the order and opens the pay page, where
// PayPal's own buttons (PayPal, Venmo) take the money straight into the Space's PayPal account.

export function PayPalBuyButton({ productId, variantId = null }: { productId: string; variantId?: string | null }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className="btn wide"
        onClick={() =>
          start(async () => {
            setError(null)
            const res = await startPayPalCheckoutAction(productId, variantId)
            if (res.url) window.location.assign(res.url)
            else if (res.signInRequired) router.push(`/sign-in?next=${encodeURIComponent(window.location.pathname)}`)
            else setError(res.error ?? 'Could not start PayPal. Please try again.')
          })
        }
      >
        {pending ? 'Opening PayPal…' : 'PayPal or Venmo'}
      </button>
      {error ? <p className="mk-cline-err">{error}</p> : null}
    </>
  )
}
