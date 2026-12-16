'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Check } from 'lucide-react'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { Button, buttonClasses } from '@/components/ui/button'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { isError } from '@/lib/action-result'
import { startFounderCheckout } from '@/lib/founder/pay-first-actions'
import { settleSpaceLoadoutAction } from '@/app/(main)/spaces/[slug]/settings/billing/actions'

// THE PAY-FIRST FOUNDER CARD (LIVE-4210). One price, one button, and the card form under it. Once paid, the next
// step is naming the Space and picking its theme (/spaces/<slug>/welcome). The session comes from the same Space plan
// checkout every plan uses, so both shapes are handled: an on-page client secret, or a hosted URL when the form cannot
// be offered, and a failed form falls back to hosted with forceHosted (docs/CHECKOUT.md §3).
export function FounderPayFirst({
  plan,
  period,
  planLabel,
  priceLabel,
  regularLabel,
  saveLabel,
  lines,
}: {
  plan: 'business' | 'collective'
  period: 'year' | 'month'
  planLabel: string
  priceLabel: string
  regularLabel: string | null
  saveLabel: string | null
  lines: readonly string[]
}) {
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<{ clientSecret: string; sessionId: string | null; slug: string } | null>(null)
  const [pending, start] = useTransition()

  function pay() {
    setError(null)
    warmStripeBrowser()
    start(async () => {
      const r = await startFounderCheckout({ plan, period })
      if (isError(r)) setError(r.error)
      else if (r.data.clientSecret) setSession({ clientSecret: r.data.clientSecret, sessionId: r.data.sessionId ?? null, slug: r.data.slug })
      else if (r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

  function fallBackToHosted() {
    setSession(null)
    setError('Opening secure checkout…')
    start(async () => {
      const r = await startFounderCheckout({ plan, period, forceHosted: true })
      if (!isError(r) && r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

  return (
    <div className="rounded-card border border-border bg-surface p-6 lift-1">
      <p className="text-meta font-bold uppercase tracking-wide text-primary-strong">{planLabel}</p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-h2 font-black text-text">{priceLabel}</span>
        {regularLabel && period === 'year' ? <s className="text-body text-muted">{regularLabel}</s> : null}
        {regularLabel && period === 'month' ? <span className="text-body text-muted">{regularLabel}</span> : null}
      </p>
      {saveLabel ? <p className="mt-1 text-body-sm font-bold text-success">{saveLabel}</p> : null}
      <ul className="mt-4 grid gap-2">
        {lines.map((line) => (
          <li key={line} className="flex gap-2 text-body-sm text-muted">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary-strong" aria-hidden />
            <span>{line}</span>
          </li>
        ))}
      </ul>

      {session ? (
        <div className="mt-5">
          <CheckoutPanel
            clientSecret={session.clientSecret}
            priceLabel={priceLabel}
            onFellBack={fallBackToHosted}
            onPaid={session.sessionId ? () => settleSpaceLoadoutAction(session.sessionId as string) : undefined}
            doneTitle="You’re a Founder."
            doneBody="A receipt is on its way to your email. Next, name your Space and pick its look."
            doneExtra={
              <Link href={`/spaces/${session.slug}/welcome`} className={buttonClasses('primary', 'md', 'mt-3')}>
                Set up my Space
              </Link>
            }
          />
        </div>
      ) : (
        <Button className="mt-6 w-full" onClick={pay} onPointerEnter={warmStripeBrowser} onFocus={warmStripeBrowser} loading={pending} disabled={pending}>
          {pending ? 'Opening checkout' : period === 'month' ? 'Save my card and claim my seat' : `Pay ${priceLabel.replace(' for the year', '')} and claim my seat`}
        </Button>
      )}
      {error ? <p className="mt-3 text-body-sm text-danger" role="alert">{error}</p> : null}
      <p className="mt-4 text-meta text-subtle">Your Space’s name, handle and theme come right after paying.</p>
    </div>
  )
}
