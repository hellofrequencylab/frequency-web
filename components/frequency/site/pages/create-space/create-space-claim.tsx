'use client'

// /create-a-space, the fifth step: save what was built and claim the handle (README section 3, step 5), and the
// saved state after it. Signed out there are two doors, the same two /sign-in has: Google, or a link emailed to the
// address from step 3, through the actions in app/(marketing)/launch-your-business/actions.ts. Signed in there is no
// account to make: one button takes the answers to the launch page. Nothing is promised that has not happened: the
// Space is made on the launch page, when the Spotlight is published. Styles: create-space.css (cs-sum, cs-google...).
import { GoogleMark } from '@/components/google-mark'
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState, useSyncExternalStore, useTransition } from 'react'
import { FqIcon } from '@/components/frequency/icon'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD } from '@/lib/auth/bot-check'
import { claimWithEmail, claimWithGoogle, continueSignedIn } from '@/app/(marketing)/launch-your-business/actions'
import { serializeDraft } from '@/lib/create-space/builder'
import { browserZone } from '@/lib/create-space/lead'
import { doorArrival } from '@/lib/create-space/door'
import { encodePlanIntent } from '@/lib/create-space/plan-intent'
import type { BuilderDraft } from '@/lib/create-space/builder'
import { joinList } from '@/lib/create-space/preview-site'

export interface Saved {
  email: string
  keepBuildingHref: string | null
}

/** Who is signed in, if anyone. The page is static, so the browser asks once the card is on screen. */
interface Viewer { signedIn: boolean; name: string }

function useViewer(): Viewer | null {
  const [viewer, setViewer] = useState<Viewer | null>(null)
  useEffect(() => {
    let live = true
    fetch('/api/viewer', { credentials: 'same-origin', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (live) setViewer({ signedIn: data?.signedIn === true, name: String(data?.profile?.display_name ?? '').trim() }) })
      .catch(() => { if (live) setViewer({ signedIn: false, name: '' }) })
    return () => { live = false }
  }, [])
  return viewer
}

interface SaveCardProps {
  draft: BuilderDraft
  handle: string
  siteName: string
  kitLabel: string
  /** The cover the preview wears, for the summary row. */
  coverSrc: string
  /** The honeypot was filled: nothing leaves the browser, the card only looks like it worked. */
  trapped: boolean
  /** The local draft has left the browser: stop keeping it. */
  onHandOver: () => void
  onSaved: (saved: Saved) => void
  /** The email from step 3 is missing or malformed: go back and fix it. */
  onNeedEmail: () => void
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const subscribeZone = () => () => {}
const serverZone = () => null
/** The plan a /pricing card named (`?plan=`), sent with the hand-over so the launch can end on its billing page (SCAN-1362).
 *  The server keeps only a paid plan it knows. */
const browserPlan = () => {
  const q = new URLSearchParams(window.location.search)
  const a = doorArrival((k) => q.get(k))
  // `business:month` when the door named a period too (the Founding Business button), so the billing page opens on it.
  return encodePlanIntent(a.plan, a.period)
}
const serverPlan = () => ''

export function SaveCard({ draft, handle, siteName, kitLabel, coverSrc, trapped, onHandOver, onSaved, onNeedEmail }: SaveCardProps) {
  const viewer = useViewer()
  const zone = useSyncExternalStore(subscribeZone, browserZone, serverZone)
  const plan = useSyncExternalStore(subscribeZone, browserPlan, serverPlan)
  const [err, setErr] = useState('')
  const [pending, start] = useTransition()
  // The invisible bot check (SEC-047). A token works once, so each send remounts the widget for a fresh one.
  const [botToken, setBotToken] = useState('')
  const [botRound, setBotRound] = useState(0)
  const email = draft.email.trim()
  const hostName = draft.hostName.trim() || 'you'

  const sendLink = () => {
    if (!EMAIL.test(email)) { onNeedEmail(); return }
    setErr('')
    if (trapped) { onSaved({ email, keepBuildingHref: null }); return }
    start(async () => {
      const data = new FormData()
      data.set('email', email)
      data.set('draft', serializeDraft(draft))
      const tz = browserZone()
      if (tz) data.set('tz', tz)
      if (plan) data.set('plan', plan)
      if (botToken) data.set(BOT_CHECK_FIELD, botToken)
      const res = await claimWithEmail(data)
      setBotToken('')
      setBotRound((n) => n + 1)
      if (!res.ok) { setErr(res.error); return }
      onHandOver()
      onSaved({ email: res.email, keepBuildingHref: res.keepBuildingHref })
    })
  }

  const launch = () => {
    setErr('')
    start(async () => {
      const data = new FormData()
      data.set('draft', serializeDraft(draft))
      const tz = browserZone()
      if (tz) data.set('tz', tz)
      if (plan) data.set('plan', plan)
      const res = await continueSignedIn(data)
      if (!res.ok) { setErr(res.error); return }
      onHandOver()
      window.location.assign(res.href)
    })
  }

  return (
    <div className="cs-card fq-iri-rim">
      <h2 className="cs-card-h">Save it. Claim <em>/{handle}.</em></h2>
      <div className="cs-sum">
        <span className="cs-sum-thumb"><Image src={coverSrc} alt="" fill sizes="38px" unoptimized={coverSrc.startsWith('blob:')} style={{ objectFit: 'cover' }} /></span>
        <span className="cs-sum-main">
          <b>{siteName}</b>
          <span>{kitLabel} theme · hosted by {hostName}</span>
        </span>
        <span className="ig-d">Draft</span>
      </div>
      {err ? <p role="alert" className="cs-alert">{err}</p> : null}
      {viewer?.signedIn ? (
        <>
          <button type="button" className="fq-iri-btn cs-google" onClick={launch} disabled={pending}>Continue as {viewer.name || 'me'}<FqIcon name="arrow" size={16} /></button>
          <p className="cs-fine cs-fine-c">You are signed in, so there is no account to make. Your name, handle, look and tools come with you to the launch page.</p>
        </>
      ) : (
        <>
          <form action={claimWithGoogle} onSubmit={(e) => { if (trapped) { e.preventDefault(); onSaved({ email, keepBuildingHref: null }); return } }}>
            <input type="hidden" name="draft" value={serializeDraft(draft)} />
            <input type="hidden" name="tz" value={zone ?? ''} />
            {plan ? <input type="hidden" name="plan" value={plan} /> : null}
            <button type="submit" className="cs-google" disabled={pending}>
              <GoogleMark />
              Save with Google
            </button>
          </form>
          <button type="button" className="cs-email-go" onClick={sendLink} disabled={pending}>Email my link to {email || 'my email'}</button>
          <BotCheck key={botRound} onToken={setBotToken} />
          <p className="cs-fine cs-fine-c">No password. Saving makes your free account and host profile. You agree to the <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy</Link>.</p>
        </>
      )}
    </div>
  )
}

interface SavedCardProps {
  draft: BuilderDraft
  /** The first offering's title, from the preview. */
  firstOffer: string
  tools: readonly string[]
  saved: Saved
  trapped: boolean
}

/** After the link is sent: what the launch page adds next, the one page to keep going on, and a resend. */
export function SavedCard({ draft, firstOffer, tools, saved, trapped }: SavedCardProps) {
  const [again, setAgain] = useState<'idle' | 'sent' | 'failed'>('idle')
  const [pending, start] = useTransition()
  const [botToken, setBotToken] = useState('')
  const [botRound, setBotRound] = useState(0)

  const resend = () => {
    if (trapped) { setAgain('sent'); return }
    start(async () => {
      const data = new FormData()
      data.set('email', saved.email)
      data.set('draft', serializeDraft(draft))
      const tz = browserZone()
      if (tz) data.set('tz', tz)
      const plan = browserPlan()
      if (plan) data.set('plan', plan)
      if (botToken) data.set(BOT_CHECK_FIELD, botToken)
      const res = await claimWithEmail(data)
      setBotToken('')
      setBotRound((n) => n + 1)
      setAgain(res.ok ? 'sent' : 'failed')
    })
  }

  const walk = [
    { icon: 'edit', label: 'Your story', sub: 'A few lines on who you are and who it is for.' },
    { icon: 'ticket', label: 'Your first offering', sub: `${firstOffer}, with a time and a price.` },
    { icon: 'check', label: 'Switched on for you', sub: joinList(tools) },
  ] as const

  return (
    <div className="cs-card fq-iri-rim" aria-live="polite">
      <span className="cs-card-eyebrow"><i className="cs-dot fq-breathe" />Draft saved</span>
      <div className="cs-walk">
        {walk.map((w) => (
          <div key={w.label} className="cs-walk-row">
            <span className="fq-icon-tile"><FqIcon name={w.icon} size={18} /></span>
            <span className="cs-walk-text"><b>{w.label}</b><span>{w.sub}</span></span>
          </div>
        ))}
      </div>
      <div className="cs-acts">
        {saved.keepBuildingHref ? <Link className="cs-go" href={saved.keepBuildingHref}>Keep building<FqIcon name="arrow" size={16} /></Link> : null}
        {again === 'sent' ? <span className="cs-again-ok">Sent again</span> : <button type="button" className="cs-again" onClick={resend} disabled={pending}>Send it again</button>}
        {again === 'failed' ? <span role="alert" className="cs-err">That did not send. Try again in a few minutes.</span> : null}
        {again === 'sent' ? null : <BotCheck key={botRound} onToken={setBotToken} />}
      </div>
    </div>
  )
}
