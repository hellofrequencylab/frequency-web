import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { setActiveSpace } from '@/lib/spaces/active-space'
import { readStorefrontConfig } from '@/lib/spaces/storefront'
import { isConsoleSpaceType } from '@/lib/spaces/types'
import { spaceFunctionDef, spaceFunctionEnabled } from '@/lib/spaces/functions'
import { listPublicSpaceCatalog } from '@/lib/commerce/products'
import { withJourneySalesHref } from '@/lib/journeys/listing-href'
import { productRatingsFor } from '@/lib/commerce/reviews'
import { marketCardFacts } from '@/lib/commerce/market-cards'
import { FqSpaceShopBody } from '@/components/frequency/members/marketplace/space-shop'
import { spaceProfileMetadata } from '@/lib/spaces/profile-metadata'

// THE PUBLIC SPACE SHOP TAB (ADR-596). The member-facing storefront: this Space's active catalog grouped
// by type (Products / Services / Tickets) in the Marketplace's cards (FqSpaceShopBody). Identity Hero + tab chrome come from the (profile) layout; this
// is the body. DOUBLE-GATED: the nav (profile-nav.ts) only HIDES the tab when unpublished, but the /shop
// URL is still directly reachable, so this route also refuses it when the storefront is not published.
// Reads the PUBLIC catalog (status='active' only), never the console reader (which leaks drafts).

// Its OWN canonical + title. Without this the tab inherits the Space ROOT's metadata and declares
// itself a duplicate of a page it is not (FINALIZE-PLAN §9.5).
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  return spaceProfileMetadata(slug, {
    segment: 'shop',
    label: 'Shop',
    describe: (brandName) => `Products, services, and tickets from ${brandName}.`,
  })
}

export default async function SpaceShopTabPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) notFound()
  setActiveSpace(space)

  // Double-gate: the nav hides the tab when unpublished, but the /shop URL is still directly reachable,
  // so refuse it here when the storefront is not published, the Space is not a Shop-capable type, OR the
  // `shop` FEATURE itself is turned off (matches the write-side isConsoleSpaceType + spaceFunctionAccess
  // gates — defense in depth). Without the feature check, turning Shop off in the Module Manager left the
  // public storefront live. The feature switch is a per-Space on/off (not a per-viewer role), so gate on
  // spaceFunctionEnabled, not the role-aware spaceFunctionAccess.
  const storefront = readStorefrontConfig(space.preferences)
  const shopDef = spaceFunctionDef('shop')
  const shopEnabled = shopDef ? spaceFunctionEnabled(space, shopDef) : true
  if (!storefront.published || !isConsoleSpaceType(space.type) || !shopEnabled) notFound()

  const items = await withJourneySalesHref(await listPublicSpaceCatalog(space.id))
  // Trust & Safety (Phase 8): aggregate ratings per item (batch); every item shares this Space's
  // verification, so the badge is derived once from the Space type (a Business/nonprofit page = verified).
  // The card facts (Buy or Message to buy) are the Market's own verdict, so the two never disagree.
  const [ratings, facts] = await Promise.all([productRatingsFor(items.map((p) => p.id)), marketCardFacts(items)])

  return (
    <FqSpaceShopBody
      items={items}
      facts={facts}
      ratings={ratings}
      verified={isConsoleSpaceType(space.type)}
      banner={storefront.bannerUrl ? { url: storefront.bannerUrl, focus: storefront.bannerFocus } : null}
    />
  )
}
