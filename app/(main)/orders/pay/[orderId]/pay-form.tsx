'use client'

import { useActionState, useRef, useState, startTransition } from 'react'
import Script from 'next/script'
import { Input } from '@/components/ui/field'
import { buttonClasses } from '@/components/ui/button'
import { capturePayPal, payHealthLineOrder, startPayPalOrder, type PayState } from './actions'

// The pay step's form (LIVE-4985, card LIVE-4984): the shipping address when the order ships, then one
// way to pay per gateway this shop offers. Card fields are NMI Collect.js iframes: the card number never
// touches this page's DOM or our servers; Collect.js hands back a one-time token that the server sells.
// PayPal and Venmo (LIVE-4992) are PayPal's own buttons (JS SDK): the server creates the PayPal order on the
// Space's account and captures it once the buyer approves.

interface CollectJs {
  configure(opts: Record<string, unknown>): void
  startPaymentRequest(): void
}
interface PayPalSdk {
  Buttons(opts: Record<string, unknown>): { render(selector: string): Promise<void>; isEligible(): boolean }
}
declare global {
  interface Window {
    CollectJS?: CollectJs
    paypal?: PayPalSdk
  }
}

function paypalSdkSrc(p: { clientId: string; merchantId: string }, currency: string): string {
  const q = new URLSearchParams({
    'client-id': p.clientId,
    'merchant-id': p.merchantId,
    currency: currency.toUpperCase(),
    intent: 'capture',
    components: 'buttons',
    'enable-funding': 'venmo',
  })
  return `https://www.paypal.com/sdk/js?${q.toString()}`
}

const CARD_FIELDS = [
  { id: 'fq-ccnumber', label: 'Card number' },
  { id: 'fq-ccexp', label: 'Expiry (MM / YY)' },
  { id: 'fq-cvv', label: 'Security code' },
] as const

const ADDRESS: { name: string; label: string; required: boolean; autoComplete: string }[] = [
  { name: 'name', label: 'Full name', required: true, autoComplete: 'shipping name' },
  { name: 'line1', label: 'Address', required: true, autoComplete: 'shipping address-line1' },
  { name: 'line2', label: 'Apartment, suite (optional)', required: false, autoComplete: 'shipping address-line2' },
  { name: 'city', label: 'City', required: true, autoComplete: 'shipping address-level2' },
  { name: 'state', label: 'State or region', required: false, autoComplete: 'shipping address-level1' },
  { name: 'postal_code', label: 'ZIP or postal code', required: true, autoComplete: 'shipping postal-code' },
  { name: 'country', label: 'Country code (like US)', required: true, autoComplete: 'shipping country' },
]

export function HealthPayForm({
  orderId,
  needsShipping,
  providers,
  card,
  paypal,
  currency,
}: {
  orderId: string
  needsShipping: boolean
  providers: string[]
  card: { src: string; tokenizationKey: string } | null
  paypal: { clientId: string; bnCode: string; merchantId: string } | null
  currency: string
}) {
  const [state, action, pending] = useActionState<PayState | null, FormData>(payHealthLineOrder.bind(null, orderId), null)
  const formRef = useRef<HTMLFormElement>(null)
  const [cardReady, setCardReady] = useState(false)
  const [cardBusy, setCardBusy] = useState(false)
  const [cardError, setCardError] = useState<string | null>(null)
  const offersCard = !!card && providers.includes('nmi')
  const offersPayPal = !!paypal && providers.includes('paypal')
  const [paypalError, setPaypalError] = useState<string | null>(null)

  function renderPayPal() {
    const sdk = window.paypal
    if (!sdk) return setPaypalError('PayPal could not load. Refresh the page and try again.')
    sdk
      .Buttons({
        style: { layout: 'vertical', shape: 'rect', label: 'pay' },
        createOrder: async () => {
          setPaypalError(null)
          const form = formRef.current
          if (!form?.reportValidity()) throw new Error('form')
          const res = await startPayPalOrder(orderId, new FormData(form))
          if (!res.paypalOrderId) {
            setPaypalError(res.error ?? 'Could not start PayPal. Try again.')
            throw new Error('start')
          }
          return res.paypalOrderId
        },
        onApprove: async (data: { orderID?: string }) => {
          const res = await capturePayPal(orderId, data.orderID ?? '')
          if (res.url) window.location.assign(res.url)
          else setPaypalError(res.error ?? 'We could not confirm the PayPal payment. Check this page in a few minutes.')
        },
        onError: () => setPaypalError((e) => e ?? 'PayPal stopped before the payment went through. You were not charged.'),
      })
      .render('#fq-paypal')
      .catch(() => setPaypalError('PayPal could not load. Refresh the page and try again.'))
  }

  function configureCard() {
    const cj = window.CollectJS
    if (!cj) return setCardError('The card form could not load. Refresh the page, or pay with Bitcoin.')
    cj.configure({
      variant: 'inline',
      fields: {
        ccnumber: { selector: '#fq-ccnumber', placeholder: '1234 1234 1234 1234' },
        ccexp: { selector: '#fq-ccexp', placeholder: 'MM / YY' },
        cvv: { selector: '#fq-cvv', placeholder: 'CVV' },
      },
      fieldsAvailableCallback: () => setCardReady(true),
      callback: (response: { token?: string }) => {
        const form = formRef.current
        if (!form || !response.token) {
          setCardBusy(false)
          return setCardError('Check your card details and try again.')
        }
        const fd = new FormData(form)
        fd.set('provider', 'nmi')
        fd.set('payment_token', response.token)
        startTransition(() => action(fd))
        setCardBusy(false)
      },
    })
  }

  function payByCard() {
    setCardError(null)
    if (!formRef.current?.reportValidity()) return
    if (!window.CollectJS) return setCardError('The card form is still loading. Try again in a moment.')
    setCardBusy(true)
    window.CollectJS.startPaymentRequest()
  }

  return (
    <form ref={formRef} action={action} className="space-y-4">
      {needsShipping && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-body-sm font-semibold text-text">Where should it ship?</legend>
          {ADDRESS.map((f) => (
            <label key={f.name} className="block space-y-1">
              <span className="block text-meta text-muted">{f.label}</span>
              <Input name={f.name} required={f.required} autoComplete={f.autoComplete} defaultValue={f.name === 'country' ? 'US' : undefined} />
            </label>
          ))}
        </fieldset>
      )}
      {offersCard && card && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-body-sm font-semibold text-text">Pay by card</legend>
          <Script src={card.src} data-tokenization-key={card.tokenizationKey} data-variant="inline" strategy="afterInteractive" onReady={configureCard} />
          {CARD_FIELDS.map((f) => (
            <div key={f.id} className="space-y-1">
              <span className="block text-meta text-muted">{f.label}</span>
              <div id={f.id} className="min-h-10 rounded-lg border border-border bg-surface px-3 py-2" />
            </div>
          ))}
          <button type="button" onClick={payByCard} disabled={pending || cardBusy || !cardReady} className={buttonClasses('primary', 'md')}>
            {pending || cardBusy ? 'Paying…' : 'Pay by card'}
          </button>
          {cardError && (
            <p role="alert" className="text-body-sm text-danger">
              {cardError}
            </p>
          )}
        </fieldset>
      )}
      {offersPayPal && paypal && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-body-sm font-semibold text-text">Pay with PayPal or Venmo</legend>
          <Script src={paypalSdkSrc(paypal, currency)} data-partner-attribution-id={paypal.bnCode} strategy="afterInteractive" onReady={renderPayPal} />
          <div id="fq-paypal" className="min-h-12" />
          {paypalError && (
            <p role="alert" className="text-body-sm text-danger">
              {paypalError}
            </p>
          )}
        </fieldset>
      )}
      {providers.includes('opennode') && (
        <button type="submit" name="provider" value="opennode" disabled={pending} className={buttonClasses(offersCard ? 'secondary' : 'primary', 'md')}>
          {pending ? 'Opening the Bitcoin checkout…' : 'Pay with Bitcoin'}
        </button>
      )}
      {state?.error && (
        <p role="alert" className="text-body-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  )
}
