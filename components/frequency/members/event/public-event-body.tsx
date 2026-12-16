import Link from 'next/link'
import type { ReactNode } from 'react'
import { CalendarClock } from 'lucide-react'
import '@/app/themes/active/kit-members'
import '@/app/themes/active/members-b'
import '@/app/themes/active/members-shell'
import { EventDetailTemplate } from '@/components/templates/event-detail-template'
import { AddToCalendar } from '@/components/events/add-to-calendar'
import { EventShareButton } from '@/components/events/event-share-button'
import { capsLabel } from '@/components/ui/caps-label'
import { FqIcon } from '@/components/frequency/icon'
import { FqEventCover, FqEventFact, FqEventSeries } from './event-header'
import { FqEventCountdown } from './event-countdown'
import { FqEventMap } from './event-map'
import { PublicEventChat } from './public-event-chat'

// THE PUBLIC EVENT PAGE, for the signed-out share URL /events/<slug>, in the SIGNED-IN EVENT PAGE'S LOOK (owner,
// 2026-12-10, with a screenshot of the member event page: "This is what the event should look like", then the
// decision card "Use the signed-in event page look" for guests). It renders the member page's own layout
// (EventDetailTemplate) with the member page's own header pieces (FqEventCover, FqEventFact, FqEventSeries, the
// FqEventCountdown check-in clock) inside the same `.fqm-evh` scope, on the light Commons canvas the public site
// shell gives this group. The interior is the member page's two columns: the description, Activity and the map
// on the left; the RSVP box and Event Details on the right (first on a phone).
//
// It replaces the dark backdrop-and-poster page (SCAN-876). This file stays a twin of the member page rather than
// the member page itself because that page reads the request (the cookie client) and this one is ISR: one cookie
// read here would turn every shared event link into a per-request render (lib/nav/public-detail-isr). Everything
// it shows is handed in by app/(public)/events/[slug]/page.tsx, which owns every read and every privacy rule (the
// venue line, the map point only for a visible address, the hidden-address note). This file only places it.

/** The hosts next.config.ts lets the image optimizer fetch from: our own public storage, on the
 *  project host and on the branded one. Anything else would be refused, so it passes through. */
const OPTIMIZABLE_STORAGE = /^https:\/\/([a-z0-9-]+\.supabase\.co|api\.frequencylocal\.com)\/storage\/v1\/object\/public\//

/** An event cover as a 1080 px optimizer rendition when it lives in our public storage, else as is. */
function coverRendition(url: string): string {
  return OPTIMIZABLE_STORAGE.test(url) ? `/_next/image?url=${encodeURIComponent(url)}&w=1080&q=75` : url
}

/** One labeled fact row of the Event Details card, the member card's markup (components/widgets/events/
 *  event-when-where.tsx), so the two cards read the same. */
function FactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-3">
      <dt className={capsLabel('w-14 shrink-0 text-2xs font-semibold text-muted')}>{label}</dt>
      <dd className="min-w-0 text-body-sm font-medium text-text">{children}</dd>
    </div>
  )
}

export function FqPublicEventBody({
  structuredData,
  slug,
  heroUrl,
  heroFocus,
  modeLabel,
  online,
  kicker,
  title,
  status,
  dateDay,
  dateMonth,
  dateLine,
  timeLine,
  place,
  hostedBy,
  seriesLine,
  countdown,
  ended,
  cancelled,
  going,
  joinHeading,
  joinBox,
  joinHref,
  about,
  venuePoint,
  calendar,
  upcomingDates,
  rsvpLabel = 'RSVP',
}: {
  structuredData: ReactNode
  slug: string
  heroUrl: string | null
  heroFocus: string | null
  /** In person, Online or Hybrid, on the cover. */
  modeLabel: string
  online: boolean
  /** "Gathering · The Group": what it is and who puts it on. */
  kicker: string
  title: string
  /** "This event has ended" and similar, above the cover. */
  status: ReactNode
  /** The no-cover placeholder's date. */
  dateDay: string
  dateMonth: string
  /** "Thursday, December 10, 2026". */
  dateLine: string
  /** "12:00 PM to 2:00 PM PST". */
  timeLine: string
  /** The where-line: the venue (or the city) and its quiet second part, with Directions when the address is visible. */
  place: { name: string | null; sub: string | null; mapsHref: string | null }
  hostedBy: { name: string; href: string } | null
  /** "Part of a recurring series", or null for a one-off. */
  seriesLine: string | null
  /** The check-in clock's gates, or null when there is nothing to count down to. */
  countdown: Parameters<typeof FqEventCountdown>[0] | null
  ended: boolean
  cancelled: boolean
  /** Confirmed going seats, or null when the count could not be read. */
  going: number | null
  joinHeading: string
  joinBox: ReactNode
  /** Where "Join free" goes from the Activity prompt. */
  joinHref: string
  about: string
  /** The venue's point, only when the host left the address visible. */
  venuePoint: { lat: number; lng: number } | null
  /** The Event Details card's add-to-calendar links, or null for a cancelled or finished event. */
  calendar: { icsHref: string; googleUrl: string } | null
  upcomingDates: { href: string; label: string }[]
  /** LIVE-4205: the top button's words. An unclaimed listing takes no RSVP (LIVE-3252), so it says Remind me. */
  rsvpLabel?: string
}) {
  // THE COVER, RIGHT-SIZED AND ASKED FOR FIRST (PERF-011): a 1080 px optimizer rendition, preloaded from the HTML
  // itself (React hoists the link into <head>). Measured on production 2026-11-19: one cover alone was 1.24 MB.
  const coverSrc = heroUrl ? coverRendition(heroUrl) : null
  const rail =
    upcomingDates.length > 0 ? (
      <section>
        <h2>Upcoming dates</h2>
        <ul className="flex flex-wrap">
          {upcomingDates.map((date) => (
            <li key={date.href}>
              <Link href={date.href}>{date.label}</Link>
            </li>
          ))}
        </ul>
      </section>
    ) : null

  return (
    <div data-kit="members" className="fqm-public-view">
      {coverSrc ? <link rel="preload" as="image" href={coverSrc} fetchPriority="high" /> : null}
      <div className="fqm-evh">
        <EventDetailTemplate
          structuredData={structuredData}
          notices={status ? <div className="mb-4">{status}</div> : null}
          cover={
            <FqEventCover
              src={coverSrc}
              alt={title}
              focus={heroFocus}
              unoptimized
              dateDay={dateDay}
              dateMonth={dateMonth}
            />
          }
          breadcrumb={[
            { href: '/discover/events', label: 'Events' },
            { href: `/events/${slug}`, label: title },
          ]}
          titleScale="display"
          kicker={kicker}
          title={title}
          badges={
            <span className="tag glass">
              <FqIcon name={online ? 'globe' : 'pin'} /> {modeLabel}
            </span>
          }
          actionRow={
            <div className="fqm-evh-act">
              {!ended && !cancelled && (
                <a className="btn pa" href="#rsvp">
                  <FqIcon name="event" />
                  {rsvpLabel}
                </a>
              )}
              <EventShareButton slug={slug} title={title} sharerProfileId={null} className="btn" />
            </div>
          }
          identity={{
            aside: countdown ? <FqEventCountdown {...countdown} /> : undefined,
            when: (
              <FqEventFact icon="event" className="is-when">
                <span>{dateLine}</span>
                <span className="fqm-evh-q">{timeLine}</span>
              </FqEventFact>
            ),
            where: online ? (
              <FqEventFact icon="globe">Online</FqEventFact>
            ) : place.name ? (
              <FqEventFact icon="pin" className="is-where">
                <span className="fqm-evh-venue">{place.name}</span>
                {place.sub &&
                  (place.mapsHref ? (
                    <a className="fqm-evh-q fqm-evh-addr" href={place.mapsHref} target="_blank" rel="noopener noreferrer">
                      {place.sub}
                    </a>
                  ) : (
                    <span className="fqm-evh-q">{place.sub}</span>
                  ))}
                {place.mapsHref && (
                  <a className="fqm-evh-dir" href={place.mapsHref} target="_blank" rel="noopener noreferrer">
                    Directions
                  </a>
                )}
              </FqEventFact>
            ) : null,
            hostedBy: hostedBy ? (
              <div className="fqm-evh-by">
                <p>
                  Hosted by <Link href={hostedBy.href}>{hostedBy.name}</Link>
                </p>
              </div>
            ) : null,
            cadence: seriesLine ? (rail ? <FqEventSeries line={seriesLine} dates={rail} /> : <FqEventFact className="is-series">{seriesLine}</FqEventFact>) : null,
          }}
          interiorMain={
            <>
              <p className="body whitespace-pre-line">{about}</p>
              <PublicEventChat title={title} joinHref={joinHref} going={going} ended={ended} />
              {!online && (place.name || venuePoint) ? (
                <div className="rounded-card border border-border bg-surface p-4">
                  {place.name ? (
                    <p className="mb-3 flex flex-wrap items-center gap-2 text-body-sm text-text">
                      <FqIcon name="pin" /> {[place.name, place.sub].filter(Boolean).join(' · ')}
                      {place.mapsHref ? (
                        <>
                          {' · '}
                          <a href={place.mapsHref} target="_blank" rel="noopener noreferrer">
                            Get directions
                          </a>
                        </>
                      ) : null}
                    </p>
                  ) : null}
                  <FqEventMap mapPin={null} venuePoint={venuePoint} />
                </div>
              ) : null}
            </>
          }
          interiorSide={
            <>
              <h2 className="text-body-sm font-bold text-text">{joinHeading}</h2>
              <div className="rounded-card border border-border bg-surface p-4" id="rsvp">
                {joinBox}
              </div>
              <div className="@container rounded-card border border-border bg-surface p-4">
                <h3 className="mb-3 flex items-center gap-2 text-body-sm font-bold text-text">
                  <CalendarClock className="h-4 w-4 shrink-0 text-primary-strong" />
                  Event Details
                </h3>
                <dl className="space-y-2">
                  <FactRow label="Date">{dateLine}</FactRow>
                  <FactRow label="Time">{timeLine}</FactRow>
                  {seriesLine && <FactRow label="Series">{seriesLine}</FactRow>}
                </dl>
                {calendar && (
                  <div className="mt-3 border-t border-border pt-3">
                    <AddToCalendar icsHref={calendar.icsHref} googleUrl={calendar.googleUrl} emphasis />
                  </div>
                )}
              </div>
            </>
          }
        />
      </div>
    </div>
  )
}
