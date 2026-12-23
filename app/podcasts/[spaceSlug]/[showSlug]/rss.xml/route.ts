import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { assembleShowFeed } from '@/lib/airwaves/shows'
import { buildShowRssXml } from '@/lib/airwaves/rss'
import { SITE_URL } from '@/lib/site'

// Airwaves P3 — the PUBLIC podcast RSS feed (ADR-608). This lives at the top-level `app/podcasts/*`
// segment, OUTSIDE the `(main)` group, so it carries no app shell and (like `app/sites/*`) no auth
// gate. A podcast client (Apple, Spotify, Overcast) polls this URL with no cookie, so it MUST resolve
// for an anonymous request. There is no middleware in this repo, so nothing walls `/podcasts/*` off;
// after the anonymous Space check, `assembleShowFeed` is the next visibility check, which returns null for a missing / draft /
// private-feed Show (we 404 those identically, no existence leak).
//
// force-dynamic: the feed reads live rows every request (a new Episode must appear without a rebuild).
// The XML itself is built by the PURE `buildShowRssXml` (lib/airwaves/rss.ts); this handler only
// resolves the Space + feed and computes the absolute URLs the builder needs.
export const dynamic = 'force-dynamic'

/** No browser, proxy or CDN may keep a copy: a stored feed (or a stored "not found") would outlive a
 *  withdrawal or a republish. */
const NEVER_CACHED = { 'Cache-Control': 'no-store' }

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ spaceSlug: string; showSlug: string }> },
) {
  const { spaceSlug, showSlug } = await params

  const space = await getVisibleSpaceBySlug(spaceSlug, null)
  if (!space) return new Response('Not found', { status: 404, headers: NEVER_CACHED })

  const assembled = await assembleShowFeed(space.id, showSlug)
  if (!assembled) return new Response('Not found', { status: 404, headers: NEVER_CACHED })

  // A podcast app needs an absolute enclosure address. It is the media door on this site, which
  // rechecks the Episode on every download, so a copy of this feed held elsewhere cannot keep a
  // withdrawn Episode playable.
  const feed = {
    ...assembled,
    episodes: (assembled.episodes ?? []).map((ep) => ({
      ...ep,
      enclosure: { ...ep.enclosure, url: ep.enclosure.url.startsWith('/') ? `${SITE_URL}${ep.enclosure.url}` : ep.enclosure.url },
    })),
  }

  const showPageUrl = `${SITE_URL}/spaces/${spaceSlug}/podcasts/${showSlug}`
  const xml = buildShowRssXml(feed, {
    feedUrl: `${SITE_URL}/podcasts/${spaceSlug}/${showSlug}/rss.xml`,
    showPageUrl,
    episodeUrl: (ep) => `${showPageUrl}#${ep.recording.slug ?? ep.recording.id}`,
  })

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      // Every poll rechecks visibility, including a Space or episode withdrawn since the last poll.
      ...NEVER_CACHED,
    },
  })
}
