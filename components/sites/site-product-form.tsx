'use client'

import { useEffect, useId, useState, useTransition } from 'react'
import { Check } from 'lucide-react'
import { isError } from '@/lib/action-result'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { OrderHandover } from '@/components/marketplace/order-handover'
import type { OrderDelivery } from '@/lib/commerce/digital-delivery'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { settleSiteProductOrder, startSiteProductCheckout } from '@/lib/sites/site-shop-actions'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'

// The buy form on a Space website's /shop/<product> page (LIVE-3882): pick an option when the product has some (a gift
// card's amounts), give an email, then pay in the card form on the same page. The visitor never leaves the site.
// Modelled on the guest ticket form (components/events/guest-ticket-form.tsx) and keeps its two money rules: a failed
// on-page form falls back to the hosted page on the NEXT press (no silent retry, the door is rate limited), and a paid
// session is settled from this tab so the order is real, and its gift card code shown, before the webhook lands.

export interface SiteProductOption {
  id: string
  name: string
  /** "$50": what this option costs, printed on the button. */
  price: string
}

const DONE = {
  heading: 'Thank you',
  body: 'Your receipt is on its way to your email, with anything this order hands over. Make an account with that same email whenever you like and the order will be waiting in it.',
}

export function SiteProductForm({
  spaceSlug,
  productId,
  price,
  options,
  optionsLabel,
}: {
  spaceSlug: string
  productId: string
  /** The price of a product with no options. */
  price: string
  options: SiteProductOption[]
  /** What the options are, for the picker's name: "Amount" on a gift card, "Option" otherwise. */
  optionsLabel: string
}) {
  const fieldId = useId()
  const [optionId, setOptionId] = useState<string>(options[0]?.id ?? '')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [deliveries, setDeliveries] = useState<OrderDelivery[]>([])
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [collectShipping, setCollectShipping] = useState(false)
  const [hostedOnly, setHostedOnly] = useState(false)
  // A gift card code from this Space (SCAN-1465): its value comes off, the rest goes on the card.
  const [giftOpen, setGiftOpen] = useState(false)
  const [giftNote, setGiftNote] = useState<{ charge: string; gift: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const chosen = options.find((o) => o.id === optionId) ?? null
  const amount = chosen?.price ?? price

  const settle = async (sid: string) => {
    const r = await settleSiteProductOrder(sid)
    if (r.deliveries?.length) setDeliveries(r.deliveries)
  }

  // Back from the hosted page (or a bank's 3DS step): Stripe returns here with the session id. Settle it and say so.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const sid = q.get('session_id')
    if (q.get('bought') === '1' && sid) {
      // The confirmation shows once the settle has been asked, whatever it answers: the payment already happened, and
      // the webhook is the guarantee (the CheckoutPanel's onPaid rule).
      void settleSiteProductOrder(sid)
        .then((r) => { if (r.deliveries?.length) setDeliveries(r.deliveries) })
        .finally(() => setDone(true))
    }
  }, [])

  if (done) {
    return (
      <div role="status" className="space-y-3">
        <div className="flex items-start gap-2.5 rounded-card bg-success-bg px-4 py-3 text-success">
          <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-body-sm font-semibold">{DONE.heading}</p>
            <p className="text-meta">{DONE.body}</p>
          </div>
        </div>
        <OrderHandover deliveries={deliveries} />
      </div>
    )
  }

  if (clientSecret) {
    return (
      <CheckoutPanel
        clientSecret={clientSecret}
        priceLabel={giftNote ? `${giftNote.charge} (gift card ${giftNote.gift} off)` : amount}
        collectShipping={collectShipping}
        onFellBack={() => {
          setClientSecret(null)
          setHostedOnly(true)
          setError('Secure payment could not load here. Press the button again to continue on Stripe.')
        }}
        onPaid={sessionId ? () => settle(sessionId) : undefined}
        onClose={() => setDone(true)}
        doneTitle={DONE.heading}
        doneBody={DONE.body}
        doneExtra={deliveries.length ? <OrderHandover deliveries={deliveries} /> : undefined}
      />
    )
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        setError(null)
        startTransition(async () => {
          const result = await startSiteProductCheckout({
            spaceSlug,
            productId,
            variantId: chosen?.id ?? null,
            email: String(data.get('email') || '').trim().toLowerCase(),
            company: String(data.get('company') || ''),
            giftCode: String(data.get('giftCode') || '').trim(),
            ...(hostedOnly ? { forceHosted: true } : {}),
          })
          if (isError(result)) setError(result.error)
          else if (result.data.clientSecret) {
            setGiftNote(result.data.chargeLabel && result.data.giftLabel ? { charge: result.data.chargeLabel, gift: result.data.giftLabel } : null)
            setSessionId(result.data.sessionId ?? null)
            setCollectShipping(!!result.data.collectShipping)
            setClientSecret(result.data.clientSecret)
          } else if (result.data.url) window.location.href = result.data.url
        })
      }}
    >
      {options.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-meta font-medium text-muted">{optionsLabel}</p>
          <SegmentedControl
            label={optionsLabel}
            value={optionId}
            onChange={setOptionId}
            segments={options.map((o) => ({ value: o.id, label: o.name }))}
          />
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor={`${fieldId}-email`}>Email</Label>
        <Input
          id={`${fieldId}-email`}
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : undefined}
        />
      </div>
      {giftOpen ? (
        <div className="space-y-1">
          <Label htmlFor={`${fieldId}-gift`}>Gift card code</Label>
          <Input id={`${fieldId}-gift`} name="giftCode" type="text" autoComplete="off" autoCapitalize="characters" placeholder="GIFT-XXXX-XXXX-XXXX" />
          <p className="text-meta text-muted">Its value comes off here. You pay the rest by card.</p>
        </div>
      ) : (
        <button type="button" className="text-meta font-medium text-primary-strong underline-offset-2 hover:underline" onClick={() => setGiftOpen(true)}>
          Have a gift card?
        </button>
      )}
      <div aria-hidden="true" className="hidden">
        <Label htmlFor={`${fieldId}-company`}>Company</Label>
        <Input id={`${fieldId}-company`} name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <Button type="submit" loading={pending} className="w-full" onPointerEnter={warmStripeBrowser} onFocus={warmStripeBrowser} onTouchStart={warmStripeBrowser}>
        {`Buy for ${amount}`}
      </Button>
      <p className="text-meta text-muted">No account needed. You pay on the next step, and your receipt goes to this email.</p>
      {error && (
        <p id={`${fieldId}-error`} role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </form>
  )
}
