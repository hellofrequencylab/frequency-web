import { Suspense } from 'react'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { listSpaceAvailability, listSpaceServiceTypes, getSpaceSchedule, getServiceHostsForEditor, resolveBookingZone, bookingDepositsLive } from '@/lib/spaces/booking'
import { BookingAvailabilityForm } from '@/modules/booking'
import { BookingAvailabilitySummary } from '@/modules/booking'
import { BookingServiceTypesForm } from '@/modules/booking'
import { BookingScheduleForm } from '@/modules/booking'
import { BookingFollowUpForm, BookingPolicyForm, BookingServiceHostsForm, BookingZoomConnect } from '@/modules/booking'
import { readZoomStatus } from '@/lib/integrations/zoom/actions'
import { readFollowUpSettings } from '@/lib/spaces/booking-follow-up'
import { readBookingPolicy } from '@/lib/spaces/booking-terms'
import { BookingRefundHistory, BookingOwnerList } from '@/modules/booking'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { SectionHeader } from '@/components/ui/section-header'
import type { Space } from '@/lib/spaces/types'

// AVAILABILITY section BODY (extracted from availability/page.tsx so the unified Offerings surface can
// compose it as one stacked section). The route + auth gate (resolveSpaceManageAccess, notFound) stays
// on the CALLER (the individual redirect page is gone; the Offerings page owns the gate once). The
// WRITE action (setSpaceAvailability, behind BookingAvailabilityForm) is unchanged and stays the source
// of truth, re-checking canEditProfile server-side. This component only re-checks the per-Space
// function gate (availability) and loads the same data the page always loaded.
//
// STAFF PREVIEW: a disabled fieldset renders the editor read-only; the reads (listSpaceAvailability)
// stay gated on canEditProfile inside the lib, so a staff previewer sees the structure but reads empty.
// Copy runs CONTENT-VOICE: plain labels, no narrated feelings, no em/en dashes.

export async function AvailabilitySection({
  space,
  viewerProfileId,
  staffViewing,
}: {
  space: Space
  viewerProfileId: string | null
  staffViewing: boolean
}) {
  const brandName = space.brandName ?? space.name

  // PER-SPACE FUNCTION GATE (per-space-roles Phase 2). The default (availability = editor) reproduces
  // the old canEditProfile threshold; a staff janitor keeps the read-only preview (write stays gated).
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  if (!staffViewing && !spaceFunctionAccess(space, 'availability', caps.role)) {
    return (
      <FeatureLockedNotice
        brandName={brandName}
        slug={space.slug}
        type={space.type}
        label="Availability and bookings"
        reason={spaceFunctionAccess(space, 'availability', 'admin') ? 'role' : 'disabled'}
        canManageMembers={caps.canManageMembers}
        // Phase 4 (docs/VALUE-LADDER.md A3): this notice mounted with NO featureKey, so a plan-reason
        // gap rendered no upsell at all. The bookings meter key fixes that. Bookings-per-month has no
        // cheap count on this surface, so the standing ladder stays on the plan-and-usage hub.
        featureKey="space_bookings"
        currentPlan={space.plan}
      />
    )
  }

  const [windows, services, schedule, hosts, zoom, paymentsOn] = await Promise.all([
    listSpaceAvailability(space.id),
    listSpaceServiceTypes(space.id),
    getSpaceSchedule(space.id),
    getServiceHostsForEditor(space.id),
    readZoomStatus(),
    // LIVE-3887: only a Space that takes payment is offered "Take payment when they book" on a price.
    bookingDepositsLive(space.id).catch(() => false),
  ])
  // Seed the timezone from the schedule (P2) or the saved windows, else a sensible default.
  // BOOK-001: never seed UTC or a value the runtime cannot read. The Space's own calendar zone is the
  // honest default for an owner who has not picked one here yet.
  const initialTimezone = resolveBookingZone(
    schedule.settings.timezone ?? windows[0]?.timezone ?? null,
    space.timeZone,
  )

  return (
    <div className="space-y-8">
      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <SectionHeader title="Bookings" />
          {!staffViewing && (
            <a href="#booking-services" className="text-body-sm font-semibold text-primary-strong hover:underline">
              {services.length ? 'Manage services' : 'Add a service'}
            </a>
          )}
        </div>
        <Suspense fallback={<BookingsSkeleton />}>
          {!staffViewing && <BookingRefundHistory spaceId={space.id} manager />}
          <BookingOwnerList
            spaceId={space.id}
            readOnly={staffViewing}
            calendarTimeZone={space.timeZone}
            calendarSlug={!staffViewing && spaceFunctionAccess(space, 'events', caps.role) ? space.slug : undefined}
          />
        </Suspense>
      </section>

      {/* A read-only read of what the saved windows offer members (weekly slots, days, lengths),
          derived purely from the windows already loaded above. Renders null when none are saved. */}
      <BookingAvailabilitySummary windows={windows} />

      {/* SERVICES (P1, ADR-605): the reusable "event types" a member picks before a time. A staff
          preview stays read-only via the same disabled fieldset the availability form uses. */}
      <section id="booking-services" tabIndex={-1} className="scroll-mt-24">
        <SectionHeader title="Services" />
        <p className="-mt-2 mb-4 text-body-sm text-muted">
          Name what members can book, how long each one runs and what it costs. Members pick a service, then a time.
        </p>
        <fieldset disabled={staffViewing} className="contents">
          <BookingServiceTypesForm spaceId={space.id} slug={space.slug} initialServices={services} paymentsOn={paymentsOn} />
        </fieldset>
      </section>

      {/* WHO TAKES EACH SERVICE (BOOK-019). Shown once there is a saved service and more than one person
          on the team: with one person there is nobody to share a service with. */}
      {services.length > 0 && hosts.team.length > 1 ? (
        <section>
          <SectionHeader title="Who takes each service" />
          <p className="-mt-2 mb-4 text-body-sm text-muted">
            Pick the teammates who can take a service. By turns, each booking goes to one of them and two
            people can be booked at the same time. Together, everyone picked attends each booking.
          </p>
          <fieldset disabled={staffViewing} className="contents">
            <BookingServiceHostsForm
              spaceId={space.id}
              services={services.map((s) => ({ id: s.id, name: s.name }))}
              team={hosts.team}
              initial={hosts.byService}
            />
          </fieldset>
        </section>
      ) : null}

      {/* YOUR ZOOM (BOOK-024): each host connects their own Zoom, so a Zoom service makes a meeting per
          booking on the host's account. Shown once a service is set to Zoom, or when this person already
          connected one (so they can always disconnect). */}
      {services.some((s) => s.meetingProvider === 'zoom') || zoom.state !== 'none' ? (
        <section>
          <SectionHeader title="Your Zoom" />
          <fieldset disabled={staffViewing} className="contents">
            <BookingZoomConnect slug={space.slug} status={zoom} />
          </fieldset>
        </section>
      ) : null}

      {/* A disabled fieldset renders the editor READ-ONLY for a staff preview (it natively disables
          every nested control in the form). `display: contents` keeps it out of the layout box. */}
      <fieldset disabled={staffViewing} className="contents">
        <BookingAvailabilityForm
          spaceId={space.id}
          slug={space.slug}
          initialWindows={windows}
          initialTimezone={initialTimezone}
        />
      </fieldset>

      {/* SCHEDULING RULES (P2, ADR-605): buffers, minimum notice, booking window, and date overrides.
          The pure slot generator reads these as additive options. Staff preview stays read-only. */}
      <section>
        <SectionHeader title="Scheduling rules" />
        <p className="-mt-2 mb-4 text-body-sm text-muted">
          Add buffers between sessions, a minimum notice, how far ahead members can book, and any days
          off or one-off hours.
        </p>
        <fieldset disabled={staffViewing} className="contents">
          <BookingScheduleForm
            spaceId={space.id}
            timezone={initialTimezone}
            initialSettings={schedule.settings}
            initialOverrides={schedule.overrides}
          />
        </fieldset>
      </section>

      {/* THE BOOKING POLICY (LIVE-3887): the owner's own lines on cancelling, moving and no-shows. A booker
          reads it before they confirm, and it is repeated in their confirmation email. */}
      <section>
        <SectionHeader title="Booking policy" />
        <p className="-mt-2 mb-4 text-body-sm text-muted">
          Say how cancelling and moving a time works with you. People read it before they confirm, and it is
          in their confirmation email.
        </p>
        <fieldset disabled={staffViewing} className="contents">
          <BookingPolicyForm spaceId={space.id} initial={readBookingPolicy(space.preferences)} />
        </fieldset>
      </section>

      {/* THE FOLLOW-UP (BOOK-020): one email a couple of hours after a session ends. On by default; the
          owner can switch it off or add a line of their own. */}
      <section>
        <SectionHeader title="After a session" />
        <p className="-mt-2 mb-4 text-body-sm text-muted">
          Two hours after a session ends, the person gets one email: thanks, a link to book the same thing
          again, and an ask for a review. It never goes to someone you marked as a no-show.
        </p>
        <fieldset disabled={staffViewing} className="contents">
          <BookingFollowUpForm spaceId={space.id} initial={readFollowUpSettings(space.preferences)} />
        </fieldset>
      </section>
    </div>
  )
}

// Dimension-matched skeleton for the streamed bookings list (no CLS, PAGE-FRAMEWORK section 5.4).
function BookingsSkeleton() {
  return (
    <div className="space-y-px rounded-card border border-border bg-surface p-2 lift-1">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="h-14 animate-pulse rounded-control bg-surface-elevated/50" />
      ))}
    </div>
  )
}
