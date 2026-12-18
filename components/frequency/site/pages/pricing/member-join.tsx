'use client'

// JOIN FREE, RIGHT IN THE MEMBER BOX (owner 2026-12-17 02:41Z: "The Member Box is the core feature and needs to be
// pronounced. Join FREE and Join the Crew for buttons. Each button drops down into the info box they fill in to create
// their membership. All on one page.", LIVE-4485). The same join /join runs, made small: Continue with Google, or a
// name and an email. Join free parks the name and handle (the induction cookie), notes the lead, and sends the sign-in
// link and 6-digit code; the code box then opens here, and the link lands on /join/complete, the finisher that writes
// the profile. An address that already has an account is told to log in instead. Nothing here is new server code.

import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { joinEmailHasAccount, stashPendingInduction } from '@/app/join/(induction)/actions'
import { captureLead } from '@/app/join/(induction)/lead-actions'
import { sendSignupLink, signInWithGoogle } from '@/app/sign-in/actions'
import { EmailCodeForm } from '@/app/sign-in/email-code-form'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD, botCheckSiteKey } from '@/lib/auth/bot-check'
import { Input } from '@/components/ui/field'
import { GoogleMark } from '@/components/google-mark'
import { pickHandle } from '../join/frequency-join'
import { useCrewOn } from './plan-period'
import { crewReturnFromSearch } from './crew-checkout'

const COMPLETE_PATH = '/join/complete'
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
/** In-app browsers where Google refuses its own sign-in: the Google button hides there (same rule as /join). */
const WEBVIEW_RE = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|TikTok|musical_ly|Line\/|; wv\)/i
const noSubscribe = () => () => {}

export function MemberJoin() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [hasAccount, setHasAccount] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [botRound, setBotRound] = useState(0)
  const botRef = useRef('')
  const [pending, start] = useTransition()
  const googleOk = useSyncExternalStore(noSubscribe, () => !WEBVIEW_RE.test(navigator.userAgent), () => true)

  async function tokenNow(): Promise<string> {
    for (let i = 0; i < 20 && !botRef.current && botCheckSiteKey(); i++) await new Promise((r) => setTimeout(r, 200))
    return botRef.current
  }

  function onJoin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const displayName = name.trim()
    const address = email.trim()
    if (!displayName) return setError('Add your name so people know who they’re meeting.')
    if (!EMAIL_RE.test(address)) return setError('That email doesn’t look right. Check it and try again.')
    setError('')
    start(async () => {
      try {
        const handle = await pickHandle(displayName)
        await stashPendingInduction({ displayName, handle, bio: '', location: '', lat: null, lng: null, intent: '', interests: '', heardAbout: '', beat: 1 })
        // The lead step carries the bot check's token too (LIVE-4546).
        const botToken = await tokenNow()
        try {
          await Promise.race([
            captureLead({ email: address, step: 1, source: 'beta_induction', displayName, handle, botToken, payload: { entry: 'pricing' } }),
            new Promise((r) => setTimeout(r, 2000)),
          ])
        } catch {
          /* the lead row is a follow-up aid, never a precondition for joining */
        }
        const { exists } = await joinEmailHasAccount(address).catch(() => ({ exists: false }))
        if (exists) return setHasAccount(address)
        const fd = new FormData()
        fd.set('email', address)
        fd.set('next', COMPLETE_PATH)
        const token = await tokenNow()
        if (token) fd.set(BOT_CHECK_FIELD, token)
        const res = await sendSignupLink(fd)
        botRef.current = ''
        setBotRound((n) => n + 1)
        if (!res.ok) return setError(res.error)
        setSentTo(address)
      } catch {
        setError('Something went wrong on our side. Try again in a moment.')
      }
    })
  }

  if (sentTo)
    return (
      <div className="fc-join is-sent">
        <h3>Check your email.</h3>
        <p>
          We sent a link and a 6-digit code to <b>{sentTo}</b>. Open the link, or type the code here.
        </p>
        <EmailCodeForm email={sentTo} />
        <button type="button" className="pk-crew-link" onClick={() => setSentTo('')}>
          Use a different email
        </button>
      </div>
    )

  return (
    <div className="fc-join">
      {googleOk && (
        <form action={signInWithGoogle} className="fc-join-google">
          <input type="hidden" name="next" value={COMPLETE_PATH} />
          <button className="btn btn-ghost fq-iri-rim" type="submit">
            <GoogleMark />
            Continue with Google
          </button>
        </form>
      )}
      <form className="fc-join-form" noValidate onSubmit={onJoin}>
        <label>
          <span>Your name</span>
          <Input name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="First and last" />
        </label>
        <label>
          <span>Your email</span>
          <Input
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (hasAccount) setHasAccount('')
            }}
            placeholder="you@example.com"
          />
        </label>
        <button type="submit" className="btn fq-iri-btn" disabled={pending}>
          {pending ? 'Joining' : 'Join free'}
        </button>
      </form>
      {hasAccount && (
        <p className="pk-crew-err" role="alert">
          {hasAccount} already has an account. <Link href="/sign-in?next=/pricing">Log in</Link> instead.
        </p>
      )}
      {error && (
        <p className="pk-crew-err" role="alert">
          {error}
        </p>
      )}
      <p className="pk-crew-note">We email you a sign-in link and a 6-digit code. No password, no card.</p>
      <BotCheck key={botRound} onToken={(t) => (botRef.current = t)} />
    </div>
  )
}

/** The Member box's two doors (owner 2026-12-17 02:41Z, LIVE-4485): Join FREE and Join the Crew, side by side and
 *  equally loud. Each opens its own form in the box; opening one closes the other. The Crew side rides the Crew scope
 *  (so a sign-in round trip with ?crew= reopens it on its own), the free side is local. */
export function MemberDoors({ crew }: { crew: React.ReactNode | null }) {
  const scope = useCrewOn()
  const [free, setFree] = useState(false)
  const crewOpen = Boolean(scope?.on)
  // Back from the Crew sign-in code (?crew=): open the Crew side so its checkout mounts and picks the amount up.
  useEffect(() => {
    if (crewReturnFromSearch(window.location.search)) scope?.setOn(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, [])
  const openFree = () => {
    setFree(!free)
    if (scope?.on) scope.setOn(false)
  }
  const openCrew = () => {
    scope?.setOn(!crewOpen)
    setFree(false)
  }
  return (
    <>
      <div className="fc-doors">
        <button type="button" className={free ? 'btn fq-iri-btn fc-door is-on' : 'btn fq-iri-btn fc-door'} aria-expanded={free} aria-controls="fc-join-free" onClick={openFree}>
          Join FREE
          <span className="fc-chev" aria-hidden="true" />
        </button>
        {crew && (
          <button type="button" className={crewOpen ? 'btn btn-ghost fq-iri-rim fc-door is-on' : 'btn btn-ghost fq-iri-rim fc-door'} aria-expanded={crewOpen} aria-controls="fc-crew" onClick={openCrew}>
            Join the Crew
            <span className="fc-chev" aria-hidden="true" />
          </button>
        )}
      </div>
      {free && (
        <div className="fc-drop" id="fc-join-free">
          <div className="fc-drop-why">
            <h3>Make your free membership.</h3>
            <p>Your name and email are all it takes. Find Circles and Events near you, RSVP, follow people and say hello.</p>
          </div>
          <MemberJoin />
        </div>
      )}
      {crew && crewOpen && (
        <div className="fc-drop" id="fc-crew">
          {crew}
        </div>
      )}
    </>
  )
}
