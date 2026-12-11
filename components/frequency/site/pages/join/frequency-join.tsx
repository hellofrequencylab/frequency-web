'use client'

// The /join BETA ENTRY on the Frequency design (SCAN-879; a progressive slide in SCAN-888; one short
// card that grows in place in SCAN-894): the stock way in, as a compact card centered in the space
// under the site header, over a soft backdrop photo. Three steps:
//
//   1. Join the beta          Name first. The moment the name has a character, the Email field slides
//                             in under it. A valid address saves itself on blur or Enter (the induction
//                             cookie, the lead row, and the sign-in email, once per address), with a
//                             "Saving… / Saved ✓" indicator beside the field and a Retry if it fails.
//                             Once saved, a round "Add a photo" target opens above the name (optional,
//                             parked the moment it is picked).
//   2. Where are you?         optional town: "Turn on location" (the browser's own prompt), a typed
//                             town as the fallback; Skip.
//   3. Confirm and activate   the consent line (Terms, Privacy), then "Confirm and send my link" sends
//                             the one activation email; then Send it again / Use a different email.
//                             (SCAN-906) Nothing is mailed before this confirm: the email field only saves
//                             the draft and checks the address. An address that already has an account
//                             gets "You already have an account. Log in" inline and no email.
//
// ONE TAP TO AN ACCOUNT (LIVE-3580, 2026-12-11: frequ.co/signup had 12 taps and 0 accounts; the one visitor who
// typed name, email and ZIP stopped at step 3 and so was never sent a link). The step-1 button is now the
// explicit confirm: "Join free" saves AND sends the link and 6-digit code, so leaving after step 1 still ends in
// an account. Name and email show together, Continue with Google sits on top (hidden in in-app browsers that
// Google refuses), the town and photo come after the send as optional extras, and the code box is last.
//
// The save is NOT fired on a typing pause: a pause inside "sam@gmail.co" is a valid-looking address and
// would mail a stranger. Blur, Enter, or Continue saves it. Focus: the name takes focus on arrival;
// Enter in the name (or Tab) moves to the email; the email never grabs focus mid-word, and the photo
// target appears without taking focus. Each new step's first control takes focus, and an aria-live
// line announces the email field, the photo target and each step. Under prefers-reduced-motion the
// reveals and the step swap happen without moving (the CSS).
//
// 🔴 NO NEW AUTH PATH AND NO NEW DATA. Everything runs through actions that already exist:
//   · stashPendingInduction parks the answers in the cookie /join/complete's finalizer reads after sign-in
//     (finalizePendingInduction -> writeInduction), exactly as the deferred induction does;
//   · captureLead / updateLead keep the follow-up lead row, bounded so lead bookkeeping never holds anyone
//     on a spinner;
//   · sendSignupLink is signInWithMagicLink's own send (same throttle, same post-login cookie, same signup
//     OTP), returning instead of redirecting so the visitor stays for the photo and the town;
//   · the photo is parked in localStorage under the key the finalizer uploads from, shrunk first through
//     the same prep the induction uses (prepareImageForUpload + downscaleImageFile).
// The profile needs a handle; the induction asks for one, this entry derives it from the name (the
// induction's own suggestion rule) and checks it against /api/check-handle, adding digits if it is taken.
// A member changes it later in settings.
//
// CHROME. app/join/(induction)/page.tsx renders this inside the site shell (<SiteShell>); this body is
// the page between the header and the footer (a `div.jb`, since the shell owns <main>). The stage keeps
// the `.jx-panel` class so site-fx still draws the Join sphere and halos behind the card.

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { useSiteSide } from '@/components/frequency/site/shell/site-root'
import '@/app/themes/active/site-pages-b'
import { joinEmailHasAccount, stashPendingInduction } from '@/app/join/(induction)/actions'
import { captureLead, updateLead } from '@/app/join/(induction)/lead-actions'
import { sendSignupLink, signInWithGoogle } from '@/app/sign-in/actions'
import { EmailCodeForm } from '@/app/sign-in/email-code-form'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD, botCheckSiteKey } from '@/lib/auth/bot-check'
import { Input } from '@/components/ui/field'
import { GoogleMark } from '@/components/google-mark'
import { getBrowserPosition } from '@/lib/geo-browser'
import { reversePlace, searchPlaces, type PlaceSuggestion } from '@/lib/geocode'
import { downscaleImageFile } from '@/lib/images/downscale-image'
import { prepareImageForUpload } from '@/lib/library/image-shrink'
import { safeUploadPreviewSrc } from '@/lib/safe-image-src'
import { getInitials } from '@/lib/utils'
import { FOUNDING_PLACE } from '@/lib/site'
import { FqIcon } from '@/components/frequency/icon'
import type { JoinArea } from './join-area'
import type { SiteEvent } from '@/components/frequency/site/pages/shared/data'

/** The key /join/complete's finalizer uploads the parked photo from (complete/finalizer.tsx). */
const PENDING_AVATAR_KEY = 'fq_pending_avatar'
/** Where the emailed link lands: the finalizer that writes the profile. */
const COMPLETE_PATH = '/join/complete'
/** A visitor's funnel context survives the sign-in round-trip the way the induction carries it: 30-day cookies
 *  completion reads (the cohort tag, the persona) and a `?to=` on the complete path (the landing). */
const CONTEXT_MAX_AGE = 2592000
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const HANDLE_RE = /^[a-z0-9_]{3,30}$/
/** In-app browsers where Google refuses its own sign-in (disallowed_useragent): the Google button hides there. */
const WEBVIEW_RE = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|TikTok|musical_ly|Line\/|; wv\)/i
const noSubscribe = () => () => {}

/** The three steps, in order. The progress indicator and the live region read this. */
const STEPS = [
  { id: 'join', q: 'Join the beta' },
  { id: 'place', q: 'Where are you?' },
  { id: 'sent', q: 'Confirm and activate' },
] as const
const PLACE = 1
const LAST = STEPS.length - 1
/** The control each step hands focus to when it arrives. */
const FIRST_CONTROL = ['jb-name', 'jb-city', 'jb-resend'] as const

type Place = { label: string; lat: number | null; lng: number | null }
type Save = { state: 'idle' | 'saving' | 'saved' | 'error'; error?: string }

/** The induction's suggestion rule ("Daniel Tyack" -> "danieltyack"), padded to the three-letter floor. */
function baseHandle(name: string): string {
  const h = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24)
  return h.length >= 3 ? h : `${h || 'member'}${'000'.slice(h.length)}`.slice(0, 24)
}

async function handleFree(handle: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/check-handle?handle=${encodeURIComponent(handle)}&userId=`)
    const { available } = (await res.json()) as { available: boolean }
    return available
  } catch {
    return false
  }
}

/** A free handle for this name: the plain one, else up to three tries with four digits on the end. If
 *  every check fails the last candidate is kept; the finalizer reports a clash rather than guessing. */
async function pickHandle(name: string): Promise<string> {
  const base = baseHandle(name)
  if (HANDLE_RE.test(base) && (await handleFree(base))) return base
  let candidate = base
  for (let i = 0; i < 3; i++) {
    candidate = `${base}${Math.floor(1000 + Math.random() * 9000)}`
    if (await handleFree(candidate)) break
  }
  return candidate
}

/** Lead bookkeeping, bounded: a hung limiter or attribution read must never become a stuck form. */
async function bounded(p: Promise<unknown>) {
  try {
    await Promise.race([p, new Promise((resolve) => setTimeout(resolve, 2000))])
  } catch {
    /* the lead row is a follow-up aid, never a precondition for joining */
  }
}

export function FrequencyJoin({
  initialStep = 1,
  initialName = '',
  initialHandle = '',
  initialPlace = '',
  sequence,
  persona,
  destinationUrl,
  claimFor,
  whatsOn,
  whatsOnWeek,
  activeCircles,
  area,
}: {
  /** RESUME: 2 = this browser already parked its name and sent a link, so step 1 reopens saved. */
  initialStep?: 1 | 2
  initialName?: string
  initialHandle?: string
  initialPlace?: string
  /** SCAN-851: the funnel the visitor came in on (?seq=). Tags the cohort at completion, as the induction does. */
  sequence?: string
  /** SCAN-851: the persona they picked in the lead flow (?persona=). Stamped at completion. */
  persona?: string
  /** SCAN-851: a safe in-app path (?next= or the funnel's landing) completion sends them to. */
  destinationUrl?: string
  /** LIVE-3217: the found event this visitor is joining to claim. Step 1 says so; the emailed link lands them back
   *  on the event with Claim first. */
  claimFor?: string
  /** LIVE-3531: up to three upcoming public events, shown on step 1 of a bare /join so a visitor sees what
   *  Frequency is. 10 of 10 frequ.co/signup taps left without an account (Dec 11). LIVE-3591: under the form. */
  whatsOn?: SiteEvent[]
  /** LIVE-3591: upcoming events (one per series) in the next seven days, for the one line under the form. */
  whatsOnWeek?: number
  /** LIVE-3592: active Circles on the network, shown beside this week's count as proof. */
  activeCircles?: number
  /** LIVE-3593: where the visitor is (Vercel IP geo, join-area.ts). Absent reads as North County, the old copy. */
  area?: JoinArea
}) {
  const resumed = initialStep === 2
  const [side] = useSiteSide()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(initialName)
  const [email, setEmail] = useState('')
  // SEC-047: the invisible bot check. A token works once, so each send remounts the widget for a fresh one.
  /** The latest token, readable inside an async send that waited for it. */
  const botRef = useRef('')
  const googleOk = useSyncExternalStore(noSubscribe, () => !WEBVIEW_RE.test(navigator.userAgent), () => true)
  const [botRound, setBotRound] = useState(0)
  const [handle, setHandle] = useState(initialHandle)
  /** The address the last link went to: one save (park, lead, send) per address. */
  const [savedTo, setSavedTo] = useState('')
  /** The name the induction cookie holds, so Continue re-parks only when it changed. */
  const [parkedName, setParkedName] = useState(resumed ? initialName : '')
  const [save, setSave] = useState<Save>({ state: 'idle' })
  /** Latched: the photo target opens on the first save and stays (Use a different email keeps it). */
  // SCAN-906: the photo opens only once this window has saved an email; a restored draft (resumed)
  // reopens on name and email alone, since a parked draft no longer means a link went out.
  const [photoShown, setPhotoShown] = useState(false)
  /** The save in flight, so a blur and a Continue click on the same address share one save. */
  const inflight = useRef<{ address: string; done: Promise<boolean> } | null>(null)
  const [error, setError] = useState('')
  const [announce, setAnnounce] = useState('')
  const [pending, startTransition] = useTransition()
  const [resent, setResent] = useState(false)
  // SCAN-906: the address belongs to a member already (no email goes out; they log in instead).
  const [hasAccount, setHasAccount] = useState('')
  // SCAN-906: the activation email goes out only on the last step's confirm, never on the email field.
  const [sentTo, setSentTo] = useState('')

  // Photo
  const [photo, setPhoto] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  // Place
  const [place, setPlace] = useState<Place | null>(initialPlace ? { label: initialPlace, lat: null, lng: null } : null)
  const [locating, setLocating] = useState(false)
  const [locNote, setLocNote] = useState('')
  const [query, setQuery] = useState(initialPlace)
  const [results, setResults] = useState<PlaceSuggestion[]>([])
  const [active, setActive] = useState(-1)

  // Each step's first control takes focus when the step arrives; a one-off target overrides it (Use a
  // different email lands on the email field). The very first paint focuses the name unless resumed.
  const focusNext = useRef<string | null>(null)
  const firstPaint = useRef(true)
  useEffect(() => {
    const first = firstPaint.current
    firstPaint.current = false
    if (first && resumed) return
    // On a phone the first paint does not grab focus: a keyboard over half the screen hides the card and
    // the Google button before the visitor has read a word (every frequ.co/signup tap was a phone).
    if (first && window.matchMedia('(pointer: coarse)').matches) return
    const id = focusNext.current ?? FIRST_CONTROL[step]
    focusNext.current = null
    const el = document.getElementById(id) ?? document.getElementById('jb-other')
    el?.focus({ preventScroll: true })
    if (el instanceof HTMLInputElement && id === 'jb-email') el.select()
  }, [step, resumed])

  // Town typeahead (Photon, the same source the induction's city field uses).
  useEffect(() => {
    const term = query.trim()
    if (term.length < 2 || term === place?.label) return
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setResults(await searchPlaces(term, ctrl.signal))
      setActive(-1)
    }, 280)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [query, place])

  // SCAN-851: carry the funnel context through the emailed link. Same cookie names the induction writes,
  // so /join/complete tags the cohort and the persona without knowing which design drew the form.
  useEffect(() => {
    if (sequence) document.cookie = `fq_beta_seq=${encodeURIComponent(sequence)}; path=/; max-age=${CONTEXT_MAX_AGE}; samesite=lax`
    if (persona) {
      document.cookie = `fq_persona=${encodeURIComponent(persona)}; path=/; max-age=${CONTEXT_MAX_AGE}; samesite=lax`
      document.cookie = `fq_personas=${encodeURIComponent(persona)}; path=/; max-age=${CONTEXT_MAX_AGE}; samesite=lax`
    }
  }, [sequence, persona])

  function go(to: number) {
    const next = Math.max(0, Math.min(LAST, to))
    setError('')
    setResent(false)
    setAnnounce(`Step ${next + 1} of ${STEPS.length}: ${STEPS[next].q}`)
    setStep(next)
  }

  function park(fields: { displayName: string; handle: string; place: Place | null; beat: number }) {
    return stashPendingInduction({
      displayName: fields.displayName,
      handle: fields.handle,
      bio: '',
      location: fields.place?.label ?? '',
      lat: fields.place?.lat ?? null,
      lng: fields.place?.lng ?? null,
      intent: '',
      interests: '',
      heardAbout: '',
      beat: fields.beat,
    })
  }

  /** The invisible check hands its token over a moment after the page loads; a fast tap waits for it (up to
   *  four seconds) instead of being refused. With the check switched off there is no token to wait for. */
  async function tokenNow(): Promise<string> {
    for (let i = 0; i < 20 && !botRef.current && botCheckSiteKey(); i++) await new Promise((r) => setTimeout(r, 200))
    return botRef.current
  }

  async function send(address: string) {
    const token = await tokenNow()
    const fd = new FormData()
    fd.set('email', address)
    fd.set('next', destinationUrl ? `${COMPLETE_PATH}?to=${encodeURIComponent(destinationUrl)}` : COMPLETE_PATH)
    if (token) fd.set(BOT_CHECK_FIELD, token)
    const res = await sendSignupLink(fd)
    // A token works once: drop it and remount the widget for a fresh one.
    botRef.current = ''
    setBotRound((n) => n + 1)
    return res
  }

  function takeToken(token: string) {
    botRef.current = token
  }

  function onName(value: string) {
    setName(value)
  }

  function onEmail(value: string) {
    setEmail(value)
    if (error) setError('')
    if (hasAccount && value.trim() !== hasAccount) setHasAccount('')
    // A different address is a new save; the old one's "Saved" no longer describes this field.
    if (value.trim() !== savedTo && save.state !== 'saving') setSave({ state: 'idle' })
  }

  /** THE SAVE: what the old email step did on "Send my link", now fired by the field itself (blur,
   *  Enter, Continue). Once per address: the same address never parks or mails twice. */
  function saveEmail(): Promise<boolean> {
    const displayName = name.trim()
    const address = email.trim()
    if (!displayName || !EMAIL_RE.test(address)) return Promise.resolve(false)
    if (address === savedTo) return Promise.resolve(true)
    if (inflight.current?.address === address) return inflight.current.done
    const done = (async () => {
      setSave({ state: 'saving' })
      try {
        const h = handle || (await pickHandle(displayName))
        setHandle(h)
        // Saved first: the answers outlive a failed send, a closed tab, or a link opened tomorrow.
        await park({ displayName, handle: h, place, beat: 1 })
        setParkedName(displayName)
        await bounded(
          captureLead({ email: address, step: 1, source: 'beta_induction', displayName, handle: h, payload: { entry: 'beta', ...(sequence ? { sequence } : {}), ...(persona ? { persona } : {}) } }),
        )
        // No mail here (SCAN-906): the draft is saved, the activation link waits for the confirm.
        const { exists } = await joinEmailHasAccount(address).catch(() => ({ exists: false }))
        if (exists) {
          setHasAccount(address)
          setSave({ state: 'idle' })
          return false
        }
        setHasAccount('')
        setSavedTo(address)
        setSave({ state: 'saved' })
        setPhotoShown(true)
        return true
      } catch {
        setSave({ state: 'error', error: 'That didn’t save. Check your connection.' })
        return false
      } finally {
        inflight.current = null
      }
    })()
    inflight.current = { address, done }
    return done
  }

  // "Join free" on step 1 IS the confirm (LIVE-3580): save if it has not (the click blurs the field too; the
  // in-flight guard keeps that to one save), re-park a renamed name, send the link and code, then on to the
  // optional town and photo while the email travels. A visitor who leaves after this tap still has a link.
  function onContinue(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const displayName = name.trim()
    const address = email.trim()
    if (!displayName) {
      setError('Add your name so people know who they’re meeting.')
      document.getElementById('jb-name')?.focus()
      return
    }
    // SCAN-906: a parked draft no longer means a link went out, so the email is always asked for.
    if (!EMAIL_RE.test(address)) {
      setError('That email doesn’t look right. Check it and try again.')
      document.getElementById('jb-email')?.focus()
      return
    }
    setError('')
    startTransition(async () => {
      try {
        if (!(await saveEmail())) return
        if (displayName !== parkedName && handle) {
          await park({ displayName, handle, place, beat: 1 })
          setParkedName(displayName)
        }
        if (sentTo !== address) {
          const res = await send(address)
          if (!res.ok) return setError(res.error)
          setSentTo(address)
        }
        go(PLACE)
      } catch {
        setError('Something went wrong on our side. Try again in a moment.')
      }
    })
  }

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setPhotoError('')
    const prepared = await prepareImageForUpload(file)
    if ('error' in prepared) return setPhotoError(prepared.error)
    const small = await downscaleImageFile(prepared.file)
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = reject
        r.readAsDataURL(small)
      })
      localStorage.setItem(PENDING_AVATAR_KEY, dataUrl)
      setPhoto(URL.createObjectURL(small))
      setAnnounce('Photo added.')
    } catch {
      setPhotoError('That photo would not save here. You can add one later from your profile.')
    }
  }

  function choose(p: PlaceSuggestion) {
    setPlace(p)
    setQuery(p.label)
    setResults([])
    setActive(-1)
  }

  async function turnOnLocation() {
    setLocNote('')
    setLocating(true)
    const pos = await getBrowserPosition()
    if (!pos) {
      setLocating(false)
      setLocNote('We couldn’t get your location. Type your town or ZIP instead, or skip this step.')
      document.getElementById('jb-city')?.focus()
      return
    }
    // The town lookup is a third-party call; give it six seconds, then fall back to typing.
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 6000)
    const found = await reversePlace(pos.lat, pos.lng, ctrl.signal)
    clearTimeout(t)
    setLocating(false)
    if (!found) {
      setLocNote('We found you but not your town’s name. Type it instead.')
      document.getElementById('jb-city')?.focus()
      return
    }
    choose(found)
  }

  // Arrow keys walk the suggestions; Enter on an open list picks one instead of moving on.
  function onCityKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!results.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const dir = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (i + dir + results.length) % results.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(results[Math.max(0, active)])
    } else if (e.key === 'Escape') {
      setResults([])
      setActive(-1)
    }
  }

  // Town -> check your email: the town is re-parked and added to the lead.
  // LIVE-3080: a town typed but not picked from the list (the suggestions are a third-party lookup that can be slow or
  // blocked) is kept as typed, with no coordinates, instead of being dropped by a button that read Skip.
  const typedTown = query.trim()
  const chosenPlace: Place | null = place ?? (typedTown.length >= 2 ? { label: typedTown, lat: null, lng: null } : null)
  function onPlace() {
    setError('')
    startTransition(async () => {
      try {
        if (chosenPlace) {
          await park({ displayName: name.trim(), handle, place: chosenPlace, beat: 2 })
          void updateLead({ step: 2, payload: { location: chosenPlace.label } }).catch(() => {})
        }
        go(LAST)
      } catch {
        setError('Something went wrong on our side. Try again in a moment.')
      }
    })
  }

  function onResend() {
    setError('')
    setResent(false)
    startTransition(async () => {
      const address = email.trim()
      const res = await send(address)
      if (!res.ok) return setError(res.error)
      if (sentTo === address) setResent(true)
      else setAnnounce('Sent. Check your email to activate.')
      setSentTo(address)
    })
  }

  const looking = side === 'p'
  const current = STEPS[step]
  const photoSrc = safeUploadPreviewSrc(photo)
  const headingId = `jb-q-${current.id}`
  const showPhoto = photoShown
  const busy = pending || save.state === 'saving'

  const err = error ? (
    <p className="jx-err" role="alert">
      {error}
    </p>
  ) : null

  const back =
    step > 0 ? (
      <button className="jb-back" type="button" onClick={() => go(step - 1)} disabled={pending}>
        <span aria-hidden="true">←</span> Back
      </button>
    ) : null

  // LIVE-3592: a bare /join step 1 is a real beta OFFER, not a form in a box: the promise and the form first, then
  // what you get, live proof and why now. Desktop splits it (offer left, form right); a phone stacks headline,
  // Google and the form, with the rest under it. A claim join keeps the plain card (it already knows why).
  const offer = current.id === 'join' && !claimFor
  // LIVE-3593: North County (and an absent area) keeps the North County headline; the rest of San Diego is a short
  // drive from the calendar so it keeps the local promise under its own city; anywhere else hears, honestly, that
  // Frequency started in North County and can start something where they are; no location gets a plain version.
  const local = !area || area.kind === 'north-county' || area.kind === 'nearby'
  const town = area?.city && area.kind !== 'north-county' ? area.city : null
  const headline =
    !area || area.kind === 'north-county'
      ? 'Find your people in North County'
      : town
        ? `Find your people in ${town}`
        : 'Find your people near you'

  return (
    <div className="jb" data-screen-label={`0${step + 1} ${current.q}`}>
      <div className="jb-bg" aria-hidden="true">
        <Image
          src={looking ? '/brand/frequency/photos/day-meditation-circle.jpg' : '/brand/frequency/photos/gathering-09.jpg'}
          alt=""
          fill
          preload
          sizes="100vw"
        />
        <span className="rings" />
      </div>
      <div className="jx-panel jb-stage" data-offer={offer ? '' : undefined}>
        {offer ? (
          <header className="jb-offer-head">
            <span className="jb-k">
              <i className="fq-breathe" aria-hidden="true" />
              Beta open now · free, no card
            </span>
            <h1 id={headingId}>{headline}</h1>
            {local ? (
              <p className="jb-sub">
                Sound baths, circles, workshops and meetups across {FOUNDING_PLACE}, on one free calendar.
              </p>
            ) : (
              <p className="jb-sub">
                Frequency started in {FOUNDING_PLACE} and is growing from there. Join the beta free and help bring it to{' '}
                {town ?? 'your town'}.
              </p>
            )}
          </header>
        ) : null}
        <div className="jb-card">
          {offer ? null : (
            <div className="jb-top">
              <span className="jb-k">
                <i className="fq-breathe" aria-hidden="true" />
                Beta · free, no card
              </span>
              {step > 0 && (
                <span className="jb-prog">
                  <span className="jb-count" aria-hidden="true">
                    {step + 1}/{STEPS.length}
                  </span>
                  <span
                    className="jb-steps"
                    role="progressbar"
                    aria-label="Joining"
                    aria-valuemin={1}
                    aria-valuemax={STEPS.length}
                    aria-valuenow={step + 1}
                    aria-valuetext={`Step ${step + 1} of ${STEPS.length}: ${current.q}`}
                  >
                    {STEPS.map((s, i) => (
                      <i key={s.id} data-on={i <= step ? '' : undefined} />
                    ))}
                  </span>
                </span>
              )}
            </div>
          )}

          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {announce}
          </p>

          <section key={current.id} className="jb-slide" aria-labelledby={headingId}>
            {offer ? null : (
              <h1 id={headingId}>
                {current.id === 'sent' && sentTo
                  ? 'Check your email to activate'
                  : claimFor && current.id === 'join'
                    ? 'Claim your event'
                    : current.q}
              </h1>
            )}
            {claimFor && current.id === 'join' ? (
              <p className="jb-sub">
                <b>{claimFor}</b> is yours once you join. Add your name and email. The link we send brings you back
                as its host.
              </p>
            ) : null}

            {current.id === 'join' && googleOk && (
              <form action={signInWithGoogle} className="jb-google">
                {destinationUrl && <input type="hidden" name="next" value={destinationUrl} />}
                <button className="btn btn-ghost fq-iri-rim" type="submit">
                  <GoogleMark />
                  Continue with Google
                </button>
                <p className="jb-or" aria-hidden="true">
                  or with email
                </p>
              </form>
            )}

            {current.id === 'join' && (
              <form className="jx-f" noValidate onSubmit={onContinue}>
                <div className="jb-field">
                  <label htmlFor="jb-name">Your name</label>
                  <Input
                    id="jb-name"
                    name="name"
                    value={name}
                    onChange={(e) => onName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return
                      e.preventDefault()
                      if (name.trim()) document.getElementById('jb-email')?.focus()
                    }}
                    required
                    placeholder="Sam Rivera"
                    autoComplete="name"
                    enterKeyHint="next"
                  />
                </div>

                <div className="jb-field">
                  <div className="jb-lab">
                    <label htmlFor="jb-email">Email</label>
                    <span className="jb-save" data-state={save.state} role="status">
                      {save.state === 'saving' && 'Saving…'}
                      {save.state === 'saved' && (
                        <>
                          Saved <span aria-hidden="true">✓</span>
                        </>
                      )}
                    </span>
                  </div>
                  <Input
                    id="jb-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => onEmail(e.target.value)}
                    onBlur={() => void saveEmail()}
                    required
                    placeholder="you@example.com"
                    autoComplete="email"
                    enterKeyHint="go"
                    aria-describedby="jb-email-note"
                    aria-invalid={save.state === 'error' || undefined}
                  />
                  {hasAccount && hasAccount === email.trim() ? (
                    <p className="jx-err jb-note" id="jb-email-note" role="alert">
                      You already have an account. <Link href="/sign-in">Log in</Link>
                    </p>
                  ) : save.state === 'error' ? (
                    <p className="jx-err jb-note" id="jb-email-note" role="alert">
                      {save.error}{' '}
                      <button className="jb-retry" type="button" onClick={() => void saveEmail()}>
                        Retry
                      </button>
                    </p>
                  ) : (
                    <p className="jx-fine jb-note" id="jb-email-note">
                      We email you a sign-in link and a 6-digit code. No password.
                    </p>
                  )}
                </div>

                {err}
                <div className="jb-act">
                  <button className="btn fq-iri-btn" type="submit" disabled={busy}>
                    {busy ? 'One sec…' : 'Join free'}
                  </button>
                </div>
                <p className="jx-fine jb-left">
                  By joining you agree to the <Link href="/terms">Terms</Link> and{' '}
                  <Link href="/privacy">Privacy Policy</Link>.
                </p>
              </form>
            )}

            {current.id === 'place' && (
              <form
                className="jx-f"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault()
                  onPlace()
                }}
              >
                {sentTo && (
                  <p className="jb-place" role="status">
                    <i className="fq-breathe" aria-hidden="true" />
                    <span>
                      You&rsquo;re in. Your link and code are on the way to <b>{sentTo}</b>.
                    </span>
                  </p>
                )}
                <p className="jb-sub">
                  While it travels: your town shows you what’s near. We keep the town, not your street. Optional.
                </p>
                {showPhoto && (
                  <div className="jb-reveal">
                    <div>
                      <div className="jb-photo">
                        <button type="button" onClick={() => fileRef.current?.click()}>
                          {photoSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element -- a blob: preview this browser minted
                            <img src={photoSrc} alt="Your photo" className="jb-av" />
                          ) : (
                            <span className="jb-av" aria-hidden="true">
                              {getInitials(name) || '+'}
                            </span>
                          )}
                          <span>
                            {photoSrc ? 'Change photo' : 'Add a photo'}
                            <small>Optional. Helps people say yes.</small>
                          </span>
                        </button>
                        <input
                          ref={fileRef}
                          type="file"
                          accept="image/*"
                          hidden
                          aria-label="Profile photo"
                          onChange={onPhoto}
                        />
                      </div>
                      {photoError && <p className="jx-err">{photoError}</p>}
                    </div>
                  </div>
                )}
                <button
                  className="btn btn-ghost fq-iri-rim jb-locate"
                  type="button"
                  onClick={turnOnLocation}
                  disabled={locating}
                >
                  {locating ? 'Finding you…' : 'Turn on location'}
                </button>
                {locNote && (
                  <p className="jx-err" role="status">
                    {locNote}
                  </p>
                )}
                <div className="jb-field">
                  <label htmlFor="jb-city">Or type your town or ZIP</label>
                  <span className="jb-city">
                    <Input
                      id="jb-city"
                      type="text"
                      role="combobox"
                      aria-expanded={results.length > 0}
                      aria-controls="jb-city-list"
                      aria-autocomplete="list"
                      aria-activedescendant={active >= 0 ? `jb-city-${active}` : undefined}
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value)
                        setPlace(null)
                        if (e.target.value.trim().length < 2) setResults([])
                      }}
                      onKeyDown={onCityKey}
                      placeholder="San Diego"
                      autoComplete="off"
                      enterKeyHint="next"
                    />
                    {results.length > 0 && (
                      <ul id="jb-city-list" role="listbox" aria-label="Town suggestions" className="jb-list">
                        {results.map((r, i) => (
                          <li
                            key={`${r.label}-${r.lat}`}
                            id={`jb-city-${i}`}
                            role="option"
                            aria-selected={i === active || place?.label === r.label}
                          >
                            <button type="button" tabIndex={-1} onMouseDown={() => choose(r)}>
                              {r.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </span>
                </div>
                {place && (
                  <p className="jb-place" role="status">
                    <i className="fq-breathe" aria-hidden="true" />
                    {place.label}
                  </p>
                )}
                {err}
                <div className="jb-act">
                  {back}
                  <button className="btn fq-iri-btn" type="submit" disabled={pending}>
                    {pending ? 'One sec…' : chosenPlace ? 'Continue' : 'Skip'}
                  </button>
                </div>
              </form>
            )}

            {current.id === 'sent' && (
              <div className="jx-f">
                <p className="jb-sub">
                  {sentTo ? (
                    <>
                      We sent a link and a 6-digit code to <b>{sentTo}</b>. Open the link, or type the code here.
                      Either one activates your account and signs you in.
                    </>
                  ) : email ? (
                    <>
                      We’ll send an activation link to <b>{email}</b>. Opening it activates your account and signs
                      you in.
                    </>
                  ) : (
                    <>Open the link we sent you. It activates your account and signs you in.</>
                  )}
                </p>
                {!sentTo && (
                  <p className="jb-consent">
                    By activating you agree to the <Link href="/terms">Terms</Link> and{' '}
                    <Link href="/privacy">Privacy Policy</Link>.
                  </p>
                )}
                {sentTo && <p className="jx-fine jb-left">It can take a minute. Check spam if it hasn’t arrived.</p>}
                {sentTo && <EmailCodeForm email={sentTo} look="join" />}
                {err}
                {resent && (
                  <p className="jb-place" role="status">
                    <i className="fq-breathe" aria-hidden="true" />
                    Sent again.
                  </p>
                )}
                
                <div className="jb-act">
                  {back}
                  {email && !sentTo ? (
                    <button id="jb-confirm" className="btn fq-iri-btn" type="button" onClick={onResend} disabled={pending}>
                      {pending ? 'Sending…' : 'Confirm and send my link'}
                    </button>
                  ) : email ? (
                    <button
                      id="jb-resend"
                      className="btn btn-ghost fq-iri-rim"
                      type="button"
                      onClick={onResend}
                      disabled={pending}
                    >
                      {pending ? 'Sending…' : 'Send it again'}
                    </button>
                  ) : null}
                </div>
                <button
                  id="jb-other"
                  className="jb-skip"
                  type="button"
                  onClick={() => {
                    setSavedTo('')
                    setSentTo('')
                    setSave({ state: 'idle' })
                    focusNext.current = 'jb-email'
                    go(0)
                  }}
                >
                  Use a different email
                </button>
              </div>
            )}
          </section>

          <BotCheck key={botRound} onToken={takeToken} />

          <div className="jx-alt">
            Already have an account? <Link href={destinationUrl ? `/sign-in?next=${encodeURIComponent(destinationUrl)}` : '/sign-in'}>Log in</Link>
          </div>
        </div>
        {offer ? (
          <div className="jb-offer-body">
            <ul className="jb-gets">
              {local ? (
                <li>
                  <FqIcon name="event" />
                  <span>
                    <b>This week, in one place</b>
                    Every free local gathering near you on one calendar.
                  </span>
                </li>
              ) : (
                <li>
                  <FqIcon name="host" />
                  <span>
                    <b>Start something in {town ?? 'your town'}</b>
                    List a gathering for free and neighbors can RSVP in one tap.{' '}
                    <Link href="/post-your-event">Post an event</Link>
                  </span>
                </li>
              )}
              <li>
                <FqIcon name="checkin" />
                <span>
                  <b>RSVP in one tap</b>
                  No password and no app to download. Your spot is saved.
                </span>
              </li>
              <li>
                <FqIcon name="message" />
                <span>
                  <b>What&rsquo;s on, every Thursday</b>
                  One email a week with what&rsquo;s happening near you.
                </span>
              </li>
              {local ? (
                <li>
                  <FqIcon name="host" />
                  <span>
                    <b>Hosting something?</b>
                    Listing your event is always free. <Link href="/post-your-event">Post an event</Link>
                  </span>
                </li>
              ) : null}
            </ul>

            {/* LIVE-3591: the proof sits UNDER the form: live counts, one line and three small chips. Above it,
                event cards pushed Google and "Join free" below the fold on a phone; the action comes first. */}
            {current.id === 'join' && !claimFor && whatsOn && whatsOn.length > 0 ? (
              <div className="jb-on" data-join-whats-on>
                {(!!whatsOnWeek || !!activeCircles) && (
                  <dl className="jb-proof">
                    {!!whatsOnWeek && (
                      <div>
                        <dt>{whatsOnWeek}</dt>
                        <dd>{local ? 'gatherings this week' : 'gatherings this week in North County'}</dd>
                      </div>
                    )}
                    {!!activeCircles && (
                      <div>
                        <dt>{activeCircles}</dt>
                        <dd>active Circles</dd>
                      </div>
                    )}
                  </dl>
                )}
                <p className="jb-on-line">Free local gatherings across {FOUNDING_PLACE}. Coming up:</p>
                <ul className="jb-on-row">
                  {whatsOn.slice(0, 3).map((e) => (
                    <li key={e.id}>
                      <Link href={e.href} aria-label={`${e.title}, ${e.when}`} title={`${e.title} · ${e.when}`}>
                        <FqIcon name={e.icon} />
                        <span>{e.title}</span>
                        <small>{e.when}</small>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="jb-early">
              <i className="fq-breathe" aria-hidden="true" />
              <span>
                The beta is open now and the official launch is Jan 1. Early members shape what we build next.
              </span>
            </p>
          </div>
        ) : null}
      </div>
    </div>
  )
}
