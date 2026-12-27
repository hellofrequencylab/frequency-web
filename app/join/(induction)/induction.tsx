'use client'

// The Funnels induction (ADR-068 → ADR-1090, docs/FUNNELS.md) — the cinematic
// sign-up walk every Funnel renders. Centered, warm-light sequence; logo on
// top, content centered with a generous buffer, progress pinned to the bottom.
// Scripted Vera (hot register). The `preview` prop mocks the auth writes; the
// city search + reel run for real in preview too.

import { GoogleMark } from '@/components/google-mark'
import { useState, useEffect, useId, useRef } from 'react'
import Link from 'next/link'
import { isRedirectError } from 'next/dist/client/components/redirect-error'
import { getInitials } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { downscaleImageFile } from '@/lib/images/downscale-image'
import { prepareImageForUpload } from '@/lib/library/image-shrink'
import { searchPlaces, type PlaceSuggestion } from '@/lib/geocode'
import { VERA as DEFAULT_VERA, HEARD_ABOUT, INDUCTION_BEAT_COUNT, type VeraCopy } from '@/lib/onboarding/funnel-script'
import { getPersona, listPersonas, isPersonaId, DEFAULT_PERSONA, DOOR_CHOICES, PERSONAS, type PersonaId } from '@/lib/onboarding/personas'
import type { FunnelFeature, FunnelCoreFeature, FunnelDestination } from '@/lib/funnels/definitions'
import { funnelIcon } from '@/lib/funnels/icons'
import { isSafeInAppPath } from '@/lib/funnels/destination'
import { completeInduction, stashPendingInduction } from './actions'
import { captureLead, updateLead } from './lead-actions'
import { logPersonaSelection } from './persona-log'
import { ArrivalFollowUp } from '@/components/onboarding/arrival-follow-up'
import type { ArchetypeId } from '@/lib/audience/archetypes'
import { uploadProfileImageAction } from '@/app/(main)/settings/profile/actions'
import { signInWithMagicLink, signInWithGoogle } from '@/app/sign-in/actions'
import { BotCheck } from '@/components/frequency/auth/bot-check'
import { BOT_CHECK_FIELD } from '@/lib/auth/bot-check'
import { checkHandle } from '@/lib/onboarding/handle-check'
import { NOT_FINISHED } from '@/lib/onboarding/join-copy'
import { SITE_DESIGN } from '@/lib/theme/design'
import { InductionWelcome } from '@/components/frequency/site/pages/funnel/induction-welcome'
import { FrequencyJoin } from '@/components/frequency/site/pages/join/frequency-join'

// Avatar can't ride the auth-redirect in a cookie, so the deferred (signed-out)
// flow parks its data URL in localStorage and the /complete page uploads it.
const PENDING_AVATAR_KEY = 'fq_pending_avatar'
import { FeedRender } from '@/components/onboarding/renders/feed-render'
import { CirclesRender } from '@/components/onboarding/renders/circles-render'
import { EventsRender } from '@/components/onboarding/renders/events-render'
import { BookingRender } from '@/components/onboarding/renders/booking-render'
import { CheckinRender } from '@/components/onboarding/renders/checkin-render'
import { DonateRender } from '@/components/onboarding/renders/donate-render'
import { TicketsRender } from '@/components/onboarding/renders/tickets-render'
import { CrmRender } from '@/components/onboarding/renders/crm-render'
import { WizardProgress } from '@/components/templates'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { Info } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/field'
import { safeUploadPreviewSrc } from '@/lib/safe-image-src'
import { useEditBeforeUpload } from '@/components/image-edit/use-edit-before-upload'
import { choiceTileClasses } from '@/components/ui/choice-tile'

/** `unchecked`: nobody answered the check (LIVE-4670). They may go on; the profile's unique rule decides at the end. */
type HandleStatus = 'idle' | 'checking' | 'available' | 'taken' | 'unchecked'

type Props = {
  userId?: string
  userEmail?: string
  initialHandle?: string
  /** Legacy prop (region list) — no longer used; city is free-search now. */
  regions?: { id: string; name: string }[]
  /** Preview mode: no auth, no server writes — for the public /preview route only. */
  preview?: boolean
  /** Deferred mode: signed-out visitor runs the whole induction with no login wall;
   *  answers are stashed and sign-in is collected at the final "step in" beat, after
   *  which /join/complete writes the profile. */
  deferred?: boolean
  /** Operator copy overrides from /admin/vera (defaults to the funnel-script copy). */
  copy?: {
    vera?: VeraCopy
    heardAbout?: string[]
  }
  /** The audience sequence slug (early-adopter / personal / founding-partner).
   *  Dropped into a cookie so completion can stamp the marketing tag + record it,
   *  surviving the deferred sign-in round-trip. */
  sequence?: string
  /** The persona the visitor chose in the lead flow (?persona=). Pre-selects the
   *  Welcome-beat picker; defaults to Visitor. Carried in a cookie so completion can
   *  stamp meta.persona + the persona tag, and branches the tour reel. */
  persona?: PersonaId
  /** Open the flow at a specific beat (0–3). Two callers: the Default Funnel editor (/pages/sequences?tab=default), which
   *  previews the REAL component one beat at a time, and the RESUME path, which reopens an
   *  induction this browser left unfinished. The flow logic is untouched by either. */
  initialBeat?: number
  /** RESUME: the answers this browser already gave, read back from the parked induction
   *  (./actions.ts readPendingInduction). Seeded into state so a restored beat is not a beat
   *  with empty fields behind it — a resume that dropped someone on "Step in" with no name
   *  would submit a blank profile. */
  initialDisplayName?: string
  initialLocation?: string
  initialLat?: number | null
  initialLng?: number | null
  /** RESUME: the "How did you hear about us?" answer already given, or empty. */
  initialHeardAbout?: string
  /** RESUME: the handle they had already settled on. Distinct from `initialHandle`, which is a
   *  signed-in member's CURRENT handle; this one also suppresses re-deriving it from the name. */
  parkedHandle?: string
  /** Set when the visitor scanned a member's QR code (the fq_ref referrer). Shows an
   *  "Invited by {name}" chip atop the flow so the welcome reads personal. */
  inviter?: { displayName: string; handle: string; avatarUrl: string | null; vcardEnabled?: boolean } | null
  /** NICHE funnel (ADR-funnels): the 4 "what are you into" cards shown on Beat 0 in place of
   *  the persona fork. Absent / empty = keep the persona fork (the General funnel). */
  slide2Features?: FunnelFeature[]
  /** NICHE funnel: the 3 pick-one core features (with art) shown on Beat 1 in place of the
   *  auto-playing tour reel. Absent / empty = keep the reel (the General funnel). */
  slide3Core?: FunnelCoreFeature[]
  /** NICHE funnel: where completion sends the member. A safe in-app `direct` url overrides the
   *  default post-induction landing; waitlist / absent keeps today's behaviour (the General funnel). */
  destination?: FunnelDestination
  /** LIVE-3217: the title of the found event a claim link sent this visitor to join for. The Frequency
   *  join card names it, so the organizer who tapped "Claim this event" is not dropped into a generic beta signup. */
  claimFor?: string
}

/** Split a parked display name back into the two fields Beat 2 shows. One space is the only
 *  split, matching splitName in ./lead-actions.ts so a resumed run and a captured lead agree. */
function splitParkedName(full: string): { first: string; last: string } {
  const name = (full ?? '').trim()
  if (!name) return { first: '', last: '' }
  const i = name.indexOf(' ')
  if (i === -1) return { first: name, last: '' }
  return { first: name.slice(0, i), last: name.slice(i + 1).trim() }
}

const HANDLE_RE = /^[a-z0-9_]+$/
// Same shape the server validates with (lead-actions.ts / subscribe). Client-side it only decides
// whether to bother calling; the action re-checks, because a client check is a courtesy not a gate.
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const RENDERS = { feed: FeedRender, circles: CirclesRender, events: EventsRender, booking: BookingRender, checkin: CheckinRender, donate: DonateRender, tickets: TicketsRender, crm: CrmRender }
const BEAT_COUNT = INDUCTION_BEAT_COUNT // 0 intro · 1 reel · 2 identity+place · 3 enter
// Accessible name for each beat — drives the progress bar's label and the polite
// live announcement so assistive tech tracks "where am I" through the sequence.
const BEAT_LABELS = ['Who you are', 'A quick tour', 'Your profile', 'Step in']

// No separator — "Daniel Tyack" → "danieltyack".
function suggestHandle(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30)
}

function accentFq(text: string): React.ReactNode {
  return text.split(/(\*[^*]+\*)/g).map((part, i) =>
    part.startsWith('*') && part.endsWith('*') && part.length > 2 ? <em key={i}>{part.slice(1, -1)}</em> : <span key={i}>{part}</span>,
  )
}

function ArrowRight() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
      <path d="M4 10h11M11 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// Beat headings come from the (operator-editable) copy. A word wrapped in
// *asterisks* renders in the brand accent — the same convention as the splash
// "statement" line — so the default "You're a *member.*" keeps its highlight
// and edited headings can carry one too.
function accent(text: string): React.ReactNode {
  const parts = text.split(/(\*[^*]+\*)/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
      <span key={i} className="text-primary-strong">{part.slice(1, -1)}</span>
    ) : (
      <span key={i}>{part}</span>
    ),
  )
}

function DawnInduction({ userId = '', userEmail = '', initialHandle = '', preview = false, deferred = false, copy, sequence, persona: initialPersona, initialBeat = 0, initialDisplayName = '', initialLocation = '', initialLat = null, initialLng = null, initialHeardAbout = '', parkedHandle = '', inviter = null, slide2Features, slide3Core, destination }: Props) {
  // NICHE-funnel forks (ADR-funnels). A non-empty set flips one beat over to the niche
  // layout; both absent keeps the whole flow identical to the General funnel.
  const hasNicheFeatures = (slide2Features?.length ?? 0) > 0 // Beat 0: cards vs persona fork
  const hasCoreFeatures = (slide3Core?.length ?? 0) > 0 // Beat 1: pick-3 vs auto-reel
  // Operator-tunable copy (defaults to the funnel-script copy) — shadows the import so
  // every existing VERA. reference picks up the overrides.
  const VERA = copy?.vera ?? DEFAULT_VERA

  // Personas (who they said they are). MULTI-select — a Founder can be more than one
  // thing (a practitioner who also wants to build). Pre-seeded from the lead-flow URL.
  // The FIRST selected is the "primary": it drives the tour reel + the meta.persona the
  // site and Vera read; every selected persona is tagged at completion.
  const [personas, setPersonas] = useState<PersonaId[]>(() => (isPersonaId(initialPersona) ? [initialPersona] : []))
  const primaryPersona: PersonaId = personas[0] ?? DEFAULT_PERSONA
  // The arrival follow-up's answer (ADR-1715): optional, asked under the PRIMARY persona, carried to
  // completion in its own cookie by ArrivalFollowUp. Never logged to analytics.
  const [archetype, setArchetype] = useState<ArchetypeId | null>(null)
  const reel = getPersona(primaryPersona).reel
  // "Decide later": an explicit, visible way to pass on the fork. It clears the picks; with none, the
  // member keeps the default persona (DEFAULT_PERSONA) and the general tour, and can change it in settings.
  const [decideLater, setDecideLater] = useState(false)
  function togglePersona(id: PersonaId) {
    setDecideLater(false)
    setPersonas((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]))
    setReelIndex(0)
  }

  // The Frequency design asks "who are you" with the six operator doors. Each door stands for one persona, so the
  // stored persona (tag, tour reel, Vera) is unchanged; a persona stays picked while any door that maps to it does.
  const [doorSlugs, setDoorSlugs] = useState<string[]>([])
  function toggleDoor(slug: string) {
    const door = DOOR_CHOICES.find((d) => d.slug === slug)
    if (!door) return
    const next = doorSlugs.includes(slug) ? doorSlugs.filter((s) => s !== slug) : [...doorSlugs, slug]
    const stillMapped = next.some((s) => DOOR_CHOICES.find((d) => d.slug === s)?.persona === door.persona)
    setDoorSlugs(next)
    setDecideLater(false)
    setReelIndex(0)
    setPersonas((prev) => (stillMapped ? (prev.includes(door.persona) ? prev : [...prev, door.persona]) : prev.filter((p) => p !== door.persona)))
  }

  // Niche-funnel Beat-1 interests (multi-select). Each card maps to a registered
  // `interest_*` marketing tag so the picks are logged + segmentable at completion.
  const [interestKeys, setInterestKeys] = useState<string[]>([])
  function interestKeyFor(title: string) {
    return `interest_${title.toLowerCase().replace(/[^a-z0-9]+/g, '')}`
  }
  function toggleInterest(key: string) {
    setDecideLater(false)
    setInterestKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  // Remember which audience sequence this is, so completion can tag the cohort —
  // survives the deferred sign-in round-trip (a 30-day cookie). Preview never tags.
  useEffect(() => {
    if (preview || !sequence) return
    // Cookie KEEPS its stored fq_beta_seq name (ADR-1090): live browsers carry it.
    document.cookie = `fq_beta_seq=${encodeURIComponent(sequence)}; path=/; max-age=2592000; samesite=lax`
  }, [preview, sequence])

  // Persist the chosen personas across the deferred sign-in round-trip (30-day cookies),
  // so completion can stamp meta.persona (primary) + every persona tag. Preview never writes.
  useEffect(() => {
    if (preview) return
    document.cookie = `fq_persona=${encodeURIComponent(primaryPersona)}; path=/; max-age=2592000; samesite=lax`
    document.cookie = `fq_personas=${encodeURIComponent(personas.join(','))}; path=/; max-age=2592000; samesite=lax`
  }, [preview, personas, primaryPersona])

  // Persist the interest picks across the deferred sign-in round-trip (30-day cookie),
  // so completion can stamp each interest_* tag. Preview never writes.
  useEffect(() => {
    if (preview) return
    document.cookie = `fq_interests=${encodeURIComponent(interestKeys.join(','))}; path=/; max-age=2592000; samesite=lax`
  }, [preview, interestKeys])

  // Log the persona pick at SELECTION time (owner directive), so intent is captured server-side even if
  // this (often anonymous) visitor never finishes. Debounced ~600ms so rapid multi-select toggles collapse
  // into one write; best-effort + fire-and-forget so it never blocks the UI. Skips preview and the empty
  // pre-pick state; the first real toggle from the General funnel's picker is the first thing logged.
  const personaLogPrimed = useRef(false)
  useEffect(() => {
    if (preview) return
    if (!personaLogPrimed.current) {
      personaLogPrimed.current = true
      return
    }
    if (personas.length === 0) return
    const t = setTimeout(() => {
      logPersonaSelection({ persona: primaryPersona, personas, sequence }).catch(() => {})
    }, 600)
    return () => clearTimeout(t)
  }, [preview, personas, primaryPersona, sequence])

  const [beat, setBeat] = useState(() => Math.min(Math.max(initialBeat, 0), BEAT_COUNT - 1))
  const [previewDone, setPreviewDone] = useState(false)
  // The preview end-state modal names itself by its own heading (LIVE-089).
  const previewDoneTitleId = useId()
  // Move focus to the top of each beat as it mounts so keyboard + screen-reader
  // users land on the new content rather than being stranded where the old
  // button was. Skipped on the very first paint (the page already has focus).
  const stageRef = useRef<HTMLDivElement>(null)
  const firstPaint = useRef(true)
  useEffect(() => {
    if (firstPaint.current) {
      firstPaint.current = false
      return
    }
    // preventScroll: a plain focus() runs scrollIntoView, which — inside the editor's scaled/clipped
    // preview — yanks the whole page up and hides the CTA under the header. In preview we skip the
    // focus move entirely (the flow is inert there); in the real flow we keep focus but never scroll.
    if (!preview) stageRef.current?.focus({ preventScroll: true })
  }, [beat, preview])

  // Identity. First and last are what the member types; `displayName` is DERIVED from them and
  // stays the single value everything downstream reads (the profile card, the submit payload, the
  // handle suggestion). Keeping the derived value in its own state rather than computing it inline
  // is deliberate: it is what the induction has always submitted, and re-deriving it at each of the
  // eight read sites is how the card and the saved profile end up disagreeing.
  // RESUME seeds these. The parked run stores only the assembled `displayName` (that is the one
  // value everything downstream reads), so first/last are split back out of it on the same
  // one-space rule the lead capture uses — "Ada Lovelace King" keeps "Lovelace King" as the
  // surname rather than guessing. A fresh run seeds '' exactly as before.
  const [firstName, setFirstName] = useState(() => splitParkedName(initialDisplayName).first)
  const [lastName, setLastName] = useState(() => splitParkedName(initialDisplayName).last)
  const [displayName, setDisplayName] = useState(initialDisplayName)
  // The real-name note. A disclosure rather than a `title` attribute, which never appears on touch
  // and is not reachable by keyboard - the two ways most people would meet it.
  const [nameHintOpen, setNameHintOpen] = useState(false)
  const [handle, setHandle] = useState(parkedHandle)
  // A parked handle counts as "touched": they already accepted it, so editing the name on a
  // resumed run must not silently re-derive it out from under them.
  const [handleTouched, setHandleTouched] = useState(!!parkedHandle)
  const [check, setCheck] = useState<{ handle: string; result: 'available' | 'taken' | 'unchecked' } | null>(null)
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Place (free city search via Photon)
  // Seeded from the parked run alongside `location` below. The VISIBLE field is this one;
  // `location` is the confirmed pick. Restoring only the confirmed value would show an empty
  // city box over a city that was already chosen — the autocomplete's own guard
  // (`term === location`) then keeps the restored pair from re-running a place search on mount.
  const [locQuery, setLocQuery] = useState(initialLocation)
  const [location, setLocation] = useState(initialLocation)
  // "How did you hear about us?" (LIVE-808). Optional, one pick from the operator's list; saved to
  // meta.beta.heard_about beside first-touch acquisition, and never sent to a pixel.
  const [heardAbout, setHeardAbout] = useState(initialHeardAbout)
  const heardAboutOptions = copy?.heardAbout?.length ? copy.heardAbout : HEARD_ABOUT
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    typeof initialLat === 'number' && typeof initialLng === 'number'
      ? { lat: initialLat, lng: initialLng }
      : null,
  )
  const [locResults, setLocResults] = useState<PlaceSuggestion[]>([])
  const [locOpen, setLocOpen] = useState(false)

  // Reel
  const [reelIndex, setReelIndex] = useState(0)
  // Niche Beat 1: which core feature is selected (defaults to the first); its art fills the mockup.
  const [coreIndex, setCoreIndex] = useState(0)

  // Submit
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  // Email. Asked once, on Beat 0, and reused as the sign-in address on Beat 3 (so the deferred
  // flow does not ask twice). Given early it also opens the lead row — see advanceFromIntro.
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [capturing, setCapturing] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  // SEC-047: the invisible bot check's token for the magic-link send.
  const [botToken, setBotToken] = useState('')

  // PARK THE RUN on every beat change, so leaving and coming back resumes here instead of
  // restarting at 0 — the promise the Beat-0 field already makes ("saves your spot so you can
  // finish later"), which nothing kept until now.
  //
  // Keyed on the BEAT, not on the answers: this runs after the beat commits, so it reads the
  // current name / handle / city, while a per-keystroke write would put a server action behind
  // every letter of someone's name. The cost is that text typed and then abandoned WITHOUT
  // advancing is not kept; the beat still is, which is the part people notice.
  //
  // Beat 0 is skipped: a visitor who has only just landed has nothing parked worth restoring,
  // and writing a cookie for them would start a run they never began. Preview never writes
  // (same rule as the persona / interest cookies above).
  useEffect(() => {
    if (preview || beat === 0) return
    stashPendingInduction({
      displayName: displayName.trim(),
      handle,
      bio: '',
      location,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      intent: '',
      interests: '',
      heardAbout: heardAbout.trim(),
      beat,
    }).catch(() => {
      // Best-effort, exactly like the lead writes: losing a resume point must never
      // interrupt the flow the member is actually in.
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally beat-keyed; see above.
  }, [beat, preview])

  // Park every collected answer where it survives the auth round-trip: the text in
  // a server cookie, the avatar (too big for a cookie) in localStorage. /complete
  // reads both after sign-in and writes the profile.
  async function persistForAuth() {
    await stashPendingInduction({
      displayName: displayName.trim(),
      handle,
      bio: '',
      location,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      intent: '',
      interests: '',
      heardAbout: heardAbout.trim(),
      // The beat rides along or this write would park a 0 over the beat they actually reached,
      // and a magic link opened in another browser would resume them at the start.
      beat,
    })
    // The address they are signing in with is the one worth following up on, and it may be the
    // first we have seen (Beat 0's field is optional). capture, not update: it upserts on the
    // email, so it opens the row for a visitor who skipped Beat 0 and refreshes it for one who
    // did not.
    //
    // BOUNDED, and that is the whole point of the race below. This sits directly in front of
    // sign-in, and it reaches two things that can be slow independently of our database: the
    // Upstash rate limiter and the attribution resolve. `try/catch` only covers a call that
    // FAILS - a call that merely hangs would hold the member on "One sec…" for as long as it
    // takes, which turns lead bookkeeping into a login outage. Dropping the await entirely is
    // the other tempting fix and it is worse: the next line navigates away, so an un-awaited
    // capture is cancelled mid-flight and the visitor who skipped Beat 0 is never recorded at
    // all. Two seconds is long enough for the normal path and short enough that nobody reads it
    // as broken.
    try {
      await Promise.race([
        captureLead({
          email: email.trim(),
          step: 4,
          source: 'beta_induction',
          botToken,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          displayName: displayName.trim(),
          handle,
          payload: leadPayload(),
        }),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ])
    } catch {
      /* the lead row is a follow-up aid, never a precondition for signing in */
    }
    if (avatarFile) {
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(String(r.result))
          r.onerror = reject
          r.readAsDataURL(avatarFile)
        })
        localStorage.setItem(PENDING_AVATAR_KEY, dataUrl)
      } catch {
        // Avatar is best-effort: if it won't fit, they add a photo later.
      }
    }
  }

  // The deferred flow signs in, then /join/complete writes the profile and
  // redirects. A NICHE funnel carries its destination through the round-trip as a `?to=`
  // query on that `next` path; the finalizer re-validates it server-side before redirecting,
  // so an unsafe / absent url falls closed to the default. Waitlist / General = the bare path.
  const completeNext =
    destination?.mode === 'direct' && isSafeInAppPath(destination.url)
      ? `/join/complete?to=${encodeURIComponent(destination.url)}`
      : '/join/complete'

  /** Park the answers, then sign in. Success leaves by a redirect, which arrives here as an error; anything else gives
   *  the buttons back and says so (LIVE-4670). */
  async function parkThen(signIn: () => Promise<unknown>) {
    setSigningIn(true)
    setSubmitError('')
    try {
      await persistForAuth()
      await signIn()
    } catch (err) {
      if (isRedirectError(err)) return
      setSigningIn(false)
      setSubmitError('We could not sign you in just now. Check your connection and try again. Everything you entered is still here.')
    }
  }

  async function deferredMagicLink() {
    if (!email.trim() || signingIn) return
    const fd = new FormData()
    fd.set('email', email.trim())
    fd.set('next', completeNext)
    if (botToken) fd.set(BOT_CHECK_FIELD, botToken)
    await parkThen(() => signInWithMagicLink(fd)) // redirects to /sign-in/confirm
  }

  async function deferredGoogle() {
    if (signingIn) return
    const fd = new FormData()
    fd.set('next', completeNext)
    await parkThen(() => signInWithGoogle(fd)) // redirects to the provider
  }

  // Debounced handle uniqueness check.
  useEffect(() => {
    if (preview) return
    const valid = handle.length >= 3 && HANDLE_RE.test(handle)
    if (!valid || handle === initialHandle) return
    let cancelled = false
    const timer = setTimeout(async () => {
      const free = await checkHandle(handle, userId)
      if (!cancelled) setCheck({ handle, result: free === null ? 'unchecked' : free ? 'available' : 'taken' })
    }, 500)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [handle, initialHandle, userId, preview])

  // City autocomplete (Photon / OpenStreetMap — no prepopulated list, runs in the
  // browser, same source as the Circles page).
  useEffect(() => {
    const term = locQuery.trim()
    if (term === location) return
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      if (term.length < 2) {
        setLocResults([])
        return
      }
      const r = await searchPlaces(term, ctrl.signal)
      setLocResults(r)
      setLocOpen(true)
    }, 280)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [locQuery, location])

  // Auto-advance the reel one slide at a time; settle on the last (no loop). Niche funnels
  // replace the reel with the pick-3 core cards, so there's nothing to auto-play there.
  useEffect(() => {
    if (beat !== 1 || hasCoreFeatures || reelIndex >= reel.length - 1) return
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const t = setTimeout(() => setReelIndex((i) => Math.min(i + 1, reel.length - 1)), 3800)
    return () => clearTimeout(t)
  }, [beat, reelIndex, reel.length, hasCoreFeatures])

  const formatOk = handle.length >= 3 && HANDLE_RE.test(handle)
  const handleStatus: HandleStatus = !formatOk
    ? 'idle'
    : preview || handle === initialHandle
    ? 'available'
    : check && check.handle === handle
    ? check.result
    : 'checking'
  const identityValid = displayName.trim().length > 0 && formatOk && (handleStatus === 'available' || handleStatus === 'unchecked')

  // ── Helpers ────────────────────────────────────────────────────────────────
  const photoEdit = useEditBeforeUpload({ aspect: 1 })
  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    // Edit and crop first if they like (LIVE-4871), then the same checks and upload as before.
    photoEdit.open(file, (f) => uploadHandleFileChange(f))
  }

  async function uploadHandleFileChange(file: File) {
    setUploadError('')
    setAvatarUrl('')
    // Prep in the browser first (the shared seam): an iPhone HEIC is converted to JPEG (a raw HEIC
    // previews and stores broken in every browser but Safari). An unconvertible HEIC gets an inline
    // message instead of a broken avatar.
    const prepared = await prepareImageForUpload(file)
    if ('error' in prepared) {
      setUploadError(prepared.error)
      return
    }
    // Then downscale + compress on pick so EVERY downstream path uses a small image: the
    // signed-out flow parks it in localStorage across the magic-link hop (a raw photo's
    // base64 overflows the ~5MB quota and was silently dropped), and the immediate
    // upload is faster. Best-effort: falls back to the prepped file on any failure.
    const compressed = await downscaleImageFile(prepared.file)
    setAvatarFile(compressed)
    setAvatarPreview(URL.createObjectURL(compressed))
  }

  async function uploadAvatar(): Promise<string> {
    if (!avatarFile) return ''
    setUploading(true)
    setUploadError('')
    // Upload through the SERVER action (service-role write), not the browser Supabase
    // client: under SSR-cookie auth the browser client often has no session, so a
    // direct storage.upload() runs as `anon` and fails the owner-INSERT RLS policy —
    // the avatar silently never lands and the profile keeps a null avatar_url. The
    // server action resolves the auth user from the verified session, so it authorizes.
    try {
      const fd = new FormData()
      fd.append('file', avatarFile, avatarFile.name || 'avatar.jpg')
      fd.append('kind', 'avatar')
      const url = await uploadProfileImageAction(fd)
      setAvatarUrl(url)
      return url
    } catch {
      setUploadError('Upload failed. You can add a photo later from your profile.')
      return ''
    } finally {
      setUploading(false)
    }
  }

  /** What the funnel knows about this visitor so far, for the lead row. Only keys with a value
   *  are sent: the RPC merges the payload, so an absent key leaves an earlier answer alone. */
  function leadPayload(): Record<string, string | string[]> {
    const p: Record<string, string | string[]> = {}
    if (personas.length) p.personas = personas
    if (interestKeys.length) p.interests = interestKeys
    if (sequence) p.sequence = sequence
    if (location) p.location = location
    return p
  }

  /**
   * Beat 0 → Beat 1. The email is optional (nobody is stopped from touring), but when it is given
   * this is where the lead row opens, so a visitor who leaves after the tour is still reachable
   * with a "finish setting up your account" note. Best-effort: a capture failure never blocks the
   * flow, and preview never writes.
   */
  async function advanceFromIntro() {
    const value = email.trim()
    if (value && !EMAIL_RE.test(value)) {
      setEmailError('That address does not look right. Check it and try again.')
      return
    }
    setEmailError('')
    if (value && !preview) {
      setCapturing(true)
      try {
        await captureLead({ email: value, step: 1, source: 'beta_induction', botToken, payload: leadPayload() })
      } catch {
        /* capture is best-effort; it must never hold up the funnel */
      }
      setCapturing(false)
    }
    setBeat(1)
  }

  /** Beat 1 → Beat 2. Records how far they got, plus the core feature a niche funnel had them pick. */
  function advanceFromTour() {
    if (!preview) {
      const core = hasCoreFeatures ? slide3Core![coreIndex]?.title : undefined
      updateLead({ step: 2, payload: { ...leadPayload(), ...(core ? { core_feature: core } : {}) } }).catch(() => {})
    }
    setBeat(2)
  }

  async function advanceFromIdentity() {
    // Deferred can't upload yet (no auth); the avatar is parked at the final step.
    if (!preview && !deferred && avatarFile && !avatarUrl) await uploadAvatar()
    // Fold the identity answers into the lead row (no-op when no email was given). Fire and
    // forget: the member should never wait on lead bookkeeping.
    if (!preview) {
      // first/last go up as themselves now that the field asks for them separately. The action's
      // splitName fallback still covers the funnels that only ever have one string.
      updateLead({
        step: 3,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        displayName: displayName.trim(),
        handle,
        payload: leadPayload(),
      }).catch(() => {})
    }
    setBeat(3)
  }

  async function submit() {
    if (preview) {
      setPreviewDone(true)
      return
    }
    setSubmitting(true)
    setSubmitError('')
    let finalAvatarUrl = avatarUrl
    if (avatarFile && !avatarUrl) finalAvatarUrl = await uploadAvatar()
    try {
      const { error } = await completeInduction(
        {
          displayName: displayName.trim(),
          handle,
          bio: '',
          avatarUrl: finalAvatarUrl,
          location,
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
          intent: '',
          interests: '',
          heardAbout: heardAbout.trim(),
        },
        // NICHE funnels admit to a niche section; the action re-validates it server-side and
        // falls closed to the default Vera welcome. Absent = the General funnel's default.
        destination,
      )
      // Redirects on success (the funnel destination, else /feed?welcome=vera), so an answer is a problem to show.
      setSubmitError(error || NOT_FINISHED)
    } catch (err) {
      if (isRedirectError(err)) return // the redirect itself, on its way
      setSubmitError(NOT_FINISHED)
    }
    setSubmitting(false)
  }

  // Resolve a core feature's art (Beat 1, niche funnel). A `render` reuses the induction's product
  // mockups (feed / circles / events / booking / checkin / donate / tickets / crm); an `image`
  // renders directly. FAIL-SAFE: an unknown render key stored in the DB (e.g. one from a newer build)
  // falls back to the events mockup rather than mounting an undefined component and crashing the flow.
  function renderCoreArt(art: FunnelCoreFeature['art'], active: boolean) {
    if (art.kind === 'image') {
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={art.src} alt="" className="h-full w-full rounded-card border border-border object-cover" />
    }
    const C = RENDERS[art.render] ?? EventsRender
    return <C animate={active} />
  }

  function renderAvatar() {
    // The preview is a blob: URL this component minted itself, so it was never actually
    // reachable by an attacker — but it was the one upload-preview sink in the product
    // with NO guard on it, while the other two had one each. Same allowlist as those now;
    // a rejected URL falls through to initials, which is the honest failure for an image.
    // NOT named `preview` — that is the component's own prop, meaning preview MODE.
    const previewSrc = safeUploadPreviewSrc(avatarPreview)
    if (previewSrc) {
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={previewSrc} alt="Avatar preview" className="h-24 w-24 rounded-pill object-cover shrink-0 ring-2 ring-primary" />
    }
    const initials = getInitials(displayName || userEmail)
    return (
      <div className="h-24 w-24 rounded-pill bg-primary-bg text-stat-sm text-primary-strong font-semibold flex items-center justify-center shrink-0">
        {initials || '?'}
      </div>
    )
  }

  // ── Styles (warm light throughout) ───────────────────────────────────────────
  const inputInset =
    'w-full rounded-card border border-border bg-canvas px-4 py-3 text-body text-text placeholder:text-subtle transition-colors focus:border-border-strong focus:outline-none focus-visible:shadow-none'
  const fieldLabel = 'mb-1.5 block text-left text-meta font-semibold uppercase tracking-wider text-subtle'
  // The primary action on every beat is the kit Button at its large size, the same button the Wizard shell renders.
  const fq = SITE_DESIGN === 'frequency'
  const eyebrow = fq ? 'iw-k' : 'eyebrow text-primary-strong'
  const heading = 'font-display uppercase leading-none text-text'
  const h1c = (size: string) => (fq ? 'iw-h1' : `text-balance ${size} ${heading}`)

  const slide = reel[reelIndex]
  const isLastSlide = reelIndex >= reel.length - 1

  // The Frequency design wears the public site's chrome (the page renders this inside <SiteShell>), so the
  // induction drops its own wordmark, Welcome pill and full-screen canvas there and draws beat 0 as one
  // compact screen (InductionWelcome). DAWN keeps the cinematic walk exactly as it was.
  const Root = fq ? 'div' : 'main'
  const welcomeChoices = hasNicheFeatures
    ? slide2Features!.map((f) => {
        const key = interestKeyFor(f.title)
        return { key, label: f.title, pitch: f.blurb, Icon: funnelIcon(f.icon), active: interestKeys.includes(key) }
      })
    : fq
      ? [
          ...DOOR_CHOICES.map((d) => ({ key: d.slug, label: d.label, pitch: d.pitch, Icon: PERSONAS[d.persona].Icon, active: doorSlugs.includes(d.slug) })),
          { key: 'visitor', label: PERSONAS.visitor.label, pitch: PERSONAS.visitor.pitch, Icon: PERSONAS.visitor.Icon, active: personas.includes('visitor') },
        ]
      : listPersonas().map((p) => ({ key: p.id, label: p.label, pitch: p.pitch, Icon: p.Icon, active: personas.includes(p.id) }))
  const chooseLater = () => {
    setDecideLater(true)
    setDoorSlugs([])
    setPersonas([])
    setInterestKeys([])
    setReelIndex(0)
  }

  return (
    <Root className={fq ? 'relative' : 'relative min-h-screen overflow-hidden bg-canvas'}>

      {/* Preview-only badge (subtle; public /preview route; ADR-068). */}
      {preview && !fq && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center">
          <span className="rounded-pill bg-ink/5 px-3 py-1 text-2xs font-medium text-muted backdrop-blur-sm">
            Preview · nothing is saved
          </span>
        </div>
      )}

      {/* Preview end-state — `Dialog`, not a hand-rolled box (LIVE-089). This was a modal with NO
          dialog role, no name, no ESC, no scroll lock and no focus management; on the public
          /preview route it is the last thing a visitor meets, and it was invisible to a screen
          reader. The scrim moves bg-ink/40 (no blur) -> the primitive's bg-ink/60 +
          backdrop-blur-sm, and the tier z-50 -> z-[80]; the older note here defended the INK TONE
          against raw black, which the primitive keeps, not the alpha. */}
      <Dialog
        open={preview && previewDone}
        onClose={() => {
          setPreviewDone(false)
          setBeat(0)
          setReelIndex(0)
        }}
        ariaLabelledBy={previewDoneTitleId}
        align="center"
        className="max-w-sm"
      >
        <div className="w-full rounded-card border border-border bg-surface p-7 text-center lift-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-pill bg-primary-bg text-page-title text-primary-strong">✓</div>
          <h2 id={previewDoneTitleId} className="mt-4 text-lead font-bold text-text">Welcome in.</h2>
          <p className="mt-2 text-body-sm leading-relaxed text-muted">
            In the real induction this writes your profile and drops you into the feed to make your
            first post. Here it just stops, nothing was saved.
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setPreviewDone(false)
              setBeat(0)
              setReelIndex(0)
            }}
            className="mt-5 w-full"
          >
            Run it again
          </Button>
        </div>
      </Dialog>

      {/* Stage: one centered column — logo, content, progress — with tight, consistent gaps. */}
      <div className={fq ? (beat === 0 ? 'jx-panel iw-stage' : 'jx-panel iw-step relative z-10 flex flex-col items-center px-6 pb-12 pt-10') : 'relative z-10 flex min-h-screen flex-col items-center justify-center px-6 py-12'}>
        {fq && <span className="rings" aria-hidden />}
        {!fq && (
        <div className="flex shrink-0 flex-col items-center">
          <span className="animate-wiggle inline-block rounded-pill bg-primary px-3 py-1 text-meta font-bold uppercase tracking-[0.35em] text-on-primary shadow-glow-primary-sm">
            Welcome
          </span>
          <span className="brandmark-link mt-5 block">
            <span className="brandmark h-12 sm:h-13" aria-hidden />
          </span>

          {/* Scanned in via a member's QR code → a warm "Invited by {name}" chip with
              their photo, so the welcome reads personal from the first beat. */}
          {inviter && (
            <div className="mt-5 inline-flex items-center gap-2 rounded-pill border border-border bg-surface py-1.5 pl-1.5 pr-3.5 lift-1">
              {inviter.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarSrc(inviter.avatarUrl)} alt="" className="h-7 w-7 rounded-pill object-cover" style={avatarFocusStyle(inviter.avatarUrl)} />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-pill bg-primary-bg text-2xs font-bold text-primary-strong" aria-hidden>
                  {getInitials(inviter.displayName) || '?'}
                </span>
              )}
              <span className="text-body-sm text-muted">
                Invited by <span className="font-semibold text-text">{inviter.displayName}</span>
              </span>
              {/* SCAN-720: the member turned on a contact card for their code; this is the one
                  place the person who scanned it can reach it. */}
              {inviter.vcardEnabled && (
                <a
                  href={`/people/${inviter.handle}/vcard`}
                  className="ml-1 text-body-sm font-semibold text-primary-strong underline-offset-2 hover:underline"
                >
                  Save contact
                </a>
              )}
            </div>
          )}
        </div>
        )}

        <div
          key={beat}
          ref={stageRef}
          tabIndex={-1}
          role="group"
          aria-label={`Step ${beat + 1} of ${BEAT_COUNT}: ${BEAT_LABELS[beat]}`}
          className={`${fq ? (beat === 0 ? 'w-full' : 'mt-0 w-full') : 'mt-10 w-full'} motion-safe:animate-[slideUp_0.5s_ease-out] text-center outline-none`}
        >
            {fq && beat > 0 && preview && <p className="iw-preview">Preview · nothing is saved</p>}
            {beat === 0 && fq && (
              <InductionWelcome
                preview={preview}
                invited={inviter ? <p className="jx-fine iw-note">Invited by {inviter.displayName}</p> : undefined}
                eyebrow={VERA.intro.eyebrow}
                title={accentFq(VERA.intro.heading)}
                lede={VERA.intro.body}
                prompt={hasNicheFeatures ? 'First off, what are you into?' : 'First, who are you?'}
                hint={hasNicheFeatures ? 'Pick all that apply.' : 'Pick all that fit.'}
                choices={welcomeChoices}
                onToggle={(key) => (hasNicheFeatures ? toggleInterest(key) : isPersonaId(key) ? togglePersona(key) : toggleDoor(key))}
                decideLater={decideLater}
                onDecideLater={chooseLater}
                email={email}
                onEmail={(v) => {
                  setEmail(v)
                  if (emailError) setEmailError('')
                }}
                onSubmit={advanceFromIntro}
                emailError={emailError}
                note="Your email saves your spot so you can finish later. It does not put you on a mailing list."
                cta={VERA.intro.cta}
                busy={capturing}
                followUp={!hasNicheFeatures && personas.length > 0 ? <ArrivalFollowUp persona={personas[0]} value={archetype} onChange={setArchetype} persist={!preview} /> : undefined}
              />
            )}
            {/* ── Beat 0: Intro ── */}
            {beat === 0 && !fq && (
              <div className="mx-auto max-w-4xl">
                <p className={eyebrow}>{VERA.intro.eyebrow}</p>
                <h1 className={`mx-auto mt-3 max-w-3xl text-balance text-display-hero ${heading}`}>
                  {accent(VERA.intro.heading)}
                </h1>
                <p className="mx-auto mt-4 max-w-2xl text-lead leading-relaxed text-muted">{VERA.intro.body}</p>

                {/* Beat-0 fork. NICHE funnel: 4 informational "what are you into" cards tuned to
                    the niche, in place of the persona picker (the reel is replaced on Beat 1 too,
                    so the persona stays the default — persona tagging is untouched for the General
                    funnel). GENERAL funnel: the multi-select persona fork, exactly as before. */}
                {hasNicheFeatures ? (
                  <>
                    <p className="mt-9 eyebrow text-primary-strong">First off, what are you into?</p>
                    <p className="mt-1.5 text-body-sm text-muted">Click all that apply.</p>
                    <div className="mx-auto mt-4 grid max-w-2xl gap-3 sm:grid-cols-2">
                      {slide2Features!.map((f, i) => {
                        const Icon = funnelIcon(f.icon)
                        const key = interestKeyFor(f.title)
                        const active = interestKeys.includes(key)
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => toggleInterest(key)}
                            aria-pressed={active}
                            className={choiceTileClasses(active, 'relative flex items-start gap-3 rounded-2xl px-4 py-4 text-left')}
                          >
                            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${active ? 'bg-primary text-on-primary' : 'bg-primary-bg text-primary-strong'}`} aria-hidden>
                              <Icon className="h-5 w-5" />
                            </span>
                            <span>
                              <span className="block text-body font-bold text-text">{f.title}</span>
                              <span className="mt-0.5 block text-body-sm text-muted">{f.blurb}</span>
                            </span>
                            {active && (
                              <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-pill bg-primary text-on-primary" aria-hidden>
                                <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3"><path d="M4 10l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" /></svg>
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                    <div className="mt-3 text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        aria-pressed={decideLater}
                        onClick={() => {
                          setDecideLater(true)
                          setPersonas([])
                          setInterestKeys([])
                          setReelIndex(0)
                        }}
                      >
                        {decideLater ? 'Deciding later. You can change this any time.' : 'Decide later'}
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Persona fork — first, who are you? Pre-selected if they came in
                        through a lead flow; changeable here. Branches the tour reel and
                        is stamped on the member so the site + Vera can tailor later. */}
                    <p className="mt-9 eyebrow text-primary-strong">First, who are you?</p>
                    <p className="mt-1.5 text-body-sm text-muted">Pick all that fit.</p>
                    <div className="mx-auto mt-4 grid max-w-2xl gap-3 sm:grid-cols-2">
                      {listPersonas().map((p) => {
                        const active = personas.includes(p.id)
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => togglePersona(p.id)}
                            aria-pressed={active}
                            className={choiceTileClasses(active, 'relative flex items-start gap-3 rounded-2xl px-4 py-4 text-left')}
                          >
                            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${active ? 'bg-primary text-on-primary' : 'bg-primary-bg text-primary-strong'}`} aria-hidden>
                              <p.Icon className="h-5 w-5" />
                            </span>
                            <span>
                              <span className="block text-body font-bold text-text">{p.label}</span>
                              <span className="mt-0.5 block text-body-sm text-muted">{p.pitch}</span>
                            </span>
                            {/* Multi-select checkmark — reads clearly as "more than one is fine". */}
                            {active && (
                              <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-pill bg-primary text-on-primary" aria-hidden>
                                <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3"><path d="M4 10l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" /></svg>
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                    <div className="mt-3 text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        aria-pressed={decideLater}
                        onClick={() => {
                          setDecideLater(true)
                          setPersonas([])
                          setInterestKeys([])
                          setReelIndex(0)
                        }}
                      >
                        {decideLater ? 'Deciding later. You can change this any time.' : 'Decide later'}
                      </Button>
                    </div>
                    {personas.length > 0 && (
                      <ArrivalFollowUp persona={personas[0]} value={archetype} onChange={setArchetype} persist={!preview} />
                    )}
                  </>
                )}

                {/* Email + continue on ONE row: the field grows, the button keeps its width, and
                    they stack on a narrow screen. Asking here (rather than only at the final
                    sign-in beat) is what makes an abandoned induction recoverable. */}
                <div className="mt-8 flex flex-col items-center gap-3">
                  <div className="flex w-full max-w-lg flex-col gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1 text-left">
                      <label htmlFor="induction-email" className="sr-only">Your email</label>
                      <Input
                        id="induction-email"
                        type="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value)
                          if (emailError) setEmailError('')
                        }}
                        onKeyDown={(e) => { if (e.key === 'Enter') void advanceFromIntro() }}
                        placeholder="you@example.com"
                        autoComplete="email"
                        aria-invalid={!!emailError}
                        aria-describedby="induction-email-note"
                        className={inputInset}
                      />
                    </div>
                    <Button onClick={advanceFromIntro} disabled={capturing} size="lg" className="shrink-0">
                      {capturing ? 'One sec…' : VERA.intro.cta}{!capturing && <ArrowRight />}
                    </Button>
                  </div>
                  <p id="induction-email-note" role={emailError ? 'alert' : undefined} className={emailError ? 'text-body-sm text-danger' : 'text-meta text-subtle'}>
                    {emailError || 'Your email saves your spot so you can finish later. It does not put you on a mailing list.'}
                  </p>
                </div>
              </div>
            )}

            {/* ── Beat 1: The reel (desktop website mockup) ── */}
            {beat === 1 && (
              <div className="mx-auto max-w-5xl">
                <p className={eyebrow}>{VERA.tour.eyebrow}</p>
                <h1 className={`mt-3 ${h1c('text-display-h2')}`}>{accent(VERA.tour.heading)}</h1>

                {/* Beat-1 fork. NICHE funnel: pick one of 3 core features; the mockup shows the
                    SELECTED card's art. GENERAL funnel: the auto-playing tour reel, unchanged. */}
                {hasCoreFeatures ? (
                  <div className="mt-6 flex flex-col items-center gap-8 md:flex-row md:items-center md:justify-center md:gap-12">
                    {/* mockup shows the selected core feature's art, left */}
                    <div className="relative w-full max-w-xl shrink-0" style={{ aspectRatio: '540 / 348' }}>
                      {slide3Core!.map((c, i) => {
                        const active = i === coreIndex
                        return (
                          <div key={i} className={`absolute inset-0 transition-opacity duration-700 ${active ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
                            {renderCoreArt(c.art, active)}
                          </div>
                        )
                      })}
                    </div>

                    {/* selectable core-feature cards + action, right */}
                    <div className="w-full max-w-xs text-left">
                      <div className="flex flex-col gap-3">
                        {slide3Core!.map((c, i) => {
                          const active = i === coreIndex
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => setCoreIndex(i)}
                              aria-pressed={active}
                              className={choiceTileClasses(active, 'rounded-2xl px-4 py-3 text-left')}
                            >
                              <span className="block text-body font-bold text-text">{c.title}</span>
                              <span className="mt-0.5 block text-body-sm text-muted">{c.blurb}</span>
                            </button>
                          )
                        })}
                      </div>
                      <div className="mt-7 flex flex-col items-center gap-3 md:items-start">
                        <Button onClick={advanceFromTour} size="lg">{VERA.tour.cta}<ArrowRight /></Button>
                        <Button variant="ghost" onClick={() => setBeat(0)}>Back</Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-6 flex flex-col items-center gap-8 md:flex-row md:items-center md:justify-center md:gap-12">
                    {/* desktop mockup, left */}
                    <div className="relative w-full max-w-xl shrink-0" style={{ aspectRatio: '540 / 348' }}>
                      {reel.map((s, i) => {
                        const active = i === reelIndex
                        const C = s.kind === 'render' ? RENDERS[s.render] : null
                        return (
                          <div key={i} className={`absolute inset-0 transition-opacity duration-700 ${active ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
                            {C && <C animate={active} />}
                          </div>
                        )
                      })}
                    </div>

                    {/* caption + dots + action, right */}
                    <div className="max-w-xs text-center md:text-left">
                      <p className="text-display-card font-bold text-text">{slide.title}</p>
                      <p className="mt-2 text-body-lg leading-relaxed text-muted">{slide.line}</p>
                      <div className="mt-5 flex items-center justify-center gap-2 md:justify-start">
                        {reel.map((s, i) => (
                          <button
                            key={i}
                            aria-label={`Show ${s.title}`}
                            onClick={() => setReelIndex(i)}
                            className={`h-2 rounded-pill transition-all ${i === reelIndex ? 'w-6 bg-primary' : 'w-2 bg-border-strong hover:bg-primary/60'}`}
                          />
                        ))}
                      </div>
                      <div className="mt-7 flex flex-col items-center gap-3 md:items-start">
                        <Button onClick={() => (isLastSlide ? advanceFromTour() : setReelIndex(reelIndex + 1))} size="lg">
                          {isLastSlide ? VERA.tour.cta : 'Next'}
                          <ArrowRight />
                        </Button>
                        <Button variant="ghost" onClick={() => setBeat(0)}>Back</Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Beat 2: Identity ── */}
            {beat === 2 && (
              <div className="mx-auto max-w-4xl">
                <h1 className={`${h1c('text-display-h1')}`}>{accent(VERA.identity.heading)}</h1>

                <div className="mt-7 flex flex-col items-center gap-8 text-left md:flex-row md:items-center md:justify-center md:gap-10">
                  {/* left: form card */}
                  <div className={`w-full max-w-sm space-y-4 rounded-3xl border border-border bg-surface p-6 lift-1${fq ? ' jx-f' : ''}`}>
                    {/* TWO FIELDS, ONE NAME. Asking for "Display name" got handles-as-names and
                        initials, and the CRM then had no first name to greet anyone by. Splitting
                        it asks the question people already know how to answer, and the display
                        name assembles itself from the parts. */}
                    <fieldset>
                      <legend className={`${fieldLabel} flex items-center gap-1.5`}>
                        Your Name (First Last)
                        {/* Not a `title` tooltip: those never appear on touch and cannot be
                            reached by keyboard, which is most of the people this note is for. */}
                        <IconButton
                          label="Why we ask for your real name"
                          title={undefined}
                          onClick={() => setNameHintOpen((v) => !v)}
                          aria-expanded={nameHintOpen}
                          aria-controls="induction-name-hint"
                          className="-my-1.5"
                        >
                          <Info className="h-4 w-4" aria-hidden />
                        </IconButton>
                      </legend>
                      <div className="flex gap-2">
                        <Input
                          id="induction-name"
                          type="text"
                          value={firstName}
                          onChange={(e) => {
                            const v = e.target.value
                            setFirstName(v)
                            const full = `${v} ${lastName}`.trim()
                            setDisplayName(full)
                            if (!handleTouched) setHandle(suggestHandle(full))
                          }}
                          placeholder="First"
                          autoComplete="given-name"
                          aria-label="First name"
                          // Not in preview: autoFocus runs scrollIntoView, which inside the editor's
                          // scaled preview scrolls the page and hides the buttons under the header.
                          autoFocus={!preview}
                          className={inputInset}
                        />
                        {/* Optional on purpose. A mononym is a real name, and `identityValid` only
                            needs the assembled display name to be non-empty. */}
                        <Input
                          id="induction-last-name"
                          type="text"
                          value={lastName}
                          onChange={(e) => {
                            const v = e.target.value
                            setLastName(v)
                            const full = `${firstName} ${v}`.trim()
                            setDisplayName(full)
                            if (!handleTouched) setHandle(suggestHandle(full))
                          }}
                          placeholder="Last"
                          autoComplete="family-name"
                          aria-label="Last name"
                          className={inputInset}
                        />
                      </div>
                      {nameHintOpen && (
                        <p id="induction-name-hint" className="mt-1.5 text-left text-meta text-muted">
                          Real names work best here. People say yes to a person, not a username, and
                          your handle below is the short one you can hide behind.
                        </p>
                      )}
                    </fieldset>
                    <div>
                      <label htmlFor="induction-handle" className={fieldLabel}>Handle</label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-body text-subtle" aria-hidden>@</span>
                        <Input
                          id="induction-handle"
                          type="text"
                          value={handle}
                          onChange={(e) => {
                            setHandleTouched(true)
                            setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30))
                          }}
                          placeholder="yourname"
                          aria-invalid={handleStatus === 'taken'}
                          aria-describedby="induction-handle-status"
                          className={`${inputInset} pl-9 pr-9`}
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-body-sm leading-none" aria-hidden>
                          {handleStatus === 'checking' && <span className="animate-pulse text-subtle">•••</span>}
                          {handleStatus === 'available' && <span className="text-success">✓</span>}
                          {handleStatus === 'taken' && <span className="text-danger">✗</span>}
                        </span>
                      </div>
                      {/* Live status — read by assistive tech as availability resolves. */}
                      <p id="induction-handle-status" role="status" aria-live="polite" className={handleStatus === 'taken' ? 'mt-1.5 text-left text-meta text-danger' : handleStatus === 'unchecked' ? 'mt-1.5 text-left text-meta text-muted' : 'sr-only'}>
                        {handleStatus === 'checking'
                          ? 'Checking availability…'
                          : handleStatus === 'available'
                          ? 'Handle is available.'
                          : handleStatus === 'taken'
                          ? 'That handle is already taken.'
                          : handleStatus === 'unchecked'
                          ? 'We could not check that handle just now. You can continue, and we will check it when you finish.'
                          : ''}
                      </p>
                    </div>
                    <div>
                      <label htmlFor="induction-city" className={fieldLabel}>Your city</label>
                      <div className="relative">
                        <Input
                          id="induction-city"
                          type="text"
                          role="combobox"
                          aria-expanded={locOpen && locResults.length > 0}
                          aria-controls="induction-city-list"
                          aria-autocomplete="list"
                          value={locQuery}
                          onChange={(e) => {
                            setLocQuery(e.target.value)
                            setLocation('')
                            setCoords(null)
                            setLocOpen(true)
                          }}
                          onFocus={() => locResults.length > 0 && setLocOpen(true)}
                          onBlur={() => setTimeout(() => setLocOpen(false), 150)}
                          placeholder="Start typing your city…"
                          className={inputInset}
                          autoComplete="off"
                        />
                        {location && <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-success" aria-hidden>✓</span>}
                        {locOpen && locResults.length > 0 && (
                          <ul id="induction-city-list" role="listbox" aria-label="City suggestions" className="absolute z-20 mt-2 max-h-56 w-full overflow-auto rounded-card border border-border bg-surface lift-3">
                            {locResults.map((r) => (
                              <li key={`${r.label}-${r.lat}`} role="option" aria-selected={location === r.label}>
                                <button
                                  type="button"
                                  onMouseDown={() => {
                                    setLocation(r.label)
                                    setLocQuery(r.label)
                                    setCoords({ lat: r.lat, lng: r.lng })
                                    setLocOpen(false)
                                  }}
                                  className="block w-full px-4 py-2.5 text-left text-body text-text transition-colors hover:bg-primary-bg"
                                >
                                  {r.label}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                    <div>
                      <label htmlFor="induction-heard-about" className={fieldLabel}>
                        How did you hear about us? <span className="font-normal text-subtle">(optional)</span>
                      </label>
                      <Select
                        id="induction-heard-about"
                        value={heardAbout}
                        onChange={(e) => setHeardAbout(e.target.value)}
                        emptyLabel="Skip"
                        options={heardAboutOptions}
                      />
                    </div>
                  </div>

                  {/* right: avatar over the copy, button under */}
                  <div className="flex w-full max-w-xs flex-col items-center gap-4 text-center md:items-start md:text-left">
                    <Button type="button" variant="ghost" onClick={() => fileInputRef.current?.click()} className="group flex-col">
                      <div className="rounded-pill ring-4 ring-surface lift-1">{renderAvatar()}</div>
                      <span className="mt-2 block text-center text-meta font-semibold text-primary group-hover:underline">
                        {avatarPreview ? 'Change photo' : 'Add a photo'}
                      </span>
                    </Button>
                    <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
                    {photoEdit.dialog}
                    {uploadError && <p className="text-meta text-danger">{uploadError}</p>}
                    <p className="text-body-lg leading-relaxed text-muted">{VERA.identity.body}</p>
                    <div className="mt-2 flex flex-col items-center gap-3 md:items-start">
                      <Button disabled={!identityValid || uploading} onClick={advanceFromIdentity} size="lg">
                        {uploading ? 'Uploading…' : 'Continue'}{!uploading && <ArrowRight />}
                      </Button>
                      <Button variant="ghost" onClick={() => setBeat(1)}>Back</Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── Beat 3: Enter (profile card left, copy right) ── */}
            {beat === 3 && !deferred && (
              <div className="mx-auto max-w-4xl">
                <p className={eyebrow}>{VERA.enter.eyebrow}</p>
                <h1 className={`mt-3 ${h1c('text-display-h1')}`}>{accent(VERA.enter.heading)}</h1>

                <div className="mt-7 flex flex-col items-center gap-8 md:flex-row md:items-center md:justify-center md:gap-10">
                  {/* portrait profile card with blank slots */}
                  <div className="w-full max-w-72 shrink-0 rounded-3xl border border-border bg-surface p-7 text-center lift-1">
                    <div className="mx-auto w-fit rounded-pill ring-4 ring-surface">{renderAvatar()}</div>
                    <p className="mt-4 text-lead font-semibold text-text">{displayName || <span className="text-subtle">Your name</span>}</p>
                    <p className="text-body-sm text-muted">@{handle || 'handle'}</p>
                    <div className="mt-4 space-y-2 border-t border-border pt-4 text-left text-body-sm">
                      <p className="text-text">{location || <span className="italic text-subtle">Add your city</span>}</p>
                    </div>
                  </div>

                  {/* copy + button under it, right */}
                  <div className="w-full max-w-xs text-center md:text-left">
                    <p className="text-body-lg leading-relaxed text-muted">{VERA.enter.body}</p>
                    {submitError && <p role="alert" className="mt-3 text-body-sm text-danger">{submitError}</p>}
                    <div className="mt-6 flex flex-col items-center gap-3 md:items-start">
                      <Button onClick={submit} disabled={submitting} size="lg">
                        {submitting ? 'Stepping in…' : VERA.enter.cta}{!submitting && <ArrowRight />}
                      </Button>
                      <Button variant="ghost" onClick={() => setBeat(2)}>Back</Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── Beat 3 (deferred): the final step IS creating the account ── */}
            {beat === 3 && deferred && (
              <div className="mx-auto max-w-4xl">
                <p className={eyebrow}>{VERA.enter.eyebrow}</p>
                <h1 className={`mt-3 ${h1c('text-display-h1')}`}>{accent(VERA.enter.heading)}</h1>

                <div className="mt-7 flex flex-col items-center gap-8 md:flex-row md:items-center md:justify-center md:gap-10">
                  {/* portrait profile card — everything they just built */}
                  <div className="w-full max-w-72 shrink-0 rounded-3xl border border-border bg-surface p-7 text-center lift-1">
                    <div className="mx-auto w-fit rounded-pill ring-4 ring-surface">{renderAvatar()}</div>
                    <p className="mt-4 text-lead font-semibold text-text">{displayName || <span className="text-subtle">Your name</span>}</p>
                    <p className="text-body-sm text-muted">@{handle || 'handle'}</p>
                    <div className="mt-4 space-y-2 border-t border-border pt-4 text-left text-body-sm">
                      <p className="text-text">{location || <span className="italic text-subtle">Add your city</span>}</p>
                    </div>
                  </div>

                  {/* lock it in: sign in to save, then straight to the feed */}
                  <div className="w-full max-w-xs text-left">
                    <p className="text-body-lg leading-relaxed text-muted">
                      You’re almost in. Sign in and everything you just set up is saved.
                    </p>

                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') void deferredMagicLink() }}
                      placeholder="you@example.com"
                      autoComplete="email"
                      aria-label="Email address"
                      className={`${inputInset} mt-4`}
                    />
                    {submitError && <p role="alert" className="mt-3 text-body-sm text-danger">{submitError}</p>}
                    <BotCheck onToken={setBotToken} />
                    <Button
                      onClick={deferredMagicLink}
                      disabled={!email.trim() || signingIn}
                      size="lg" className="mt-3 w-full"
                    >
                      {signingIn ? 'One sec…' : 'Step in'}{!signingIn && <ArrowRight />}
                    </Button>

                    <div className="relative my-4">
                      <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border" /></div>
                      <div className="relative flex justify-center text-meta uppercase"><span className="bg-canvas px-2 text-subtle">or</span></div>
                    </div>

                    <Button variant="secondary" size="lg" onClick={deferredGoogle} disabled={signingIn} className="w-full">
                      <GoogleMark className="h-5 w-5" />
                      Continue with Google
                    </Button>

                    <Button variant="ghost" onClick={() => setBeat(2)} className="mt-4">Back</Button>
                    <p className="mt-4 text-meta text-subtle">Free to join. No card. Leave anytime.</p>
                  </div>
                </div>
              </div>
            )}
          </div>

        {/* Progress — tight under the content, the shared staged-flow cue. */}
        {!(fq && beat === 0) && (<>
        <div className="mt-9 w-full max-w-sm shrink-0">
          <WizardProgress current={beat + 1} total={BEAT_COUNT} label={BEAT_LABELS[beat]} />
        </div>

        {/* A quiet way out on every step — never trap anyone, but keep focus on
            the onboarding (small + low-contrast). */}
        <p className="mt-6 shrink-0 text-center text-meta text-subtle/70">
          <Link href="/" className="underline-offset-4 transition-colors hover:text-muted hover:underline">
            Home
          </Link>
          <span className="px-1.5 text-border" aria-hidden>|</span>
          <Link href="/sign-in" className="underline-offset-4 transition-colors hover:text-muted hover:underline">
            Log in to account
          </Link>
        </p>
        </>)}
      </div>
    </Root>
  )
}

/**
 * The induction's front door. Under the Frequency design a signed-out visitor (the deferred run) gets the
 * Join template's card, with the funnel, persona and landing they arrived with carried through (SCAN-851);
 * the page wraps it in the site shell. DAWN, a signed-in member and the admin preview keep the cinematic
 * walk above, unchanged. SITE_DESIGN is build-time, so DAWN never takes the Frequency branch.
 */
export default function FunnelInduction(props: Props) {
  if (SITE_DESIGN === 'frequency' && props.deferred && !props.preview) {
    const resumed = !!props.initialDisplayName && !!props.parkedHandle
    const to = props.destination?.mode === 'direct' && isSafeInAppPath(props.destination.url) ? props.destination.url : undefined
    return (
      <FrequencyJoin
        initialStep={resumed ? 2 : 1}
        initialName={props.initialDisplayName ?? ''}
        initialHandle={resumed ? props.parkedHandle : ''}
        initialPlace={props.initialLocation ?? ''}
        sequence={props.sequence}
        persona={props.persona}
        destinationUrl={to}
        claimFor={props.claimFor}
      />
    )
  }
  return <DawnInduction {...props} />
}
