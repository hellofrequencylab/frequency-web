'use client'

import { useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, CalendarCheck, Check, Clock, Globe, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input, Textarea, labelClasses } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import {
  createBooking,
  createGuestBookingAction,
  listGuestOpenSlotsAction,
  listOpenSlotsForService,
  rescheduleBooking,
  startServiceDeposit,
} from '@/lib/spaces/booking-actions'
import type { OpenSlot, BookingQuestion } from '@/lib/spaces/booking'
import { groupSlotsByDay, isCallableNumber, sessionLengthLabel, timezoneLabel } from '@/lib/spaces/booking-format'
import { cn } from '@/lib/utils'
import { Select } from '@/components/ui/select'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { BookingMonthGrid } from '@/components/spaces/booking-month-grid'
import CheckoutPanel from '@/components/billing/checkout-panel'
import { warmStripeBrowser } from '@/lib/billing/stripe-browser'
import { settleCommerceOrderAction } from '@/app/(main)/marketplace/commerce-actions'

// MEMBER BOOKING PICKER (client). The interactive half of the Practitioner Book tab: a member taps a
// time, optionally adds a note, and confirms via the createBooking server action. The server
// re-validates the slot, so the picker is convenience, not the gate. On success it shows a calm
// confirmation and refreshes the surface so the booked time drops out of the open list.
//
// P2 INVITEE TIMEZONE (ADR-605): times are shown in the VIEWER's own browser timezone, with the Space
// timezone still labeled ("shown in your time"). The stored instant is absolute UTC, unchanged. To
// avoid a hydration mismatch, the server + first client render use the Space timezone (useViewerTimezone's
// server snapshot), then the browser timezone takes over. No narrated feelings, no em/en dashes.
//
// GUEST MODE (LIVE-835). On a Space website's Book page the picker takes `guest` (the Space slug): the visitor
// has no account, so it asks for a name and an email, offers a "Keep me posted" box and carries a hidden
// honeypot, then books through createGuestBookingAction. No reschedule, no deposit, no "your bookings": the
// confirmation email is the visitor's record. SCAN-834: a guest success is a 30 minute HOLD; the time is
// theirs once they click the link in the "Confirm your booking" email, so the calm screen says so. LIVE-3274: Frequency's
// own walkthrough comes back confirmed, and the screen says it is booked. Without `guest` the member flow is unchanged.
//
// MONTH GRID (BOOK-013). The picker leads with a month calendar (BookingMonthGrid) with the open days
// marked, the first open day chosen, and only that day's times as buttons, so a 60 day window of 30 minute
// slots is one month and a handful of times on a phone, not hundreds of buttons.
//
// THREE COLUMNS (booking polish, 2026-12-03, owner: "learn some things from cal.com and implement the tasty
// stuff"). The picker sizes itself by ITS OWN width (a container query), not the window's, because it sits in
// a full Space Book page, a half-width card on /walkthrough and a Space website alike. Wide: the details
// column (the caller's `aside`, else the session length) with the time zone menu, then the month, then the
// chosen day's times as a list under a 12h / 24h switch. Middle: details on top, month and times side by
// side. Narrow: one column. Picking a time swaps the month and times for the confirm step, with a way back,
// while the details column keeps the chosen time in view. The visitor can change the time zone (detected
// from the browser first); both choices are remembered on this device only. No Cal.com branding or assets.

const NO_OP_SUBSCRIBE = () => () => {}

/** The viewer's own IANA timezone (P2 invitee tz), read via useSyncExternalStore so the server + first
 *  client render both use `fallback` (the Space tz, no hydration mismatch) before the browser tz takes
 *  over. Returns a stable string, so React never loops. */
function useViewerTimezone(fallback: string): string {
  return useSyncExternalStore(
    NO_OP_SUBSCRIBE,
    () => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || fallback
      } catch {
        return fallback
      }
    },
    () => fallback,
  )
}

/** BOOK-009: the zone this browser reports. Null when the browser will not say. */
function detectedTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
}

// THE VISITOR'S TWO CHOICES (time zone, 12h or 24h), kept on this device. Storage can be missing or throw (a
// private window), so a choice also lives in memory for the visit and the page works the same without it.
const PREF_EVENT = 'fq-booking-pref'
const TZ_PREF = 'fq-booking-tz'
const HOURS_PREF = 'fq-booking-hours'
const prefMemory = new Map<string, string>()

function readPref(key: string): string | null {
  if (prefMemory.has(key)) return prefMemory.get(key) ?? null
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writePref(key: string, value: string) {
  prefMemory.set(key, value)
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Remembered for this visit only.
  }
  window.dispatchEvent(new Event(PREF_EVENT))
}

function subscribePref(onChange: () => void) {
  window.addEventListener(PREF_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(PREF_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

function usePref(key: string): string | null {
  return useSyncExternalStore(
    subscribePref,
    () => readPref(key),
    () => null,
  )
}

/** 24 when this browser's locale writes the clock that way (en-GB, de, fr), else 12. */
function localeHours(): '12' | '24' {
  try {
    const cycle = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
    }).resolvedOptions().hourCycle
    return cycle === 'h23' || cycle === 'h24' ? '24' : '12'
  } catch {
    return '12'
  }
}

let zoneList: string[] | null = null
/** Every zone this browser knows, read once. The server and first render list only the zones in play. */
function allZones(): string[] {
  if (!zoneList) {
    try {
      zoneList = Intl.supportedValuesOf('timeZone')
    } catch {
      zoneList = []
    }
  }
  return zoneList
}

const NO_ZONES: string[] = []
function useZoneList(): string[] {
  return useSyncExternalStore(NO_OP_SUBSCRIBE, allZones, () => NO_ZONES)
}

/** "America/Los_Angeles" reads "America/Los Angeles". */
function zoneName(zone: string): string {
  return zone.replace(/_/g, ' ')
}

/** Today's local YYYY-MM-DD in `zone`, for the month grid's dot. */
function todayIn(zone: string): string | null {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
  } catch {
    return null
  }
}

/** The form is taller than the message that replaces it, so the page would be left looking at what is below. */
function showBooked(el: HTMLDivElement | null) {
  el?.scrollIntoView?.({ block: 'center' })
}

export function BookingPicker({
  spaceId,
  slots: initialSlots,
  spaceTimezone,
  serviceTypeId = null,
  questions = [],
  rescheduleBookingId = null,
  depositProductId = null,
  guest = null,
  initialStartsAt = null,
  hostId = null,
  aside = null,
  policy = null,
  visits = [],
}: {
  visits?: import('@/lib/spaces/booking-visits').BookingVisit[]
  /** LIVE-3887: the Space's booking policy, shown at the confirm step, above the button. Null or '' shows none. */
  policy?: string | null
  spaceId: string
  /** The open slots (absolute UTC instants), grouped by day in the viewer's timezone at render. */
  slots: OpenSlot[]
  /** The Space's configured IANA timezone (labeled so the member knows the practitioner's zone). */
  spaceTimezone: string
  /** P1: the chosen service, threaded into createBooking so the server validates against its duration. */
  serviceTypeId?: string | null
  /** P3: the chosen service's booking questions, captured at confirm. Empty when none. */
  questions?: BookingQuestion[]
  /** P3: when set, confirming RESCHEDULES this booking (atomic) instead of creating a new one. */
  rescheduleBookingId?: string | null
  /** P4 (dark): when set (deposits live + a paid service), confirming opens deposit checkout instead of
   *  the free confirm. Null keeps the free P0 path. Always null until payments are turned on. */
  depositProductId?: string | null
  /** LIVE-835: book as a guest on the Space's website (name + email, no account). Null keeps the member flow. */
  guest?: { slug: string } | null
  /** BOOK-022: a time a link offered (`?at=` on the Book page). Preselected while it is still open. */
  initialStartsAt?: string | null
  /** LIVE-2849: the person the booker picked on a team service. Null = any free host. */
  hostId?: string | null
  /** The details column (the service, its length, where, who). Null shows the session length alone. */
  aside?: ReactNode
}) {
  const router = useRouter()
  const [fresh, setFresh] = useState<{ base: OpenSlot[]; rows: OpenSlot[] } | null>(null)
  const slots = fresh?.base === initialSlots ? fresh.rows : initialSlots
  // BOOK-022: a link to one time opens on that time, ready to confirm. A time that has gone is said so.
  const [visitChoice, setVisitChoice] = useState('')
  const visitEventId = !guest && !rescheduleBookingId && visits.some(v => v.eventId === visitChoice) ? visitChoice : null
  const [selected, setSelected] = useState<OpenSlot | null>(() =>
    initialStartsAt ? (slots.find((s) => s.startsAt === initialStartsAt) ?? null) : null,
  )
  const [linkedGone, setLinkedGone] = useState(
    () => !!initialStartsAt && !slots.some((s) => s.startsAt === initialStartsAt),
  )
  const [dayKey, setDayKey] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [booked, setBooked] = useState<string | null>(null)
  /** LIVE-3274: a guest booking that stands now (Frequency's walkthrough), not a hold waiting on the email. */
  const [guestConfirmed, setGuestConfirmed] = useState(false)
  /** BOOK-032: the deposit for a held slot, paid on this page. */
  const [deposit, setDeposit] = useState<{ startsAt: string; clientSecret: string; sessionId: string | null } | null>(null)
  const [pending, startBooking] = useTransition()
  // The confirm step, scrolled into view when a time is picked (on a phone it opens below the details).
  const confirmRef = useRef<HTMLDivElement>(null)
  // Guest mode only: who is booking, their opt-in, and the honeypot.
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [optIn, setOptIn] = useState(false)
  const [company, setCompany] = useState('')
  const isGuest = !!guest
  const isReschedule = !isGuest && !!rescheduleBookingId

  // The viewer's own timezone (falls back to the Space tz on the server + first client render), unless they
  // picked another from the menu.
  const detectedTz = useViewerTimezone(spaceTimezone)
  const zones = useZoneList()
  const storedTz = usePref(TZ_PREF)
  const pickedTz = storedTz && zones.includes(storedTz) ? storedTz : null
  const viewerTz = pickedTz ?? detectedTz
  const storedHours = usePref(HOURS_PREF)
  const autoHours = useSyncExternalStore(NO_OP_SUBSCRIBE, localeHours, () => '12' as const)
  const hours: '12' | '24' = storedHours === '24' || storedHours === '12' ? storedHours : autoHours
  const todayKey = useSyncExternalStore(
    NO_OP_SUBSCRIBE,
    () => todayIn(viewerTz),
    () => null,
  )
  // BOOK-009: the zone sent with a booking, so the booker's emails state their own time: the one they picked,
  // else the one the browser reports. The server checks it is a real zone either way.
  const browserTimeZone = () => pickedTz ?? detectedTimeZone()
  const zoneOptions = useMemo(() => {
    const inPlay = [...new Set([viewerTz, detectedTz, spaceTimezone])]
    const rest = zones.filter((z) => !inPlay.includes(z))
    return [...inPlay, ...rest].map((z) => ({ value: z, label: zoneName(z) }))
  }, [zones, viewerTz, detectedTz, spaceTimezone])

  const days = useMemo(() => groupSlotsByDay(slots, viewerTz), [slots, viewerTz])
  // The chosen day, else the first open one (also after a refresh empties the chosen day).
  const day =
    days.find((d) => d.key === dayKey) ??
    (selected ? days.find((d) => d.slots.some((s) => s.startsAt === selected.startsAt)) : undefined) ??
    days[0] ??
    null
  const sessionLabel = useMemo(() => sessionLengthLabel(slots), [slots])
  // The selected appointment can be on the other side of a daylight saving change.
  const labelTime = booked ?? deposit?.startsAt ?? selected?.startsAt ?? day?.slots[0]?.startsAt
  const viewerTzLabel = timezoneLabel(viewerTz, labelTime)
  const spaceTzLabel = timezoneLabel(spaceTimezone, labelTime)
  const sameZone = viewerTz === spaceTimezone

  const timeFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: viewerTz,
    hour: hours === '24' ? '2-digit' : 'numeric',
    minute: '2-digit',
    hourCycle: hours === '24' ? 'h23' : 'h12',
  })
  const weekdayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' })
  const dayFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: viewerTz,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  async function refreshTimes(conflict?: { message: string; startsAt: string }) {
    setLinkedGone(false)
    setSelected(null)
    try {
      const available = guest
        ? await listGuestOpenSlotsAction(guest.slug, serviceTypeId, hostId)
        : await listOpenSlotsForService(spaceId, serviceTypeId, hostId)
      // Even a cached availability response must not immediately re-offer a rejected hold.
      const rows = available.filter(slot => slot.startsAt !== conflict?.startsAt)
      setFresh({ base: initialSlots, rows })
      setError(rows.length ? conflict?.message ?? null : 'No times are open right now. Check again soon.')
    } catch {
      setFresh({ base: initialSlots, rows: [] })
      setError('We could not refresh these times. Try again.')
    }
  }

  async function handleFailure(message: string, startsAt: string) {
    if (/^That time (was just taken|is no longer available|is too close to another booking|has already passed)\./.test(message)) {
      await refreshTimes({ message, startsAt })
    } else {
      setError(message)
    }
  }

  function confirm() {
    if (!selected) return
    // Guard required questions client-side (the server re-validates too).
    for (const q of questions) {
      if (q.required && !(answers[q.id] ?? '').trim()) {
        setError('Answer the required questions to book.')
        return
      }
      // BOOK-035: a phone answer has to be a number the host can call back.
      const typed = (answers[q.id] ?? '').trim()
      if (q.type === 'phone' && typed && !isCallableNumber(typed)) {
        setError(`Check the ${q.label.toLowerCase()}: it needs the full number, area code included.`)
        return
      }
    }
    if (isGuest && (!guestName.trim() || !guestEmail.trim())) {
      setError('Add your name and email so we can send your confirmation.')
      return
    }
    setError(null)
    const target = selected
    startBooking(async () => {
      try {
        await reserve(target)
      } catch {
        setError('We could not confirm the booking. Check your email before trying again.')
      }
    })
  }

  async function reserve(target: OpenSlot) {
    if (guest) {
      const result = await createGuestBookingAction({
        slug: guest.slug,
        startsAtISO: target.startsAt,
        name: guestName,
        email: guestEmail,
        note: note.trim() || null,
        serviceTypeId,
        answers,
        optIn,
        company,
        timeZone: browserTimeZone(),
        hostId,
      })
      if (isError(result)) {
        await handleFailure(result.error, target.startsAt)
        return
      }
      // The public website can still carry the cached time during a guest hold.
      setFresh({ base: initialSlots, rows: slots.filter(s => s.startsAt !== target.startsAt) })
      setGuestConfirmed(result.data.confirmed)
      setBooked(target.startsAt)
      setSelected(null)
      setNote('')
      setAnswers({})
      return
    }
    // P4: a paid service with deposits live takes the deposit ON THIS PAGE (BOOK-032), Stripe's page only when
    // the form cannot mount; otherwise the free confirm-only / reschedule path.
    if (depositProductId && !isReschedule) {
      warmStripeBrowser()
      const dep = await startServiceDeposit(spaceId, serviceTypeId!, target.startsAt, {
        note: note.trim() || null,
        answers,
        hostId,
        bookerTimeZone: browserTimeZone(),
        ...(visitEventId ? { visitEventId } : {}),
      })
      if (dep.clientSecret) {
        setDeposit({ startsAt: target.startsAt, clientSecret: dep.clientSecret, sessionId: dep.sessionId ?? null })
        return
      }
      if (dep.error || !dep.url) {
        await handleFailure(dep.error ?? 'Could not start checkout.', target.startsAt)
        return
      }
      window.location.href = dep.url
      return
    }
    const result = isReschedule
      ? await rescheduleBooking(rescheduleBookingId!, target.startsAt, serviceTypeId)
      : visitEventId
        ? await createBooking(spaceId, target.startsAt, note.trim() || undefined, serviceTypeId, answers, browserTimeZone(), hostId, visitEventId)
        : await createBooking(spaceId, target.startsAt, note.trim() || undefined, serviceTypeId, answers, browserTimeZone(), hostId)
    if (isError(result)) {
      await handleFailure(result.error, target.startsAt)
      return
    }
    setBooked(target.startsAt)
    setSelected(null)
    setNote('')
    setAnswers({})
    router.refresh()
  }

  if (deposit) {
    const heldWhen = new Intl.DateTimeFormat('en-US', {
      timeZone: viewerTz,
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: hours === '24' ? '2-digit' : 'numeric',
      minute: '2-digit',
      hourCycle: hours === '24' ? 'h23' : 'h12',
    }).format(new Date(deposit.startsAt))
    /** The form could not mount or confirm: open Stripe's page for the same time. The first hold expires with its session. */
    const fallBack = () => {
      const startsAt = deposit.startsAt
      setDeposit(null)
      startBooking(async () => {
        const dep = await startServiceDeposit(spaceId, serviceTypeId!, startsAt, { note: note.trim() || null, answers, hostId, bookerTimeZone: browserTimeZone(), ...(visitEventId ? { visitEventId } : {}) }, { forceHosted: true })
        if (dep.url) window.location.href = dep.url
        else setError(dep.error ?? 'Could not start checkout. Please try again.')
      })
    }
    return (
      <div className="space-y-3" data-booking-deposit>
        <p className="text-body-sm text-text">
          We are holding {heldWhen} ({viewerTzLabel}) for you. Pay below to confirm it.
        </p>
        <CheckoutPanel
          clientSecret={deposit.clientSecret}
          onFellBack={fallBack}
          // Settle from our own success handler: the card path never navigates, so without this only the webhook
          // would confirm the held booking.
          onPaid={deposit.sessionId ? () => settleCommerceOrderAction(deposit.sessionId as string) : undefined}
          onClose={() => {
            setDeposit(null)
            router.refresh()
          }}
          doneTitle="You are booked."
          doneBody="A confirmation and receipt are on their way to your email."
        />
      </div>
    )
  }

  if (booked) {
    const when = new Intl.DateTimeFormat('en-US', {
      timeZone: viewerTz,
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: hours === '24' ? '2-digit' : 'numeric',
      minute: '2-digit',
      hourCycle: hours === '24' ? 'h23' : 'h12',
    }).format(new Date(booked))
    return (
      <div
        ref={showBooked}
        role="status"
        className="scroll-mt-32 rounded-card border border-success/30 bg-success-bg px-6 py-8 text-center"
      >
        <CalendarCheck className="mx-auto mb-3 h-8 w-8 text-success" aria-hidden />
        <p className="text-body-sm font-semibold text-text">
          {isReschedule ? 'You are rescheduled.' : isGuest && !guestConfirmed ? 'Check your email to confirm.' : 'You are booked.'}
        </p>
        <p className="mx-auto mt-1 max-w-sm text-body-sm text-muted">
          {isGuest && guestConfirmed
            ? `${when} (${viewerTzLabel}). The calendar invite is on its way to your email.`
            : isGuest
            ? `We are holding ${when} (${viewerTzLabel}) for 30 minutes. Click the link we just sent to make it yours.`
            : `${when} (${viewerTzLabel}). You can manage this from your bookings.`}
        </p>
        <button
          type="button"
          onClick={() => setBooked(null)}
          className="mt-4 text-meta font-semibold text-primary-strong hover:text-primary"
        >
          Book another time
        </button>
      </div>
    )
  }

  const zoneMenu = (
    <div className="space-y-1">
      <label className="flex items-center gap-2 text-body-sm text-text">
        <Globe className="h-4 w-4 shrink-0 text-muted" aria-hidden />
        <span className="sr-only">Time zone</span>
        <Select
          value={viewerTz}
          onChange={(e) => writePref(TZ_PREF, e.target.value)}
          options={zoneOptions}
          wrapperClassName="inline-block w-max max-w-full"
          className="text-body-sm"
          data-booking-tz
        />
      </label>
      {sameZone ? null : <p className="pl-6 text-meta text-muted">Host&apos;s time is {spaceTzLabel}.</p>}
    </div>
  )

  const backToTimes = () => {
    setSelected(null)
    setError(null)
  }

  return (
    <div className="@container" data-booking-picker>
      {!selected && (error || !slots.length) && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-card border border-border p-3 text-body-sm">
          <p role="status">{error ?? 'No times are open right now.'}</p>
          <Button type="button" disabled={pending} onClick={() => startBooking(() => refreshTimes())}>
            {pending ? 'Checking times' : 'Refresh times'}
          </Button>
        </div>
      )}
      {linkedGone && (
        <p
          className="mb-4 rounded-card border border-border bg-surface-elevated/40 px-3 py-2 text-body-sm text-text"
          role="status"
        >
          That time has been taken. Here are the times still open.
        </p>
      )}
      <div
        className={cn(
          'grid gap-6',
          selected
            ? '@3xl:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]'
            : '@xl:grid-cols-[minmax(0,1fr)_minmax(0,12rem)] @4xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,13rem)]',
        )}
      >
        {/* Details: the service, its length and where, then the time zone. */}
        <div
          className={cn(
            'min-w-0 space-y-4',
            selected
              ? '@3xl:border-r @3xl:border-border @3xl:pr-6'
              : '@xl:col-span-2 @4xl:col-span-1 @4xl:border-r @4xl:border-border @4xl:pr-6',
          )}
        >
          {aside ??
            (sessionLabel ? (
              <p className="flex items-center gap-2 text-body-sm text-text">
                <Clock className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                {sessionLabel}
              </p>
            ) : null)}
          {selected ? (
            <p className="flex items-start gap-2 text-body-sm font-semibold text-text">
              <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
              <span>
                {dayFmt.format(new Date(selected.startsAt))}, {timeFmt.format(new Date(selected.startsAt))}
              </span>
            </p>
          ) : null}
          {zoneMenu}
        </div>

        {selected ? (
          <div ref={confirmRef} className="min-w-0 scroll-mt-4 space-y-3">
            <button
              type="button"
              onClick={backToTimes}
              disabled={pending}
              className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-strong transition-colors hover:text-primary"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back to times
            </button>
            <div className="space-y-3">
              <p className="text-body-sm font-semibold text-text">
                Confirm {timeFmt.format(new Date(selected.startsAt))} on {dayFmt.format(new Date(selected.startsAt))} (
                {viewerTzLabel})
              </p>
              {!isReschedule && (
                <>
                  {!isGuest && visits.length > 0 && (
                    <Field label="Follow up on a visit (optional)">
                      <Select data-booking-visit value={visitEventId ?? ''} onChange={e => setVisitChoice(e.target.value)}>
                        <option value="">No event</option>
                        {visits.map(v => <option key={v.eventId} value={v.eventId}>{v.label}</option>)}
                      </Select>
                    </Field>
                  )}
                  {isGuest && (
                    <>
                      <Field label="Your name">
                        <Input
                          className="w-full"
                          value={guestName}
                          onChange={(e) => setGuestName(e.target.value)}
                          maxLength={120}
                          autoComplete="name"
                          required
                        />
                      </Field>
                      <Field label="Email" hint="Your confirmation goes here.">
                        <Input
                          className="w-full"
                          type="email"
                          value={guestEmail}
                          onChange={(e) => setGuestEmail(e.target.value)}
                          maxLength={254}
                          autoComplete="email"
                          required
                        />
                      </Field>
                      {/* Honeypot. Hidden from sight and from assistive tech, so only a bot ever fills it. */}
                      <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
                        <Field label="Company" labelClassName={labelClasses}>
                          <Input
                            type="text"
                            tabIndex={-1}
                            autoComplete="off"
                            value={company}
                            onChange={(e) => setCompany(e.target.value)}
                          />
                        </Field>
                      </div>
                    </>
                  )}
                  {questions.map((q) => (
                    <div key={q.id}>
                      <label htmlFor={`bq-${q.id}`} className="text-meta font-medium text-muted">
                        {q.label}
                        {q.required ? ' *' : ''}
                      </label>
                      {q.type === 'long' ? (
                        <Textarea
                          id={`bq-${q.id}`}
                          value={answers[q.id] ?? ''}
                          onChange={(e) =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          rows={2}
                          maxLength={2000}
                          className="mt-1"
                        />
                      ) : (
                        <Input
                          id={`bq-${q.id}`}
                          // BOOK-035: a phone question opens the number pad and offers the saved number.
                          {...(q.type === 'phone' ? { type: 'tel', inputMode: 'tel' as const, autoComplete: 'tel' } : {})}
                          value={answers[q.id] ?? ''}
                          onChange={(e) =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          maxLength={2000}
                          className="mt-1"
                        />
                      )}
                    </div>
                  ))}
                  <div>
                    <label htmlFor="booking-note" className="text-meta font-medium text-muted">
                      Add a note (optional)
                    </label>
                    <Textarea
                      id="booking-note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Anything the practitioner should know before your session."
                      rows={3}
                      maxLength={500}
                      className="mt-1"
                    />
                  </div>
                  {isGuest && (
                    <Checkbox
                      checked={optIn}
                      onChange={(e) => setOptIn(e.target.checked)}
                      label="Keep me posted about news and new times."
                    />
                  )}
                </>
              )}
              {policy?.trim() && !isReschedule ? (
                <div className="rounded-card border border-border bg-surface-elevated/40 px-3 py-2.5" data-booking-policy>
                  <p className="text-meta font-semibold text-text">Booking policy</p>
                  <p className="mt-1 whitespace-pre-line text-meta text-muted">{policy.trim()}</p>
                </div>
              ) : null}
              {error && (
                <p className="rounded-card bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger" role="alert">
                  {error}
                </p>
              )}
              <div className="flex items-center gap-3">
                <Button type="button" onClick={confirm} disabled={pending}>
                  {pending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />{' '}
                      {isReschedule ? 'Rescheduling' : 'Booking'}
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" aria-hidden />{' '}
                      {isReschedule ? 'Confirm reschedule' : 'Confirm booking'}
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="min-w-0">
              <BookingMonthGrid
                days={days}
                selectedKey={day?.key ?? null}
                todayKey={todayKey}
                onSelect={(key) => {
                  setDayKey(key)
                  setSelected(null)
                  setLinkedGone(false)
                  setError(null)
                }}
              />
            </div>

            {day && (
              <div className="min-w-0 @4xl:border-l @4xl:border-border @4xl:pl-6">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-body font-semibold tracking-tight text-text" aria-label={day.label}>
                    {weekdayFmt.format(new Date(`${day.key}T12:00:00Z`))}{' '}
                    <span className="font-normal text-muted">{Number(day.key.slice(8))}</span>
                  </h3>
                  <SegmentedControl
                    label="Clock"
                    size="xs"
                    value={hours}
                    onChange={(v) => writePref(HOURS_PREF, v)}
                    segments={[
                      { value: '12', label: '12h', className: 'min-h-7 px-2' },
                      { value: '24', label: '24h', className: 'min-h-7 px-2' },
                    ]}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 @xl:max-h-96 @xl:grid-cols-1 @xl:overflow-y-auto @xl:pr-1">
                  {day.slots.map((slot) => (
                    <Button
                      key={slot.startsAt}
                      type="button"
                      onClick={() => {
                        setSelected(slot)
                        setError(null)
                        requestAnimationFrame(() => {
                          const top = confirmRef.current?.getBoundingClientRect().top
                          if (top !== undefined && (top < 0 || top > window.innerHeight / 2)) {
                            confirmRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
                          }
                        })
                      }}
                      disabled={pending}
                      data-booking-slot
                      variant="secondary" size="sm"
                    >
                      {timeFmt.format(new Date(slot.startsAt))}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

    </div>
  )
}
