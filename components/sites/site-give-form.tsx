'use client'

import { useEffect, useId, useState, useTransition } from 'react'
import { Check } from 'lucide-react'
import { isError } from '@/lib/action-result'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { settleSiteGift, startSiteGiveCheckout } from '@/lib/sites/site-give-actions'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'

// The give form on a Space website's /give page (LIVE-4895): pick a suggested amount or type your own, give an email,
// then pay in the card form on the same page. Modelled on the site's buy form (components/sites/site-product-form.tsx)
// and keeps its two money rules: a failed on-page form falls back to the hosted page on the NEXT press, and a paid
// session is settled from this tab so the gift is real before the webhook lands.

const DONE = {
  heading: 'Thank you',
  body: 'Your gift went through. A receipt is on its way to your email.',
}
const OTHER = 'other'

export function SiteGiveForm({ spaceSlug, amounts }: { spaceSlug: string; amounts: { cents: number; label: string }[] }) {
  const fieldId = useId()
  const [pick, setPick] = useState<string>(amounts[0] ? String(amounts[0].cents) : OTHER)
  const [other, setOther] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [hostedOnly, setHostedOnly] = useState(false)
  const [pending, startTransition] = useTransition()

  const cents = pick === OTHER ? Math.round(parseFloat(other.replace(/[^0-9.]/g, '')) * 100) : Number(pick)
  const label = Number.isFinite(cents) && cents > 0 ? `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}` : ''

  // Back from the hosted page (or a bank's 3DS step): Stripe returns here with the session id. Settle it and say so.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const sid = q.get('session_id')
    if (q.get('gave') === '1' && sid) void settleSiteGift(sid).finally(() => setDone(true))
    // A Give block's amount chip (LIVE-4896) opens this page with `?amount=<cents>`: that amount starts picked.
    // The page is cached for every visitor, so the address is only readable here, once, after it loads.
    const asked = Number(q.get('amount'))
    if (Number.isInteger(asked) && asked > 0) {
      const own = amounts.some((x) => x.cents === asked)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPick(own ? String(asked) : OTHER)
      if (!own) setOther((asked / 100).toFixed(asked % 100 === 0 ? 0 : 2))
    }
    // Read once on arrival; the amounts are fixed for the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (done) {
    return (
      <div role="status" className="flex items-start gap-2.5 rounded-card bg-success-bg px-4 py-3 text-success">
        <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-body-sm font-semibold">{DONE.heading}</p>
          <p className="text-meta">{DONE.body}</p>
        </div>
      </div>
    )
  }

  if (clientSecret) {
    return (
      <CheckoutPanel
        clientSecret={clientSecret}
        priceLabel={label}
        onFellBack={() => {
          setClientSecret(null)
          setHostedOnly(true)
          setError('Secure payment could not load here. Press the button again to continue on Stripe.')
        }}
        onPaid={sessionId ? () => settleSiteGift(sessionId) : undefined}
        onClose={() => setDone(true)}
        doneTitle={DONE.heading}
        doneBody={DONE.body}
      />
    )
  }

  const segments = [...amounts.map((a) => ({ value: String(a.cents), label: a.label })), { value: OTHER, label: 'Other' }]

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        setError(null)
        if (!label) {
          setError('Please pick or type an amount.')
          return
        }
        startTransition(async () => {
          const result = await startSiteGiveCheckout({
            spaceSlug,
            amountCents: cents,
            email: String(data.get('email') || '').trim().toLowerCase(),
            message: String(data.get('message') || '').trim(),
            company: String(data.get('company') || ''),
            ...(hostedOnly ? { forceHosted: true } : {}),
          })
          if (isError(result)) setError(result.error)
          else if (result.data.clientSecret) {
            setSessionId(result.data.sessionId ?? null)
            setClientSecret(result.data.clientSecret)
          } else if (result.data.url) window.location.href = result.data.url
        })
      }}
    >
      <div className="space-y-1.5">
        <p className="text-meta font-medium text-muted">Amount</p>
        <SegmentedControl label="Amount" value={pick} onChange={setPick} segments={segments} />
      </div>
      {pick === OTHER && (
        <div className="space-y-1">
          <Label htmlFor={`${fieldId}-amount`}>Your amount in dollars</Label>
          <Input id={`${fieldId}-amount`} name="amount" type="text" inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} placeholder="25" />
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
      <div className="space-y-1">
        <Label htmlFor={`${fieldId}-message`}>A note (optional)</Label>
        <Input id={`${fieldId}-message`} name="message" type="text" maxLength={280} autoComplete="off" />
      </div>
      <div aria-hidden="true" className="hidden">
        <Label htmlFor={`${fieldId}-company`}>Company</Label>
        <Input id={`${fieldId}-company`} name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <Button type="submit" loading={pending} className="w-full" onPointerEnter={warmStripeBrowser} onFocus={warmStripeBrowser} onTouchStart={warmStripeBrowser}>
        {label ? `Give ${label}` : 'Give'}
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
'use client'

import { useEffect, useId, useState, useTransition } from 'react'
import { Check } from 'lucide-react'
import { isError } from '@/lib/action-result'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { settleSiteGift, startSiteGiveCheckout } from '@/lib/sites/site-give-actions'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'

// The give form on a Space website's /give page (LIVE-4895): pick a suggested amount or type your own, give an email,
// then pay in the card form on the same page. Modelled on the site's buy form (components/sites/site-product-form.tsx)
// and keeps its two money rules: a failed on-page form falls back to the hosted page on the NEXT press, and a paid
// session is settled from this tab so the gift is real before the webhook lands.

const DONE = {
  heading: 'Thank you',
  body: 'Your gift went through. A receipt is on its way to your email.',
}
const OTHER = 'other'

export function SiteGiveForm({ spaceSlug, amounts }: { spaceSlug: string; amounts: { cents: number; label: string }[] }) {
  const fieldId = useId()
  const [pick, setPick] = useState<string>(amounts[0] ? String(amounts[0].cents) : OTHER)
  const [other, setOther] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [hostedOnly, setHostedOnly] = useState(false)
  const [pending, startTransition] = useTransition()

  const cents = pick === OTHER ? Math.round(parseFloat(other.replace(/[^0-9.]/g, '')) * 100) : Number(pick)
  const label = Number.isFinite(cents) && cents > 0 ? `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}` : ''

  // Back from the hosted page (or a bank's 3DS step): Stripe returns here with the session id. Settle it and say so.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const sid = q.get('session_id')
    if (q.get('gave') === '1' && sid) void settleSiteGift(sid).finally(() => setDone(true))
  }, [])

  if (done) {
    return (
      <div role="status" className="flex items-start gap-2.5 rounded-card bg-success-bg px-4 py-3 text-success">
        <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-body-sm font-semibold">{DONE.heading}</p>
          <p className="text-meta">{DONE.body}</p>
        </div>
      </div>
    )
  }

  if (clientSecret) {
    return (
      <CheckoutPanel
        clientSecret={clientSecret}
        priceLabel={label}
        onFellBack={() => {
          setClientSecret(null)
          setHostedOnly(true)
          setError('Secure payment could not load here. Press the button again to continue on Stripe.')
        }}
        onPaid={sessionId ? () => settleSiteGift(sessionId) : undefined}
        onClose={() => setDone(true)}
        doneTitle={DONE.heading}
        doneBody={DONE.body}
      />
    )
  }

  const segments = [...amounts.map((a) => ({ value: String(a.cents), label: a.label })), { value: OTHER, label: 'Other' }]

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        setError(null)
        if (!label) {
          setError('Please pick or type an amount.')
          return
        }
        startTransition(async () => {
          const result = await startSiteGiveCheckout({
            spaceSlug,
            amountCents: cents,
            email: String(data.get('email') || '').trim().toLowerCase(),
            message: String(data.get('message') || '').trim(),
            company: String(data.get('company') || ''),
            ...(hostedOnly ? { forceHosted: true } : {}),
          })
          if (isError(result)) setError(result.error)
          else if (result.data.clientSecret) {
            setSessionId(result.data.sessionId ?? null)
            setClientSecret(result.data.clientSecret)
          } else if (result.data.url) window.location.href = result.data.url
        })
      }}
    >
      <div className="space-y-1.5">
        <p className="text-meta font-medium text-muted">Amount</p>
        <SegmentedControl label="Amount" value={pick} onChange={setPick} segments={segments} />
      </div>
      {pick === OTHER && (
        <div className="space-y-1">
          <Label htmlFor={`${fieldId}-amount`}>Your amount in dollars</Label>
          <Input id={`${fieldId}-amount`} name="amount" type="text" inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} placeholder="25" />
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
      <div className="space-y-1">
        <Label htmlFor={`${fieldId}-message`}>A note (optional)</Label>
        <Input id={`${fieldId}-message`} name="message" type="text" maxLength={280} autoComplete="off" />
      </div>
      <div aria-hidden="true" className="hidden">
        <Label htmlFor={`${fieldId}-company`}>Company</Label>
        <Input id={`${fieldId}-company`} name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <Button type="submit" loading={pending} className="w-full" onPointerEnter={warmStripeBrowser} onFocus={warmStripeBrowser} onTouchStart={warmStripeBrowser}>
        {label ? `Give ${label}` : 'Give'}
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
