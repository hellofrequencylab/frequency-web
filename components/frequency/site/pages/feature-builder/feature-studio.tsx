'use client'

// THE FEATURE BUILDER (LIVE-2481): one short builder per feature, the shared island behind /free-spotlight and its
// three siblings. The hero is the builder: a promise with a small clock beside it, one step card at a time on the
// left, the thing being made filling in on the right. The clock is a light challenge (beat 3:00), never a deadline:
// past it, it counts bonus time and says so kindly. The draft lives in the visitor's own browser until they finish,
// so they can leave and come back; a member who is signed in saves straight into the feature, a visitor signs in
// first (lib/feature-builder/actions.ts) and reviews public posts before publishing. The finish shows what they made and
// offers the next feature beside "I'm done for now" (NextSteps), so nobody is walked through all four.
//
// Each page hands in its own steps and preview; everything else (the clock, the steps bar, saving, the hand-over and
// the finish) is here, so the four builders behave the same. Styles: feature-studio.css plus the builder's own
// card, field and button classes from create-space.css.
import { GoogleMark } from '@/components/google-mark'
import Link from 'next/link'
import { Select } from '@/components/ui/select'
import { needsPublicationReview } from '@/lib/feature-builder/publication'
import { PublicationContext } from './publication-context'
import { useContext, useEffect, useRef, useState, useTransition } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { FqIcon } from '@/components/frequency/icon'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD } from '@/lib/auth/bot-check'
import { Input, Textarea } from '@/components/ui/field'
import { claimFeatureWithEmail, claimFeatureWithGoogle, finishSignedIn, saveFeatureDraftForLater } from '@/lib/feature-builder/actions'
import { Dialog } from '@/components/ui/dialog'
import { FEATURE_SIGNAL_URL, type FeatureSignal } from '@/lib/feature-builder/signal'
import { visitorKeyFrom } from '@/lib/create-space/signal'
import { feature as featureEntry, type FeatureId } from '@/lib/feature-builder/catalog'
import { DRAFT_FIELDS, cleanDraft, type FeatureDraft } from '@/lib/feature-builder/draft'
import { fillEmpty, knownFromDrafts, seedFor } from '@/lib/feature-builder/carry'
import { clockView, readClock, startClock, stopClock, type ClockState } from '@/lib/feature-builder/clock'
import { formatClock } from '@/lib/launch/clock'
import { POST_EVENT_COST, newSpacePlanLine } from '@/lib/core/launch-dates'
import '../create-space/create-space.css'
import './feature-studio.css'
import { VenueField } from './venue-field'
import { ShareButton } from '@/components/discover/share-button'
import { isAutomatedBrowser } from '@/lib/analytics/automated-browser'

export interface StudioField {
  key: string
  label: string
  placeholder?: string
  hint?: string
  kind?: 'input' | 'textarea' | 'url' | 'email' | 'choice' | 'date' | 'time' | 'venue'
  /** For a choice: the options, one tap each. An option with an image shows as a photo tile (the event covers). */
  options?: readonly { value: string; label: string; hint?: string; image?: string }[]
  rows?: number
  /** Tap-to-fill starters shown under the field. */
  examples?: readonly string[]
  autoComplete?: string
}

export interface StudioStep {
  id: string
  /** The steps bar label, one or two words. */
  label: string
  title: ReactNode
  sub?: string
  fields: readonly StudioField[]
  /** A save step (owner 2026-12-10): the visitor's email, which keeps the draft so they can post now or later. Signed-in
   *  members never see it; their account already holds the work. */
  save?: boolean
}

export interface StudioCopy {
  /** The H1 lead; the clause "in N minutes." follows it in serif. */
  headline: string
  sub: string
  /** The finish button for a member who is signed in. */
  publishLabel: string
  /** What the hand-over says will happen once they are signed in. */
  claimLine: string
  /** The save promise beside the clock ("Save a draft, post later"). Only builders with a save step pass it. */
  saveLine?: string
  /** The other first job's builder, offered in one line under the first step (LIVE-3516). */
  altDoor?: { lead: string; label: string; href: string }
}

export interface StudioDone {
  /** The live address of what they made, when it has one. */
  liveHref: string | null
}

interface Props {
  feature: FeatureId
  steps: readonly StudioStep[]
  copy: StudioCopy
  signedIn: boolean
  /** Set when the page opens on a finished build (?done=1 after the hand-over, or a member's own save). */
  done: StudioDone | null
  /** A save the finish route could not make (?e=save) or a draft that did not survive (?e=draft). */
  error: 'save' | 'draft' | null
  preview: (draft: FeatureDraft) => ReactNode
  /** The what's-next card, rendered by the page (server markup) and shown once the build is done. */
  next: ReactNode
  /** Seed values a door already knew (a name from the profile, a kit from a theme page). */
  seed?: Partial<FeatureDraft>
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** The wall clock, read only from handlers and effects. */
const wallClock = () => Date.now()
const draftKey = (f: FeatureId) => `fq-fb-draft-${f}`
/** The address this browser saved the draft under, so a visitor who comes back is not asked twice. */
const savedKey = (f: FeatureId) => `fq-fb-saved-${f}`
/** The leave prompt shows once per tab. */
const askedKey = (f: FeatureId) => `fq-fb-asked-${f}`

/** The builders that post an event or a weekly series: always free to post, beta or not (owner 2026-12-10). */
function postsEvents(feature: FeatureId): boolean {
  return feature === 'event' || feature === 'series'
}

function readStored(feature: FeatureId, key = draftKey(feature)): FeatureDraft | null {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? cleanDraft(feature, JSON.parse(raw)) : null
  } catch {
    return null
  }
}

export function FeatureStudio({ feature, steps: allSteps, copy, signedIn, done, error, preview, next, seed }: Props) {
  const entry = featureEntry(feature)
  const publisher = useContext(PublicationContext)
  const review = publisher?.review
  const publishing = needsPublicationReview(feature)
  const storageKey = publisher ? draftKey(feature) + '-' + publisher.profileId : draftKey(feature)
  const [publishAs, setPublishAs] = useState(publisher?.spaces.length ? '' : 'personal')
  const needsHandle = feature === 'spotlight' && !!publisher && !publisher.handle
  const missingDestination = publishing && (!publisher || needsHandle || !publishAs)
  const steps = signedIn ? allSteps.filter((s) => !s.save) : allSteps
  const optionalTimer = feature === 'event' || feature === 'spotlight'
  const [timed, setTimed] = useState(!optionalTimer)
  const started = useRef(false)
  const budgetMs = entry.minutes * 60_000
  const [draft, setDraft] = useState<FeatureDraft>(() => review ?? ({ ...cleanDraft(feature, {}), ...cleanSeed(feature, seed) }))
  const [step, setStep] = useState(0)
  const [phase, setPhase] = useState<'build' | 'claim' | 'sent' | 'done'>(done ? 'done' : review ? 'claim' : 'build')
  const [clock, setClock] = useState<ClockState>({ startedAt: null, endedAt: null })
  const [now, setNow] = useState(0)
  const [email, setEmail] = useState('')
  // The invisible bot check (SEC-047). A token works once, so each send remounts the widget for a fresh one.
  const [botToken, setBotToken] = useState('')
  const [botRound, setBotRound] = useState(0)
  const [note, setNote] = useState<string | null>(error === 'save' ? 'We could not save that. Try again.' : error === 'draft' ? 'We lost part of that. Check the steps and try again.' : null)
  const [liveHref, setLiveHref] = useState<string | null>(done?.liveHref ?? null)
  // THE SAVE (owner 2026-12-10). savedTo is the address the draft is kept under, once given (the save step or the
  // leave prompt). The prompt opens when someone with a half-typed draft and no saved address heads for the door.
  const [savedTo, setSavedTo] = useState<string | null>(null)
  const [ask, setAsk] = useState<null | 'leaving' | 'later'>(null)
  const [askEmail, setAskEmail] = useState('')
  const [askNote, setAskNote] = useState<string | null>(null)
  const [askDone, setAskDone] = useState(false)
  const [pending, start] = useTransition()
  const restored = useRef(false)
  /** The tab's own key for the funnel signals (lib/feature-builder/signal.ts): minted on the first signal, never a cookie. */
  const visitor = useRef<string | null>(null)
  // SCAN-1368: start and claim, two closed events with no typed text, one per tab, event and feature. A count, never a blocker.
  const signal = (event: FeatureSignal, extra: { method?: 'email' | 'google' } = {}) => {
    if (signedIn) return // a member's build is counted on the server, with the member as actor
    if (isAutomatedBrowser()) return // LIVE-3547: our own Playwright walks are not visitors
    try {
      visitor.current ??= visitorKeyFrom(window.sessionStorage, () => crypto.randomUUID())
      void fetch(FEATURE_SIGNAL_URL, { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ v: visitor.current, event, props: { feature, ...extra } }) }).catch(() => {})
    } catch { /* no fetch, no storage: the page is still the page */ }
  }
  const cardRef = useRef<HTMLDivElement>(null)

  // Pick up a draft and a clock this browser already has (a visitor who left and came back).
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    const stored = review ? null : readStored(feature, storageKey)
    const c = readClock(feature)
    // Restoring browser-only state after hydration is what this effect is for (the draft, the saved address, the clock).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stored && !done) setDraft((d) => ({ ...d, ...Object.fromEntries(Object.entries(stored).filter(([, v]) => v)) }))
    // LIVE-3122: nothing saved for this builder yet, so what the other builders already hold (a Spotlight's name and
    // line) fills the fields still empty. A member's profile seed came from the server and is already in place.
    else if (!done && !review && !publisher) setDraft((d) => fillEmpty(d, seedFor(feature, knownFromDrafts((f) => (f === feature ? null : readStored(f))))))
    if (!done && !signedIn) {
      try {
        const kept = window.localStorage.getItem(savedKey(feature))
        if (kept && EMAIL.test(kept)) { setSavedTo(kept); setEmail(kept); setAskEmail(kept) }
      } catch { /* nothing kept */ }
    }
    setClock(done ? stopClock(feature) : c)
    setNow(wallClock())
    if (done && !publishing) { try { window.localStorage.removeItem(storageKey); window.localStorage.removeItem(savedKey(feature)) } catch { /* nothing kept */ } }
  }, [feature, done, signedIn, publisher, review, storageKey, publishing])

  // The clock ticks only while it runs.
  useEffect(() => {
    if (!timed || !clock.startedAt || clock.endedAt) return
    const t = window.setInterval(() => setNow(wallClock()), 500)
    return () => window.clearInterval(t)
  }, [timed, clock.startedAt, clock.endedAt])

  const view = clockView(clock, now, budgetMs)
  const current = steps[step]
  const fieldsOf = (s: StudioStep) => s.fields.map((f) => f.key)
  const required = new Set(DRAFT_FIELDS[feature].filter((f) => f.required).map((f) => f.key))
  const stepReady = (s: StudioStep) => s.save ? EMAIL.test(email.trim()) : fieldsOf(s).every((k) => !required.has(k) || (draft[k] ?? '').trim().length > 0)
  const typed = Object.values(draft).some((v) => (v ?? '').trim().length > 0)

  // THE LEAVE PROMPT (owner 2026-12-10: "Don't let them bounce without getting their email"). Once something is typed
  // and no address is saved, the first move toward leaving opens the save prompt: the pointer heading for the tab bar
  // on a laptop, or coming back to the tab after switching away on a phone. Once per tab, never for a member.
  const askable = !signedIn && !savedTo && typed && (phase === 'build' || phase === 'claim') && steps.some((s) => s.save)
  useEffect(() => {
    if (!askable) return
    try { if (window.sessionStorage.getItem(askedKey(feature)) === '1') return } catch { /* no storage: still ask once */ }
    let fired = false
    const fire = () => {
      if (fired) return
      fired = true
      try { window.sessionStorage.setItem(askedKey(feature), '1') } catch { /* private mode */ }
      setAskNote(null)
      setAskDone(false)
      setAsk('leaving')
    }
    const onOut = (e: MouseEvent) => { if (!e.relatedTarget && e.clientY <= 0) fire() }
    let hiddenAt = 0
    const onVisible = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
      if (hiddenAt && Date.now() - hiddenAt > 1500) fire()
    }
    document.addEventListener('mouseout', onOut)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('mouseout', onOut)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [askable, feature])
  const doneSteps = steps.filter((s, i) => i < step || (phase !== 'build' && stepReady(s))).length

  const edit = (key: string, value: string) => {
    if (clock.startedAt === null) {
      if (timed) setClock(startClock(feature))
      if (!started.current) signal('featurebuilder.started')
      started.current = true
    }
    setNow(wallClock())
    setDraft((d) => {
      const nextDraft = { ...d, [key]: value }
      try { window.localStorage.setItem(storageKey, JSON.stringify(nextDraft)) } catch { /* private mode: the page still works */ }
      return nextDraft
    })
  }
  const focusCard = () => window.setTimeout(() => cardRef.current?.querySelector<HTMLElement>('input,textarea,select,a,button')?.focus({ preventScroll: true }), 60)
  const advance = () => {
    if (step < steps.length - 1) { setStep(step + 1); focusCard(); return }
    setPhase('claim')
    focusCard()
  }
  const goNext = () => {
    setNote(null)
    if (current?.save) {
      if (!EMAIL.test(email.trim())) { setNote('Enter a full email address.'); return }
      start(async () => {
        const res = await keepDraft(email)
        if (!res.ok) { setNote(res.error); return }
        advance()
      })
      return
    }
    // A typed value its field's shape refuses ("1" for Where) stops here with a line to fix it, not at the finish.
    const clean = cleanDraft(feature, draft)
    const refused = current ? fieldsOf(current).find((k) => (draft[k] ?? '').trim() && !clean[k]) : undefined
    if (refused === 'capacity') { setNote('Enter a whole number from 1 to 100,000 or leave the limit blank.'); return }
    if (refused) { setNote(refused === 'place' ? 'Pick a place from the list, type an address, or choose Online.' : 'Check that field and try again.'); return }
    // Once saved, each step keeps the server copy current, so a reminder link opens what they last typed.
    if (savedTo && !signedIn) void keepDraft(savedTo).catch(() => null)
    advance()
  }
  const goBack = () => {
    setNote(null)
    if (phase === 'claim') { setPhase('build'); return }
    if (step > 0) setStep(step - 1)
  }
  const form = (extra: Record<string, string> = {}) => {
    const fd = new FormData()
    fd.set('feature', feature)
    fd.set('draft', JSON.stringify(cleanDraft(feature, draft)))
    for (const [k, v] of Object.entries(extra)) fd.set(k, v)
    return fd
  }
  const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { return '' } }
  /** Keep the draft under an address (lib/feature-builder/actions.ts saveFeatureDraftForLater): the signup lead and the
   *  server copy the come-back reminders read. Remembered in this browser so nobody is asked twice. */
  const keepDraft = async (address: string) => {
    const res = await saveFeatureDraftForLater(form({ email: address.trim(), tz: zone() }))
    if (res.ok) {
      setSavedTo(res.email)
      setEmail(res.email)
      setAskEmail(res.email)
      try { window.localStorage.setItem(savedKey(feature), res.email); window.sessionStorage.setItem(askedKey(feature), '1') } catch { /* private mode */ }
    }
    return res
  }
  const openAsk = (why: 'leaving' | 'later') => {
    setAskNote(null)
    setAskDone(false)
    if (!askEmail && email) setAskEmail(email)
    setAsk(why)
  }
  const saveFromAsk = () => start(async () => {
    setAskNote(null)
    if (!EMAIL.test(askEmail.trim())) { setAskNote('Enter a full email address.'); return }
    const res = await keepDraft(askEmail)
    if (!res.ok) { setAskNote(res.error); return }
    setAskDone(true)
  })
  const finish = () => start(async () => {
    setNote(null)
    const data = form()
    if (publisher) {
      data.set('reviewedAccount', publisher.profileId)
      data.set('publishAs', publishAs)
      if (review) data.set('review', JSON.stringify(review))
    }
    const res = await finishSignedIn(data)
    if (!res.ok) { setNote(res.error); return }
    setClock(stopClock(feature))
    setNow(wallClock())
    setLiveHref(res.liveHref)
    if (postsEvents(feature) && res.liveHref?.startsWith('/events/')) {
      // Replace the draft handoff in this tab. Refresh should recover this event, even if
      // the host has posted a second one since. The route rechecks host and visibility.
      const slug = res.liveHref.slice('/events/'.length)
      const receipt = new URLSearchParams({ done: '1', posted: slug })
      try { window.history.replaceState(null, '', entry.href + '?' + receipt) } catch { /* keep the on-screen receipt */ }
    }
    try {
      window.localStorage.removeItem(storageKey)
      if (review) {
        const previous = readStored(feature)
        if (previous && JSON.stringify(previous) === JSON.stringify(review)) {
          window.localStorage.removeItem(draftKey(feature))
          window.localStorage.removeItem(savedKey(feature))
        }
      }
    } catch { /* nothing kept */ }
    setPhase('done')
  })
  const sendLink = () => start(async () => {
    setNote(null)
    if (!EMAIL.test(email.trim())) { setNote('Enter a full email address.'); return }
    signal('featurebuilder.claimed', { method: 'email' })
    // The browser's zone, so the reminders (SCAN-1368) only arrive 8am to 8pm where the visitor is.
    let tz = ''
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { /* no zone, no reminders */ }
    const res = await claimFeatureWithEmail(form(botToken ? { email: email.trim(), tz, [BOT_CHECK_FIELD]: botToken } : { email: email.trim(), tz }))
    setBotToken('')
    setBotRound((n) => n + 1)
    if (!res.ok) { setNote(res.error); return }
    setPhase('sent')
  })

  const elapsed = timed ? view.elapsedMs : 0
  const under = elapsed > 0 && elapsed <= budgetMs
  return (
    <section id="get-started" className="cs-hero fb-hero" aria-labelledby="fb-h1" data-feature={feature} data-phase={phase}>
      {/* top pinned in px (LIVE-3519): a % inset moved the aura whenever the step card grew, 0.12 to 0.21 layout shift. */}
      <div className="fq-aura" style={{ top: '-8rem' }} aria-hidden="true" />
      <div className="fq-grain" aria-hidden="true" />
      <div className="fb-grid">
        {/* THE WORKBENCH (2026-12-03): the builder is the hero. A compact heading row spans the page, then the step
            card and the thing it makes sit side by side, so the first field is above the fold on a laptop. */}
        <header className="fb-head">
          <div className="fb-head-row">
            <span className="fb-kicker"><FqIcon name={entry.icon} size={14} />{entry.name}<b>{feature === 'spotlight' ? 'Free' : postsEvents(feature) ? POST_EVENT_COST : newSpacePlanLine()}</b></span>
            {optionalTimer && phase === 'build' && (
              <button type="button" className="cs-later" disabled={now === 0} aria-pressed={timed} onClick={() => {
                if (!timed && started.current && !clock.startedAt) setClock(startClock(feature))
                setNow(wallClock())
                setTimed(!timed)
              }}>{timed ? 'Hide timer' : 'Show optional timer'}</button>
            )}
            {timed && <div className={`fb-clock fb-clock-${view.state}`} role="timer" aria-live="off" aria-label={view.aria}>
              <svg viewBox="0 0 36 36" className="fb-ring" aria-hidden="true">
                <circle cx="18" cy="18" r="15.5" className="fb-ring-bg" />
                <circle cx="18" cy="18" r="15.5" className="fb-ring-fg" style={{ strokeDashoffset: `${(1 - view.used) * 97.4}` }} />
              </svg>
              <span className="fb-clock-t">{view.state === 'ready' ? `Beat ${formatClock(budgetMs)}` : view.label}</span>
              <span className="fb-clock-k">{view.caption}</span>
            </div>}
            {copy.saveLine && !signedIn && phase !== 'done' ? <span className="fb-save-pill"><FqIcon name="check" size={12} />{copy.saveLine}</span> : null}
          </div>
          <h1 id="fb-h1" className="cs-h1 fb-h1">
            {phase === 'done' ? <>Your {entry.made} is <em className="fq-iri-text">{entry.doneWord}.</em></> : <>{copy.headline} <em className="fq-iri-text">in {entry.minutes} minutes.</em></>}
          </h1>
          <p className="cs-sub fb-sub">
            {phase === 'done'
              ? under ? `Built in ${formatClock(elapsed)}. That beat the clock.` : elapsed > 0 ? `Built in ${formatClock(elapsed)}. Nicely done.` : entry.doneWord === 'live' ? 'Saved and live. Change anything, any time.' : 'Saved as a draft. Nothing sends until you press Send.'
              : copy.sub}
          </p>
        </header>

        <div className="fb-col">
          <ol className="fb-steps" aria-label="Steps" style={{ '--fb-n': steps.length + 1 } as CSSProperties}>
            {steps.map((s, i) => (
              <li key={s.id} className="fb-step" data-state={phase === 'done' || i < doneSteps ? 'done' : phase === 'build' && i === step ? 'now' : 'off'} aria-current={phase === 'build' && i === step ? 'step' : undefined}>
                <span className="fb-step-bar" aria-hidden="true" />
                <span className="fb-step-l"><span className="fb-step-dot">{phase === 'done' || i < doneSteps ? <FqIcon name="check" size={10} /> : i + 1}</span><span className="fb-step-t">{s.label}</span></span>
              </li>
            ))}
            <li className="fb-step" data-state={phase === 'done' ? 'done' : phase === 'build' ? 'off' : 'now'} aria-current={phase === 'claim' || phase === 'sent' ? 'step' : undefined}>
              <span className="fb-step-bar" aria-hidden="true" />
              <span className="fb-step-l"><span className="fb-step-dot">{phase === 'done' ? <FqIcon name="check" size={10} /> : steps.length + 1}</span><span className="fb-step-t">{entry.doneWord === 'live' ? 'Go live' : 'Save it'}</span></span>
            </li>
          </ol>

          <div ref={cardRef} className="fb-card-slot">
            {phase === 'build' && current ? (
              <div className="cs-card fb-card" key={current.id}>
                <div className="cs-card-head">
                  <h2 className="cs-card-h">{current.title}</h2>
                  {current.sub ? <p className="cs-fine">{current.sub}</p> : null}
                </div>
                {current.fields.map((f) => (
                  <Field key={f.key} field={f} max={DRAFT_FIELDS[feature].find((d) => d.key === f.key)?.max} value={draft[f.key] ?? ''} onChange={(v) => edit(f.key, v)} />
                ))}
                {current.save ? (
                  <>
                    <div className="cs-field fb-field">
                      <label htmlFor="fb-save-email"><span>Your email</span></label>
                      <Input variant="seamless" id="fb-save-email" aria-label="Your email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && stepReady(current)) goNext() }} placeholder="you@example.com" autoComplete="email" inputMode="email" />
                    </div>
                    <ul className="fb-save-list">
                      <li><FqIcon name="check" size={14} />Post it now, or come back and post it later</li>
                      <li><FqIcon name="check" size={14} />We email you a link back to your draft</li>
                      <li><FqIcon name="check" size={14} />Private until you post. No password, no spam</li>
                    </ul>
                  </>
                ) : null}
                {note ? <p className="cs-alert" role="alert">{note}</p> : null}
                <div className={step > 0 ? 'cs-foot cs-foot-between' : 'cs-foot'}>
                  {step > 0 ? <button type="button" className="cs-later" onClick={goBack}>Back</button> : null}
                  <button type="button" className="cs-next" disabled={!stepReady(current) || pending} onClick={goNext}>
                    {current.save ? (pending ? 'Saving...' : 'Save and keep going') : step < steps.length - 1 ? 'Next' : 'Almost there'} <FqIcon name="arrow" />
                  </button>
                </div>
                {feature === 'event' && current.save && !signedIn && (
                  <button type="button" className="fb-later-link" disabled={pending} onClick={advance}>
                    Continue without emailing a draft
                  </button>
                )}
                {!signedIn && steps.some((x) => x.save) ? (
                  savedTo ? (
                    <p className="fb-saved" role="status"><FqIcon name="check" size={14} />Draft saved to <b>{savedTo}</b>. Post it now or come back any time.</p>
                  ) : !current.save ? (
                    <button type="button" className="fb-later-link" onClick={() => openAsk('later')}>Not ready to post? Save it and finish later</button>
                  ) : null
                ) : null}
              </div>
            ) : null}

            {phase === 'claim' ? (
              <div className="cs-card fb-card">
                <div className="cs-card-head">
                  <h2 className="cs-card-h">{entry.doneWord !== 'live' ? <>Ready? <em>Save it.</em></> : signedIn ? <>Ready? <em>Go live.</em></> : <>Save it and <em>go live.</em></>}</h2>
                  <p className="cs-fine">{!signedIn ? copy.claimLine : publishing ? 'Review the preview and the account below before publishing.' : 'It saves to your account right now. You can change anything later.'}</p>
                </div>
                {signedIn ? (
                  <>
                    {publishing && !publisher && <p role="alert">We could not verify your profile. Reload before publishing.</p>}
                    {publisher && (
                      <>
                        <p className="cs-fine">Signed in as <strong>{publisher.name}</strong>{publisher.handle && publisher.name !== '@' + publisher.handle ? ' (@' + publisher.handle + ')' : ''}</p>
                        {feature === 'spotlight' ? (
                          needsHandle ? (
                            <p role="status" className="cs-fine">
                              <Link href="/settings/profile" target="_blank" rel="noopener">Set your handle in Profile</Link> first. Return here and reload to continue.
                            </p>
                          ) : (
                            <p className="cs-fine">Publishing updates your personal name, bio and link at /spotlight/{publisher.handle}.</p>
                          )
                        ) : (
                          <>
                            {publisher.spaces.length ? (
                              <label className="cs-field">
                                <span>Publish as</span>
                                <Select required value={publishAs} disabled={pending} emptyLabel="Choose a host"
                                  onChange={event => setPublishAs(event.target.value)}
                                  options={[
                                    { value: 'personal', label: publisher.name + ' (personal)' },
                                    ...publisher.spaces.map(space => ({ value: space.id, label: space.name + ' / ' + space.slug })),
                                  ]}
                                />
                              </label>
                            ) : <p className="cs-fine">Publishing as yourself.</p>}
                            <p className="cs-fine">This {feature} will be public. Times use Pacific time.</p>
                          </>
                        )}
                      </>
                    )}
                    <button type="button" className="cs-next fb-wide" disabled={pending || missingDestination} onClick={finish}>
                      {pending ? 'Saving...' : copy.publishLabel} <FqIcon name="arrow" />
                    </button>
                  </>
                ) : (
                  <>
                    <form action={claimFeatureWithGoogle} onSubmit={() => signal('featurebuilder.claimed', { method: 'google' })}>
                      <input type="hidden" name="feature" value={feature} />
                      <input type="hidden" name="draft" value={JSON.stringify(cleanDraft(feature, draft))} />
                      <button type="submit" className="cs-google"><GoogleMark /> Continue with Google</button>
                    </form>
                    <div className="fb-or" aria-hidden="true"><span>or</span></div>
                    <label className="cs-field">
                      <span>Your email</span>
                      <Input variant="seamless" aria-label="Your email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" inputMode="email" />
                    </label>
                    <button type="button" className="cs-email-go" disabled={pending} onClick={sendLink}>
                      {pending ? 'Sending...' : 'Email me a link to finish'}
                    </button>
                    <BotCheck key={botRound} onToken={setBotToken} />
                  </>
                )}
                {note ? <p className="cs-alert" role="alert">{note}</p> : null}
                {!signedIn && savedTo ? <p className="fb-saved"><FqIcon name="check" size={14} />Not posting today? It is saved to <b>{savedTo}</b> and we will send you a link back.</p> : null}
                <div className="cs-foot cs-foot-between">
                  <button type="button" className="cs-later" onClick={goBack}>Back</button>
                  {/* A Spotlight is free for anyone, and so is posting an event or a series (owner 2026-12-10); the other builders make a Space, which comes with Crew after the beta (LIVE-2903). */}
                  {!signedIn ? <span className="cs-fine">{feature === 'spotlight' ? 'Free. No card.' : postsEvents(feature) ? `${POST_EVENT_COST}. No card.` : `${newSpacePlanLine()}.`}</span> : null}
                </div>
              </div>
            ) : null}

            {phase === 'sent' ? (
              <div className="cs-card fb-card" role="status">
                <div className="cs-card-head">
                  <span className="cs-card-eyebrow">Check your inbox</span>
                  <h2 className="cs-card-h">One tap and it&apos;s <em>{entry.doneWord === 'live' ? 'live' : 'saved'}.</em></h2>
                  <p className="cs-fine">We sent a link to <b>{email}</b>. {publishing ? 'Open it to review your draft and choose when to publish.' : <>Open it on any device and your {entry.made} {entry.doneWord === 'live' ? 'goes live' : 'is saved'}.</>} {timed ? 'The clock has stopped, so take your time.' : 'Take your time.'}</p>
                </div>
                <button type="button" className="cs-later" onClick={() => setPhase('claim')}>Use a different email</button>
              </div>
            ) : null}

            {phase === 'done' ? (
              <div className="cs-card fb-card fb-done">
                <div className="cs-acts">
                  {liveHref ? <Link href={liveHref} className="cs-go" target="_blank" rel="noopener">Open my {entry.made} <FqIcon name="arrow" /></Link> : null}
                </div>
                {postsEvents(feature) && liveHref?.startsWith('/events/') ? (
                  <p className="cs-fine">
                    <Link href={liveHref + '/manage'}>Manage guests and check-in</Link>
                    {' · '}
                    <a href={liveHref + '/event.ics'} download>{feature === 'series' ? 'Add series to calendar' : 'Add to calendar'}</a>
                  </p>
                ) : null}
                {/* SEND IT TO PEOPLE (LIVE-3532). Hosts who posted from a local group put up 10 events and got 0 RSVPs
                    (Dec 11): nobody they know was told. A posted event's first job is five people who would come. */}
                {feature === 'event' && liveHref?.startsWith('/events/') ? (
                  <div className="mt-4 grid justify-items-start gap-2" data-event-share-step>
                    <p className="text-body-sm text-muted">
                      Now send it to five people who&rsquo;d come. The link opens your event page, where they can RSVP.
                    </p>
                    <ShareButton path={liveHref} title={draft.title || 'An event on Frequency'} text={draft.title ? `Come to ${draft.title}` : undefined} label="Send it to people" />
                  </div>
                ) : null}
                {next}
              </div>
            ) : null}
          </div>
          {/* ONE HOST DOOR (LIVE-3516): every builder is a way in, so the first step says where the other first job
              starts. A host who only wants one date on the calendar is not walked through a whole Space, and the other
              way round. One quiet line, not the builder ladder the strip-down cut (LIVE-2800). */}
          {copy.altDoor && phase === 'build' && step === 0 ? (
            <p className="fb-alt-door">
              {copy.altDoor.lead} <Link href={copy.altDoor.href}>{copy.altDoor.label}</Link>
            </p>
          ) : null}
        </div>

        <div className="fb-preview" aria-label={`Preview of your ${entry.made}`}>
          <div className="fb-glow" aria-hidden="true" />
          {feature === 'spotlight' && <p className="cs-fine">Publishing as your personal profile. Your Space website stays separate.</p>}
          {preview(draft)}
          {feature === 'event' && cleanDraft(feature, draft).capacity && <p className="cs-fine">Guest limit of {draft.capacity}</p>}
          <span className="fb-draft-badge"><span className="cs-dot" />{phase === 'done' ? 'Live' : savedTo ? 'Draft saved. Only you can see it' : 'Draft, only you can see this'}</span>
        </div>
      </div>

      <Dialog open={ask !== null} onClose={() => setAsk(null)} ariaLabelledBy="fb-ask-h" align="center" className="max-w-md">
        <div className="cs-card fb-card fb-ask">
          {askDone ? (
            <>
              <div className="cs-card-head">
                <span className="cs-card-eyebrow">Saved</span>
                <h2 id="fb-ask-h" className="cs-card-h">Your {entry.made} is <em>safe.</em></h2>
                <p className="cs-fine">It is saved to <b>{savedTo}</b>, and we will email you a link back to it. Post it now, or whenever you are ready.</p>
              </div>
              <button type="button" className="cs-next fb-wide" onClick={() => setAsk(null)}>Keep going <FqIcon name="arrow" /></button>
            </>
          ) : (
            <>
              <div className="cs-card-head">
                <h2 id="fb-ask-h" className="cs-card-h">{ask === 'leaving' ? <>Don&apos;t lose your <em>{entry.made}.</em></> : <>Save it and <em>post later.</em></>}</h2>
                <p className="cs-fine">Add your email and your draft is saved. We send you a link back, so you can finish and post it whenever you are ready. Private until then.</p>
              </div>
              <label className="cs-field">
                <span>Your email</span>
                <Input variant="seamless" aria-label="Your email" type="email" value={askEmail} onChange={(e) => setAskEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveFromAsk() }} placeholder="you@example.com" autoComplete="email" inputMode="email" autoFocus />
              </label>
              {askNote ? <p className="cs-alert" role="alert">{askNote}</p> : null}
              <button type="button" className="cs-next fb-wide" disabled={pending} onClick={saveFromAsk}>{pending ? 'Saving...' : 'Save my draft'} <FqIcon name="arrow" /></button>
              <button type="button" className="cs-later fb-ask-stay" onClick={() => setAsk(null)}>Keep editing</button>
            </>
          )}
        </div>
      </Dialog>
    </section>
  )
}

function cleanSeed(feature: FeatureId, seed: Partial<FeatureDraft> | undefined): FeatureDraft {
  if (!seed) return {}
  const clean = cleanDraft(feature, seed)
  return Object.fromEntries(Object.entries(clean).filter(([, v]) => v))
}

function Field({ field, max, value, onChange }: { field: StudioField; max: number | undefined; value: string; onChange: (v: string) => void }) {
  const id = `fb-${field.key}`
  return (
    <div className="cs-field fb-field">
      <label htmlFor={field.kind === 'choice' ? undefined : id} id={`${id}-l`}><span>{field.label}{field.hint ? <i> {field.hint}</i> : null}</span></label>
      {field.kind === 'choice' ? (
        <div className={field.options?.some((o) => o.image) ? 'fb-choices fb-choices-img' : 'fb-choices'} role="radiogroup" aria-labelledby={`${id}-l`}>
          {(field.options ?? []).map((o) => (
            <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={o.image ? 'fb-choice fb-choice-img' : 'fb-choice'} onClick={() => onChange(value === o.value && o.image ? '' : o.value)}>
              {o.image ? <span className="fb-choice-ph" style={{ backgroundImage: `url(${o.image})` }} aria-hidden="true" /> : null}
              <b>{o.label}</b>{o.hint ? <span>{o.hint}</span> : null}
            </button>
          ))}
        </div>
      ) : field.kind === 'venue' ? (
        <VenueField id={id} label={field.label} value={value} placeholder={field.placeholder} max={max} onChange={onChange} />
      ) : field.kind === 'textarea' ? (
        <Textarea variant="seamless" id={id} aria-label={field.label} className="cs-offer" rows={field.rows ?? 3} value={value} placeholder={field.placeholder} maxLength={max} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input variant="seamless" id={id} aria-label={field.label} type={field.kind === 'url' || field.kind === 'email' || field.kind === 'date' || field.kind === 'time' ? field.kind : 'text'} inputMode={field.kind === 'url' ? 'url' : undefined} value={value} placeholder={field.placeholder} maxLength={max} autoComplete={field.autoComplete} onChange={(e) => onChange(e.target.value)} />
      )}
      {field.examples?.length ? (
        <div className="cs-chips fb-chips">
          {field.examples.map((x) => (
            <button key={x} type="button" className="cs-chip-btn" onClick={() => onChange(x)}>{x}</button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
