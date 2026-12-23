import { formatDateWeekday, formatTimeShort } from '@/lib/format-date'
import { Suspense } from 'react'
import { CalendarDays } from 'lucide-react'
import { getActiveSpace } from '@/lib/spaces/active-space'
import { defaultPrimaryCtaLabel } from '@/lib/spaces/profile-config'
import { bookPageKind, ctaKindFor, hasBookableServices } from '@/lib/spaces/cta-kind'
import { readPublicBookingSetup } from '@/lib/spaces/booking'
import { viewerManagesSpace } from '@/lib/spaces/operator'
import { spaceHasActiveMembershipTiers } from '@/lib/spaces/memberships'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { listEventsForSpace } from '@/lib/events/store'
import { collapseSeriesRows, seriesFetchLimit, seriesUpcomingFloor, TEASER_CARDS_PER_SERIES } from '@/lib/events/series'
import { dayInZone, HOME_TZ } from '@/lib/time/zone'

/** How many upcoming events the entity CTA block lists. */
const CTA_EVENT_SLOTS = 8
import { ModuleCard } from '@/components/modules/module-card'
import { EntityCard } from '@/components/cards/entity-card'
import { EmptyState } from '@/components/ui/empty-state'
import { AdminSetupPrompt } from '@/components/spaces/admin-setup-prompt'
import { BookingFocus, BookingMember } from '@/modules/booking'
import { MembershipJoin } from '@/components/spaces/membership-join'
import { DonateMember } from '@/components/spaces/donations/donate-member'
import { EnrollMember } from '@/components/spaces/enroll/enroll-member'
import { TicketsMember } from '@/components/spaces/tickets/tickets-member'
import { EntityCtaLink } from '@/components/widgets/entity/entity-cta-link'
import { createSpaceCtaClickToken } from '@/lib/spaces/cta-click-token'

// ENTITY MODULE - Action / Book (ENTITY-SPACES-BUILD section B.2, row `entity-booking`). A
// self-fetching RSC for a Space's action tab. After the ADR-552 type collapse the transactional widget
// is chosen by the Space's resolved FOCUS (mode_variant, via lib/spaces/modes.ts resolveMode), NOT by
// its type: a Business with the "appointments" Focus still books, one with "ticketed" still sells
// tickets, and a Nonprofit with "donations" still takes donations. Focus is FREE framing (never a
// gate), so this only picks which deep surface leads; every surface stays reachable:
//
//   BOOKING (appointments Focus): the real 1:1 BOOKING surface (ENTITY-SPACES-SYSTEM 2.4, booking v1).
//   The member sees the next ~14 days of open slots (in the Space's timezone, labeled), picks one, and
//   confirms.
//
//   MEMBERSHIP (service / product / membership Focus): the real MEMBERSHIP surface (ENTITY-SPACES-SYSTEM
//   2.5). The member sees the active tiers (name / price / benefits) and joins one, or sees their tier +
//   a Cancel. A FREE tier registers the member; a PAID tier opens Stripe Checkout
//   (membership-join-card -> startSpaceMembershipCheckout -> createSpaceMembershipCheckout), so this
//   surface takes money. It said "v1 takes NO payment" until 2026-09-15, which the checkout had
//   already overtaken.
//
//   DONATE (donations Focus): the real DONATE surface (MASTER-PLAN ADMIN-04). The member sees the fund
//   label, description, and suggested amounts, and gives through a Stripe Connect destination charge
//   to the Space owner (LIVE-235). A fund whose owner is not payout ready keeps the preview copy
//   instead of a button that would resolve to a refusal, which `donate-member` decides by asking
//   `spaceCanTakeDonations` first. This line said "v1 takes NO money" until 2026-09-15; the module it
//   describes had already corrected its own header. DonateMember fires the `space.cta_click` event on
//   mount.
//
//   ENROLL (packages / cohort / programs Focus): the real ENROLL surface (MASTER-PLAN ADMIN-04). The
//   member sees the program details + seats left and enrolls (or sees their status + a Cancel). v1 takes
//   NO payment: enrolling reserves a seat.
//
//   TICKETS (ticketed Focus): the real TICKETS surface (MASTER-PLAN ADMIN-04). The member sees the free /
//   RSVP tiers and reserves a spot (or sees their spot + a Cancel). v1 takes NO money.
//
//   Each deep surface fetch sits behind <Suspense> so the tab paints instantly (PAGE-FRAMEWORK §5), and
//   each fires a `space.cta_click` event (Epic 1.11) on the member's primary interaction.
//
//   NO FOCUS (the platform host `root`, whose type resolves to no Mode): falls through to the Space's own
//   upcoming sessions, each routing to the session page to RSVP. The primary CTA there records a
//   `space.cta_click` event (Epic 1.11) via EntityCtaLink.
//
// NULL only when there is no active Space.
//
// COPY: the CTA is the per-type default primary-CTA label (profile-config, operator-overridable); the
// empty names the situation + next step; no em/en dashes, no narrated feelings (CONTENT-VOICE §10).

// The transactional widget a Focus (mode_variant) leads with lives in lib/spaces/cta-kind.ts
// (`ctaKindFor`), shared with the sitemap tab reader so the Book URL is advertised on the same rule
// this renders on (SCAN-787). A Focus not listed (or a Space with no Mode) falls through to the
// upcoming-sessions list below. BOOK-002: a BOOKABLE Space (an active service and a weekly window,
// `hasBookableServices`) leads with booking whatever its Focus says (`bookPageKind`), on both sides.

/** `serviceId` (BOOK-013) is the Book page's `?service=<id>`, handed to the booking surface to preselect. */
export async function EntityCta({
  serviceId = null,
  startsAt = null,
  give = false,
}: {
  serviceId?: string | null
  startsAt?: string | null
  /** `?give=1`: open the Space's fund whatever its Focus leads with (LIVE-4732). */
  give?: boolean
} = {}) {
  const space = getActiveSpace()
  if (!space) return null
  const ctaLabel = defaultPrimaryCtaLabel(space.type)

  // Pick the transactional widget from the resolved FOCUS (mode_variant), not the type. A null Mode
  // (the `root` host) has no Focus, so it falls through to the sessions list below.
  const focusKind = ctaKindFor(space.type, space.modeVariant)
  // BOOK-002: a Space with an active service AND a weekly window leads with booking whatever its Focus
  // says, so Book now never opens an empty membership page on a Space that takes bookings. One read
  // (readPublicBookingSetup), skipped when the Focus already leads with booking. The Space is already
  // resolved as visible to this viewer, and only the two counts are used here.
  const setup = give || focusKind === 'booking' ? null : await readPublicBookingSetup(space.id)
  const ctaKind = give
    ? 'donate'
    : bookPageKind(
        focusKind,
        setup !== null && hasBookableServices({ serviceCount: setup.services.length, windowCount: setup.windowCount }),
      )

  // The appointments Focus leads with real 1:1 booking (the "Book" CTA).
  if (ctaKind === 'booking') {
    return (
      // THE WALKTHROUGH SHAPE (owner 2026-12-04): head, full-width booking card, who runs it. See booking-focus.tsx.
      <BookingFocus
        spaceId={space.id}
        brandName={space.brandName?.trim() || space.name}
        logoUrl={space.brandLogoUrl}
      >
        <Suspense fallback={<BookingSkeleton />}>
          <BookingMember
            spaceId={space.id}
            slug={space.slug}
            ownerProfileId={space.ownerProfileId}
            serviceId={serviceId}
            startsAt={startsAt}
          />
        </Suspense>
      </BookingFocus>
    )
  }

  // A Space with no plans and no bookings yet (a Space launched minutes ago) has nothing to join here. A visitor gets
  // the Contact page instead of "Become a member" over "No membership tiers yet" (LIVE-3348); the owner still sees the
  // setup prompt below, where they fix it.
  if (ctaKind === 'membership' && !(await spaceHasActiveMembershipTiers(space.id)) && !(await viewerManagesSpace(space))) {
    const brand = space.brandName?.trim() || space.name
    return (
      <EmptyState
        title={`Say hi to ${brand}`}
        description="Nothing to book or join here yet. Send a message and a person writes back."
        action={
          <Button asChild>
            <Link href={`/spaces/${space.slug}/contact`}>Send a message</Link>
          </Button>
        }
      />
    )
  }

  // The service / product / membership Focuses lead with memberships (the "Join" CTA).
  if (ctaKind === 'membership') {
    return (
      // NOT a ModuleCard. Two reasons, and the second is the one that shows.
      //
      // 1. The plans surface renders its own cards, so it needs the canvas under them rather than
      //    ModuleCard's white tile: a card on a white panel has no edge to read (docs/DESIGN.md,
      //    "a card means this is a distinct object").
      // 2. ModuleCard's title is `text-body-sm font-bold`, the RAIL role. That is right for a
      //    sidebar panel and wrong for the primary sales surface on the page, where it rendered the
      //    heading at the same size as a module label in the right-hand column.
      //
      // So the heading is rendered here at the role the rest of this Space uses, with `font-section`
      // resolving the Space THEME's heading face (ADR-578) — the same pairing the entity blocks on
      // this page use, so a themed Space gets its own typography here instead of the default sans.
      <section>
        <h2 className="mb-2 px-1 font-section text-page-title font-bold text-text">
          Become a member
        </h2>
        <Suspense fallback={<MembershipSkeleton />}>
          <MembershipJoin spaceId={space.id} slug={space.slug} ownerProfileId={space.ownerProfileId} />
        </Suspense>
      </section>
    )
  }

  // The donations Focus leads with the Donate surface (owner-configured ask).
  if (ctaKind === 'donate') {
    return (
      <ModuleCard title={give ? 'Donate' : ctaLabel} tile>
        <Suspense fallback={<MembershipSkeleton />}>
          <DonateMember spaceId={space.id} slug={space.slug} ownerProfileId={space.ownerProfileId} />
        </Suspense>
      </ModuleCard>
    )
  }

  // The packages / cohort / programs Focuses lead with enrollment (the "Enroll" CTA). v1 reserves a seat.
  if (ctaKind === 'enroll') {
    return (
      <ModuleCard title="Enroll in the program" tile>
        <Suspense fallback={<MembershipSkeleton />}>
          <EnrollMember spaceId={space.id} slug={space.slug} ownerProfileId={space.ownerProfileId} />
        </Suspense>
      </ModuleCard>
    )
  }

  // The ticketed Focus leads with the Tickets surface (owner tiers, free / RSVP). v1 records a spot.
  if (ctaKind === 'tickets') {
    return (
      <ModuleCard title="Get tickets" tile>
        <Suspense fallback={<MembershipSkeleton />}>
          <TicketsMember spaceId={space.id} slug={space.slug} ownerProfileId={space.ownerProfileId} />
        </Suspense>
      </ModuleCard>
    )
  }

  // One card per series (LIVE-206). collapseSeriesRows drops cancelled rows itself, which is the
  // filter the next line used to apply by hand.
  const live = collapseSeriesRows(
    await listEventsForSpace(space.id, { upcomingOnly: true, limit: seriesFetchLimit(CTA_EVENT_SLOTS) }),
    { upcomingFrom: seriesUpcomingFloor(dayInZone(new Date(), HOME_TZ)), perSeries: TEASER_CARDS_PER_SERIES },
  ).slice(0, CTA_EVENT_SLOTS)
  // Only resolve operator status on the EMPTY path (the rare owner-setup moment), so the happy path
  // (live sessions) never pays for the lookup.
  const canManage = live.length === 0 && (await viewerManagesSpace(space))

  return (
    <ModuleCard title={`${ctaLabel} a session`} tile>
      {live.length === 0 ? (
        canManage ? (
          // OPERATOR (owner / admin / editor): nothing is scheduled and this space leads with a plain
          // sessions list (no Focus surface), so point them at the console to set up what their button does.
          <AdminSetupPrompt
            icon={CalendarDays}
            title="Your button opens sessions, but none are scheduled."
            description="Set up what your button opens for your space."
            links={[{ href: `/spaces/${space.slug}/manage`, label: 'Open your console' }]}
          />
        ) : (
          <EmptyState
            icon={CalendarDays}
            title="No open times right now."
            description="Follow this space to hear the moment new sessions open."
          />
        )
      ) : (
        <div className="space-y-3">
          <p className="text-body-sm text-muted">Pick a time that works. You&apos;ll RSVP on the session page.</p>
          <div className="grid gap-4 @lg:grid-cols-2">
            {live.map((e) => {
              const start = new Date(e.starts_at)
              const when = `${formatDateWeekday(start)} · ${formatTimeShort(start)}`
              return (
                <EntityCard
                  key={e.id}
                  href={`/events/${e.slug}`}
                  title={e.title}
                  meta={
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                      {when}
                    </span>
                  }
                  footer={
                    // The primary CTA. A click fires a `space.cta_click` event (Epic 1.11) fire-and-forget
                    // before navigating to the session page; the wrapper never blocks or fails navigation.
                    <EntityCtaLink
                      spaceId={space.id}
                      clickToken={createSpaceCtaClickToken(space.id, 'session')}
                      href={`/events/${e.slug}`}
                      label={ctaLabel}
                    />
                  }
                />
              )
            })}
          </div>
        </div>
      )}
    </ModuleCard>
  )
}

// Dimension-matched skeleton for the streamed tier fetch (no CLS, PAGE-FRAMEWORK section 5.4).
function MembershipSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-4 w-64 animate-pulse rounded bg-surface-elevated/60" />
      <div className="grid gap-4 @lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="h-44 animate-pulse rounded-2xl bg-surface-elevated/60" />
        ))}
      </div>
    </div>
  )
}

// Dimension-matched skeleton for the streamed slot fetch (no CLS, PAGE-FRAMEWORK section 5.4).
function BookingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-4 w-56 animate-pulse rounded bg-surface-elevated/60" />
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="space-y-2">
          <div className="h-4 w-40 animate-pulse rounded bg-surface-elevated/60" />
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 5 }).map((_, j) => (
              <div key={j} className="h-8 w-16 animate-pulse rounded-control bg-surface-elevated/60" />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
