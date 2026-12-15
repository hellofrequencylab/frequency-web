import { notFound, redirect } from 'next/navigation'
import { getPublicEventBySlug, hasEventEnded } from '@/lib/discover'
import { getEventEnrichment } from '@/app/discover/events/_data'
import { getPublicEventVenue } from '@/lib/events/public-venue'
import { publicPageWhere } from '@/lib/events/visible-location'
import { loadPublicJoinDoor } from '@/lib/events/public-join-door'
import { PublicJoinDoorBox, publicJoinHeading } from '@/components/events/public-join-door'
import { formatTimeShort } from '@/lib/format-date'
import { zoneAbbrev } from '@/lib/time/zone'
import { SITE_CONTAINER } from '@/components/sites/site-chrome'

// AN EVENT ON THE WEBSITE ITSELF (LIVE-3879). A Space website's gatherings link to `/events/<slug>` on the
// site, and the visitor reads the event, RSVPs or buys a ticket there, without leaving for Frequency (owner
// ruling 2026-12-15: "membership and events functions stay on the site and don't bounce back to Frequency",
// after ADR-1723's "the website stands alone"). The join box is the public event page's own guest door
// (lib/events/public-join-door.ts): a guest RSVP or a guest ticket with an email, paid in the on-page form,
// attached to an account later by the proven address. Only the hosting Space's events are drawn here; an
// event another host runs is not this site's, so it goes to its own page.

/** Read the event and decide whether this site may show it. `null` when there is no such event. */
export async function readSiteEvent(spaceSlug: string, eventSlug: string) {
  const event = await getPublicEventBySlug(eventSlug)
  if (!event) return null
  const enrichment = await getEventEnrichment(event.slug)
  return { event, enrichment, own: enrichment?.host_space?.slug === spaceSlug }
}

export async function SiteEvent({
  spaceSlug,
  eventSlug,
  origin,
  siteBase,
  gatheringsHref,
  askHref = null,
}: {
  spaceSlug: string
  eventSlug: string
  /** Frequency's own origin, for the one link that has to live there: an event another host runs. */
  origin: string
  /** The path the site's links hang off: `` on the site's own host. */
  siteBase: string
  /** The site's gatherings page, where a visitor goes when this one has passed. */
  gatheringsHref: string | null
  /** The site's own way to write in (its Contact page, the page holding its form, else a mail link). When joining is not
   *  open, a visitor can still ask to hold a seat there, on the site (LIVE-3909). */
  askHref?: string | null
}) {
  const read = await readSiteEvent(spaceSlug, eventSlug)
  if (!read) notFound()
  const { event, enrichment, own } = read
  if (!own) redirect(`${origin}/events/${event.slug}`)

  const [venue, joined] = await Promise.all([getPublicEventVenue(event.slug), loadPublicJoinDoor(event.id)])
  const zone = enrichment?.time_zone ?? null
  const ended = hasEventEnded({ ...event, time_zone: zone })
  const city = venue.area?.city || event.city?.trim() || null
  const where = publicPageWhere({ hide_address: venue.hide_address, venue: venue.venue, city, location: venue.venue?.location })
  // The stored wall clock is printed in UTC parts with the zone named once, as the public event page does.
  const start = new Date(event.starts_at)
  const wall = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC' }).format(start)
  const day = wall({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  const month = wall({ month: 'short' })
  const dayNum = wall({ day: 'numeric' })
  const time = `${formatTimeShort(event.starts_at, 'UTC')}${event.ends_at ? ` to ${formatTimeShort(event.ends_at, 'UTC')}` : ''} ${zoneAbbrev(event.starts_at, zone)}`.trim()
  const paragraphs = (event.description ?? '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  const here = `${siteBase}/events/${event.slug}`

  return (
    <article className={`${SITE_CONTAINER} pb-16 pt-28 sm:pb-24`} data-site-event={event.slug}>
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          <div className="flex items-start gap-6">
            {/* The date stone (the design system's EventCard): an arch, the month in the accent, the day in the display face. */}
            <div className="hs-event-stone flex w-16 shrink-0 flex-col items-center bg-primary-bg pb-3 pt-4 text-center" aria-hidden="true">
              <span className="text-meta font-medium uppercase text-primary-strong">{month}</span>
              <span className="hs-event-stone-day font-display text-3xl leading-none">{dayNum}</span>
            </div>
            <div>
              <p className="hs-eyebrow">{day}</p>
              <h1 className="hs-h2 mt-3">{event.title}</h1>
            </div>
          </div>
          <dl className="mt-8 space-y-3 text-body">
            <div>
              <dt className="sr-only">When</dt>
              <dd>{time}</dd>
            </div>
            {where.line && (
              <div>
                <dt className="sr-only">Where</dt>
                <dd>
                  {where.mapsHref ? (
                    <a href={where.mapsHref} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                      {where.line}
                    </a>
                  ) : (
                    where.line
                  )}
                </dd>
              </div>
            )}
          </dl>
          {paragraphs.length > 0 && (
            <div className="mt-10 max-w-prose space-y-4 text-body">
              {paragraphs.map((p, i) => (
                <p key={i} className="whitespace-pre-line">{p}</p>
              ))}
            </div>
          )}
        </div>
        <aside data-site-checkout="" className="hs-event-join h-fit space-y-4 rounded-card border border-border bg-surface p-6" aria-label="Join">
          {ended ? (
            <>
              <h2 className="hs-h4">This one has passed</h2>
              {gatheringsHref && (
                <a href={gatheringsHref} className="font-medium underline underline-offset-4">
                  See what is on next
                </a>
              )}
            </>
          ) : joined ? (
            <>
              <h2 className="hs-h4">{publicJoinHeading(joined.door)}</h2>
              <PublicJoinDoorBox
                door={joined.door}
                eventId={event.id}
                slug={event.slug}
                signInHref={`${origin}/auth/site-login?slug=${encodeURIComponent(spaceSlug)}&next=${encodeURIComponent(here)}`}
                nextHref={gatheringsHref}
                askHref={askHref}
                onSite
              />
            </>
          ) : (
            <>
              <p className="text-body-sm text-muted">Joining opens soon.</p>
              {askHref && <a href={askHref} className="font-medium underline underline-offset-4">Ask to hold a seat</a>}
            </>
          )}
        </aside>
      </div>
    </article>
  )
}
