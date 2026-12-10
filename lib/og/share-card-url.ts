import { SITE_NAME, SITE_URL } from '@/lib/site'

// ── WHERE A PAGE'S OWN SHARE CARD LIVES (SCAN-1612) ──────────────────────────────────────────────
//
// One card route, app/cards/opengraph-image/[...key]/route.tsx, draws the card for every page whose
// segment has no opengraph-image file of its own: a page of a Space, a funnel page, a topic, a city.
// ONE function carries the rasteriser for all of them, instead of a card file per segment (each of which
// would hand sharp to every page beneath it, see scripts/check-og-trace.mjs).
//
// ⚠️ A LEAF MODULE. Pages import it for their metadata, so it must never import the card renderer, sharp
// or next/og (lib/og/content-type.ts tells the same story for the MIME type).

const CARD_BASE = `${SITE_URL}/cards/opengraph-image`

/** The card's absolute URL. `key` is slash-separated path parts: "space/hq/book", "page/pricing". */
function shareCardUrl(key: string): string {
  const parts = key
    .split('/')
    .filter(Boolean)
    .map((p) => encodeURIComponent(p))
  return `${CARD_BASE}/${parts.join('/')}`
}

/** `openGraph.images` for a page's own card. Spread `twitterCardImages` into the X block with it, or X
 *  shows the root card's twitter-image beside a different OpenGraph card. */
export function shareCardImages(key: string, alt?: string) {
  return [{ url: shareCardUrl(key), width: 1200, height: 630, alt: alt ?? SITE_NAME }]
}

/** `twitter.images` for the same card. */
export function twitterCardImages(key: string): string[] {
  return [shareCardUrl(key)]
}
