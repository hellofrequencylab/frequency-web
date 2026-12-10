import type { ReactNode } from 'react'
import { Breadcrumbs } from '@/components/layout/breadcrumbs'
import { FqIcon } from '@/components/frequency/icon'
import { FqEventCover, FqEventFact } from './event-header'

// THE PUBLIC EVENT PAGE LAYOUT, IN THE MEMBER EVENT PAGE'S SHAPE (owner, 2026-12-10: "That layout does not look like a
// Frequency event. Make it look like an events' page", and on the card: redesign the guest share page too). The signed-in
// page (app/(main)/events/[slug]/event-member-page.tsx) draws EventDetailTemplate inside `.fqm-evh`: the breadcrumb, the
// wide cover with the mode pill on its top right (FqEventCover), the kicker and the title, the facts as calm text lines
// (FqEventFact), the one action row, then the body in two columns, the Join box first in the side column. This is that
// same DOM, class for class, so members-b.css styles both pages with the same rules.
//
// One component, two places: the signed-out share page (public-event-body.tsx) and the live preview on /post-your-event
// and /start-a-series (components/frequency/site/pages/feature-builder/event-page-preview.tsx), so what a host sees while
// typing is the page their guests will open. The template itself is not mounted because the preview sits under the
// builder's own h1 and must draw its title as a paragraph; nothing else differs. Markup only: the caller opens the
// members kit scope.

export function FqPublicEventHero({
  notice,
  breadcrumb,
  cover,
  modeLabel,
  online,
  kicker,
  title,
  titleAs = 'h1',
  when,
  where,
  host,
  series,
  going,
  rsvpHref,
  rsvpLabel,
  main,
  side,
}: {
  /** Cancelled or ended, above the cover. */
  notice?: ReactNode
  /** The share page's trail (Events, then the title). The preview draws its own static one. */
  breadcrumb: ReactNode
  /** The cover's art and the date the empty cover leads with. */
  cover: { src: string | null; focus: string | null; alt: string; dateDay: string; dateMonth: string }
  /** In person, Online or Hybrid, on the cover's top right. */
  modeLabel: string
  online: boolean
  /** "Gathering · Circle": what it is and who puts it on. */
  kicker: string
  title: ReactNode
  /** The share page owns its h1; the builder preview sits under the builder's own h1, so it draws a paragraph. */
  titleAs?: 'h1' | 'p'
  when: { date: ReactNode; time?: ReactNode }
  where: { name: ReactNode; sub?: ReactNode; mapsHref?: string | null }
  /** The host's name, linked on the share page. Null leaves the line out. */
  host: ReactNode
  /** "Every Thursday" for a series, else nothing. */
  series?: ReactNode
  /** Confirmed going seats, or null when the count could not be read. */
  going: number | null
  /** The one-tap way down to the Join box (#rsvp on the share page). Null when there is nothing to do. */
  rsvpHref: string | null
  rsvpLabel?: string
  /** The body's main column: About, the chat, Where with its map. */
  main: ReactNode
  /** The body's side column: the Join box first, then the host and the Frequency note. */
  side: ReactNode
}) {
  const Title = titleAs
  return (
    <div className="fqm-evh fqm-pev">
      {notice}
      {breadcrumb}
      <div className="fqm-pev-cover">
        <FqEventCover
          src={cover.src}
          alt={cover.alt}
          focus={cover.focus}
          unoptimized
          dateDay={cover.dateDay}
          dateMonth={cover.dateMonth}
        />
        <span className="tag glass fqm-pev-mode">
          <FqIcon name={online ? 'globe' : 'pin'} /> {modeLabel}
        </span>
      </div>

      <div className="fqm-pev-head">
        <p className="k">{kicker}</p>
        {/* header-ok: the share page's header is this lockup (the member event page's shape), so it owns the h1. */}
        <Title className="h1">{title}</Title>
        <div className="event-identity-layout">
          <div>
            <div>
              <FqEventFact icon="event" className="is-when">
                <span>{when.date}</span>
                {when.time ? <span className="fqm-evh-q">{when.time}</span> : null}
              </FqEventFact>
              {online ? (
                <FqEventFact icon="globe">Online</FqEventFact>
              ) : (
                <FqEventFact icon="pin" className="is-where">
                  <span className="fqm-evh-venue">{where.name}</span>
                  {where.sub ? <span className="fqm-evh-q">{where.sub}</span> : null}
                  {where.mapsHref ? (
                    <a className="fqm-evh-dir" href={where.mapsHref} target="_blank" rel="noopener noreferrer">
                      Directions
                    </a>
                  ) : null}
                </FqEventFact>
              )}
              {host ? (
                <div className="fqm-evh-by">
                  <p>Hosted by {host}</p>
                </div>
              ) : null}
            </div>
            {series ? <FqEventFact className="is-series">{series}</FqEventFact> : null}
          </div>
        </div>
        <div className="fqm-evh-act">
          {rsvpHref ? (
            <a className="btn pa" href={rsvpHref}>
              <FqIcon name="event" />
              {rsvpLabel ?? 'RSVP'}
            </a>
          ) : null}
          {going != null && going > 0 ? (
            <span className="fqm-pev-going">
              <b>{going}</b> {going === 1 ? 'person is' : 'people are'} going
            </span>
          ) : null}
        </div>
      </div>

      <div className="fqm-pev-body">
        <div className="fqm-pev-main">{main}</div>
        <div className="fqm-pev-side">{side}</div>
      </div>
    </div>
  )
}

/** The share page's trail: Events, then the event's own title. */
export function FqPublicEventTrail({ slug, title }: { slug: string; title: string }) {
  return (
    <Breadcrumbs
      trail={[
        { href: '/events', label: 'Events' },
        { href: `/events/${slug}`, label: title },
      ]}
    />
  )
}
