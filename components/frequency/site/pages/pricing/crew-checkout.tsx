'use client'

// THE CREW CHECKOUT ON /pricing (owner 2026-12-16: "From there it should be on page checkout"; Join Crew used to send
// people to /upgrade, "confusing as hell"). The Crew card's buy side: Monthly or Once, an amount, one button, and the
// card form right under it. The session is the one /upgrade mints (startMembershipCheckout: Crew monthly, or a
// one-time Crew gift), rendered by CheckoutPanel, with the hosted page as the fallback (docs/CHECKOUT.md §3).
//
// Signed out: Crew lives on a member's profile, so the card asks for an email and sends a sign-in code. The code
// signs this page in and comes back to /pricing with the Crew card open on the same amount and the card form
// opening by itself (`?crew=<cents>&crewPer=<month|once>`). The page is ISR, so this island reads the URL itself.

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

type Per = 'month' | 'once'

/** "$5", and "$4.99" for a floor that must never read as a rounded "$5". */
const money = (cents: number): string => {
  const d = cents / 100
  return Number.isInteger(d) ? `$${d}` : `$${d.toFixed(2)}`
}

/** The Crew amount and rhythm a sign-in round trip carried back, or null. PURE. */
export function crewReturnFromSearch(search: string): { cents: number; per: Per } | null {
  const q = new URLSearchParams(search)
  const cents = Number(q.get('crew'))
  if (!Number.isFinite(cents) || cents <= 0) return null
  return { cents: Math.round(cents), per: q.get('crewPer') === 'once' ? 'once' : 'month' }
}

export function CrewCheckout({ amounts }: { amounts: { cents: number[]; suggested: number; minCents: number } }) {
  const crew = useCrewOn()
  const [per, setPer] = useState<Per>('month')
  const [picked, setPicked] = useState<number | 'other'>(amounts.suggested)
  const [other, setOther] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<{ clientSecret: string; sessionId: string | null; per: Per; cents: number } | null>(null)
  const [askEmail, setAskEmail] = useState(false)
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [botRound, setBotRound] = useState(0)
  const botRef = useRef('')
  const [pending, start] = useTransition()
  const arrived = useRef(false)

  const cents = picked === 'other' ? Math.round(Number(other.replace(/[^0-9.]/g, '')) * 100) : picked
  const valid = Number.isFinite(cents) && cents >= amounts.minCents
  const label = valid ? `${money(cents)}${per === 'month' ? ' a month' : ', once'}` : null

  // Back from the sign-in code: open the Crew card on the same amount and start the card form, once.
  useEffect(() => {
    if (arrived.current) return
    arrived.current = true
    const back = crewReturnFromSearch(window.location.search)
    if (!back) return
    // Read from the URL (outside React) once, then applied after this effect, not inside it.
    queueMicrotask(() => {
      crew?.setOn(true)
      setPer(back.per)
      if (amounts.cents.includes(back.cents)) setPicked(back.cents)
      else {
        setPicked('other')
        setOther(String(back.cents / 100))
      }
      pay(back.cents, back.per)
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

  function pay(amount = cents, rhythm = per) {
    if (!Number.isFinite(amount) || amount < amounts.minCents) {
      setError(`Choose ${money(amounts.minCents)} or more.`)
      return
    }
    setError(null)
    warmStripeBrowser()
    start(async () => {
      const r = await startMembershipCheckout(amount, rhythm === 'once' ? 'once' : 'monthly')
      if (isError(r)) {
        if (r.error === 'Not signed in') setAskEmail(true)
        else setError(r.error)
      } else if (r.data.clientSecret) setSession({ clientSecret: r.data.clientSecret, sessionId: r.data.sessionId ?? null, per: rhythm, cents: amount })
      else if (r.data.url) window.location.href = r.data.url
      else setError('Could not start checkout. Try again.')
    })
  }

  /** The card form could not mount: the same purchase, on Stripe's own page. */
  function fallBackToHosted() {
    const was = session
    setSession(null)
    setError('Opening secure checkout…')
    start(async () => {
      const r = await startMembershipCheckout(was?.cents ?? cents, (was?.per ?? per) === 'once' ? 'once' : 'monthly', { forceHosted: true })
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
      fd.set('next', `/pricing?crew=${cents}&crewPer=${per}#plans`)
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
          priceLabel={`${money(session.cents)}${session.per === 'month' ? ' a month' : ' once'}`}
          onFellBack={fallBackToHosted}
          onPaid={session.per === 'month' && session.sessionId ? () => settleMembershipCheckoutAction(session.sessionId as string) : undefined}
          doneTitle={session.per === 'month' ? 'Welcome to the Crew.' : 'Thank you.'}
          doneBody={
            session.per === 'month'
              ? 'Your Crew mark is on your profile. A receipt is on its way to your email.'
              : 'Your gift backs the work. A receipt is on its way to your email.'
          }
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
        <p className="pb-per">How much would you like to chip in? Once or monthly, your pick.</p>
      </div>
      <div className="pk-crew-per" role="group" aria-label="How often">
        {(['month', 'once'] as const).map((p) => (
          <button key={p} type="button" aria-pressed={per === p} onClick={() => setPer(p)}>
            {p === 'month' ? 'Monthly' : 'Once'}
          </button>
        ))}
      </div>
      <div className="pk-amts" role="group" aria-label="Amount">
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
            aria-label="Your amount in dollars"
            placeholder={String(amounts.suggested / 100)}
            value={other}
            onChange={(e) => setOther(e.target.value)}
          />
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
            {pending ? 'Opening checkout' : label ? `Join the Crew, ${label}` : 'Join the Crew'}
          </button>
        </div>
      )}
      {error && (
        <p className="pk-crew-err" role="alert">
          {error}
        </p>
      )}
      <p className="pk-crew-note">You pay right here, on this page. Monthly stops whenever you like.</p>
    </div>
  )
}
