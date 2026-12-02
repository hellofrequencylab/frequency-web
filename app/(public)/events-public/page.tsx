import '@/app/themes/active/kit-members'
import '@/app/themes/active/members-shell'
import { CommerceLastVisited } from '@/components/marketplace/commerce-last-visited'
import { JsonLd } from '@/components/json-ld'
import { FqEventsBody } from '@/components/frequency/members/events/events-body'
import { ScrapeTrapLink } from '@/components/events/scrape-trap-link'
import { breadcrumbSchema, eventsListingSchema } from '@/lib/jsonld'
import { pageContentMetadata } from '@/lib/page-content'
import { getEventsIndexData, CONTENT_FALLBACK } from '@/app/(main)/events/index-data'

// THE SIGNED-OUT /events, IN THE LIGHT PUBLIC FRAME (PERF-045; owner card 2026-12-02, "Light shell for
// signed-out /events"). proxy.ts rewrites a signed-out /events here, so the address stays /events and the
// canonical, title and JSON-LD match the member page's. Same body, same data read, same wrapper the
// (main) layout's publicChrome() drew for this visitor. What changes is the frame: this group's layout is
// SiteShell alone, so a phone no longer downloads the member shell's ~850 KB of eager script (rails,
// launchers, toasts) to read a list of events it could never use signed out. Members keep app/(main)/events.

// The same cap as app/(main)/events/page.tsx (PERF-006): the soonest 60 events, not every one.
const LISTING_LD_CAP = 60

export function generateMetadata() {
  return pageContentMetadata('/events', CONTENT_FALLBACK)
}

export default async function EventsPublicPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const sp = await searchParams
  const data = await getEventsIndexData(sp)
  // The Marketplace cookie, exactly as app/(main)/events/page.tsx stamps it (LIVE-243).
  const onCommerceFace = sp.price === 'paid'
  // NO ViewerProvider here (PERF-046). Nothing in the events body reads useViewer, and the provider's
  // module (components/layout/viewer-chrome.tsx) drags the user menu, mega menu, nav registry and Studio
  // draft code (~350 KB of source this frame does not otherwise load) onto every signed-out phone, plus
  // a /api/viewer fetch.
  const jsonLd = [
    breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Events', path: '/events' },
    ]),
    eventsListingSchema(data.sortedEvents.slice(0, LISTING_LD_CAP), 'Upcoming events near you'),
  ]

  return (
    <>
      <JsonLd data={jsonLd} />
      <ScrapeTrapLink />
      {onCommerceFace && <CommerceLastVisited surface="events" />}
      {/* `.fqm-public-view` (members-shell.css) is the page under the fixed site header (SCAN-912). */}
      <div data-kit="members" data-theme="commons" data-energy="flow" className="fqm-public-view">
        <FqEventsBody data={data} params={sp} />
      </div>
    </>
  )
}
