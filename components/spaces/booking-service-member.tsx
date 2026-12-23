'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Clock, Loader2, MapPin } from 'lucide-react'
import { listGuestOpenSlotsAction, listOpenSlotsForService } from '@/lib/spaces/booking-actions'
import type { OpenSlot, ServiceType } from '@/lib/spaces/booking'
import { durationLabel, whereLabel } from '@/lib/spaces/booking-format'
import { BookingWaitlist } from './booking-waitlist'
import { BookingPicker } from '@/components/spaces/booking-picker'
import { BookingSummary } from '@/components/spaces/booking-summary'
import { EmptyState } from '@/components/ui/empty-state'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { formatPriceCents } from '@/lib/commerce/types'
import { slugify } from '@/lib/utils'
import { servicePriceLabel } from '@/lib/spaces/booking-terms'
import { CalendarDays } from 'lucide-react'
import { ServiceMenu, type ServiceGroup } from '@/components/spaces/booking-service-menu'

// MEMBER SERVICE-FIRST BOOKING (client, P1, ADR-605). When a Space publishes service types, the member
// picks a service FIRST, then a time. Selecting a service loads that service's open slots (sliced by
// its duration, from the windows that offer it) through the listOpenSlotsForService action, groups them
// by day in the Space timezone, and hands them to the same BookingPicker the flat path uses. The chosen
// service is threaded into createBooking so the server re-validates against its duration.
//
// GUEST MODE (LIVE-835): with `guest` (the Space slug) the same two steps run on the Space's website for a
// visitor with no account. Times load through the anonymous listGuestOpenSlotsAction and the picker books
// through the guest door; no deposit path.
//
// SERVICE LINK (BOOK-013): `initialServiceId` (from `?service=<id>` on the Book page) opens straight on that
// service's times, the way a Calendly event link does. It only matches a service in `services`, which
// holds active bookable services only, so an unknown or retired id falls back to the list silently.
//
// PICK A PERSON (LIVE-2849): a service a team takes by turns, with two or more people, shows "With" chips under
// its card, like booking at a studio: Any available (the default, whoever is free, by turns) or one person by
// name. Picking a person reloads the times to theirs, and the booking goes to them.
//
// COPY: plain camp-counselor voice, no narrated feelings, no em/en dashes (CONTENT-VOICE §10). Tokens
// only, no hex.

/** The "Any available" segment's value (a host id is a uuid, so it never collides). */
const ANY = 'any'

export function BookingServiceMember({
  spaceId,
  services,
  timezone,
  depositsLive = false,
  guest = null,
  initialServiceId = null,
  initialStartsAt = null,
  payOnFrequency = null,
  lockService = false,
  initialHostName = null,
  policy = null,
  visits = [],
  waitlist = null,
}: {
  waitlist?: string[] | null
  visits?: import('@/lib/spaces/booking-visits').BookingVisit[]
  /** LIVE-3887: the Space's booking policy, shown before the booker confirms. */
  policy?: string | null
  spaceId: string
  services: ServiceType[]
  /** The Space's configured IANA timezone (labeled; the picker shows times in the viewer's own tz). */
  timezone: string
  /** P4 (dark): when deposits are live, a service with a linked product opens deposit checkout. */
  depositsLive?: boolean
  /** LIVE-835: list and book as a guest on the Space's website. Null keeps the member flow. */
  guest?: { slug: string } | null
  /** BOOK-013: preselect this service (a shared service link). Ignored when it is not in `services`. */
  initialServiceId?: string | null
  /** BOOK-022: a time a link offered, preselected on the linked service while it is still open. */
  initialStartsAt?: string | null
  /** LIVE-2594: on the website, a paid service is booked and paid on the Space's Book page on Frequency (a deposit
   *  needs a buyer account, and the guest door refuses it). The app origin and the Space slug build that link. */
  payOnFrequency?: { origin: string; slug: string } | null
  /** WALKTHROUGH (owner 2026-12-02): a page made for ONE service (the /walkthrough page) hides the way back to
   *  the service list, so the visitor only ever sees that service. */
  lockService?: boolean
  /** WALKTHROUGH: the person picked first under "With" (matched by name), e.g. Daniel Tyack. Any available and
   *  every other person stay one tap away. Ignored when no rep has that name. */
  initialHostName?: string | null
}) {
  // Undefined until the visitor picks or goes back, so a link's service (which can arrive after
  // hydration on the website) still applies; null is the list.
  const [chosenId, setChosenId] = useState<string | null | undefined>(undefined)
  // ONE SERVICE OPENS STRAIGHT ON ITS TIMES (owner 2026-12-04, the walkthrough shape): a list of one is a click
  // that asks nothing, so a Space with a single service lands on the picker, and there is no list to go back to.
  const onlyOne = services.length === 1
  const selectedId = chosenId === undefined ? (initialServiceId ?? (onlyOne ? services[0].id : null)) : chosenId
  const selected = services.find((s) => s.id === selectedId) ?? null
  const [hostId, setHostId] = useState<string | null>(() => {
    if (!initialHostName) return null
    const linked = services.find((s) => s.id === initialServiceId)
    return linked?.reps?.find((r) => r.name === initialHostName)?.id ?? null
  })
  const reps = selected?.reps ?? []
  const pickedHost = reps.some((r) => r.id === hostId) ? hostId : null
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; slots: OpenSlot[]; failed?: boolean } | null>(null)
  const guestSlug = guest?.slug ?? null
  const selectedKey = selected?.id ?? null
  const loadKey = selectedKey ? `${selectedKey}:${pickedHost ?? 'any'}` : null
  const slots = loadKey && loaded?.key === loadKey ? loaded.slots : null

  useEffect(() => {
    if (!selectedKey || !loadKey) return
    let live = true
    const load = guestSlug
      ? listGuestOpenSlotsAction(guestSlug, selectedKey, pickedHost)
      : listOpenSlotsForService(spaceId, selectedKey, pickedHost)
    load
      .then((open) => {
        if (live) setLoaded({ key: loadKey, slots: open })
      })
      .catch(() => {
        if (live) setLoaded({ key: loadKey, slots: [], failed: true })
      })
    return () => {
      live = false
    }
  }, [selectedKey, loadKey, pickedHost, guestSlug, spaceId, attempt])

  // LIVE-3917: a service picked far down the menu opens its times at the top of the booking area, not below the fold.
  const stepTop = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = stepTop.current
    if (!chosenId || !el) return
    if (el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [chosenId])

  function pick(service: ServiceType) {
    setChosenId(service.id)
  }

  function back() {
    setChosenId(null)
    setHostId(null)
    setLoaded(null)
  }

  // LIVE-2594: a paid service picked on the website. The guest door cannot take a deposit, so send the visitor to
  // sign in and book it on the Space's Book page, which opens deposit checkout.
  const paidOnSite = !!(selected && guest && payOnFrequency && depositsLive && selected.productId)
  const repChoice =
    reps.length > 1 ? (
      <div className="space-y-2" data-booking-reps>
        <p className="text-meta font-semibold text-muted">With</p>
        <SegmentedControl
          label="Who you book with"
          value={pickedHost ?? ANY}
          onChange={(v) => setHostId(v === ANY ? null : v)}
          segments={[{ value: ANY, label: 'Any available' }, ...reps.map((r) => ({ value: r.id, label: r.name }))]}
          className="flex-wrap"
        />
      </div>
    ) : null
  // A previous host's times cannot be used while the new host loads.
  const shownSlots = slots
  const pickerReady = !!selected && !paidOnSite && !!shownSlots && shownSlots.length > 0

  // Step 2: a service is chosen. Show its times (or a calm empty state), plus a way back.
  if (selected) {
    return (
      <div ref={stepTop} className="scroll-mt-28 space-y-5" data-book-step="times">
        {lockService || onlyOne ? null : <button
          type="button"
          onClick={back}
          className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-strong transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> All services
        </button>}

        {/* Once the times are in, the details and the "With" choice move into the picker's first column. */}
        {pickerReady ? null : (
          <>
            <BookingSummary service={selected} />
            {repChoice}
          </>
        )}

        {paidOnSite && selected && payOnFrequency ? (
          <div className="rounded-card border border-border bg-surface p-4">
            <p className="text-body-sm text-text">
              {typeof selected.priceCents === 'number' ? `${formatPriceCents(selected.priceCents)}, paid when you book. ` : ''}
              Sign in to pick a time and pay.
            </p>
            <a
              className="mt-3 inline-flex rounded-control bg-primary px-4 py-2 text-body-sm font-semibold text-on-primary lift-1 transition-colors hover:bg-primary-hover"
              href={`${payOnFrequency.origin}/sign-in?next=${encodeURIComponent(`/spaces/${payOnFrequency.slug}/book?service=${selected.id}`)}`}
            >
              Sign in to book
            </a>
          </div>
        ) : shownSlots === null ? (
          <div className="flex items-center gap-2 px-1 text-body-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading times
          </div>
        ) : shownSlots.length === 0 ? (
          <div className="space-y-3 text-center">
            <EmptyState
              icon={CalendarDays}
              title={loaded?.failed ? 'We could not load times.' : 'No open times for this service yet.'}
              description={
                guest
                  ? 'Pick a different service, or check back soon for new times.'
                  : 'Pick another service or refresh to check for new openings.'
              }
            />
            <button type="button" onClick={() => { setLoaded(null); setAttempt(n => n + 1) }}
              className="min-h-11 text-body-sm font-semibold text-primary-strong underline">
              Refresh times
            </button>
          </div>
        ) : (
          <BookingPicker
            key={loadKey}
            visits={visits}
            spaceId={spaceId}
            slots={shownSlots}
            spaceTimezone={timezone}
            serviceTypeId={selected.id}
            questions={selected.questions}
            depositProductId={!guest && depositsLive && selected.productId ? selected.productId : null}
            guest={guest}
            initialStartsAt={selected.id === initialServiceId ? initialStartsAt : null}
            hostId={pickedHost}
            policy={policy}
            aside={
              <>
                <BookingSummary service={selected} />
                {repChoice}
              </>
            }
          />
        )}
        {!guest && waitlist && <BookingWaitlist key={selected.id} spaceId={spaceId} serviceId={selected.id} initial={waitlist.includes(selected.id)} />}
      </div>
    )
  }

  // Step 1: pick a service. LIVE-3912: with two or more groups set, the cards sit under their group's
  // heading (in the order the owner listed them), with a row of links to jump between groups.
  const card = (service: ServiceType) => (
    <button
      key={service.id}
      type="button"
      onClick={() => pick(service)}
      data-service-card
      className="flex flex-col items-start gap-1.5 rounded-card border border-border bg-surface p-5 text-left lift-1 transition-colors hover:border-primary/60 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span className="font-section text-card-title font-bold tracking-tight text-text" data-service-name>{service.name}</span>
      {servicePriceLabel(service) && (
        <span className="text-meta font-semibold text-text" data-service-price>{servicePriceLabel(service)}</span>
      )}
      <span className="flex items-center gap-1.5 text-meta font-semibold text-muted" data-service-length>
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {durationLabel(service.durationMinutes)}
      </span>
      {service.description && (
        <span className="line-clamp-2 text-meta text-subtle" data-service-note>{service.description}</span>
      )}
      {service.location && (
        <span className="flex items-center gap-1.5 text-meta text-subtle">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {whereLabel(service.location)}
        </span>
      )}
    </button>
  )
  const groups = groupServices(services)
  if (groups.length < 2) {
    return (
      <div className="space-y-4">
        <p className="text-body-sm text-muted">Pick a service to see open times.</p>
        <div className="grid gap-3 sm:grid-cols-2">{services.map(card)}</div>
      </div>
    )
  }
  // LIVE-3917: the grouped menu. A free service with no group (a consultation) leads as the way in.
  const { lead, rest } = splitLead(groups)
  return <ServiceMenu groups={rest} lead={lead} onPick={pick} />
}

/** LIVE-3912: services under their group, groups in the order their first service is listed. Services with no
 *  group gather last, under More services. One group (or none) returns one group, which draws as a flat list. */
export function groupServices(services: ServiceType[]): { id: string; name: string; services: ServiceType[] }[] {
  const order: string[] = []
  const byName = new Map<string, ServiceType[]>()
  const loose: ServiceType[] = []
  for (const s of services) {
    const name = s.category?.trim()
    if (!name) { loose.push(s); continue }
    if (!byName.has(name)) { byName.set(name, []); order.push(name) }
    byName.get(name)!.push(s)
  }
  const slug = (n: string) => `services-${slugify(n) || 'group'}`
  const out = order.map((name) => ({ id: slug(name), name, services: byName.get(name)! }))
  if (loose.length) out.push({ id: 'services-more', name: order.length ? 'More services' : 'Services', services: loose })
  return out
}

/** LIVE-3917: pull free services with no group out of "More services" to lead the menu. A group emptied by that
 *  is dropped. Grouped services stay where the owner put them, free or not. */
export function splitLead(groups: ServiceGroup[]): { lead: ServiceType[]; rest: ServiceGroup[] } {
  const more = groups.find((g) => g.id === 'services-more')
  if (!more) return { lead: [], rest: groups }
  const lead = more.services.filter((s) => !servicePriceLabel(s))
  if (!lead.length) return { lead, rest: groups }
  const left = more.services.filter((s) => servicePriceLabel(s))
  return { lead, rest: groups.flatMap((g) => (g === more ? (left.length ? [{ ...g, services: left }] : []) : [g])) }
}
