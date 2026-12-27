'use client'

// FEATURE FUNNEL — the playable front door (ADR-619, docs/SPLASH-FUNNELS.md Phase 3).
//
// FRAMING (owner directive): this is a LEAD INTO THE BETA LAUNCH. It is an INVITATION, not a plain
// signup. The free breathwork timer is the hook; the frame throughout is "you are invited into the
// Frequency beta". Keep the invitation language front and center in any copy edit here.
//
// A visitor USES one stripped feature before they ever sign up. Styled to match the cinematic beta
// induction (warm light, brandmark on top, big font-display headings, progress at the bottom) so it
// reads as a real page, not a mobile app in a box. Three beats:
//   1. Demo — a phone mockup runs the real box-breath timer (a 5s countdown, then the ring), with the
//      coaching beside it. At the first hold a "Keep going" nudge + "Get my invitation" reveals name +
//      email (auto-saved). A quiet Skip sits under it.
//   2. Reward — the true first-log outcome (Day 1 streak + the 25-Zap welcome), and "claim your
//      @username" (a live-checked handle). Skip under it.
//   3. Join — create the account with everything they gave us pre-filled + a photo, "Join now, get 25
//      Zaps". Loss aversion: they are keeping the streak they already started.
// Back steps between beats. Completion reuses the tested deferred-induction pipeline.
//
// Voice canon (docs/CONTENT-VOICE.md): plain sentences, proper nouns carry the magic, never narrate
// the reader's feelings, no em dashes. The reward is SHOWN as stat chips, never pitched as "earn N".

import { useEffect, useRef, useState } from 'react'
import { isRedirectError } from 'next/dist/client/components/redirect-error'
import { BreathVisualizer } from '@/components/on-air/visualizer'
import { LotusIcon } from '@/components/on-air/icons'
import { patternBySlug, breathPositionAt, bellToneBySlug } from '@/lib/on-air'
import { chime } from '@/lib/timer-audio'
import type { FeatureFunnelConfig, FunnelDestination } from '@/lib/funnels/definitions'
import { isSafeInAppPath } from '@/lib/funnels/destination'
import { WizardProgress } from '@/components/templates'
import { trackClient } from '@/components/analytics/track-provider'
import { browserAllowsAnalytics } from '@/lib/analytics/browser-policy'
import { FUNNEL_SIGNAL_URL } from '@/lib/analytics/funnel-steps'
import type { SplashSignal } from '@/lib/funnels/splash-signal'
import { downscaleImageFile } from '@/lib/images/downscale-image'
import { prepareImageForUpload } from '@/lib/library/image-shrink'
import { beginFeatureFunnelSignup } from './feature-actions'
import { signInWithMagicLink } from '@/app/sign-in/actions'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD } from '@/lib/auth/bot-check'
import { safeImageSrc } from '@/lib/safe-image-src'
import { Input } from '@/components/ui/field'
import { checkHandle } from '@/lib/onboarding/handle-check'
import { SITE_DESIGN } from '@/lib/theme/design'
import { useEditBeforeUpload } from '@/components/image-edit/use-edit-before-upload'
import { isAutomatedBrowser } from '@/lib/analytics/automated-browser'

// Avatar is too big for a cookie, so the deferred flow parks it in localStorage and
// /join/complete uploads it. Same key the finalizer reads.
const PENDING_AVATAR_KEY = 'fq_pending_avatar'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const HANDLE_RE = /^[a-z0-9_]{3,30}$/

// The demo timer runs as a real 5-minute Mindless session (the counter reads 5:00 and ticks down).
const SESSION_SEC = 5 * 60
// The box cycle is In-4 / Hold-4 / Out-4 / Hold-4. The "Keep going" nudge lands at the first hold, so
// after the inhale: 4s of breath elapsed.
const HOLD_AT_SEC = 4

const SPLASH_VISITOR_KEY = 'fq-splash-visitor'

/**
 * One splash step (SCAN-1574). trackClient sends Google its copy and records a member's row; /api/track drops a
 * signed-out post, and a splash visitor is signed out, so the first-party row goes to the anonymous door instead.
 * Never throws: a dropped signal costs a count, never the page.
 */
function splashTrack(event: SplashSignal, seq: string): void {
  trackClient(event, { seq, style: 'feature' })
  try {
    if (!browserAllowsAnalytics()) return
    if (/(?:^|;\s*)sb-[^=;]*-auth-token/.test(document.cookie)) return
    if (isAutomatedBrowser()) return // LIVE-3547: our own Playwright walks are not visitors
    // A per-tab key, kept in sessionStorage like the builders' (lib/create-space/signal.ts visitorKeyFrom), minted
    // here so the funnel does not pull the builder modules into the /join bundle.
    let v = window.sessionStorage.getItem(SPLASH_VISITOR_KEY)
    if (!v || !/^[A-Za-z0-9_-]{16,32}$/.test(v)) {
      v = crypto.randomUUID().replace(/-/g, '')
      window.sessionStorage.setItem(SPLASH_VISITOR_KEY, v)
    }
    void fetch(FUNNEL_SIGNAL_URL, {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ v, event, props: { seq, style: 'feature' } }),
    }).catch(() => {})
  } catch { /* no storage, crypto or fetch: the funnel still runs */ }
}

function mmss(total: number): string {
  const t = Math.max(0, Math.floor(total))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

type Lead = { name: string; email: string; handle: string }

// Shared warm-light field style (matches the induction's inputs).
const FIELD =
  'w-full rounded-card border border-border bg-canvas px-4 py-3 text-body text-text placeholder:text-subtle transition-colors focus:border-border-strong focus:outline-none'
const PRIMARY_BTN =
  'inline-flex w-full items-center justify-center rounded-xl bg-primary px-5 py-3 text-body-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50'
const GHOST_BTN =
  'inline-flex items-center justify-center rounded-control border border-border px-5 py-3 text-body-sm font-semibold text-text transition-colors hover:bg-surface-elevated disabled:cursor-not-allowed disabled:opacity-50'

export default function FeatureFunnel({
  sequence,
  feature,
  destination,
  deferred = false,
  userEmail = '',
}: {
  sequence: string
  feature: FeatureFunnelConfig
  destination?: FunnelDestination
  /** Signed-out visitor: the whole point of a feature funnel. Signed-in = just plays the demo. */
  deferred?: boolean
  userEmail?: string
}) {
  const [step, setStep] = useState(1)
  const [lead, setLead] = useState<Lead>({ name: '', email: userEmail, handle: '' })
  const pattern = patternBySlug(feature.pattern ?? 'box')
  const zaps = feature.zapsReward ?? 25

  // Auto-save: hydrate the lead from localStorage on mount, then persist every change, so a refresh
  // or a step back never loses what they typed.
  const storeKey = `fq_ff_lead_${sequence}`
  const hydrated = useRef(false)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storeKey)
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Lead>
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLead((l) => ({ ...l, ...saved, email: saved.email || l.email }))
      }
    } catch {
      // ignore a malformed cache
    }
    hydrated.current = true
  }, [storeKey])
  useEffect(() => {
    if (!hydrated.current) return
    try {
      localStorage.setItem(storeKey, JSON.stringify(lead))
    } catch {
      // storage full / disabled — the flow still works in-memory
    }
  }, [lead, storeKey])

  // Fire funnel-entered once per session (Phase 1 stats: entered -> captured -> signed-up).
  const entered = useRef(false)
  useEffect(() => {
    if (entered.current) return
    entered.current = true
    try {
      const key = `fq_funnel_entered_${sequence}`
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, '1')
    } catch {
      // fall through and still record it
    }
    splashTrack('onboarding.funnel_entered', sequence)
  }, [sequence])

  // The Frequency design wraps this page in the site shell (header, footer), which owns <main> and the wordmark.
  const fq = SITE_DESIGN === 'frequency'
  const Root = fq ? 'div' : 'main'
  const total = 3
  const labels = ['Try the timer', 'Your streak', 'Join']

  return (
    // theme-light-lock: hold the warm cream palette even when the visitor's device is in dark mode
    // (owner: mobile must match the web scheme). Same lock the cinematic induction uses.
    <Root className={fq ? 'relative' : 'theme-light-lock relative min-h-screen overflow-hidden bg-canvas'}>
      {!fq && <div className="amber-glow pointer-events-none absolute inset-0" aria-hidden />}
      <div className={fq ? 'relative z-10 flex flex-col items-center px-6 pb-12 pt-28' : 'relative z-10 flex min-h-screen flex-col items-center justify-center px-6 py-10'}>
        {!fq && <span className="brandmark mb-8 block h-10" aria-hidden />}

        <div className="w-full max-w-4xl">
          {step === 1 && (
            <DemoStep
              pattern={pattern}
              lead={lead}
              resumed={!!lead.email}
              onLead={setLead}
              onCaptured={() => splashTrack('onboarding.funnel_captured', sequence)}
              onNext={() => setStep(2)}
            />
          )}
          {step === 2 && (
            <RewardStep
              zaps={zaps}
              lead={lead}
              onLead={setLead}
              onBack={() => setStep(1)}
              onNext={() => setStep(3)}
            />
          )}
          {step === 3 && (
            <JoinStep
              sequence={sequence}
              destination={destination}
              deferred={deferred}
              lead={lead}
              onLead={setLead}
              zaps={zaps}
              onBack={() => setStep(2)}
            />
          )}
        </div>

        <div className="mt-10 w-full max-w-xs">
          <WizardProgress current={step} total={total} label={labels[step - 1]} variant="dots" />
        </div>
      </div>
    </Root>
  )
}

// ── The phone shell ────────────────────────────────────────────────────────────────────────────────
// ONE instance, responsive: the phone bezel only renders at md+ (desktop). On mobile the timer shows
// bare on the page (owner: "mobile ... doesn't render a phone mockup"). Rendering it once (not a
// desktop + a mobile copy) keeps the breath clock + the cue sounds from firing twice.
function PhoneShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto w-64 md:aspect-[9/19] md:rounded-[2.75rem] md:border-[10px] md:border-text md:bg-text md:shadow-2xl">
      {/* notch (desktop phone only) */}
      <div className="pointer-events-none absolute left-1/2 top-0 z-20 hidden h-5 w-24 -translate-x-1/2 rounded-b-2xl bg-text md:block" aria-hidden />
      {/* screen — light + subtle, like the real Mindless timer on canvas (owner: no dark overlay) */}
      <div className="relative flex w-full items-center justify-center overflow-hidden md:h-full md:rounded-[2rem] md:bg-canvas">
        <div className="amber-glow pointer-events-none absolute inset-0 hidden opacity-60 md:block" aria-hidden />
        <div className="relative z-10 flex w-full items-center justify-center px-3 py-2">{children}</div>
      </div>
    </div>
  )
}

// The Mindless timer screen, replicated (owner: "look exactly the same as the Mindless timer"). The
// lotus + MINDLESS wordmark, the breath ring, and a mm:ss read-out counting down from 5:00. The ring
// is larger + tighter on mobile (owner) and sized to the phone on desktop.
function TimerScreen({
  pattern,
  startedAt,
  remaining,
}: {
  pattern: ReturnType<typeof patternBySlug>
  startedAt: number
  remaining: number
}) {
  return (
    <div className="flex flex-col items-center gap-1 text-center md:gap-2">
      <p className="flex animate-pulse items-center gap-2 text-meta font-bold uppercase tracking-[0.3em] text-primary-strong [animation-duration:3s]">
        <LotusIcon className="h-[18px] w-[18px]" /> Mindless
      </p>
      <div className="-my-4 scale-[0.85] md:my-0 md:scale-[0.6]">
        <BreathVisualizer pattern={pattern} startedAt={startedAt} />
      </div>
      <p className="text-page-title font-semibold tabular-nums text-text/70">
        {mmss(remaining)} <span className="text-meta font-normal text-subtle">left</span>
      </p>
      <p className="text-meta tabular-nums text-subtle">5 min session</p>
    </div>
  )
}

// ── Beat 1: the playable demo ───────────────────────────────────────────────────────────────────────
function DemoStep({
  pattern,
  lead,
  resumed,
  onLead,
  onCaptured,
  onNext,
}: {
  pattern: ReturnType<typeof patternBySlug>
  lead: Lead
  /** They have already played once (came back a step) — skip the countdown, open the fields. */
  resumed: boolean
  onLead: (next: Lead) => void
  onCaptured: () => void
  onNext: () => void
}) {
  // One session clock. Set on mount (Date.now is not allowed in render). elapsed drives the breath
  // ring, the mm:ss read-out (5:00 down), and the first-hold nudge.
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [showFields, setShowFields] = useState(resumed)
  const audioRef = useRef<AudioContext | null>(null)
  const lastPhaseRef = useRef('')

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStartedAt(Date.now())
  }, [])
  useEffect(() => {
    if (startedAt === null) return
    const id = setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 250)
    return () => clearInterval(id)
  }, [startedAt])

  // Breath cue sounds (owner: add sounds). Autoplay is blocked until a gesture, so unlock the
  // AudioContext on the first pointerdown; a soft chime then marks each breath, like the real timer.
  useEffect(() => {
    const unlock = () => {
      try {
        audioRef.current = audioRef.current ?? new AudioContext()
        void audioRef.current.resume()
      } catch {
        // no audio — the demo stays silent, never broken
      }
    }
    window.addEventListener('pointerdown', unlock)
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])
  useEffect(() => {
    if (startedAt === null) return
    const tone = bellToneBySlug('soft')
    let raf = 0
    const tick = () => {
      const pos = breathPositionAt(pattern, (Date.now() - startedAt) / 1000)
      if (pos.phase.label !== lastPhaseRef.current) {
        const first = lastPhaseRef.current === ''
        lastPhaseRef.current = pos.phase.label
        // A soft chime on the inhale + exhale starts (not the holds); never on the first assignment.
        if (!first && audioRef.current && pos.phase.kind !== 'hold') chime(audioRef.current, tone, 0.35)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [startedAt, pattern])

  const remaining = SESSION_SEC - elapsed
  const nudge = resumed || elapsed >= HOLD_AT_SEC
  const emailOk = EMAIL_RE.test(lead.email.trim())

  function proceed() {
    if (emailOk) onCaptured()
    onNext()
  }

  const coaching = (
    <div className="text-center md:text-left">
      <span className="mb-3 inline-block animate-wiggle rounded-pill bg-primary px-3 py-1 text-2xs font-bold uppercase tracking-[0.3em] text-on-primary shadow-glow-primary-sm">
        Beta Launch
      </span>
      <p className="mb-2 text-meta font-bold uppercase tracking-[0.3em] text-primary">Free breathwork timer</p>
      <h1 className="font-display text-display-h2 uppercase leading-display text-balance text-text">
        Breathe with the ring.
      </h1>

      {!nudge && (
        <p className="mx-auto mt-4 max-w-md text-body leading-relaxed text-muted md:mx-0 md:text-body-lg">
          In as it grows. Hold at the top. Out as it settles. Let your shoulders drop.
        </p>
      )}

      {nudge && !showFields && (
        <div className="mt-4">
          <p className="text-body-lg font-semibold text-text">Keep going. You are doing it.</p>
          <p className="mx-auto mt-1 max-w-md text-body text-muted md:mx-0">
            This timer is your invitation into the Frequency beta. Grab it and your streak starts today.
          </p>
          {/* "Get a Free Timer" until 2026-08-31. Someone read that in Instagram's in-app browser as
              a DOWNLOAD, and there is no file: the timer is an in-app surface (/on-air). The two
              sentences either side of this button already said the honest thing — "This timer is
              your invitation into the Frequency beta" above, "Where should we send your
              invitation?" below — so the button was the only part disagreeing with its own beat.
              Also sentence case now, which docs/CONTENT-VOICE.md §10.8 asks for and Title Case
              was quietly breaking. */}
          <button type="button" onClick={() => setShowFields(true)} className={`${PRIMARY_BTN} mt-4 sm:w-auto sm:px-6`}>
            Get my invitation
          </button>
        </div>
      )}

      {showFields && (
        <div className="mx-auto mt-4 max-w-sm md:mx-0">
          <p className="text-body font-semibold text-text">Where should we send your invitation?</p>
          <div className="mt-3 space-y-2 text-left">
            <input
              type="text"
              value={lead.name}
              onChange={(e) => onLead({ ...lead, name: e.target.value })}
              aria-label="Your name"
              placeholder="Your name"
              autoComplete="name"
              className={FIELD}
            />
            <input
              type="email"
              value={lead.email}
              onChange={(e) => onLead({ ...lead, email: e.target.value })}
              aria-label="Your email address"
              placeholder="you@email.com"
              autoComplete="email"
              inputMode="email"
              className={FIELD}
            />
          </div>
          {/* "Keep my timer" until 2026-08-31 — same reason: nothing is kept here, an invitation is
              sent. This button submits the email that mails the sign-in link. */}
          <button type="button" onClick={proceed} disabled={!emailOk} className={`${PRIMARY_BTN} mt-3`}>
            Send my invitation
          </button>
          <button type="button" onClick={onNext} className="mt-2 block w-full text-center text-meta text-subtle hover:underline">
            Skip for now
          </button>
        </div>
      )}
    </div>
  )

  // ONE timer instance, placed responsively: bare on mobile (above the coaching), inside the phone on
  // desktop. Centered as a pair and nudged slightly right (owner).
  return (
    <div className="md:flex md:items-center md:justify-center md:gap-10 md:pl-8 lg:gap-14 lg:pl-16">
      <div className="mb-6 flex justify-center md:mb-0 md:shrink-0">
        {startedAt !== null && (
          <PhoneShell>
            <TimerScreen pattern={pattern} startedAt={startedAt} remaining={remaining} />
          </PhoneShell>
        )}
      </div>
      <div className="md:max-w-md">{coaching}</div>
    </div>
  )
}

// ── Beat 2: the reward + username ────────────────────────────────────────────────────────────────────
function RewardStep({
  zaps,
  lead,
  onLead,
  onBack,
  onNext,
}: {
  zaps: number
  lead: Lead
  onLead: (next: Lead) => void
  onBack: () => void
  onNext: () => void
}) {
  const [handle, setHandle] = useState(lead.handle)
  const [check, setCheck] = useState<{ handle: string; status: 'idle' | 'checking' | 'available' | 'taken' | 'unchecked' }>({
    handle: '',
    status: 'idle',
  })
  const [problem, setProblem] = useState('')

  // Debounced availability check (the public /api/check-handle RPC works signed-out).
  useEffect(() => {
    const h = handle.trim().toLowerCase()
    if (!HANDLE_RE.test(h)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCheck({ handle: h, status: 'idle' })
      return
    }
    setCheck({ handle: h, status: 'checking' })
    let cancelled = false
    const id = setTimeout(async () => {
      const free = await checkHandle(h)
      if (!cancelled) setCheck({ handle: h, status: free === null ? 'unchecked' : free ? 'available' : 'taken' })
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [handle])

  // The next page says "You are @name", so a name that cannot be theirs stops here with the reason. A name nobody
  // could check goes through: signing up picks a free one if it is taken.
  function proceed() {
    const h = handle.trim().toLowerCase()
    if (h && !HANDLE_RE.test(h)) return setProblem('Use at least 3 letters or numbers, or skip this for now.')
    if (check.status === 'taken' && check.handle === h) return setProblem('That name is taken. Pick another, or skip this for now.')
    onLead({ ...lead, handle: h })
    onNext()
  }

  return (
    <div className="mx-auto max-w-lg text-center">
      <p className="mb-3 text-meta font-bold uppercase tracking-[0.3em] text-primary">Nice work</p>
      <h1 className="font-display text-display-h2 uppercase leading-display text-balance text-text">
        You started a streak.
      </h1>

      {/* The true first-log outcome, shown as stats. */}
      <div className="mx-auto mt-7 grid max-w-md grid-cols-3 gap-3">
        <Stat big="🔥 1" small="day streak" />
        <Stat big={`⚡ ${zaps}`} small="Zaps waiting" />
        <Stat big="1" small="round logged" />
      </div>

      <p className="mx-auto mt-6 max-w-md text-body leading-relaxed text-muted">
        You are on the list for the Frequency beta, where this becomes a whole practice with real
        people. Keep showing up and the streak grows. First, claim your name so it is yours.
      </p>

      {/* Claim the @username. */}
      <div className="mx-auto mt-5 max-w-sm text-left">
        <label className="block">
          <span className="mb-1 block text-meta font-semibold text-subtle">Your @username</span>
          <span className="flex items-center gap-2 rounded-card border border-border bg-canvas px-3 focus-within:border-border-strong">
            <span className="text-body text-subtle">@</span>
            <Input
              variant="seamless"
              type="text"
              value={handle}
              onChange={(e) => {
                setProblem('')
                setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30))
              }}
              placeholder="yourname"
              autoComplete="off"
              className="w-full py-3 text-body text-text"
            />
            {check.status === 'available' && check.handle === handle.trim().toLowerCase() && (
              <span className="text-meta font-semibold text-success">free</span>
            )}
            {check.status === 'taken' && check.handle === handle.trim().toLowerCase() && (
              <span className="text-meta font-semibold text-warning">taken</span>
            )}
          </span>
        </label>
        {problem && <p role="alert" className="mt-1.5 text-meta text-danger">{problem}</p>}
        {!problem && check.status === 'unchecked' && check.handle === handle.trim().toLowerCase() && (
          <p role="status" className="mt-1.5 text-meta text-muted">We could not check that name just now. You can continue, and we will check it when you join.</p>
        )}
      </div>

      <div className="mx-auto mt-6 flex max-w-sm items-center gap-3">
        <button type="button" onClick={onBack} className={`${GHOST_BTN} flex-1`}>
          Back
        </button>
        <button type="button" onClick={proceed} className={`${PRIMARY_BTN} flex-[2]`}>
          Continue
        </button>
      </div>
      <button type="button" onClick={onNext} className="mt-2 block w-full text-center text-meta text-subtle hover:underline">
        Skip for now
      </button>
    </div>
  )
}

function Stat({ big, small }: { big: string; small: string }) {
  return (
    <div className="rounded-card border border-border bg-surface px-3 py-4 lift-1">
      <p className="text-page-title font-bold text-text">{big}</p>
      <p className="mt-0.5 text-meta text-muted">{small}</p>
    </div>
  )
}

// ── Beat 3: join ──────────────────────────────────────────────────────────────────────────────────
function JoinStep({
  sequence,
  destination,
  deferred,
  lead,
  onLead,
  zaps,
  onBack,
}: {
  sequence: string
  destination?: FunnelDestination
  deferred: boolean
  lead: Lead
  onLead: (next: Lead) => void
  zaps: number
  onBack: () => void
}) {
  const [signingIn, setSigningIn] = useState(false)
  const [joinError, setJoinError] = useState('')
  // SEC-047: the invisible bot check's token for the join send.
  const [botToken, setBotToken] = useState('')
  const [avatar, setAvatar] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const emailOk = EMAIL_RE.test(lead.email.trim())

  const completeNext =
    destination?.mode === 'direct' && isSafeInAppPath(destination.url)
      ? `/join/complete?to=${encodeURIComponent(destination.url)}`
      : '/join/complete'

  const photoEdit = useEditBeforeUpload()

  function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    // Edit and crop first if they like (LIVE-4871), then the same checks and upload as before.
    photoEdit.open(file, (f) => uploadOnPickPhoto(f))

  }


  async function uploadOnPickPhoto(file: File) {
    setPhotoError(null)
    // Prep in the browser first (the shared seam): an iPhone HEIC is converted to JPEG (a raw HEIC
    // previews and stores broken in every browser but Safari). An unconvertible HEIC gets an inline
    // message instead of a silently dropped photo.
    const prepared = await prepareImageForUpload(file)
    if ('error' in prepared) {
      setPhotoError(prepared.error)
      return
    }
    try {
      const compressed = await downscaleImageFile(prepared.file)
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = reject
        r.readAsDataURL(compressed)
      })
      setAvatar(dataUrl)
      localStorage.setItem(PENDING_AVATAR_KEY, dataUrl) // the finalizer uploads it after sign-in
    } catch {
      // best-effort — they can add a photo later from their profile
    }
  }

  async function withStash() {
    await beginFeatureFunnelSignup({
      name: lead.name.trim(),
      email: lead.email.trim(),
      seq: sequence,
      handle: lead.handle.trim(),
    })
  }
  // ONE join action (owner): "Join now, get N Zaps" emails a sign-in link to the address they gave.
  // Clicking that link is what confirms the account (no unconfirmed accounts), then the finalizer
  // writes the profile, pays the Zaps, and lands them.
  async function joinNow() {
    if (!emailOk || signingIn) return
    setSigningIn(true)
    setJoinError('')
    const fd = new FormData()
    fd.set('email', lead.email.trim())
    fd.set('next', completeNext)
    // WHICH funnel this is, carried to the auth user itself rather than only to a cookie.
    // `next` above rides in `fq_post_login`, and this whole page is most often opened inside
    // Instagram's in-app browser — whose cookie jar is not the one that opens the emailed link.
    // See app/sign-in/actions.ts and app/auth/callback/route.ts for the recovery this enables.
    fd.set('seq', sequence)
    if (botToken) fd.set(BOT_CHECK_FIELD, botToken)
    try {
      await withStash()
      await signInWithMagicLink(fd)
    } catch (err) {
      // Success leaves by a redirect, which arrives here as an error and must keep the button busy.
      if (isRedirectError(err)) return
      setSigningIn(false)
      setJoinError('We could not send your link. Check your connection and try again. Everything you entered is still here.')
    }
  }

  // Signed-in visitor already has an account — send them to breathe for real.
  if (!deferred) {
    const to = destination?.mode === 'direct' && isSafeInAppPath(destination.url) ? destination.url : '/feed'
    return (
      <div className="mx-auto max-w-lg text-center">
        <span className="mx-auto mb-4 block text-stat-md" aria-hidden>🔥</span>
        <h1 className="font-display text-display-h2 uppercase leading-display text-text">You are in.</h1>
        <p className="mx-auto mt-4 max-w-md text-body leading-relaxed text-muted">
          Take your first real round and your streak starts for keeps.
        </p>
        <a href={to} className={`${PRIMARY_BTN} mx-auto mt-8 max-w-xs`}>Start breathing</a>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-lg text-center">
      <p className="mb-3 text-meta font-bold uppercase tracking-[0.3em] text-primary">You are invited</p>
      <div className="mb-4 flex items-center justify-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-pill bg-primary-bg px-3 py-1 text-body-sm font-semibold text-primary-strong">
          <span aria-hidden>🔥</span> Day 1
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-pill bg-broadcast-bg px-3 py-1 text-body-sm font-semibold text-broadcast-strong">
          <span aria-hidden>⚡</span> {zaps} Zaps
        </span>
      </div>
      <h1 className="font-display text-display-h2 uppercase leading-display text-balance text-text">
        Join the Frequency beta.
      </h1>
      <p className="mx-auto mt-3 max-w-md text-body leading-relaxed text-muted">
        Accept your invitation to keep the Day 1 streak and {zaps} Zaps you just started, and step into the
        beta with real people and real practice.
      </p>

      {/* Photo + prefilled details */}
      <div className="mx-auto mt-6 max-w-sm text-left">
        <div className="mb-3 flex items-center gap-3">
          <label className="group relative flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-pill border border-border bg-primary-bg text-primary-strong">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={safeImageSrc(avatar) ?? undefined} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="text-meta font-semibold">Photo</span>
            )}
            <input type="file" accept="image/*" onChange={onPickPhoto} className="sr-only" />
            {photoEdit.dialog}
          </label>
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={lead.name}
              onChange={(e) => onLead({ ...lead, name: e.target.value })}
              aria-label="Your name"
              placeholder="Your name"
              autoComplete="name"
              className={FIELD}
            />
          </div>
        </div>
        {photoError && <p className="mb-3 text-meta text-danger">{photoError}</p>}
        {lead.handle && <p className="mb-3 text-body-sm text-muted">You are <span className="font-semibold text-text">@{lead.handle}</span></p>}
        <input
          type="email"
          value={lead.email}
          onChange={(e) => onLead({ ...lead, email: e.target.value })}
          aria-label="Your email address"
          placeholder="you@email.com"
          autoComplete="email"
          inputMode="email"
          className={FIELD}
        />
      </div>

      <div className="mx-auto mt-5 max-w-sm">
        <BotCheck onToken={setBotToken} />
        <button type="button" onClick={joinNow} disabled={!emailOk || signingIn} className={PRIMARY_BTN}>
          {signingIn ? 'Sending your link...' : `Join now, get ${zaps} Zaps`}
        </button>
        {joinError && <p role="alert" className="mt-2 text-body-sm text-danger">{joinError}</p>}
        <p className="mt-2 text-meta text-subtle">
          We email a sign-in link to confirm it is you. Click it and your {zaps} Zaps are yours.
        </p>
        <button type="button" onClick={onBack} className="mt-3 block w-full text-center text-meta text-subtle hover:underline">
          Back
        </button>
      </div>
    </div>
  )
}
