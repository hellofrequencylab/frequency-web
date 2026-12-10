import Link from 'next/link'
import type { ReactNode } from 'react'
import '@/app/themes/active/kit-members'
import '@/app/themes/active/members-b'
import { FqEventMap } from './event-map'
import { PublicEventChat } from './public-event-chat'
import { FqPublicEventHero, FqPublicEventTrail } from './public-event-hero'

// THE PUBLIC EVENT PAGE, FREQUENCY BODY, for the signed-out share URL /events/<slug>. The member page draws
// the same reference through FqEventBody; this twin exists because that body's panels read the request (the
// cookie client), and this page is ISR: one cookie read here would turn every shared event link into a
// per-request render (lib/nav/public-detail-isr).
//
// THE ANATOMY IS THE MEMBER EVENT PAGE'S (owner, 2026-12-10: "That layout does not look like a Frequency
// event. Make it look like an events' page"; the dark poster-and-scrim hero of 2026-10-14 is retired). The
// trail, the wide cover with the mode pill, the kicker and title, the facts as text lines, one RSVP action
// down to the Join box (anchored at #rsvp), then About, the event chat (a visitor sees it and the first tap
// asks them to join) and Where with the map, with the Join box, the host and the Frequency note down the
// side. The layout is FqPublicEventHero, which the Post Your Event preview renders too.
//
// Everything it shows is handed in by app/(public)/events/[slug]/page.tsx, which owns every read and every
// privacy rule (the venue line, the map point only for a visible address, the hidden-address note). This
// file only places it. The page sits outside the member shell, so it opens its own kit scope.

/** The hosts next.config.ts lets the image optimizer fetch from: our own public storage, on the
 *  project host and on the branded one. Anything else would be refused, so it passes through. */
const OPTIMIZABLE_STORAGE = /^https:\/\/([a-z0-9-]+\.supabase\.co|api\.frequencylocal\.com)\/storage\/v1\/object\/public\//

/** An event cover as a 1080 px optimizer rendition when it lives in our public storage, else as is. */
function coverRendition(url: string): string {
  return OPTIMIZABLE_STORAGE.test(url) ? `/_next/image?url=${encodeURIComponent(url)}&w=1080&q=75` : url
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
  dateChip,
  when,
  where,
  going,
  canJoin,
  joinHeading,
  joinBox,
  joinHref,
  about,
  whereNote,
  venuePoint,
  host,
  upcomingDates,
}: {
  structuredData: ReactNode
  slug: string
  heroUrl: string | null
  heroFocus: string | null
  /** In person, Online or Hybrid, on the cover. */
  modeLabel: string
  online: boolean
  /** "Gathering · Circle": what it is and who puts it on. */
  kicker: string
  title: string
  /** "This event has ended" and similar, above the cover. */
  status: ReactNode
  /** The empty cover leads with the date: "DEC" over "17". */
  dateChip: { month: string; day: number }
  /** The date line and the time line ("Thursday, December 17, 2026" and "6:30 PM PST"). */
  when: { date: string; time: string }
  /** The venue, its address, and the directions link when the host left the address visible. */
  where: { name: string; sub: string | null; mapsHref: string | null }
  /** Confirmed going seats, or null when the count could not be read. */
  going: number | null
  /** False once the event has ended or was cancelled: the header drops its RSVP action. */
  canJoin: boolean
  joinHeading: string
  joinBox: ReactNode
  /** Where "Join free" goes from the chat prompt. */
  joinHref: string
  about: string
  /** The hidden-venue note, or null when the exact place is already on the page. */
  whereNote: ReactNode
  /** The venue's point, only when the host left the address visible. */
  venuePoint: { lat: number; lng: number } | null
  host: { name: string; href: string } | null
  upcomingDates: { href: string; label: string }[]
}) {
  // THE COVER, RIGHT-SIZED AND ASKED FOR FIRST (PERF-011). Measured on production 2026-11-19: one event
  // page weighed 2.2 MB, 1.24 MB of it a single PNG cover, painted at 12.8 s on a simulated phone. The
  // optimizer serves a 1080 px rendition in a modern format, and the preload below (React hoists it into
  // <head>) starts that download from the HTML itself.
  const coverSrc = heroUrl ? coverRendition(heroUrl) : null
  return (
    <div data-kit="members" className="fqm-public">
      {coverSrc ? <link rel="preload" as="image" href={coverSrc} fetchPriority="high" /> : null}
      {structuredData}
      <div className="wrap fqm-pev-wrap">
        <FqPublicEventHero
          notice={status ? <div className="panel fqm-pev-notice" role="status">{status}</div> : null}
          breadcrumb={<FqPublicEventTrail slug={slug} title={title} />}
          cover={{ src: coverSrc, focus: heroFocus, alt: title, dateDay: String(dateChip.day), dateMonth: dateChip.month }}
          modeLabel={modeLabel}
          online={online}
          kicker={kicker}
          title={title}
          when={when}
          where={where}
          host={host ? <Link href={host.href}>{host.name}</Link> : null}
          going={going}
          rsvpHref={canJoin ? '#rsvp' : null}
          main={
            <>
              <section className="panel stack">
                <h2 className="h2">About</h2>
                <p className="body fqm-pre">{about}</p>
              </section>
              {upcomingDates.length > 0 && (
                <section className="panel stack">
                  <h2 className="h2">Upcoming dates</h2>
                  <ul>
                    {upcomingDates.map((date) => (
                      <li key={date.href}><Link href={date.href}>{date.label}</Link></li>
                    ))}
                  </ul>
                </section>
              )}
              <PublicEventChat title={title} joinHref={joinHref} going={going} />
              {!online && (
                <section className="panel stack">
                  <h2 className="h2">Where</h2>
                  <span className="body">
                    {where.mapsHref && where.sub ? `${where.name} · ${where.sub}` : where.name}
                    {where.mapsHref ? (
                      <>
                        {' · '}
                        <a href={where.mapsHref} target="_blank" rel="noopener noreferrer">
                          Get directions
                        </a>
                      </>
                    ) : null}
                  </span>
                  {whereNote && <span className="t2">{whereNote}</span>}
                  <FqEventMap mapPin={null} venuePoint={venuePoint} />
                </section>
              )}
            </>
          }
          side={
            <>
              <div className="panel stack fqm-pev-join" id="rsvp">
                <span className="h3">{joinHeading}</span>
                {joinBox}
              </div>
              {host && (
                <div className="panel stack">
                  <span className="k">Host</span>
                  <Link className="t1" href={host.href}>
                    {host.name}
                  </Link>
                  <span className="t2">Meet the regulars before you go.</span>
                </div>
              )}
              <div className="panel stack">
                <span className="k">New to Frequency?</span>
                <span className="t2">
                  Frequency is where people near you meet in person, again and again. RSVP as a guest, and the
                  confirmation email has a link to make your account. Your RSVP or ticket comes with you.
                </span>
              </div>
            </>
          }
        />
      </div>
    </div>
  )
}
