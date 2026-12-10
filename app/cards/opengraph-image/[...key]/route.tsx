import { stageCardResponse } from '@/lib/og/stage-card'
import { spaceCardResponse } from '@/lib/og/space-card'
import { PAGE_CARDS, isPageCardSlug } from '@/lib/og/page-cards'
import { SITE_NAME, SITE_TAGLINE, SITE_URL } from '@/lib/site'

// ── ONE CARD ROUTE FOR EVERY PAGE WITHOUT A SEGMENT CARD (SCAN-1612) ────────────────────────────────
//
//   /cards/opengraph-image/space/<slug>/<page>   a page of a Space (Book, Calendar, Shop, a custom page)
//   /cards/opengraph-image/page/<slug>           a funnel or marketing page (lib/og/page-cards.ts)
//
// A plain route, not a metadata file, so it hands the rasteriser to no page (scripts/check-og-trace.mjs
// counts what a card file passes down); the folder name keeps it on that gate's list of card routes,
// which must carry sharp. Pages name it through lib/og/share-card-url.ts.
//
// An unknown key gets the general Frequency card rather than a 404: a previewer that meets a 404 shows a
// bare link, and the general card is the honest answer for a page with nothing of its own.

export const runtime = 'nodejs'

const SAFE = /^[a-z0-9][a-z0-9-]{0,80}$/

function generalCard(): Promise<Response> {
  return stageCardResponse({ kicker: SITE_TAGLINE, title: SITE_NAME, line: 'A place to be human.', cta: 'Join' })
}

export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params
  const parts = (key ?? []).map((p) => decodeURIComponent(p).toLowerCase())
  if (parts.length === 0 || !parts.every((p) => SAFE.test(p))) return generalCard()
  const [kind, a, b] = parts

  if (kind === 'space' && a && parts.length <= 3) {
    return spaceCardResponse(a, b ?? null)
  }

  if (kind === 'page' && a && parts.length === 2 && isPageCardSlug(a)) {
    const card = PAGE_CARDS[a]
    return stageCardResponse({
      kicker: card.kicker,
      title: card.title,
      line: card.line,
      cta: card.cta,
      coverUrl: `${SITE_URL}${card.photo}`,
    })
  }

  return generalCard()
}
