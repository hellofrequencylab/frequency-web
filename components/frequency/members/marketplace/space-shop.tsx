import Image from 'next/image'
import { EmptyState } from '@/components/ui/empty-state'
import '@/app/themes/active/members-market'
import type { ProductRating } from '@/lib/commerce/reviews'
import type { MarketCardFacts } from '@/lib/commerce/market-cards'
import { marketGroupForKind, MARKET_GROUPS, type MarketGroup, type MarketItem } from '@/lib/commerce/types'
import { FqItemGrid, type FqGridSection } from './item-grid'
import { marketCard } from './market-card'

// THE SPACE SHOP TAB BODY (design_handoff_marketplace_redesign §3.7). Under the Space's own identity
// header and tab row (the (profile) layout), the optional storefront banner and then Products,
// Services and Tickets in the Marketplace's own cards. No area bar, no spotlight, no tools row: one
// seller's shelf. The Space keeps its own canvas, so the Marketplace's sand backdrop is off here.

const GROUP_LABEL: Record<MarketGroup, string> = { products: 'Products', services: 'Services', tickets: 'Tickets' }

export function FqSpaceShopBody({
  items,
  facts,
  ratings,
  verified,
  banner,
}: {
  items: MarketItem[]
  facts: MarketCardFacts
  ratings: Map<string, ProductRating>
  /** Every item shares the Space's verification. */
  verified: boolean
  banner: { url: string; focus: string } | null
}) {
  const ctx = {
    ratings,
    verified: new Map(items.map((p) => [p.id, verified])),
    founding: new Map<string, boolean>(),
    ...facts,
  }
  // One seller: the face on every card would repeat the header above it.
  const sections: FqGridSection[] = MARKET_GROUPS.map((g) => ({
    title: GROUP_LABEL[g],
    items: items.filter((p) => marketGroupForKind(p.productKind) === g).map((p) => ({ ...marketCard(p, ctx), seller: null })),
  })).filter((s) => s.items.length > 0)

  return (
    <div className="fqm-market mk-shop">
      {banner ? (
        <div className="mk-shop-banner">
          <Image fill src={banner.url} alt="" style={{ objectPosition: banner.focus }} sizes="(min-width:768px) 72rem, 100vw" preload />
        </div>
      ) : null}
      {sections.length === 0 ? (
        <EmptyState title="Nothing here yet." description="This shop has no items listed right now. Check back soon." />
      ) : (
        <FqItemGrid sections={sections} placeholder="Search this shop" tools={false} />
      )}
    </div>
  )
}
