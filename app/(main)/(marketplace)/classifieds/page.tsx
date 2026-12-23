import { getMyProfileId } from '@/lib/auth'
import { countListings, listListings, listSavedClassifiedIds, listSavedClassifieds, LISTING_KINDS, type ListingKind } from '@/lib/marketplace'
import { resolvePageContent, pageContentMetadata } from '@/lib/page-content'
import { listMyListings } from '@/lib/marketplace/my-listings'
import { coarseCoords } from '@/lib/listings-shared/coarse-coords'
import { showCount, showMoreHref } from '@/lib/marketplace/show-more'
import { YourListings } from '@/components/market/your-listings'
import { FqClassifiedsBody } from '@/components/frequency/members/marketplace/marketplace-body'

// Classifieds (ADR-596) — the peer trade board (offer / free / lend / request), connect-only, no fees.
// Hero-led (the site PhotoHero grammar) + a stats band. Operator-editable header content (ADR-180).

const CONTENT_FALLBACK = {
  title: 'Classifieds',
  description: 'Swap, give, lend, and find things with people near you. No fees, no in-app payment, just neighbors helping out. Arrange the handoff offline.',
}

// Same posture as the Frequency Store index (app/(main)/(marketplace)/store/page.tsx:19-23): no /discover twin
// exists for Classifieds, and this kind-filtered board is not the SEO surface — the individual
// /classifieds/<id> pages are (self-canonical, Product schema, and the ones app/sitemap.ts
// advertises). So the index is noindexed but still FOLLOWED, letting crawlers walk through to the
// indexable listing pages. It stays out of the robots.ts DISALLOW list for exactly the reason noted
// there: a blanket "/classifieds" rule would deindex the listing pages too. The rest of the head
// (title, description, canonical, og/twitter) still comes from the operator-editable page content.
export async function generateMetadata() {
  const meta = await pageContentMetadata('/classifieds', {
    title: 'Classifieds',
    description: 'Swap, give, lend, and find things with people near you. No fees, just neighbors.',
  })
  return { ...meta, robots: { index: false, follow: true } }
}
export const dynamic = 'force-dynamic'


const STEP = 60

export default async function ClassifiedsPage({ searchParams }: { searchParams: Promise<{ kind?: string; saved?: string; show?: string }> }) {
  const { kind, saved, show: rawShow } = await searchParams
  const activeKind = LISTING_KINDS.some((k) => k.key === kind) ? (kind as ListingKind) : null

  const { body, ctaLabel, ctaHref } = await resolvePageContent('/classifieds', CONTENT_FALLBACK)
  const profileId = await getMyProfileId()
  const savedOnly = saved === '1' && !!profileId
  const show = showCount(rawShow, STEP)
  // The kind narrows in the database, so a kind with few listings is never lost behind a full first page.
  // The find pill filters what is loaded; one extra row answers "is there more".
  const [found, stats] = await Promise.all([
    savedOnly && profileId ? listSavedClassifieds(profileId) : listListings({ kind: activeKind, limit: show + 1 }),
    countListings(),
  ])
  const listings = savedOnly ? found : found.slice(0, show)
  const savedIds = savedOnly ? listings.map((l) => l.id) : profileId ? [...(await listSavedClassifiedIds(profileId, listings.map((l) => l.id)))] : []
  const mine = profileId ? await listMyListings(profileId, 'classifieds') : []

  return (
    <>
    <FqClassifiedsBody
      listings={listings.map((l) => ({
        id: l.id,
        title: l.title,
        kind: l.kind,
        priceNote: l.price_note,
        image: l.images?.[0] ?? null,
        seller: l.author?.display_name ?? null,
        place: l.neighborhood ?? l.city ?? null,
        description: l.description,
        // Rounded: a board map shows the area, never the spot (lib/listings-shared/coarse-coords.ts).
        ...(coarseCoords(l.latitude, l.longitude) ?? { lat: null, lng: null }),
        category: l.category,
        createdAt: l.created_at,
        unclaimed: !!l.seededUnclaimed,
      }))}
      activeKind={savedOnly ? null : activeKind}
      savedIds={savedIds}
      savedOnly={savedOnly}
      moreHref={savedOnly ? null : showMoreHref('/classifieds', { kind: activeKind ?? undefined }, show, STEP, found.length > show)}
      signedIn={!!profileId}
      subtitle="Meet up to swap. No in-app payment."
      stats={stats}
      intro={{ body: body ?? null, ctaLabel: ctaLabel ?? null, ctaHref: ctaHref ?? null }}
    />
    <YourListings listings={mine} />
    </>
  )
}
