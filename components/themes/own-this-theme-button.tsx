'use client'

import { useEffect, useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import CheckoutPanel from '@/components/billing/checkout-panel'
import PaymentMarks from '@/components/billing/payment-marks'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { isError } from '@/lib/action-result'
import { ownThisThemeOffer, settleOwnThisTheme, startOwnThisTheme } from '@/lib/theme/exclusive-sale-actions'

// OWN THIS THEME! (LIVE-4202, owner 2026-12-16: "The theme buyout upgrade should be a one button upsell"). One button
// beside a theme the person has picked: it shows only when that theme is on offer to their Space, names its price, and
// opens the card form on this page through the shared checkout (docs/CHECKOUT.md), with a hosted fallback. Off (renders
// nothing) until THEME_EXCLUSIVES_ENABLED. DAWN tokens, no em dashes.

const PRICE_LABEL = '$997'

/** `host`: the Space's own site host, when the button sits in the website editor there (its sign-in is the site-admin
 *  pass, not the Frequency session). Leave it out on frequencylocal.com pages. */
export function OwnThisThemeButton({ spaceId, themeId, themeLabel, host }: { spaceId: string; themeId: string | null; themeLabel?: string; host?: string }) {
  // Every answer is keyed to the Space and theme it was asked for, so picking another theme hides the last one's offer
  // and form without resetting state inside the effect.
  const key = `${spaceId}:${themeId ?? ''}`
  const [offeredFor, setOfferedFor] = useState<string | null>(null)
  const [checkout, setCheckout] = useState<{ key: string; clientSecret: string; sessionId: string | null } | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const [pending, start] = useTransition()

  useEffect(() => {
    let on = true
    if (themeId) ownThisThemeOffer(spaceId, themeId, host).then((yes) => on && setOfferedFor(yes ? `${spaceId}:${themeId}` : null), () => undefined)
    return () => {
      on = false
    }
  }, [spaceId, themeId, host])

  if (!themeId || offeredFor !== key) return null
  const clientSecret = checkout?.key === key ? checkout.clientSecret : null
  const sessionId = checkout?.key === key ? checkout.sessionId : null
  const error = failure?.key === key ? failure.message : null
  const setError = (message: string | null) => setFailure(message ? { key, message } : null)
  const name = themeLabel ?? 'this theme'

  function fallBackToHosted() {
    if (!themeId) return
    setCheckout(null)
    setError('Opening secure checkout…')
    start(async () => {
      const r = await startOwnThisTheme(spaceId, themeId, { forceHosted: true, host })
      if (!isError(r) && r.data.url) window.location.href = r.data.url
      else setError(isError(r) ? r.error : 'Could not start checkout for this theme. Try again.')
    })
  }

  function buy() {
    if (!themeId) return
    setError(null)
    warmStripeBrowser()
    start(async () => {
      const r = await startOwnThisTheme(spaceId, themeId, { host })
      if (isError(r)) {
        setError(r.error)
        return
      }
      // Branch on what came back, never on what was asked for.
      if (r.data.clientSecret) setCheckout({ key, clientSecret: r.data.clientSecret, sessionId: r.data.sessionId ?? null })
      else if (r.data.url) window.location.href = r.data.url
    })
  }

  return (
    <div className="mt-3 space-y-2 rounded-card border border-border bg-surface p-4">
      <p className="text-body-sm font-semibold text-text">Own This Theme!</p>
      <p className="text-body-sm text-muted">
        Be the first and only Space with {name}. It leaves the library for everyone else, for good.
      </p>
      <Button type="button" variant="primary" size="sm" onClick={buy} disabled={pending || clientSecret !== null} onPointerEnter={warmStripeBrowser} onFocus={warmStripeBrowser} onTouchStart={warmStripeBrowser}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        Own it for {PRICE_LABEL}
      </Button>
      {error ? <p className="text-body-sm text-danger" role="alert">{error}</p> : null}
      {clientSecret && (
        <CheckoutPanel
          clientSecret={clientSecret}
          priceLabel={PRICE_LABEL}
          onFellBack={fallBackToHosted}
          // Settle from our own success handler: the on-page card path never navigates, so the webhook would otherwise
          // be the only thing that records the sale.
          onPaid={sessionId ? () => settleOwnThisTheme(sessionId) : undefined}
          onClose={() => window.location.reload()}
          doneTitle="It is yours alone."
          doneBody={`${name} has left the library, and no other Space can use it. A receipt is on its way to your email.`}
        />
      )}
      <PaymentMarks />
    </div>
  )
}
