import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { FqIcon } from '@/components/frequency/icon'

// THE PUBLIC EVENT HERO: the poster card (the cover, the mode, the date chip) beside what, when, where, who, the going
// count and the join box. One component, two places: the signed-out share page (public-event-body.tsx) and the live
// preview on /post-your-event (components/frequency/site/pages/feature-builder/event-page-preview.tsx), so what a host
// sees while typing is the page their guests will open, not a mock of it. Markup only: members-b.css styles it under
// the members kit scope the caller opens.

export function FqPublicEventHero({
  cover,
  modeLabel,
  kicker,
  title,
  titleAs = 'h1',
  status,
  dateChip,
  whenLine,
  where,
  host,
  going,
  joinHeading,
  joinBox,
  posterExtra,
}: {
  /** The poster's background (the cover image and its focus), or undefined for the plain poster. */
  cover: CSSProperties | undefined
  /** In person, Online or Hybrid, on the photo. */
  modeLabel: string
  /** "Circle · Gathering": who puts it on and what it is. */
  kicker: string
  title: ReactNode
  /** The share page owns its h1; the builder preview sits under the builder's own h1, so it draws a paragraph. */
  titleAs?: 'h1' | 'p'
  /** "This event has ended" and similar, under the title. */
  status?: ReactNode
  /** The calendar chip on the poster: "OCT" over "14". */
  dateChip: { month: string; day: number | string }
  whenLine: ReactNode
  where: ReactNode
  host: { name: string; href: string } | null
  /** Confirmed going seats, or null when the count could not be read. */
  going: number | null
  joinHeading: string
  joinBox: ReactNode
  /** Anything extra on the poster (the builder preview's "add a photo" hint). */
  posterExtra?: ReactNode
}) {
  const Title = titleAs
  return (
    <div className="fqm-pe-hero">
      <div className="ph fqm-pe-poster fq-iri-rim" style={cover}>
        <span className="tag glass">{modeLabel}</span>
        <span className="fqm-pe-date" aria-hidden>
          <small>{dateChip.month}</small>
          <b>{dateChip.day}</b>
        </span>
        {posterExtra}
      </div>

      <div className="fqm-pe-info">
        <span className="k">{kicker}</span>
        {/* header-ok: the hero IS the share page's header (the Event.html reference), so it owns the h1. */}
        <Title className="h1">{title}</Title>
        {status}
        <ul className="fqm-pe-facts">
          <li>
            <FqIcon name="clock" />
            <span>{whenLine}</span>
          </li>
          <li>
            <FqIcon name="pin" />
            <span>{where}</span>
          </li>
          {host && (
            <li>
              <FqIcon name="event" />
              <span>
                Hosted by <Link href={host.href}>{host.name}</Link>
              </span>
            </li>
          )}
        </ul>
        {going != null && going > 0 && (
          <div className="fqm-pe-going">
            <span className="fqm-pe-dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span>
              <b>{going}</b> {going === 1 ? 'person is' : 'people are'} going
            </span>
          </div>
        )}
        <div className="panel stack fqm-pe-join" id="rsvp">
          <span className="h3">{joinHeading}</span>
          {joinBox}
        </div>
      </div>
    </div>
  )
}
