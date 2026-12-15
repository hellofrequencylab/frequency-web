'use client'

import { useEffect, useId, useState, useTransition } from 'react'
import { Check } from 'lucide-react'
import { isError } from '@/lib/action-result'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { startSiteMembershipJoin } from '@/lib/sites/site-join-actions'
import { settleSpaceMembershipAction } from '@/lib/spaces/memberships-actions'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/field'

// The join form on a Space website's /join/<tier> page (LIVE-3880): an email, then the card form on the same page. The
// visitor never leaves the site. Modelled on the guest ticket form (components/events/guest-ticket-form.tsx), and keeps
// its two money rules: a failed on-page form falls back to the hosted page on the NEXT press (no silent retry, the door
// is rate limited), and a paid session is settled from this tab so the membership is real before the webhook lands.

const DONE = {
  heading: 'You are in',
  body: 'Your receipt is on its way to your email. Make an account with that same email whenever you like and your membership will be waiting in it.',
}

export function SiteJoinForm({ spaceSlug, tierId, ctaLabel }: { spaceSlug: string; tierId: string; ctaLabel: string }) {
  const fieldId = useId()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [hostedOnly, setHostedOnly] = useState(false)
  const [pending, startTransition] = useTransition()

  // Back from the hosted page (or a bank's 3DS step): Stripe returns here with the session id. Settle it and say so.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const sid = q.get('session_id')
    if (q.get('joined') === '1' && sid) {
      // The confirmation shows once the settle has been asked, whatever it answers: the payment already happened, and
      // the webhook is the guarantee (the CheckoutPanel's onPaid rule).
      void settleSpaceMembershipAction(sid).finally(() => setDone(true))
    }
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
        priceLabel=""
        onFellBack={() => {
          setClientSecret(null)
          setHostedOnly(true)
          setError('Secure payment could not load here. Press the button again to continue on Stripe.')
        }}
        onPaid={sessionId ? () => settleSpaceMembershipAction(sessionId) : undefined}
        onClose={() => setDone(true)}
        doneTitle={DONE.heading}
        doneBody={DONE.body}
      />
    )
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        setError(null)
        startTransition(async () => {
          const result = await startSiteMembershipJoin({
            spaceSlug,
            tierId,
            email: String(data.get('email') || '').trim().toLowerCase(),
            company: String(data.get('company') || ''),
            ...(hostedOnly ? { forceHosted: true } : {}),
          })
          if (isError(result)) setError(result.error)
          else if (result.data.clientSecret) {
            setClientSecret(result.data.clientSecret)
            setSessionId(result.data.sessionId ?? null)
          } else if (result.data.url) window.location.href = result.data.url
        })
      }}
    >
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
      <div aria-hidden="true" className="hidden">
        <Label htmlFor={`${fieldId}-company`}>Company</Label>
        <Input id={`${fieldId}-company`} name="company" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <Button type="submit" loading={pending} className="w-full" onPointerEnter={warmStripeBrowser} onFocus={warmStripeBrowser} onTouchStart={warmStripeBrowser}>
        {ctaLabel}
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
