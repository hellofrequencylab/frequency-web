import { CalendarClock } from 'lucide-react'
import Link from 'next/link'
import { audienceHref } from '@/lib/calendar/audience'
import { dayInZone, resolveZone } from '@/lib/time/zone'
import { listSpaceBookings, getSpaceBookingTimezone, type SpaceBooking } from '@/lib/spaces/booking'
import { EmptyState } from '@/components/ui/empty-state'
import { isPhoneAnswer, telHref } from '@/lib/spaces/booking-format'
import { BookingCancelButton } from '@/components/spaces/booking-cancel-button'
import { BookingNoShowButton } from '@/components/spaces/booking-no-show-button'

// OWNER BOOKINGS LIST (ENTITY-SPACES-SYSTEM section 2.4, booking v1). A self-fetching server
// component for the owner availability surface: the Practitioner's confirmed bookings (member name,
// service, time), gated on canEditProfile inside listSpaceBookings. Upcoming rows carry Cancel (the
// booker or a space admin may cancel; the owner is always an admin of their Space). BOOK-012: a Past
// group shows the last 30 days, newest first, where a booking can be marked as a no-show and the mark undone.
// Times are shown in the Space's configured timezone, labeled. No em/en dashes (CONTENT-VOICE).

export async function BookingOwnerList({
  spaceId,
  calendarSlug,
  calendarTimeZone,
  readOnly = false,
}: {
  spaceId: string
  calendarSlug?: string
  calendarTimeZone?: string | null
  readOnly?: boolean
}) {
  const [bookings, timezone] = await Promise.all([
    listSpaceBookings(spaceId),
    getSpaceBookingTimezone(spaceId),
  ])

  if (!bookings.length) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="No bookings yet."
        description="When somebody books one of your open times, it shows here."
      />
    )
  }

  // Format the abbreviation for each session. Using today's abbreviation labels summer
  // appointments as standard time when an operator checks the list in winter.
  const zone = resolveZone(timezone)
  const whenFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    timeZoneName: 'short',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  const [next, ...later] = bookings.filter((b) => !b.past && !b.awaitingGuestConfirmation)
  const waiting = bookings.filter((b) => !b.past && b.awaitingGuestConfirmation)
  const past = bookings.filter((b) => b.past).reverse()
  function monthHref(booking: SpaceBooking) {
    if (!calendarSlug || readOnly || booking.awaitingGuestConfirmation || booking.past) return null
    const day = dayInZone(new Date(booking.startsAt), calendarTimeZone)
    return `${audienceHref(calendarSlug, 'team')}?view=month&y=${day.slice(0, 4)}&m=${Number(day.slice(5, 7))}`
  }
  const calendarHref = next && monthHref(next)

  const row = (b: SpaceBooking) => {
    const link = b === next ? null : monthHref(b)
    return (
      <li key={b.id} className="flex items-center justify-between gap-4 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-body-sm font-semibold text-text">{b.memberName}</p>
          {/* A guest who booked on the website (LIVE-835) has no profile: show the address they gave. */}
          {b.guestEmail && (
            <p className="truncate text-meta text-muted">
              {/* BOOK-035: the address is a mail link, so writing back is one tap. */}
              <a href={`mailto:${b.guestEmail}`} className="text-primary-strong underline-offset-2 hover:underline">
                {b.guestEmail}
              </a>{' '}
              · {b.awaitingGuestConfirmation ? "Awaiting the guest's confirmation" : 'Website booking'}
            </p>
          )}
          <p className="text-meta text-muted">
            {b.serviceName ? `${b.serviceName} · ` : ''}
            <time dateTime={b.startsAt}>{whenFmt.format(new Date(b.startsAt))}</time>
            {b.hostName ? ` · with ${b.hostName}` : ''}
          </p>
          {link && (
            <Link href={link} className="text-meta font-semibold text-primary-strong hover:underline"
              aria-label={`View month on team calendar for ${b.memberName}, ${whenFmt.format(new Date(b.startsAt))}`}>
              View month on team calendar
            </Link>
          )}
          {b.note && <p className="mt-1 line-clamp-2 text-meta text-subtle">{b.note}</p>}
          {b.answers.length > 0 && (
            <dl className="mt-1.5 space-y-0.5">
              {b.answers.map((a) => (
                <div key={a.id} className="text-meta">
                  <dt className="inline font-semibold text-muted">{a.label}: </dt>
                  <dd className="inline text-subtle">
                    {/* BOOK-035: a phone answer is a call link. */}
                    {isPhoneAnswer(a) && telHref(a.value) ? (
                      <a href={telHref(a.value)!} className="text-primary-strong underline-offset-2 hover:underline">
                        {a.value}
                      </a>
                    ) : (
                      a.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {readOnly ? null : b.past ? (
          <BookingNoShowButton bookingId={b.id} marked={b.noShow} />
        ) : (
          // SCAN-834: an unconfirmed guest hold lapses on its own within the hour; nothing to cancel yet.
          b.awaitingGuestConfirmation ? null : <BookingCancelButton bookingId={b.id} />
        )}
      </li>
    )
  }

  return (
    <div className="space-y-4">
      {next ? (
        <section className="space-y-2">
          <div className="flex flex-wrap justify-between gap-2">
            <h3 className="text-meta font-semibold text-muted">Next confirmed booking</h3>
            {calendarHref && (
              <Link href={calendarHref} className="text-meta font-semibold text-primary-strong hover:underline">
                View month on team calendar
              </Link>
            )}
          </div>
          <ul className="rounded-card border border-border bg-surface lift-1">{row(next)}</ul>
        </section>
      ) : (
        <p className="text-meta text-muted">No upcoming confirmed bookings.</p>
      )}
      {[
        { label: 'More confirmed bookings', items: later },
        { label: 'Waiting for confirmation', items: waiting },
        { label: 'Past 30 days', items: past },
      ].map(({ label, items }) => items.length > 0 && (
        <details key={label}>
          <summary className="cursor-pointer py-2 text-body-sm font-semibold text-text">
            {label} ({items.length})
          </summary>
          <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">{items.map(row)}</ul>
        </details>
      ))}
    </div>
  )
}
