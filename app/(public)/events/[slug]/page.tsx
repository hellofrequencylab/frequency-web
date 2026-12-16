import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { localSearchTitle, searchDescription, eventSearchDescription } from '@/lib/discover-search-copy'
import { loadSeriesDates } from '@/lib/events/series-dates'
import { getPublicEventBySlug, getPublicEvents, getPublicCircleById, formatEventDateTime, hasEventEnded } from '@/lib/discover'
import { getEventEnrichment, EVENT_CATEGORIES } from '@/app/discover/events/_data'
import { getPublicEventVenue } from '@/lib/events/public-venue'
import { publicPageWhere } from '@/lib/events/visible-location'
import { SignInCta } from '@/components/discover/cards'
import { loadPublicJoinDoor } from '@/lib/events/public-join-door'
import { PublicJoinDoorBox, publicJoinHeading } from '@/components/events/public-join-door'
import { FqPublicEventBody } from '@/components/frequency/members/event/public-event-body'
import { loadPublicListedState } from '@/lib/events/public-listed-state'
import { ListedForOrganizer } from '@/components/events/listed-for-organizer'
import { ListingRemindMe } from '@/components/events/listing-remind-me'
import { UnclaimedListingNotice } from '@/components/events/unclaimed-listing-notice'
import { OG_SITE, SITE_NAME, BETA_CTA_LABEL, betaJoinHrefFor } from '@/lib/site'
import { formatEventDate } from '@/lib/utils'
import { formatTimeShort } from '@/lib/format-date'
import { buildGoogleCalendarUrl } from '@/components/events/add-to-calendar'
import { eventInstant, zoneAbbrev } from '@/lib/time/zone'
import { checkInWindowOpen } from '@/lib/events/checkin-window'
import { ZAP_AMOUNTS } from '@/lib/zaps'
import { JsonLd } from '@/components/json-ld'
import { ScrapeTrapLink } from '@/components/events/scrape-trap-link'
import { missingPageMetadata } from '@/lib/seo/not-found-metadata'
import { eventSchema, breadcrumbSchema } from '@/lib/jsonld'
import { publicEventIndexPlan, shareEventSeo } from '@/lib/events/series-seo'
import { getSeriesDisplayConfig } from '@/lib/events/series-config'

// Public share URL for an event (SCAN-636 / ADR-1440). Same ISR window and
// column-safe RPC as /discover/events/[slug]. Auth during render is a dynamic
// API and would void that window; signed-in members are rewritten to
// /events/<slug>/full (event-member-page.tsx) so RSVP and host tools stay
// on the existing page. This file lives outside (main) so the share URL
// is not voided by that layout's cookies()/headers() (SCAN-643).
export const revalidate = 3600

const readShareSeo = cache(shareEventSeo)
const readPublicVenue = cache(getPublicEventVenue)

export async function generateStaticParams() {
  const events = await getPublicEvents(200).catch(() => [])
  return events.map((e) => ({ slug: e.slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const event = await getPublicEventBySlug(slug)
  if (!event) return missingPageMetadata('Event not found')

  const [seo, { indexedOccurrences }, venue] = await Promise.all([
    readShareSeo(event.slug),
    getSeriesDisplayConfig(),
    readPublicVenue(event.slug),
  ])
  const localizedTitle = localSearchTitle(event.title, venue.area?.city ?? event.city)
  const ended = hasEventEnded({ ...event, time_zone: seo.timeZone })
  // SCAN-1567: the snippet says when and where, so each date of a series reads as its own page.
  const fallback = `Find the date, location and RSVP details for ${localizedTitle} on Frequency.`
  const description = searchDescription(
    eventSearchDescription({
      description: event.description,
      fallback,
      day: seo.facts.isAnchor ? null : formatEventDate(event.starts_at),
      city: venue.area?.city ?? event.city,
    }),
    fallback,
  )
  // A recurring event's occurrences share one name, so each indexed date carries its day in the title
  // (24 pages read "Circle Night · Frequency" on the live sitemap). The series anchor keeps the bare
  // name: its stored start is the first meeting, not the next one.
  const title = seo.facts.isAnchor ? localizedTitle : `${localizedTitle} · ${formatEventDate(event.starts_at)}`
  const ogTitle = `${title} · ${SITE_NAME}`
  // SCAN-1014 / ADR-1751: an unlisted event is a link, not a listing. The plan noindexes it and
  // omits the canonical; a public date still uses the past and series rules, with a self-canonical.
  const plan = publicEventIndexPlan({
    visibility: seo.visibility,
    ended,
    facts: seo.facts,
    indexedOccurrences,
  })
  return {
    title,
    description,
    ...(plan.canonical ? { alternates: { canonical: `/events/${event.slug}` } } : {}),
    ...(plan.robots ? { robots: plan.robots } : {}),
    openGraph: {
      ...OG_SITE,
      title: ogTitle,
      description,
      url: `/events/${event.slug}`,
      type: 'article',
    },
    twitter: { card: 'summary_large_image', title: ogTitle, description },
  }
}

export default async function PublicEventPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const event = await getPublicEventBySlug(slug)
  if (!event) notFound()

  // The exact venue for the JSON-LD (ADR-1743): published only when the host left the address
  // visible. getPublicEventVenue applies the flag server-side and returns no venue otherwise.
  // The join door (lib/events/public-join-door.ts): guest RSVP or guest ticket, decided with the
  // member page's own signed-out rules from cookie-free reads. Null when it could not be read, which
  // keeps the plain sign-up card below.
  // The host Circle's public row (SCAN-1276): linked by its slug, the address a reader lands on,
  // and not linked at all when the Circle is unlisted (public_circle_by_id returns nothing for it,
  // and /discover/circles/<id> would 404). A read error is the same as no row.
  // LIVE-3500: whether Frequency listed this for an organizer who has not claimed it (the member page's
  // LIVE-3252 rule). Read in parallel; a hosting Space (enrichment.host_space) means it has an owner.
  const [enrichment, venue, joined, seo, hostCircle, listedRaw] = await Promise.all([
    getEventEnrichment(slug),
    readPublicVenue(event.slug),
    loadPublicJoinDoor(event.id),
    readShareSeo(event.slug),
    event.circle_id ? getPublicCircleById(event.circle_id).catch(() => null) : Promise.resolve(null),
    loadPublicListedState(event.id),
  ])
  const listed = listedRaw && !enrichment?.host_space ? listedRaw : null
  const seriesDates = seo.visibility === 'public' && seo.series
    ? await loadSeriesDates({ ...seo.series, publicOnly: true })
    : []
  // Reuse the public route's resolver to enforce active Space and demo exclusions before linking.
  const upcomingDates = await Promise.all(seriesDates.map(async (date) => {
    if (date.isCurrent || !date.slug) return null
    const sibling = await getPublicEventBySlug(date.slug)
    if (!sibling || hasEventEnded(sibling)) return null
    return { href: `/events/${sibling.slug}`, label: formatEventDateTime(sibling.starts_at) }
  }))
  const hasEnded = hasEventEnded({ ...event, time_zone: enrichment?.time_zone ?? seo.timeZone })
  // The where-line (ADR-1744, owner-ruled 2026-10-14): the venue and street plus the city when the
  // host left the address visible, the city alone otherwise. Same server-side read as the JSON-LD,
  // so the visible page and the structured data agree, and a hidden venue never reaches the HTML.
  // SCAN-867: an event with no city of its own takes its host Space's city, and a visible address
  // kept only in the free-text line is shown (and published) as the venue.
  const city = venue.area?.city || event.city?.trim() || null
  const region = venue.area?.region ?? null
  const where = publicPageWhere({
    hide_address: venue.hide_address,
    venue: venue.venue,
    city,
    location: venue.venue?.location,
  })

  const structuredData = (
    <>
    <ScrapeTrapLink />
    <JsonLd
      data={[
        ...(seo.visibility === 'public' && !(hasEnded && seo.facts.isAnchor) ? [eventSchema({
          ...event,
          ...(enrichment ?? {}),
          city,
          region: enrichment?.region ?? region,
          hide_address: venue.hide_address,
          venue: venue.venue,
        })] : []),
        breadcrumbSchema([
          { name: 'Events', path: '/events' },
          { name: event.title, path: `/events/${event.slug}` },
        ]),
      ]}
    />
    </>
  )
  // LIVE-3500: a listing its organizer never claimed takes no RSVP here (LIVE-3252): the join box sends people
  // to the organizer's own page, as the member page does, instead of a guest form for someone else's event.
  const joinBox = listed ? (
    <ListedForOrganizer flat organizerName={listed.organizerName} sourceName={listed.sourceName} sourceUrl={listed.sourceUrl} remind={hasEnded ? null : <ListingRemindMe eventId={event.id} signedIn={false} />} />
  ) : joined ? (
    <PublicJoinDoorBox door={joined.door} eventId={event.id} slug={event.slug} />
  ) : null
  const signUpCard = (
    <SignInCta
      title={hasEnded ? 'Catch the next one' : `Want to be at ${event.title}?`}
      body={
        hasEnded
          ? 'This one has passed, but somewhere near you another circle is already deciding on the next. Find it, and be one of the faces the next person walks in and recognizes.'
          : where.exact
            ? "RSVP and you're expected: see who else is coming and let the host know to save you a seat."
            : "RSVP and you're expected: see who else is coming, get the exact venue, and let the host know to save you a seat."
      }
      action={BETA_CTA_LABEL}
      href={betaJoinHrefFor(`/events/${event.slug}`)}
    />
  )
  const host =
    event.circle_name && hostCircle?.slug
      ? { name: event.circle_name, href: `/discover/circles/${hostCircle.slug}` }
      : enrichment?.host_space
        ? { name: enrichment.host_space.name, href: `/spaces/${enrichment.host_space.slug}` }
        : null
  const mode = enrichment?.attendance_mode ?? 'in_person'
  const category = EVENT_CATEGORIES.find((c) => c.values.includes(enrichment?.category ?? 'gathering'))
  const kind = category ? category.nounSingular.charAt(0).toUpperCase() + category.nounSingular.slice(1) : 'Gathering'
  // The member page's header facts, read the same way (event-member-page.tsx): the stored wall clock in UTC parts
  // printed in UTC, the zone named once, and the countdown counted to the real instant (ADR-1150).
  const zone = enrichment?.time_zone ?? seo.timeZone ?? null
  const wall = (opts: Intl.DateTimeFormatOptions) => new Date(event.starts_at).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })
  const timeLine = `${formatTimeShort(event.starts_at, 'UTC')}${event.ends_at ? ` to ${formatTimeShort(event.ends_at, 'UTC')}` : ''} ${zoneAbbrev(event.starts_at, zone)}`.trim()
  const startsAtMs = eventInstant(event.starts_at, zone)?.getTime() ?? null
  const cancelled = !!enrichment?.is_cancelled
  // The venue's own name and street only when the host left the address visible (the same flag publicPageWhere
  // reads); otherwise the city alone and the hidden-address note, so a hidden venue never reaches the HTML.
  const place = venue.hide_address === false && venue.venue?.name
    ? {
        name: venue.venue.name,
        sub: [venue.venue.street, city].filter(Boolean).join(', ') || null,
        mapsHref: where.mapsHref,
      }
    : where.exact
      ? { name: where.line, sub: null, mapsHref: where.mapsHref }
      : { name: where.line, sub: 'The exact venue is shared with guests who RSVP', mapsHref: null }
  const isSeries = upcomingDates.some((date) => date !== null) || (event.recurrence_type ?? 'none') !== 'none' || !!event.parent_event_id
  const page = (
    <FqPublicEventBody
      structuredData={structuredData}
      rsvpLabel={listed && !hasEnded ? 'Remind me' : undefined}
      slug={event.slug}
      heroUrl={enrichment?.cover_url ?? null}
      heroFocus={enrichment?.cover_focus ?? null}
      modeLabel={mode === 'online' ? 'Online' : mode === 'hybrid' ? 'Hybrid' : 'In person'}
      online={mode === 'online'}
      kicker={[kind, event.circle_name].filter(Boolean).join(' · ')}
      title={event.title}
      status={
        cancelled ? (
          <span className="tag">This event was cancelled</span>
        ) : hasEnded ? (
          <span className="tag">This event has ended</span>
        ) : listed ? (
          // The organizer's door goes through sign-in to the member page's claim box, which emails the
          // claim link to the address already on file (claim-request-cta.tsx). The token never reaches this page.
          <UnclaimedListingNotice
            organizerName={listed.organizerName}
            sourceName={listed.sourceName}
            sourceUrl={listed.sourceUrl}
            claimHref={listed.claimable ? `/sign-in?next=${encodeURIComponent(`/events/${event.slug}#claim`)}` : null}
          />
        ) : null
      }
      dateDay={wall({ day: 'numeric' })}
      dateMonth={wall({ month: 'long' })}
      dateLine={wall({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
      timeLine={timeLine}
      place={place}
      hostedBy={host}
      seriesLine={isSeries ? 'Part of a recurring series' : null}
      countdown={
        cancelled || hasEnded
          ? null
          : {
              eventId: event.id,
              cancelled,
              checkInEnabled: enrichment?.check_in_enabled ?? true,
              startsAtMs,
              endsAtMs: eventInstant(event.ends_at, zone)?.getTime() ?? null,
              windowOpen: checkInWindowOpen(event.starts_at, event.ends_at, zone),
              signedIn: false,
              isGoing: false,
              alreadyCheckedIn: false,
              zaps: ZAP_AMOUNTS.event_attend,
            }
      }
      ended={hasEnded}
      cancelled={cancelled}
      going={joined?.going ?? null}
      joinHeading={listed ? 'How to join' : joined ? publicJoinHeading(joined.door) : 'RSVP'}
      joinBox={joinBox ?? signUpCard}
      joinHref={betaJoinHrefFor(`/events/${event.slug}`)}
      venuePoint={
        venue.venue?.lat != null && venue.venue?.lng != null ? { lat: venue.venue.lat, lng: venue.venue.lng } : null
      }
      about={
        event.description ??
        "A real-world gathering near you: a standing time, a handful of regulars, and a seat that gets noticed when it's empty."
      }
      calendar={
        cancelled || hasEnded
          ? null
          : {
              icsHref: `/events/${event.slug}/event.ics`,
              googleUrl: buildGoogleCalendarUrl({
                title: event.title,
                startsAt: event.starts_at,
                endsAt: event.ends_at,
                location: where.exact ? where.line : city,
                timeZone: zone,
              }),
            }
      }
      upcomingDates={upcomingDates.filter((date) => date !== null)}
    />
  )
  return page
}
