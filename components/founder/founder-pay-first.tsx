'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { Check } from 'lucide-react'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { Button, buttonClasses } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD, botCheckSiteKey } from '@/lib/auth/bot-check'
import { sendSignupLink } from '@/app/sign-in/actions'
import { EmailCodeForm } from '@/app/sign-in/email-code-form'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { isError } from '@/lib/action-result'
import { finishFounderGuest, startFounderCheckout, startFounderGuestCheckout } from '@/lib/founder/pay-first-actions'
import { settleSpaceLoadoutAction } from '@/app/(main)/spaces/[slug]/settings/billing/actions'

// THE PAY-FIRST FOUNDER CARD (LIVE-4210, LIVE-4230). One price, one button, and the card form under it. A signed-out
// visitor gives an email and goes straight to the card (startFounderGuestCheckout); once paid, finishFounderGuest
// signs them in from the paid session. Only an address that already has an account takes the /join sign-in code
// first (sendSignupLink + EmailCodeForm), which signs this page in and comes back with the card form open (`autoPay`). Once paid, the next step is booking the setup
// call (/spaces/<slug>/welcome). The session comes from the same Space plan
// checkout every plan uses, so both shapes are handled: an on-page client secret, or a hosted URL when the form cannot
// be offered, and a failed form falls back to hosted with forceHosted (docs/CHECKOUT.md §3).
export function FounderPayFirst({
  signedIn,
  returnTo,
  autoPay,
  plan,
  period,
  planLabel,
  priceLabel,
  regularLabel,
  saveLabel,
  lines,
}: {
  /** False shows the email step before the card. */
  signedIn: boolean
  /** Where the emailed code or link signs them in and lands (this page, with `pay=1`). */
  returnTo: string
  /** Signed in and back from the email step: open the card form without another tap. */
  autoPay: boolean
  plan: 'business' | 'collective'
  period: 'year' | 'month'
  planLabel: string
  priceLabel: string
  regularLabel: string | null
  saveLabel: string | null
  lines: readonly string[]
}) {
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<{ clientSecret: string; sessionId: string | null; slug: string; guest: boolean } | null>(null)
  const [nextHref, setNextHref] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [botRound, setBotRound] = useState(0)
  const botRef = useRef('')
  const autoStarted = useRef(false)

  // Back from the email step, signed in: the card form opens by itself, once.
  useEffect(() => {
    if (!autoPay || autoStarted.current) return
    autoStarted.current = true
    pay()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on arrival
  }, [autoPay])

  /** The bot check token, waited for briefly as /join does (it arrives a moment after load), then spent. */
  async function takeBotToken(): Promise<string> {
    for (let i = 0; i < 20 && !botRef.current && botCheckSiteKey(); i++) await new Promise((r) => setTimeout(r, 200))
    const token = botRef.current
    botRef.current = ''
    setBotRound((n) => n + 1)
    return token
  }

  /** Email, then card (owner card 2026-12-16 "Move the code after payment"). A new address goes straight to the card
   *  form; an address that already has an account gets the sign-in code first. */
  function continueWithEmail(forceHosted = false) {
    const address = email.trim()
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError('Enter the email you want your receipt and your Space on.')
      return
    }
    setError(null)
    warmStripeBrowser()
    start(async () => {
      const r = await startFounderGuestCheckout({ plan, period, email: address, captchaToken: await takeBotToken(), forceHosted })
      if (isError(r)) setError(r.error)
      else if (r.data.needsCode) await sendCode(address)
      else if (r.data.clientSecret && r.data.slug) setSession({ clientSecret: r.data.clientSecret, sessionId: r.data.sessionId ?? null, slug: r.data.slug, guest: true })
      else if (r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

  /** The sign-in code, for an address that already has an account: typed here, it comes back with the card form open. */
  async function sendCode(address: string) {
    const fd = new FormData()
    fd.set('email', address)
    fd.set('next', returnTo)
    const token = await takeBotToken()
    if (token) fd.set(BOT_CHECK_FIELD, token)
    const res = await sendSignupLink(fd)
    if (res.ok) setSentTo(address)
    else setError(res.error)
  }

  function pay() {
    setError(null)
    warmStripeBrowser()
    start(async () => {
      const r = await startFounderCheckout({ plan, period })
      if (isError(r)) setError(r.error)
      else if (r.data.clientSecret) setSession({ clientSecret: r.data.clientSecret, sessionId: r.data.sessionId ?? null, slug: r.data.slug, guest: false })
      else if (r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

  function fallBackToHosted() {
    const wasGuest = session?.guest === true
    setSession(null)
    setError('Opening secure checkout…')
    if (wasGuest) {
      continueWithEmail(true)
      return
    }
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
            onPaid={
              session.sessionId
                ? session.guest
                  ? async () => {
                      // Settles the plan and signs the buyer in from the paid session (lib/founder/pay-first-actions.ts).
                      const r = await finishFounderGuest(session.sessionId as string)
                      if (!isError(r)) setNextHref(r.data.next)
                    }
                  : () => settleSpaceLoadoutAction(session.sessionId as string)
                : undefined
            }
            doneTitle="You’re a Founder."
            doneBody="A receipt is on its way to your email. Next, book your 15-minute setup call."
            doneExtra={
              <Link href={nextHref ?? `/spaces/${session.slug}/welcome`} className={buttonClasses('primary', 'md', 'mt-3')}>
                Book my setup call
              </Link>
            }
          />
        </div>
      ) : !signedIn ? (
        <div className="mt-6 grid gap-3">
          {sentTo ? (
            <>
              <p className="text-body-sm text-text">
                You already have an account. We sent a code to <b>{sentTo}</b>. Type it here and your card form opens.
              </p>
              <EmailCodeForm email={sentTo} />
              <button type="button" className="justify-self-start text-meta text-muted underline underline-offset-2" onClick={() => setSentTo(null)}>
                Use a different email
              </button>
            </>
          ) : (
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                continueWithEmail()
              }}
            >
              <Field label="Your email">
                <Input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              </Field>
              <Button type="submit" className="w-full" loading={pending} disabled={pending}>
                {pending ? 'Opening checkout' : 'Continue to payment'}
              </Button>
            </form>
          )}
          <BotCheck key={botRound} onToken={(t) => (botRef.current = t)} />
        </div>
      ) : (
        <Button className="mt-6 w-full" onClick={pay} onPointerEnter={warmStripeBrowser} onFocus={warmStripeBrowser} loading={pending} disabled={pending}>
          {pending ? 'Opening checkout' : period === 'month' ? 'Save my card and claim my seat' : `Pay ${priceLabel.replace(' for the year', '')} and claim my seat`}
        </Button>
      )}
      {error ? <p className="mt-3 text-body-sm text-danger" role="alert">{error}</p> : null}
      <p className="mt-4 text-meta text-subtle">After paying you book a 15-minute call and we set up your Space with you.</p>
    </div>
  )
}
