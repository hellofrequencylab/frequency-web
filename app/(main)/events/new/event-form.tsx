'use client'

import { useMemo, useState, useTransition, type DragEvent } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createEvent, updateEvent } from '@/app/(main)/events/actions'
import { uploadNewEventImage } from '@/app/(main)/events/admin-actions'
import { isError } from '@/lib/action-result'
import { Field, Input, Textarea, Label, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { ImageUpload } from '@/components/ui/image-upload'
import { safeReturnPath } from '@/lib/events/return-path'
import { MultiImageUpload } from '@/components/ui/multi-image-upload'
import { VenueAutocomplete } from '@/components/admin/venue-autocomplete'
import type { PlaceResult } from '@/lib/geocode'
// The category vocabulary comes from the ONE source (lib/events/options.ts) — this form used to
// inline an identical copy, which is exactly the drift check:vocab now fails the build on.
import { CATEGORY_OPTIONS, ENERGY_OPTIONS } from '@/lib/events/options'
import { SPECIAL_INSTRUCTIONS_HELP, SPECIAL_INSTRUCTIONS_LABEL } from '@/lib/events/special-instructions'
import { RepeatPicker } from '@/components/events/repeat-picker'
import { repeatUntilDate } from '@/lib/events/repeat-rule'
import { ticketSellerVerdict, payoutScopeKey, NEEDS_PAYOUT_ACCOUNT } from '@/lib/events/ticket-eligibility'
import { payeeSetupLine } from '@/lib/billing/payout-prompt'
import { StartPayoutButton } from '@/components/billing/payout-controls'
import { UpgradeMoment } from '@/components/pricing/upgrade-moment'
import { isPaymentsRefusal } from '@/lib/pricing/payments-copy'
import type { UpgradeOffer, UpgradeTarget } from '@/lib/pricing/business-offer'
import { buttonClasses } from '@/components/ui/button'
import { choiceTileClasses } from '@/components/ui/choice-tile'

// The draggable-pin location picker runs MapLibre, which must never touch the server, so it
// lazy-mounts client-only (ssr:false) — the same dynamic-import pattern as EventLocationMap.
const EventLocationPicker = dynamic(() => import('@/components/events/event-location-picker'), {
  ssr: false,
  loading: () => (
    <div className="aspect-video w-full animate-pulse rounded-card border border-border bg-surface-elevated" />
  ),
})

// The create form's photos upload through the SERVER (uploadNewEventImage, admin client), not the
// browser Storage client. The direct browser write into event-media needs a live session token to
// reach Storage, and when it does not the request arrives as `anon` and the bucket's INSERT policy
// denies it — "new row violates row-level security policy", the failure a member hit twice on
// 2026-08-20 while trying to add a cover photo (LIVE-072). The action gates on the same resolved
// profile `createEvent` requires and returns a storage PATH, which is what these columns store.
function uploadNewEventPhoto(folder: 'event-covers' | 'event-gallery', file: File) {
  const fd = new FormData()
  fd.append('file', file)
  fd.append('folder', folder)
  return uploadNewEventImage(fd)
}

// Today in the VIEWER's local timezone, as the `YYYY-MM-DD` a date/datetime-local
// input seeds with. Built from local parts (never `toISOString().slice`, which is
// UTC and would show "yesterday" for a viewer west of UTC late in the day).
function localToday(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// A scope option the form can offer: Public, a circle the caller HOSTS, or a space they
// RUN. `kind`/`label` are optional so the edit page (which passes `groups={[]}`) and any
// legacy caller passing `{id,name}` still type-check; the create page fills them in.
type Group = {
  id: string
  name: string
  /** 'circle' (you host) or 'space' (you own/steward). Absent = treated as a circle. */
  kind?: 'circle' | 'space'
  /** Optional long-form label; the select falls back to the name inside its optgroup. */
  label?: string
}

// A Journey the caller may link this event to. Deliberately NOT a `Group`: a Journey is an
// ASSOCIATION, not a scope — linking one does not change where the event lives, so it gets its own
// field rather than an optgroup in "Where does it live?". The page offers only Journeys the caller
// can edit, and the server re-checks that same authority on submit.
type JourneyOption = { id: string; title: string }

type PriceMode = 'free' | 'paid'

// Who can see the event once it is live.
const VISIBILITY_OPTIONS: { value: string; label: string }[] = [
  { value: 'public',      label: 'Anyone'               },
  { value: 'circle_only', label: 'My circle'            },
  { value: 'unlisted',    label: 'Anyone with the link' },
  { value: 'private',     label: 'Invite only'          },
]


// How people attend. in_person events resolve to a map point from the address
// below; online events carry a link instead; hybrid carries both.
const ATTENDANCE_OPTIONS: { value: 'in_person' | 'online' | 'hybrid'; label: string }[] = [
  { value: 'in_person', label: 'In person' },
  { value: 'online',    label: 'Online'    },
  { value: 'hybrid',    label: 'Both'      },
]

// The prefill shape for edit mode — mirrors the form's own fields. Every field is read
// through `Partial<EventFormInitial>`, so new fields stay OPTIONAL and the edit page keeps
// compiling without setting them.
export interface EventFormInitial {
  title: string
  description: string
  location: string
  scopeId: string
  /** datetime-local value (YYYY-MM-DDTHH:mm). */
  startsAt: string
  endsAt: string
  /** The repeat rule, as the picker's transport string: an RFC 5545 RRULE value plus
   *  `;UNTIL=YYYYMMDD` when the series ends on a date (lib/events/repeat-rule.ts). '' means the
   *  event happens once. The page that seeds this composes it from the row's `recurrence_rule`,
   *  `recurrence_type` and `recurrence_until`. */
  recurrenceRule: string
  capacity: string
  visibility: string
  category: string
  energyTag: string
  attendanceMode: 'in_person' | 'online' | 'hybrid'
  onlineUrl: string
  venueName: string
  street: string
  city: string
  region: string
  postalCode: string
  country: string
  /** Storage path in the public event-media bucket (resolved to a URL at render). */
  coverImagePath: string
  /** Additional gallery image paths (event-media bucket), beyond the cover. */
  galleryImagePaths: string[]
  /** Ticket price in whole cents. 0 or absent = a free RSVP event. */
  priceCents?: number
  /** The event's stored venue point (edit mode) — seeds the map pin when present. */
  venueLat?: number
  venueLng?: number
  /** Host-only practical notes (parking, what to bring, door code, accessibility). */
  specialInstructions?: string
  /** The Journey this event is part of (events.journey_id), or '' for none. */
  journeyId?: string
  /** Plan this Production was made from (hidden; ADR-1386). */
  planId?: string
  /** Pencil entry retired when this Production is created. */
  pencilId?: string
  /** The zone `startsAt`/`endsAt` are wall-clock in, when a prefill carries one (a Pencil's own
   *  zone, ADR-1504). Submitted as-is; the action validates it and falls back to the home zone. */
  timeZone?: string
}

// A grouped, tokenized section wrapper so the form reads as five clear steps instead of a
// long unbroken column. Heading + optional one-line helper, then the fields.
function FormSection({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="space-y-4 border-t border-border pt-6 first:border-t-0 first:pt-0">
      <div className="space-y-0.5">
        <h2 className="text-body-sm font-semibold text-text">{title}</h2>
        {hint ? <p className="text-2xs leading-relaxed text-muted">{hint}</p> : null}
      </div>
      {children}
    </section>
  )
}

/** Cancel a drag/drop the form itself receives, so a stray drop never navigates away (LIVE-2318). */
function preventStrayDrop(e: DragEvent<HTMLFormElement>) {
  e.preventDefault()
}

export function EventForm({
  groups,
  journeys,
  initial,
  eventId,
  currentScopeName,
  scopeIsCircle,
  backHref,
  defaultGroupId,
  home,
  payoutsReadyByScope,
  payoutSelfByScope,
  paymentsRefusedByScope,
  upgradeOffer,
  returnTo,
}: {
  groups: Group[]
  /** Journeys the caller may link this event to (create AND edit). Empty/absent hides the field. */
  journeys?: JourneyOption[]
  /** When set (with `eventId`), the form prefills and edits the event. */
  initial?: Partial<EventFormInitial>
  /** When set, the form edits this event via updateEvent instead of createEvent. */
  eventId?: string
  /** In edit mode, where the event lives now (the scope can't be changed here). */
  currentScopeName?: string
  /** In edit mode, whether that fixed scope IS a circle (scope_type='circle'). Drives whether
   *  the "My circle" visibility is offered — it only means something on a circle event, and the
   *  server steps it down to unlisted everywhere else (ADR-883). Absent = treated as a circle. */
  scopeIsCircle?: boolean
  /** Where the Cancel link returns to (defaults to /events). */
  backHref?: string
  /** Pre-selected scope on create (from the `?circle=` deep link, already validated to one
   *  of the caller's own hosted circles by the page). */
  defaultGroupId?: string
  /** The viewer's saved home {lat,lng}, used to bias the venue autocomplete before a pin
   *  exists so the FIRST, local-bounded pass has an anchor. Null when the viewer has no home. */
  home?: { lat: number; lng: number } | null
  /** Payout readiness for each scope this host can pick, keyed by `payoutScopeKey` (LIVE-126).
   *  Resolved server-side because the PAYEE is not always the caller: a space-hosted event pays
   *  the space OWNER (ADR-819), who may be someone else entirely. An absent key reads as NOT
   *  ready, which is the direction `ticketSellerVerdict` fails and the line this control showed
   *  unconditionally before, so a miss is never worse than the old behaviour. */
  payoutsReadyByScope?: Record<string, boolean>
  /** Is the CALLER the payee for each scope this host can pick, keyed by `payoutScopeKey`
   *  (PROG-R5). Readiness alone cannot answer "can the person reading this fix it?", and the two
   *  answers need opposite surfaces: the payee is offered inline Stripe onboarding, while a Space
   *  editor who does not own the Space is told who has to act. An absent key reads as NOT self,
   *  fail-closed in the same direction as `payoutsReadyByScope` and as the server prompt's
   *  `relation` default, because offering onboarding to a non-payee onboards the wrong account. */
  payoutSelfByScope?: Record<string, boolean>
  /** Scopes whose host cannot take payments (LIVE-753), keyed by `payoutScopeKey`, each with who the
   *  upgrade moment speaks to (LIVE-758). A key present means a price here opens the panel. */
  paymentsRefusedByScope?: Record<string, UpgradeTarget>
  /** The Business offer the upgrade moment shows (trial, catalog price). Absent hides the panel. */
  upgradeOffer?: UpgradeOffer
  /** Where a CREATE lands once published, when it started from a Space calendar (LIVE-2319). The page
   *  validates it (lib/events/return-path.ts). Absent keeps the old road: the new event's page. */
  returnTo?: string
}) {
  const isEdit = !!eventId
  // Sentinel scope for a standalone PUBLIC event (any nearby member — no circle/space needed).
  // createEvent reads scopeType='public' and places it in the creator's region.
  const PUBLIC_SCOPE = '__public__'
  // Space options carry this prefix in the <Select> value so the submit handler can tell a
  // space from a circle without a lookup; circles keep their bare id (so a `?circle=` deep
  // link and the Duplicate prefill, which pass a bare circle id, still select correctly).
  const SPACE_PREFIX = 'space:'
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  // A failed save surfaces HERE (the actions return ActionResult); the editor stays open with
  // the message instead of silently pretending success.
  const [requestKey] = useState(
    () =>
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`,
  )
  const [submitError, setSubmitError] = useState<string | null>(null)
  /** The event is saved and its page is opening, which can take a while on a slow connection. */
  const [saved, setSaved] = useState(false)
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [location, setLocation] = useState(initial?.location ?? '')
  // A `?space=` deep link (the Space Calendar console "New event" button) passes the BARE space id as
  // defaultGroupId, but the space <option> values are SPACE_PREFIX-encoded so the submit handler can tell a
  // space from a circle. Encode a space default to match its option — otherwise the <Select> can't
  // preselect it and the event silently falls back to Public (attributed to the person, not the Space).
  // A circle default (`?circle=`) and the Duplicate prefill already pass a bare circle id, which matches.
  const encodedDefaultGroupId =
    defaultGroupId && groups.some((g) => g.id === defaultGroupId && g.kind === 'space')
      ? SPACE_PREFIX + defaultGroupId
      : defaultGroupId
  // Default to PUBLIC on create (any member can post a local event); a circle/space is opt-in.
  // A deep-link circle/space or a Duplicate prefill wins when present.
  const [scopeId, setScopeId] = useState(initial?.scopeId ?? encodedDefaultGroupId ?? PUBLIC_SCOPE)
  // The Journey this event is part of — a separate axis from the scope above. '' = not part of one.
  const [journeyId, setJourneyId] = useState(initial?.journeyId ?? '')
  // PART 2: on create, the date field defaults to the viewer's current (active) local day at a
  // sensible hour, so it is never blank or tz-shifted to yesterday. Edit keeps the event's real
  // stored time. `localToday()` is read once at mount (a stable seed).
  const [startsAt, setStartsAt] = useState(
    initial?.startsAt ?? (isEdit ? '' : `${localToday()}T18:00`),
  )
  const [endsAt, setEndsAt] = useState(initial?.endsAt ?? '')
  const [recurrenceRule, setRecurrenceRule] = useState(initial?.recurrenceRule ?? '')
  const [capacity, setCapacity] = useState(initial?.capacity ?? '')
  // Default visibility to Anyone, matching the default PUBLIC scope. The server re-coerces an
  // invalid combination (e.g. circle_only on a public event steps down to unlisted, ADR-883)
  // so this can never save a bad pair; the same step-down seeds edit mode here so a stored
  // bad pair rounds a broken row to what the next save would write anyway.
  const [visibility, setVisibility] = useState(() => {
    const seeded = initial?.visibility ?? (isEdit ? 'circle_only' : 'public')
    return isEdit && scopeIsCircle === false && seeded === 'circle_only' ? 'unlisted' : seeded
  })
  const [category, setCategory] = useState(initial?.category ?? 'gathering')
  const [energyTag, setEnergyTag] = useState(initial?.energyTag ?? '')
  const [attendanceMode, setAttendanceMode] = useState<'in_person' | 'online' | 'hybrid'>(
    initial?.attendanceMode ?? 'in_person',
  )
  const [onlineUrl, setOnlineUrl] = useState(initial?.onlineUrl ?? '')
  const [venueName, setVenueName] = useState(initial?.venueName ?? '')
  const [street, setStreet] = useState(initial?.street ?? '')
  const [city, setCity] = useState(initial?.city ?? '')
  const [region, setRegion] = useState(initial?.region ?? '')
  const [postalCode, setPostalCode] = useState(initial?.postalCode ?? '')
  const [country, setCountry] = useState(initial?.country ?? '')
  const [coverImagePath, setCoverImagePath] = useState<string | null>(initial?.coverImagePath || null)
  const [galleryImagePaths, setGalleryImagePaths] = useState<string[]>(initial?.galleryImagePaths ?? [])
  // Price: Free vs a set amount. Seeds paid from a prefilled price (Duplicate / a future edit
  // round-trip); the amount is held as a plain dollars string and converted to cents on submit.
  const [priceMode, setPriceMode] = useState<PriceMode>(
    initial?.priceCents && initial.priceCents > 0 ? 'paid' : 'free',
  )
  const [priceAmount, setPriceAmount] = useState(
    initial?.priceCents && initial.priceCents > 0 ? (initial.priceCents / 100).toString() : '',
  )
  // The manually-placed map pin. Seeds from the stored venue point on edit; a drag or an
  // autocomplete pick updates it, and a set pin OVERRIDES the address geocode on save.
  const [venueLat, setVenueLat] = useState<number | null>(
    typeof initial?.venueLat === 'number' ? initial.venueLat : null,
  )
  const [venueLng, setVenueLng] = useState<number | null>(
    typeof initial?.venueLng === 'number' ? initial.venueLng : null,
  )
  // Practical host notes (parking, what to bring, door code, accessibility). Optional.
  const [specialInstructions, setSpecialInstructions] = useState(initial?.specialInstructions ?? '')

  // Split the scope options into their two optgroups (circles you host / spaces you run).
  const circleOptions = useMemo(() => groups.filter((g) => g.kind !== 'space'), [groups])
  const spaceOptions = useMemo(() => groups.filter((g) => g.kind === 'space'), [groups])

  // The selected scope's own name, for the price control's non-payee sentence (PROG-R5). The SPACE
  // is what an editor recognises, which is why `resolveSpacePayoutPrompt` names it rather than the
  // owner's display name: naming a person to someone who may not know them reads as a leak rather
  // than a next step. Null falls back to "The owner", the same wording the server card uses.
  const selectedScopeName = useMemo(() => {
    if (!scopeId || scopeId === PUBLIC_SCOPE) return null
    const bare = scopeId.startsWith(SPACE_PREFIX) ? scopeId.slice(SPACE_PREFIX.length) : scopeId
    return groups.find((g) => g.id === bare)?.name ?? currentScopeName ?? null
  }, [scopeId, groups, currentScopeName])

  // Who the upgrade moment speaks to for the selected scope (LIVE-758). Present only when this scope's
  // host cannot take payments, or when the server just refused on the payments gate for it.
  const upgradeTarget: UpgradeTarget | null =
    paymentsRefusedByScope?.[payoutScopeKey(scopeId)] ??
    (isPaymentsRefusal(submitError) && payoutScopeKey(scopeId) === payoutScopeKey(PUBLIC_SCOPE)
      ? { spaceSlug: null, canUpgrade: false }
      : null)

  // Whether the SELECTED scope is a circle: fixed by prop on edit (the scope can't change
  // there), derived live from the select on create (a bare circle id = circle; the public
  // sentinel and the space: prefix are not).
  const selectedScopeIsCircle = isEdit
    ? scopeIsCircle ?? true
    : scopeId !== PUBLIC_SCOPE && !scopeId.startsWith(SPACE_PREFIX)
  // "My circle" is only offered when there IS a circle to scope to. On any other target the
  // server steps it down to unlisted anyway (ADR-883), so the dead option never renders.
  const visibilityOptions = selectedScopeIsCircle
    ? VISIBILITY_OPTIONS
    : VISIBILITY_OPTIONS.filter((o) => o.value !== 'circle_only')

  // The Journey field only renders when there is a real choice to make, AND when the event's
  // CURRENT link is one of the offered options. An event can be linked by a Journey's author to a
  // Journey this host does not run: the select could not show it, so leaving the field on would let
  // an unrelated save silently detach it. Hidden means no `journeyId` is submitted at all, and the
  // action treats an absent field as "leave the link exactly as it is".
  const journeyOptions = useMemo(() => journeys ?? [], [journeys])
  const showJourneyField =
    journeyOptions.length > 0 &&
    (!initial?.journeyId || journeyOptions.some((j) => j.id === initial.journeyId))

  // A venue/address autocomplete pick fills the structured fields AND drops the map pin at the
  // resolved point, which recenters the picker — the "map recenters when the address is
  // geocoded" path. The host can still drag the pin afterwards to fine-tune the exact spot.
  const onPickVenue = (p: PlaceResult) => {
    if (p.name) setVenueName(p.name)
    if (p.street) setStreet(p.street)
    if (p.city) setCity(p.city)
    if (p.region) setRegion(p.region)
    if (p.postalCode) setPostalCode(p.postalCode)
    if (p.country) setCountry(p.country)
    setVenueLat(p.lat)
    setVenueLng(p.lng)
  }

  // Client guard for the repeat-end date: when a rule is set and an end date is given, it must be
  // after the start day (the server re-validates the same rule, lib/events/recurrence.ts). The end
  // rides inside the picker's transport string as `UNTIL=YYYYMMDD`; compare it to the start's date.
  const recurrenceError = useMemo(() => {
    const until = repeatUntilDate(recurrenceRule)
    if (!until) return null
    const startDay = startsAt.slice(0, 10)
    if (startDay && until <= startDay) return 'The repeat end date must be after the start.'
    return null
  }, [recurrenceRule, startsAt])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !scopeId || !startsAt || isPending) return
    if (recurrenceError) return

    const fd = new FormData()
    fd.set('title', title.trim())
    fd.set('coverImagePath', coverImagePath ?? '')
    // Gallery paths ride as a JSON array (FormData has no native array shape); the
    // server parses + re-validates. Empty array clears the gallery.
    fd.set('galleryImagePaths', JSON.stringify(galleryImagePaths))
    fd.set('description', description.trim())
    fd.set('location', location.trim())

    // Where it lives → scopeType + scopeId. The value encodes the kind: the public sentinel,
    // a `space:` prefix, or a bare circle id. The server RE-VALIDATES ownership before writing
    // any circle/space, so this client hint is never trusted on its own.
    let scopeType: 'public' | 'circle' | 'space'
    let outScopeId = ''
    if (scopeId === PUBLIC_SCOPE) {
      scopeType = 'public'
    } else if (scopeId.startsWith(SPACE_PREFIX)) {
      scopeType = 'space'
      outScopeId = scopeId.slice(SPACE_PREFIX.length)
    } else {
      scopeType = 'circle'
      outScopeId = scopeId
    }
    fd.set('scopeType', scopeType)
    fd.set('scopeId', outScopeId)

    // The Journey link rides SEPARATELY from the scope, because it is not one: the server writes it
    // to its own column and never touches the placement. Sent only when the field was shown, so a
    // form that could not offer the current link leaves it untouched instead of clearing it. Blank
    // is a real value here (detach); the server re-checks the Journey authority before attaching.
    if (showJourneyField) fd.set('journeyId', journeyId)
    if (initial?.planId) fd.set('planId', initial.planId)
    if (initial?.pencilId) fd.set('pencilId', initial.pencilId)
    if (initial?.timeZone) fd.set('timeZone', initial.timeZone)

    fd.set('startsAt', startsAt)
    if (endsAt) fd.set('endsAt', endsAt)
    // Recurrence is editable on both create and edit. ONE field carries the whole answer (ADR-1299):
    // the server splits the `UNTIL` back out into `recurrence_until`, derives the coarse
    // `recurrence_type` mirror, re-validates, and re-materialises the occurrence window when the
    // rule changes (the cron is the backstop).
    fd.set('recurrenceRule', recurrenceRule)
    fd.set('category', category)
    fd.set('visibility', visibility)
    if (capacity.trim()) fd.set('capacity', capacity.trim())
    if (energyTag) fd.set('energyTag', energyTag)

    // Price. In EDIT mode the editor round-trips the current price, so we always send an explicit
    // signal: a paid price sends its cents, and Free sends '0' (parsePriceCents('0') → null) so
    // updateEvent actually clears the price. Without this, flipping a paid event to Free sent
    // nothing and the old price silently persisted (attendees kept getting charged). In CREATE mode
    // a free event sends NO field, which createEvent reads as null.
    const cents = Math.round(parseFloat(priceAmount.replace(/[^0-9.]/g, '')) * 100)
    const paidCents = priceMode === 'paid' && Number.isFinite(cents) && cents > 0 ? cents : 0
    if (isEdit) {
      fd.set('priceCents', String(paidCents))
    } else if (paidCents > 0) {
      fd.set('priceCents', String(paidCents))
    }

    // Geolocation (EVENTS-REWORK B1). Attendance mode drives whether the address
    // geocodes; the structured fields resolve to a map point on save, online events
    // carry a join link instead. All optional — a blank address simply leaves the
    // event without a point until it's filled in later.
    fd.set('attendanceMode', attendanceMode)
    if (attendanceMode !== 'in_person' && onlineUrl.trim()) fd.set('onlineUrl', onlineUrl.trim())
    if (attendanceMode !== 'online') {
      if (venueName.trim()) fd.set('venueName', venueName.trim())
      if (street.trim()) fd.set('street', street.trim())
      if (city.trim()) fd.set('city', city.trim())
      if (region.trim()) fd.set('region', region.trim())
      if (postalCode.trim()) fd.set('postalCode', postalCode.trim())
      if (country.trim()) fd.set('country', country.trim())
      // The dragged/picked pin. When set, the server persists THIS exact point (via the
      // explicitPoint path in geocode.ts) instead of geocoding the address, so a manual pin wins.
      if (venueLat != null && venueLng != null) {
        fd.set('venueLat', String(venueLat))
        fd.set('venueLng', String(venueLng))
      }
    }

    // Special instructions (optional). Only sent when non-empty, so a blank edit never wipes a
    // stored note — mirrors the price field's "a blank never clears a set value" contract.
    if (specialInstructions.trim()) fd.set('specialInstructions', specialInstructions.trim())

    // One key per open form, sent with every create from it. If the answer is lost and the same
    // event is sent again, the server returns the event it already made instead of a second one.
    if (!isEdit) fd.set('requestKey', requestKey)

    startTransition(async () => {
      setSubmitError(null)
      const res = await (isEdit ? updateEvent(eventId, fd) : createEvent(fd)).catch(() => null)
      if (!res) {
        // The answer never came back. Sending again is safe: the request key finds the first one.
        setSubmitError('We could not reach Frequency. Check your connection and try again.')
        return
      }
      if (isError(res)) {
        // Keep the editor open and show what went wrong — never close on a failed save. A payments
        // refusal (LIVE-753) opens the upgrade moment beside the price instead of a red line.
        setSubmitError(res.error)
        return
      }
      setSaved(true)
      // A create started from a Space calendar goes back there (LIVE-2319); everything else opens the
      // event. Re-checked here so the form never trusts a prop it did not validate itself.
      const back = !isEdit ? safeReturnPath(returnTo) : null
      router.push(back ?? `/events/${res.data.slug}`)
    })
  }

  return (
    <form
      onSubmit={submit}
      // A file dropped anywhere on the form outside a photo field must not make the browser open it
      // (Safari navigates to the file and the form is lost). Photo fields handle their own drops.
      onDragOver={preventStrayDrop}
      onDrop={preventStrayDrop}
      className="space-y-8"
    >
      {/* Instructional header — set the tone: fill in what you have, refine the rest later. */}
      <div className="rounded-card border border-border bg-surface-elevated/40 p-4">
        <h1 className="text-body font-semibold text-text">
          {isEdit ? 'Edit your event' : 'Set up your event'}
        </h1>
        <p className="mt-1 text-2xs leading-relaxed text-muted">
          A title and a start time are all you need to begin. Everything else is optional, so add
          the address, cover photo, or price when you have them and come back to fill in the rest
          any time.
        </p>
      </div>

      {/* ── Basics ─────────────────────────────────────────────────────────── */}
      <FormSection title="Basics" hint="What it is, and the photo people see first.">
        {/* Title + kind sit side by side on desktop, single column on mobile. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-body-sm text-text" htmlFor="event-title">
              Event title <span className="text-danger">*</span>
            </Label>
            <Input id="event-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Wednesday Morning Ride"
              required
              disabled={isPending}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-body-sm text-text" htmlFor="event-category">What kind of gathering is this?</Label>
            <Select id="event-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={isPending}
            >
              {CATEGORY_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Cover image — the poster / main image (hero + first item in the gallery). */}
        <ImageUpload
          label="Cover image"
          value={coverImagePath}
          onChange={setCoverImagePath}
          mode="path"
          folder="event-covers"
          uploadFn={(file) => uploadNewEventPhoto('event-covers', file)}
          hint="The poster, shown at the top of the event and first in the gallery."
          disabled={isPending}
        />

        {/* Gallery — tucked inside a disclosure so it stays out of the way until wanted. */}
        <details className="group rounded-card border border-border bg-surface-elevated/40">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-body-sm font-medium text-text [&::-webkit-details-marker]:hidden">
            <span>
              More photos{' '}
              {galleryImagePaths.length > 0 && (
                <span className="text-2xs font-normal text-muted">({galleryImagePaths.length} added)</span>
              )}
            </span>
            <span aria-hidden className="text-subtle transition-transform group-open:rotate-180">
              ⌄
            </span>
          </summary>
          <div className="border-t border-border px-4 py-3">
            <MultiImageUpload
              label="More photos"
              value={galleryImagePaths}
              onChange={setGalleryImagePaths}
              folder="event-gallery"
              upload={(fd) => {
                fd.append('folder', 'event-gallery')
                return uploadNewEventImage(fd)
              }}
              hint="Optional. Extra photos shown in a gallery below the poster."
              disabled={isPending}
            />
          </div>
        </details>
      </FormSection>

      {/* ── Details & timing ──────────────────────────────────────────────── */}
      <FormSection title="Details and timing" hint="The write-up on the left; when it happens in the rail beside it.">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Description — the wide left column (~2/3). */}
          <div className="space-y-1.5 lg:col-span-2">
            <Label className="text-body-sm text-text" htmlFor="event-description">
              Description <span className="text-2xs font-normal text-muted">(optional)</span>
            </Label>
            <Textarea id="event-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Details, what to bring, meetup point…"
              rows={12}
              disabled={isPending}
              className="h-full min-h-48 resize-none leading-relaxed"
            />
          </div>

          {/* Time rail — the narrow right column (~1/3): Starts, Ends, Repeats stacked. */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-body-sm text-text" htmlFor="event-starts-at">
                Starts at <span className="text-danger">*</span>
              </Label>
              <Input id="event-starts-at"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-body-sm text-text" htmlFor="event-ends-at">
                Ends at <span className="text-2xs font-normal text-muted">(optional)</span>
              </Label>
              <Input id="event-ends-at"
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                // Seed the empty picker on the start day (today on create), never a past default.
                min={startsAt || `${localToday()}T00:00`}
                disabled={isPending}
              />
            </div>

            {/* Recurrence — set the rule on create, change it on edit. A SWITCH, and one editor
                under it carrying the whole question: the cadence, the interval, the weekdays, the
                monthly ordinal and the end (ADR-1299, reshaped by ADR-1305). A new event is a
                date, so the switch is off and there is nothing under it until a host says
                otherwise. It replaced a four-button group that could not say "every other
                Wednesday" and a separate end-date field that could contradict it. */}
            <div className="space-y-1.5">
              <RepeatPicker
                value={recurrenceRule}
                onChange={setRecurrenceRule}
                startsAt={startsAt}
                disabled={isPending}
              />
              {recurrenceError ? (
                <p className="mt-1.5 text-2xs text-danger">{recurrenceError}</p>
              ) : recurrenceRule ? (
                <p className="mt-1.5 text-2xs text-muted">
                  The next 60 days of dates show right away. A daily job rolls the window forward.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </FormSection>

      {/* ── Where ─────────────────────────────────────────────────────────── */}
      <FormSection title="Where" hint="Add an address for in-person events so people nearby can find it on the map.">
        <div className="space-y-1.5">
          <p className={`${labelClasses} text-body-sm text-text`} id="event-attendance-label">How do people attend?</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="event-attendance-label">
            {ATTENDANCE_OPTIONS.map(({ value, label }) => {
              const active = attendanceMode === value
              return (
                <button
                  type="button"
                  key={value}
                  onClick={() => setAttendanceMode(value)}
                  disabled={isPending}
                  className={choiceTileClasses(active, `rounded-control px-3 py-2 text-center text-body-sm font-medium ${active ? 'text-primary-strong ring-2 ring-primary/30' : 'text-text'}`)}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Online join link (online / hybrid only) */}
        {attendanceMode !== 'in_person' && (
          <div className="space-y-1.5">
            <Label className="text-body-sm text-text" htmlFor="event-online-url">
              Join link <span className="text-2xs font-normal text-muted">(optional)</span>
            </Label>
            <Input id="event-online-url"
              type="url"
              value={onlineUrl}
              onChange={(e) => setOnlineUrl(e.target.value)}
              placeholder="https://…"
              disabled={isPending}
            />
            <p className="mt-1.5 text-2xs text-muted">Where people connect. Shared with attendees.</p>
          </div>
        )}

        <div className="space-y-1.5">
          <Label className="text-body-sm text-text" htmlFor="event-location">
            Location <span className="text-2xs font-normal text-muted">(optional)</span>
          </Label>
          <Input id="event-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Balboa Park, San Diego"
            disabled={isPending}
          />
          <p className="mt-1.5 text-2xs text-muted">
            A short, friendly place name. The exact address below is what pins the map.
          </p>
        </div>

        {/* Structured address (in person / hybrid). Used to place the event on the map. Leave
            blank to skip the map; the event still saves. Address block is ROW ONE; the live,
            draggable map sits in ROW TWO beneath it (stacked, full width). */}
        {attendanceMode !== 'online' && (
          <div className="space-y-4">
            {/* Row one — the structured address. */}
            {/* "Address" heads a GROUP of controls (the typeahead plus street/city/state/zip), not a
                single one, so it names the group rather than pointing `htmlFor` at one of them. */}
            <div
              className="space-y-3 rounded-card border border-border bg-surface-elevated/40 p-4"
              role="group"
              aria-labelledby="event-address-label"
            >
              <div className="space-y-1">
                <p className={`${labelClasses} text-body-sm text-text`} id="event-address-label">
                  Address <span className="text-2xs font-normal text-muted">(optional, for the map)</span>
                </p>
                <p className="text-2xs text-muted">
                  Start typing a venue or address and pick it to fill the rest and drop the pin. Then
                  drag the pin below to set the exact spot.
                </p>
              </div>
              {/* Typeahead: a pick fills the address fields and recenters the map pin. */}
              <VenueAutocomplete
                value={venueName}
                onPick={onPickVenue}
                placeholder="Search a venue or address"
                disabled={isPending}
                // The current pin is the best bias; before one exists, fall back to the viewer's
                // home so the search is NEVER unbiased (the device's own geolocation still wins
                // over both inside VenueAutocomplete when the browser grants it).
                bias={
                  venueLat != null && venueLng != null
                    ? { lat: venueLat, lng: venueLng }
                    : home ?? null
                }
              />
              {/* Each part of the address carries a real <label> rather than leaning on its
                  placeholder. A placeholder is gone the moment the field has a value — and a pick
                  from the typeahead above fills all five at once — so without these, someone
                  tabbing back through a filled address hears five unnamed text boxes. */}
              <Field label="Street address">
                <Input
                  type="text"
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  disabled={isPending}
                />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="City" className="min-w-0">
                  <Input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    disabled={isPending}
                  />
                </Field>
                <Field label="State or province" className="min-w-0">
                  <Input
                    type="text"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    disabled={isPending}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Postal code" className="min-w-0">
                  <Input
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    disabled={isPending}
                  />
                </Field>
                <Field label="Country" className="min-w-0">
                  <Input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    disabled={isPending}
                  />
                </Field>
              </div>
            </div>

            {/* Row two — the live map with a DRAGGABLE pin. Dragging (or tapping) it sets the
                exact lat/lng we save; picking an address above recenters it. Full width, stacked. */}
            <div className="space-y-1.5">
              <EventLocationPicker
                lat={venueLat}
                lng={venueLng}
                onChange={(lat, lng) => {
                  setVenueLat(lat)
                  setVenueLng(lng)
                }}
              />
              <p className="text-2xs text-muted">
                {venueLat != null && venueLng != null
                  ? 'Drag the pin to set the exact spot. This point is what shows on the map.'
                  : 'Drag or tap the map to drop a pin on the exact spot, or pick an address above.'}
              </p>
            </div>
          </div>
        )}
      </FormSection>

      {/* ── Who can see it ────────────────────────────────────────────────── */}
      <FormSection title="Who can see it" hint="Where the event lives, and who it is visible to.">
        {/* Where it lives — Public by default, or one of the circles you host / spaces you run.
            Owned targets place instantly (no approval needed). */}
        <div className="space-y-1.5">
          {/* On EDIT the scope is fixed and renders as static text, so there is no control to point
              at: it must be a heading, not a <label htmlFor={undefined}>, which renders a real
              <label> naming nothing. On CREATE it names the select. */}
          {isEdit ? (
            <p className={`${labelClasses} text-body-sm text-text`}>Where does it live?</p>
          ) : (
            <Label className="text-body-sm text-text" htmlFor="event-scope">
              Where does it live? <span className="text-danger">*</span>
            </Label>
          )}
          {isEdit ? (
            <p className="rounded-control border border-border bg-surface-elevated/40 px-3 py-2 text-body-sm text-muted">
              {currentScopeName ?? 'This event'}
            </p>
          ) : (
            <>
              <Select
                id="event-scope"
                value={scopeId}
                onChange={(e) => {
                  const next = e.target.value
                  setScopeId(next)
                  // Moving off a circle removes the "My circle" option below — step the held
                  // value down to unlisted (never public), mirroring the server rule.
                  if (
                    (next === PUBLIC_SCOPE || next.startsWith(SPACE_PREFIX)) &&
                    visibility === 'circle_only'
                  ) {
                    setVisibility('unlisted')
                  }
                }}
                required
                disabled={isPending}
              >
                <option value={PUBLIC_SCOPE}>Public · a local event</option>
                {circleOptions.length > 0 && (
                  <optgroup label="Circles you host">
                    {circleOptions.map((g) => (
                      <option key={g.id} value={g.id}>
                        In {g.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {spaceOptions.length > 0 && (
                  <optgroup label="Spaces you run">
                    {spaceOptions.map((g) => (
                      <option key={g.id} value={`${SPACE_PREFIX}${g.id}`}>
                        In {g.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>
              <p className="mt-1.5 text-2xs text-muted">
                {scopeId === PUBLIC_SCOPE
                  ? spaceOptions.length > 0
                    ? 'A standalone event in your area. Pick a Space you run if this gathering belongs to it.'
                    : 'A standalone event in your area, open to anyone nearby.'
                  : scopeId.startsWith(SPACE_PREFIX)
                    ? `This event is part of ${selectedScopeName ?? 'that Space'}. Ticket money and the Space calendar go with it. Change it if that is not right.`
                    : 'It goes live here right away, since you run it.'}
              </p>
            </>
          )}
        </div>

        {/* Part of a Journey — an association, not a placement. Offered on create AND edit (unlike
            the scope, which is fixed once the event exists), because a Journey link can be made and
            undone at any time without moving the event. */}
        {showJourneyField && (
          <div className="space-y-1.5">
            <Label className="text-body-sm text-text" htmlFor="event-journey">Part of a Journey?</Label>
            <Select
              id="event-journey"
              value={journeyId}
              onChange={(e) => setJourneyId(e.target.value)}
              disabled={isPending}
              emptyLabel="Not part of a Journey"
            >
              {journeyOptions.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </Select>
            <p className="mt-1.5 text-2xs text-muted">
              Optional. This does not move the event. It stays where it lives above.
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <Label className="text-body-sm text-text" htmlFor="event-visibility">Who can see this?</Label>
          <Select id="event-visibility"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            disabled={isPending}
          >
            {visibilityOptions.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <p className="mt-1.5 text-2xs text-muted">
            Public events can show up in local discovery. Unlisted stays link-only.
          </p>
        </div>
      </FormSection>

      {/* ── Extras ────────────────────────────────────────────────────────── */}
      <FormSection title="Extras" hint="Price, size, vibe, and the practical notes. All optional.">
        {/* A tidy two-column function layout: price, group size, energy, and the special
            instructions box arranged across two columns (single column on mobile). */}
        <div className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-2">
          {/* Price — free RSVP or a set ticket price (events.price_cents). */}
          <div className="space-y-1.5">
            <p className={`${labelClasses} text-body-sm text-text`} id="event-price-label">Price</p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="event-price-label">
              {([
                { value: 'free' as const, label: 'Free' },
                { value: 'paid' as const, label: 'Set a price' },
              ]).map(({ value, label }) => {
                const active = priceMode === value
                return (
                  <button
                    type="button"
                    key={value}
                    onClick={() => setPriceMode(value)}
                    disabled={isPending}
                    className={choiceTileClasses(active, `rounded-control px-3 py-2 text-center text-body-sm font-medium ${active ? 'text-primary-strong ring-2 ring-primary/30' : 'text-text'}`)}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
            {priceMode === 'paid' && (
              <div className="relative mt-2">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-body-sm text-muted">
                  $
                </span>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={priceAmount}
                  onChange={(e) => setPriceAmount(e.target.value)}
                  placeholder="0.00"
                  disabled={isPending}
                  className="pl-7"
                  // The visible name here is the "$" glyph and the Price caption above, neither of
                  // which a screen reader reads as this control's name. "0.00" is a format hint,
                  // not a label, and it is gone as soon as there is a price.
                  aria-label="Ticket price in dollars"
                />
              </div>
            )}
            {/* SETTING A PRICE IS NOT GATED (ADR-914). Any account can sell; what the paid tiers buy is
                a lower rate, not the permission. The one thing still required is a payout account,
                because Stripe will not move money to an unverified one, and that is a banking fact
                rather than a tier. So this reads as a SETUP STEP with somewhere to go, never as a
                refusal.

                🔴 AND IT NOW READS THE HOST'S REAL STATE (LIVE-126). This sentence used to render on
                `priceMode === 'paid'` alone, so a host who finished payout onboarding last week was
                still told to go and set one up — the product not knowing them, the same defect class
                as offering "Sign in" to a signed-in member (ADR-1158). The verdict, its copy and the
                setup-step token all already existed in lib/events/ticket-eligibility and had no
                caller; wiring them here is what retires the hand-written duplicate of this sentence,
                so the buy path and the price control can no longer drift apart.

                THE LOOKUP FOLLOWS THE SCOPE PICKER, because the payee does: a space-hosted event pays
                the space OWNER (ADR-819), not whoever is filling in this form. An unresolved scope has
                no key and reads as not ready.

                🔴 AND IT NOW STARTS ONBOARDING WHERE THE HOST IS STANDING (PROG-R5, ADR-1357).
                THIS IS THE FIRST SELL ATTEMPT on the ticket path — the moment someone types a price is
                the moment they decide to charge, and ticket-eligibility.ts records the ruling that
                onboarding is offered THERE and "never buried in a settings page nobody visits". This
                control did exactly that: it linked to /settings/billing, the one shape LIVE-233
                retired from the other four money paths, and production still reads zero charges.

                WORSE THAN A DEAD END FOR ONE READER, which is why the payee is now published beside
                readiness. `spaces` here includes Spaces the caller MANAGES as editor/moderator/admin
                but does not OWN, and those pay the owner (ADR-819). That reader was being sent to
                THEIR OWN /settings/billing, so finishing the flow onboarded the wrong Stripe account
                and the event still could not sell. They now get the non-payee sentence and no button,
                the same answer the server card gives them, from the same pure function. */}
            {/* THE UPGRADE MOMENT (LIVE-758). A host who cannot take payments sees what Business adds,
                its trial in place, and "Keep it free" as an equal choice. Nothing else in the form
                changes, so the draft survives whichever they pick. */}
            {priceMode === 'paid' && upgradeTarget && upgradeOffer ? (
              <div className="mt-2">
                <UpgradeMoment
                  surface="event"
                  target={upgradeTarget}
                  offer={upgradeOffer}
                  onKeepFree={() => {
                    setPriceMode('free')
                    setSubmitError(null)
                  }}
                  onUpgraded={() => setSubmitError(null)}
                />
              </div>
            ) : priceMode === 'paid' ? (
              ticketSellerVerdict({ payoutsReady: payoutsReadyByScope?.[payoutScopeKey(scopeId)] }).allowed ? (
                <p className="mt-1.5 text-2xs leading-relaxed text-muted">
                  Sets a ticket price. Your payout account is ready, so ticket money lands in your bank.
                </p>
              ) : payoutSelfByScope?.[payoutScopeKey(scopeId)] ? (
                // The payee is the caller, so the button can only ever onboard the right account.
                // StartPayoutButton posts to the SAME server action as the settings card and the
                // four other money paths, so there is one onboarding call site, not a sixth.
                <div className="mt-1.5 space-y-2">
                  <p className="text-2xs leading-relaxed text-muted">
                    Sets a ticket price. {NEEDS_PAYOUT_ACCOUNT} You can do it before or after you publish.
                  </p>
                  <StartPayoutButton label="Set up payouts" />
                </div>
              ) : (
                <p className="mt-1.5 text-2xs leading-relaxed text-muted">
                  Sets a ticket price. {payeeSetupLine(['tickets'], selectedScopeName)}
                </p>
              )
            ) : (
              <p className="mt-1.5 text-2xs leading-relaxed text-muted">
                A free event people RSVP to. Switch to a price to sell tickets.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="text-body-sm text-text" htmlFor="event-capacity">
              Group size <span className="text-2xs font-normal text-muted">(optional)</span>
            </Label>
            <Input id="event-capacity"
              type="number"
              inputMode="numeric"
              min={1}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              placeholder="Cap the group size"
              disabled={isPending}
            />
            <p className="mt-1.5 text-2xs text-muted">Leave blank for unlimited.</p>
          </div>

          <div className="space-y-1.5">
            <Label className="text-body-sm text-text" htmlFor="event-energy">
              Pace <span className="text-2xs font-normal text-muted">(optional)</span>
            </Label>
            <Select id="event-energy"
              value={energyTag}
              onChange={(e) => setEnergyTag(e.target.value)}
              disabled={isPending}
            >
              {ENERGY_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <p className="mt-1.5 text-2xs text-muted">
              Whether it calms people down or fires them up. Helps us suggest it to the right people.
            </p>
          </div>

          {/* Special instructions — practical notes for attendees. */}
          <div className="space-y-1.5">
            <Label className="text-body-sm text-text" htmlFor="event-special-instructions">
              {SPECIAL_INSTRUCTIONS_LABEL} <span className="text-2xs font-normal text-muted">(optional)</span>
            </Label>
            <Textarea id="event-special-instructions"
              value={specialInstructions}
              onChange={(e) => setSpecialInstructions(e.target.value)}
              placeholder="Parking, what to bring, door code, accessibility notes…"
              rows={3}
              disabled={isPending}
              className="resize-none leading-relaxed"
            />
            <p className="mt-1.5 text-2xs text-muted">{SPECIAL_INSTRUCTIONS_HELP}</p>
          </div>
        </div>
      </FormSection>

      {submitError && !(upgradeTarget && isPaymentsRefusal(submitError)) && (
        <p className="rounded-control border border-danger/40 bg-danger-bg/40 px-3 py-2 text-body-sm text-danger">
          {submitError}
        </p>
      )}

      <div className="flex items-center gap-3 border-t border-border pt-6">
        <button
          type="submit"
          disabled={!title.trim() || !scopeId || !startsAt || !!recurrenceError || isPending}
          className={buttonClasses('primary', 'md')}
        >
          {saved ? (isEdit ? 'Saved' : 'Posted') : isPending ? (isEdit ? 'Saving…' : 'Creating…') : isEdit ? 'Save changes' : 'Create Event'}
        </button>
        {saved ? (
          <p role="status" className="text-body-sm text-text">
            {isEdit ? 'Your changes are saved. Opening your event…' : 'Your event is posted. Opening it now…'}
          </p>
        ) : (
          <Link
            href={backHref ?? '/events'}
            className="text-body-sm text-muted transition-colors hover:text-text"
          >
            Cancel
          </Link>
        )}
      </div>
    </form>
  )
}
