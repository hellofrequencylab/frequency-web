'use client'

// THE CREW CHECKOUT ON /pricing (owner 2026-12-16: "From there it should be on page checkout"; Join Crew used to send
// people to /upgrade, "confusing as hell"). The Crew card's buy side: a monthly amount, one button, and the card form
// right under it. CREW IS MONTHLY ONLY (owner 2026-12-16 22:55Z, "this is monthly only", replacing the 12-14 Once or
// Monthly card), so there is no Once choice here. The session is the one /upgrade mints (startMembershipCheckout,
// monthly), rendered by CheckoutPanel, with the hosted page as the fallback (docs/CHECKOUT.md §3).
//
// Signed out: Crew lives on a member's profile, so the card asks for an email and sends a sign-in code. The code
// signs this page in and comes back to /pricing with the Crew card open on the same amount and the card form
// opening by itself (`?crew=<cents>`). The page is ISR, so this island reads the URL itself.

import { useEffect, useRef, useState, useTransition } from 'react'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD, botCheckSiteKey } from '@/lib/auth/bot-check'
import { sendSignupLink } from '@/app/sign-in/actions'
import { EmailCodeForm } from '@/app/sign-in/email-code-form'
import { startMembershipCheckout, settleMembershipCheckoutAction } from '@/app/(main)/upgrade/actions'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { isError } from '@/lib/action-result'
import { Input } from '@/components/ui/field'
import { useCrewOn } from './plan-period'

/** "$5", and "$4.99" for a floor that must never read as a rounded "$5". */
const money = (cents: number): string => {
  const d = cents / 100
  return Number.isInteger(d) ? `$${d}` : `$${d.toFixed(2)}`
}

/** The monthly Crew amount a sign-in round trip carried back, or null. PURE. */
export function crewReturnFromSearch(search: string): { cents: number } | null {
  const cents = Number(new URLSearchParams(search).get('crew'))
  if (!Number.isFinite(cents) || cents <= 0) return null
  return { cents: Math.round(cents) }
}

export function CrewCheckout({ amounts }: { amounts: { cents: number[]; suggested: number; minCents: number } }) {
  const crew = useCrewOn()
  const [picked, setPicked] = useState<number | 'other'>(amounts.suggested)
  const [other, setOther] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<{ clientSecret: string; sessionId: string | null; cents: number } | null>(null)
  const [askEmail, setAskEmail] = useState(false)
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [botRound, setBotRound] = useState(0)
  const botRef = useRef('')
  const [pending, start] = useTransition()
  const arrived = useRef(false)

  const cents = picked === 'other' ? Math.round(Number(other.replace(/[^0-9.]/g, '')) * 100) : picked
  const valid = Number.isFinite(cents) && cents >= amounts.minCents

  // Back from the sign-in code: open the Crew card on the same amount and start the card form, once.
  useEffect(() => {
    if (arrived.current) return
    arrived.current = true
    const back = crewReturnFromSearch(window.location.search)
    if (!back) return
    // Read from the URL (outside React) once, then applied after this effect, not inside it.
    queueMicrotask(() => {
      crew?.setOn(true)
      if (amounts.cents.includes(back.cents)) setPicked(back.cents)
      else {
        setPicked('other')
        setOther(String(back.cents / 100))
      }
      pay(back.cents)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on arrival
  }, [])

  /** The bot check token, waited for briefly (it arrives a moment after load), then spent. */
  async function takeBotToken(): Promise<string> {
    for (let i = 0; i < 20 && !botRef.current && botCheckSiteKey(); i++) await new Promise((r) => setTimeout(r, 200))
    const token = botRef.current
    botRef.current = ''
    setBotRound((n) => n + 1)
    return token
  }

  function pay(amount = cents) {
    if (!Number.isFinite(amount) || amount < amounts.minCents) {
      setError(`Choose ${money(amounts.minCents)} a month or more.`)
      return
    }
    setError(null)
    warmStripeBrowser()
    start(async () => {
      const r = await startMembershipCheckout(amount, 'monthly')
      if (isError(r)) {
        if (r.error === 'Not signed in') setAskEmail(true)
        else setError(r.error)
      } else if (r.data.clientSecret) setSession({ clientSecret: r.data.clientSecret, sessionId: r.data.sessionId ?? null, cents: amount })
      else if (r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

  /** The card form could not mount: the same join, on Stripe's own page. */
  function fallBackToHosted() {
    const was = session
    setSession(null)
    setError('Opening secure checkout…')
    start(async () => {
      const r = await startMembershipCheckout(was?.cents ?? cents, 'monthly', { forceHosted: true })
      if (!isError(r) && r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

  function sendCode(e: React.FormEvent) {
    e.preventDefault()
    const address = email.trim()
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError('Enter your email.')
      return
    }
    setError(null)
    start(async () => {
      const fd = new FormData()
      fd.set('email', address)
      fd.set('next', `/pricing?crew=${cents}#plans`)
      const token = await takeBotToken()
      if (token) fd.set(BOT_CHECK_FIELD, token)
      const res = await sendSignupLink(fd)
      if (res.ok) setSentTo(address)
      else setError(res.error)
    })
  }

  if (session) {
    return (
      <div className="pk-crew-pay">
        <CheckoutPanel
          layer
          clientSecret={session.clientSecret}
          priceLabel={`${money(session.cents)} a month`}
          onFellBack={fallBackToHosted}
          onPaid={session.sessionId ? () => settleMembershipCheckoutAction(session.sessionId as string) : undefined}
          doneTitle="Welcome to the Crew."
          doneBody="Your Crew mark is on your profile. A receipt is on its way to your email."
          onClose={() => {
            // Closed after paying: back to the amounts, and a sign-in return's ?crew= is dropped so a reload never re-opens it.
            setSession(null)
            window.history.replaceState(null, '', window.location.pathname)
          }}
        />
      </div>
    )
  }

  return (
    <div className="pk-crew-buy">
      <div className="pb-price is-text">
        <span className="pb-fig">
          <span className="pb-amt">Choose a price</span>
        </span>
        <p className="pb-per">How much would you like to chip in? Pick a monthly amount. Every amount gets the same Crew.</p>
      </div>
      <div className="pk-amts" role="group" aria-label="Amount each month">
        {amounts.cents.map((c) => (
          <button key={c} type="button" aria-pressed={picked === c} onClick={() => setPicked(c)}>
            {money(c)}
            {c === amounts.suggested && <span className="sr-only"> (most pick this)</span>}
          </button>
        ))}
        <button type="button" aria-pressed={picked === 'other'} onClick={() => setPicked('other')}>
          Any amount
        </button>
      </div>
      {picked === 'other' && (
        <label className="pk-crew-other">
          <span aria-hidden="true">$</span>
          <Input
            variant="seamless"
            type="text"
            inputMode="decimal"
            aria-label="Your amount each month, in dollars"
            placeholder={String(amounts.suggested / 100)}
            value={other}
            onChange={(e) => setOther(e.target.value)}
          />
          <span aria-hidden="true" className="pk-crew-per-mo">a month</span>
        </label>
      )}
      {askEmail ? (
        <div className="pk-crew-email">
          {sentTo ? (
            <>
              <p>
                We sent a code to <b>{sentTo}</b>. Type it here and your card form opens on this page.
              </p>
              <EmailCodeForm email={sentTo} />
              <button type="button" className="pk-crew-link" onClick={() => setSentTo(null)}>
                Use a different email
              </button>
            </>
          ) : (
            <form onSubmit={sendCode}>
              <label>
                <span>Your email, for your Crew mark and receipt</span>
                <Input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              </label>
              <button type="submit" className="btn fq-iri-btn" disabled={pending}>
                {pending ? 'Sending your code' : 'Continue'}
              </button>
            </form>
          )}
          <BotCheck key={botRound} onToken={(t) => (botRef.current = t)} />
        </div>
      ) : (
        <div className="pb-cta">
          <button
            type="button"
            className="btn fq-iri-btn"
            onClick={() => pay()}
            onPointerEnter={warmStripeBrowser}
            onFocus={warmStripeBrowser}
            disabled={pending || !valid}
          >
            {pending ? 'Opening checkout' : valid ? `Join the Crew, ${money(cents)} a month` : 'Join the Crew'}
          </button>
        </div>
      )}
      {error && (
        <p className="pk-crew-err" role="alert">
          {error}
        </p>
      )}
      <p className="pk-crew-note">Billed monthly, right here on this page. Stop any time from Billing.</p>
    </div>
  )
}
