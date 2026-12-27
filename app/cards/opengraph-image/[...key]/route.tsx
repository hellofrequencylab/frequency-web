import { stageCardResponse } from '@/lib/og/stage-card'
import { spaceCardResponse } from '@/lib/og/space-card'
import { PAGE_CARDS, isPageCardSlug } from '@/lib/og/page-cards'
import { SITE_NAME, SITE_TAGLINE, SITE_URL } from '@/lib/site'
import { getTopicalChannelBySlug } from '@/lib/discover'
import { houseProgramByChannel } from '@/lib/programs/house-programs'
import { getFunnelConfig } from '@/lib/marketing/funnel-config'
import { COMPARISONS, comparisonCopy } from '@/lib/marketing/comparisons'
import { loadCoursePage } from '@/lib/courses/course-page'
import { LIBRARY_NAME } from '@/lib/courses/tracks'
import { getCategoryBySlug, getCityCategoryHub } from '@/app/discover/events/_data'

// ── ONE CARD ROUTE FOR EVERY PAGE WITHOUT A SEGMENT CARD (SCAN-1612) ────────────────────────────────
//
//   /cards/opengraph-image/space/<slug>/<page>   a page of a Space (Book, Calendar, Shop, a custom page)
//   /cards/opengraph-image/page/<slug>           a funnel or marketing page (lib/og/page-cards.ts)
//   /cards/opengraph-image/topic/<slug>          a Topic (/discover/topics/<slug>)
//   /cards/opengraph-image/for/<niche>           a /for/<niche> door
//   /cards/opengraph-image/city/<city>/<cat>     a city x practice hub (/discover/events/in/<city>/<cat>)
//   /cards/opengraph-image/vs/<slug>             a comparison page (/vs/<slug>)
//   /cards/opengraph-image/course/<slug>         a course in the library (/courses/<slug>)
//
// Each entity kind reads the same loader its page reads, so the card can never say what the page does not.
//
// A plain route, not a metadata file, so it hands the rasteriser to no page (scripts/check-og-trace.mjs
// counts what a card file passes down); the folder name keeps it on that gate's list of card routes,
// which must carry sharp. Pages name it through lib/og/share-card-url.ts.
//
// An unknown key gets the general Frequency card rather than a 404: a previewer that meets a 404 shows a
// bare link, and the general card is the honest answer for a page with nothing of its own.

export const runtime = 'nodejs'

const SAFE = /^[a-z0-9][a-z0-9-]{0,80}$/

const P = '/brand/frequency/photos'
const S = '/images/site'

/** One photo per /for door, so the nine doors do not share one picture. */
const NICHE_PHOTOS: Record<string, string> = {
  'coaches-and-healers': `${P}/boc-small-circle.jpg`,
  studios: `${P}/day-park-yoga.jpg`,
  'event-hosts': `${P}/boc-beach-sound-bath.jpg`,
  venues: `${P}/night-string-lights-web.jpg`,
  nonprofits: `${P}/boc-group-hug.jpg`,
  networks: `${P}/boc-circle-sunset.jpg`,
  'local-businesses': `${S}/lab-storefront.jpg`,
  'clubs-and-groups': `${S}/outdoor-group.jpg`,
  'spiritual-community': `${S}/kirtan-song-circle.jpg`,
}

function absolute(url: string | null | undefined, fallback: string): string {
  if (!url) return `${SITE_URL}${fallback}`
  return url.startsWith('/') ? `${SITE_URL}${url}` : url
}

function clip(text: string | null | undefined, max = 110): string | null {
  if (!text) return null
  const t = text.trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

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

  if (kind === 'topic' && a && parts.length === 2) {
    const channel = await getTopicalChannelBySlug(a).catch(() => null)
    if (!channel) return generalCard()
    // A house Program shares as a Program, not a Topic (ADR-2041: Programs stay in Channels, labelled).
    return stageCardResponse({
      kicker: houseProgramByChannel(channel.slug) ? 'Program' : 'Topic',
      title: channel.name,
      line: clip(channel.description) ?? `Circles and events on ${SITE_NAME}`,
      cta: 'Explore',
      coverUrl: absolute(channel.cover_image, `${P}/gathering-05.jpg`),
    })
  }

  if (kind === 'for' && a && parts.length === 2) {
    const config = getFunnelConfig(a)
    if (!config) return generalCard()
    return stageCardResponse({
      kicker: config.hero.eyebrow,
      title: config.hero.h1,
      line: config.hero.seoTitle ?? null,
      cta: 'Start free',
      coverUrl: `${SITE_URL}${NICHE_PHOTOS[a] ?? `${P}/gathering-05.jpg`}`,
    })
  }

  if (kind === 'city' && a && b && parts.length === 3) {
    const cat = getCategoryBySlug(b)
    const hub = cat ? await getCityCategoryHub(a, b).catch(() => null) : null
    if (!cat || !hub) return generalCard()
    const count = hub.events.length
    const cover = hub.events.find((e) => e.cover_url)?.cover_url ?? null
    return stageCardResponse({
      kicker: 'Find your people',
      title: `${cat.label} in ${hub.city}`,
      line: `${count} upcoming ${count === 1 ? cat.nounSingular : cat.noun}`,
      cta: 'See dates',
      coverUrl: absolute(cover, `${P}/gathering-07.jpg`),
    })
  }

  if (kind === 'vs' && a && parts.length === 2) {
    const comparison = COMPARISONS.find((c) => c.slug === a)
    if (!comparison) return generalCard()
    const copy = comparisonCopy(comparison)
    return stageCardResponse({
      kicker: 'Compare',
      title: copy.ogTitle,
      line: 'How the two differ, and when each one fits.',
      cta: 'Read',
      coverUrl: `${SITE_URL}${S}/community-dinner.jpg`,
    })
  }

  if (kind === 'course' && a && parts.length === 2) {
    const page = await loadCoursePage(a).catch(() => null)
    if (!page) return generalCard()
    return stageCardResponse({
      kicker: LIBRARY_NAME,
      title: page.view.title,
      line: clip(page.view.summary),
      cta: 'Start',
      coverUrl: absolute(page.view.image, `${P}/boc-writing-cushions.jpg`),
    })
  }

  return generalCard()
}
