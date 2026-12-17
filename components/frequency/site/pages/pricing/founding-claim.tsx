'use client'

// THE FOUNDING CLAIM ON /pricing (owner 2026-12-17 01:39Z: "I want single page checkout with the expanding checkout box
// we used for events ... The other page is for the funnels. Pricing page needs to be more direct and detailed."). The
// Business and Collective buttons no longer leave the page: the button opens a box right under it that says exactly
// what is charged and when, then takes the email and the card on this page. /founding/<plan> stays as the funnel page.
//
// The session is the one /founding/<plan> mints (startFounderGuestCheckout / startFounderCheckout: a new address goes
// straight to the card, an address that already has an account takes the sign-in code first), rendered by
// CheckoutPanel as a layer, with the hosted page as the fallback (docs/CHECKOUT.md §3). The page is ISR, so this island
// asks /api/viewer whether the visitor is signed in, and reads a sign-in round trip's `?claim=` itself.

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD, botCheckSiteKey } from '@/lib/auth/bot-check'
import { sendSignupLink } from '@/app/sign-in/actions'
import { EmailCodeForm } from '@/app/sign-in/email-code-form'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { isError } from '@/lib/action-result'
import { finishFounderGuest, startFounderCheckout, startFounderGuestCheckout } from '@/lib/founder/pay-first-actions'
import { settleSpaceLoadoutAction } from '@/app/(main)/spaces/[slug]/settings/billing/actions'
import { Input } from '@/components/ui/field'

export interface ClaimInfo {
  plan: 'business' | 'collective'
  period: 'month' | 'year'
  /** What is charged today, in one line ("$0 today. $49 a month from February 1."). */
  today: string
  /** The facts, label then value, read from the catalog by the page. */
  rows: [string, string][]
  /** What the payment layer confirms ("$441 for the year"). */
  priceLabel: string
  /** The pay button once the email is in ("Pay $441 and claim my seat"). */
  payLabel: string
}

/** The plan and period a sign-in round trip carried back, or null. PURE. */
export function claimReturnFromSearch(search: string): { plan: 'business' | 'collective'; period: 'month' | 'year' } | null {
  const q = new URLSearchParams(search)
  const plan = q.get('claim')
  if (plan !== 'business' && plan !== 'collective') return null
  return { plan, period: q.get('period') === 'month' && plan === 'business' ? 'month' : 'year' }
}

export function FoundingClaim({ label, className, href, claim }: { label: string; className: string; href: string; claim: ClaimInfo }) {
  const [open, setOpen] = useState(false)
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<{ clientSecret: string; sessionId: string | null; slug: string; guest: boolean } | null>(null)
  const [nextHref, setNextHref] = useState<string | null>(null)
  const [botRound, setBotRound] = useState(0)
  const botRef = useRef('')
  const arrived = useRef(false)
  const [pending, start] = useTransition()
  const boxId = useId()
  const returnTo = `/pricing?claim=${claim.plan}${claim.period === 'month' ? '&period=month' : ''}#plans`

  // Back from the sign-in code, signed in: open this box and start the card form, once.
  useEffect(() => {
    if (arrived.current) return
    arrived.current = true
    const back = claimReturnFromSearch(window.location.search)
    if (!back || back.plan !== claim.plan || back.period !== claim.period) return
    queueMicrotask(() => {
      setOpen(true)
      setSignedIn(true)
      pay()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on arrival
  }, [])

  // Signed in or not decides whether the box asks for an email. Asked once, when the box first opens.
  useEffect(() => {
    if (!open || signedIn !== null) return
    let live = true
    fetch('/api/viewer', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((v: { signedIn?: boolean } | null) => live && setSignedIn(Boolean(v?.signedIn)))
      .catch(() => live && setSignedIn(false))
    return () => {
      live = false
    }
  }, [open, signedIn])

  async function takeBotToken(): Promise<string> {
    for (let i = 0; i < 20 && !botRef.current && botCheckSiteKey(); i++) await new Promise((r) => setTimeout(r, 200))
    const token = botRef.current
    botRef.current = ''
    setBotRound((n) => n + 1)
    return token
  }

  function continueWithEmail(forceHosted = false) {
    const address = email.trim()
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError('Enter the email you want your receipt and your Space on.')
      return
    }
    setError(null)
    warmStripeBrowser()
    start(async () => {
      const r = await startFounderGuestCheckout({ plan: claim.plan, period: claim.period, email: address, captchaToken: await takeBotToken(), forceHosted: forceHosted })
      if (isError(r)) setError(r.error)
      else if (r.data.needsCode) await sendCode(address)
      else if (r.data.clientSecret && r.data.slug)
        setSession({ clientSecret: r.data.clientSecret, sessionId: r.data.sessionId ?? null, slug: r.data.slug, guest: true })
      else if (r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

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

  function pay(forceHosted = false) {
    setError(null)
    warmStripeBrowser()
    start(async () => {
      const r = await startFounderCheckout({ plan: claim.plan, period: claim.period, forceHosted: forceHosted })
      if (isError(r)) setError(r.error)
      else if (r.data.clientSecret && !forceHosted)
        setSession({ clientSecret: r.data.clientSecret, sessionId: r.data.sessionId ?? null, slug: r.data.slug, guest: false })
      else if (r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

  function fallBackToHosted() {
    const wasGuest = session?.guest === true
    setSession(null)
    setError('Opening secure checkout…')
    if (wasGuest) continueWithEmail(true)
    else pay(true)
  }

  return (
    <>
      <button
        type="button"
        className={className}
        aria-expanded={open}
        aria-controls={boxId}
        onClick={() => setOpen((o) => !o)}
        onPointerEnter={warmStripeBrowser}
        onFocus={warmStripeBrowser}
      >
        {label}
      </button>
      {open && (
        <div className="pk-claim" id={boxId}>
          <p className="pk-claim-today">{claim.today}</p>
          <dl className="pk-claim-rows">
            {claim.rows.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {session ? (
            <div className="pk-crew-pay">
              <CheckoutPanel
                layer
                clientSecret={session.clientSecret}
                priceLabel={claim.priceLabel}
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
                  <a href={nextHref ?? `/spaces/${session.slug}/welcome`} className="btn fq-iri-btn">
                    Book my setup call
                  </a>
                }
              />
            </div>
          ) : signedIn === false ? (
            <div className="pk-crew-email">
              {sentTo ? (
                <>
                  <p>
                    You already have an account. We sent a code to <b>{sentTo}</b>. Type it here and your card form opens on this page.
                  </p>
                  <EmailCodeForm email={sentTo} />
                  <button type="button" className="pk-crew-link" onClick={() => setSentTo(null)}>
                    Use a different email
                  </button>
                </>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    continueWithEmail()
                  }}
                >
                  <label>
                    <span>Your email, for your receipt and your Space</span>
                    <Input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
                  </label>
                  <button type="submit" className="btn fq-iri-btn" disabled={pending}>
                    {pending ? 'Opening checkout' : 'Continue to payment'}
                  </button>
                </form>
              )}
              <BotCheck key={botRound} onToken={(t) => (botRef.current = t)} />
            </div>
          ) : (
            <div className="pb-cta">
              <button type="button" className="btn fq-iri-btn" onClick={() => pay()} disabled={pending || signedIn === null}>
                {pending ? 'Opening checkout' : claim.payLabel}
              </button>
            </div>
          )}
          {error && (
            <p className="pk-crew-err" role="alert">
              {error}
              {/ more than one Space/i.test(error) && (
                <>
                  {' '}
                  <a href={href}>Pick the Space</a>
                </>
              )}
            </p>
          )}
          <p className="pk-crew-note">Secure checkout on this page. After paying you book your 15-minute setup call.</p>
        </div>
      )}
    </>
  )
}
