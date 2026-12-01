import { CommerceLastVisited } from '@/components/marketplace/commerce-last-visited'
import { JsonLd } from '@/components/json-ld'
import { breadcrumbSchema, eventsListingSchema } from '@/lib/jsonld'
import { pageContentMetadata } from '@/lib/page-content'
import { getEventsIndexData, CONTENT_FALLBACK } from './index-data'
import { FqEventsBody } from '@/components/frequency/members/events/events-body'
import { ScrapeTrapLink } from '@/components/events/scrape-trap-link'

// EVENTS — the one events home, for members and for the commerce hub alike. The hub's Events tab
// links here and the old /marketplace/events twin 308-redirects here (ADR-866; it rendered this
// exact surface on this exact data and already canonicaled here). The shared composition lives in
// components/frequency/members/events/events-body.tsx, topped by the member
// action cluster (New Event always; Manage + My drafts only once they have added an event). What's
// unique to this canonical home is the JSON-LD below. No business logic is duplicated. No em or en
// dashes.

// Operator-set title/description also drive <title> + og/twitter cards (PX.2). Kept on /events so the
// URL keeps its SEO — the surface swap does not touch the page's metadata.
/** The ItemList's length: the soonest events, the most the grid itself draws (ROW_CAP). */
const LISTING_LD_CAP = 60

export function generateMetadata() {
  return pageContentMetadata('/events', CONTENT_FALLBACK)
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    category?: string
    format?: string
    date?: string
    price?: string
    energy?: string
    spots?: string
    near?: string
    sort?: string
    /** The Frequency body's view (list | calendar; an old `map` opens the map lightbox) and the calendar's month (YYYY-MM).
     *  DAWN ignores both. */
    view?: string
    month?: string
    /** The library's length (SCAN-975), and the map lightbox (`map=1`). DAWN ignores both. */
    show?: string
    map?: string
  }>
}) {
  const sp = await searchParams
  const data = await getEventsIndexData(sp)


  // JSON-LD for the self-canonical /events home (the one events URL; the structured data lives on
  // the canonical). A BreadcrumbList (Home ->
  // Events) plus an ItemList of the upcoming events, each a nested Event node pointing at its canonical
  // /events/<slug> page. PRIVACY (ADR-186): no venue location is emitted — name + startDate + url +
  // status only. The public events query in getEventsIndexData runs unconditionally, so a signed-out
  // crawler still receives the public event list here, capped at the soonest LISTING_LD_CAP (PERF-006: the
  // whole list cost about 37 KB, twice over, in every /events response; the sitemap carries every event).
  const jsonLd = [
    breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Events', path: '/events' },
    ]),
    eventsListingSchema(data.sortedEvents.slice(0, LISTING_LD_CAP), 'Upcoming events near you'),
  ]

  // THE MARKETPLACE COOKIE IS STAMPED HERE, NOT IN A LAYOUT (LIVE-243), and only on the
  // COMMERCE FACE. Classifieds, Housing and Market each stamp it from a subtree layout,
  // because every path under them is a commerce path. Events is not: it is also one of the
  // four member nouns with its own rail row, so a layout would tell /marketplace "you were
  // last in the Marketplace" for a member who only ever opened Events from the rail, and
  // then send them to a paid-only filter they never asked for. `price=paid` is what the area
  // nav links to, so this stamps exactly the visits that arrived through the Marketplace.
  const onCommerceFace = sp.price === 'paid'

  return (
    <>
      <JsonLd data={jsonLd} />
      <ScrapeTrapLink />
      {onCommerceFace && <CommerceLastVisited surface="events" />}
      {/* THE DESIGN SWITCH (ADR-1737): build-time, so DAWN's tree is untouched when it is off. */}
      {(
        <FqEventsBody data={data} params={sp} />
      )}
    </>
  )
}
