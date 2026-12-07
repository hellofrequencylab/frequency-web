// THE FACTS A MARKETPLACE CARD DRAWS (design_handoff_marketplace_redesign §3.1). Two batched reads
// for a page of Market items: who sells each one (name and picture, for the seller face) and whether
// the listing checks out on the page or is an inquiry (Message to buy).
//
// The checkout verdict mirrors the listing page exactly (app/(public)/market/[id]/page.tsx): a
// member listing never takes payment (canTakePayments, ADR-1709), and a Space listing takes payment
// only when its plan clears the payments gate with the storefront floor (spacePaymentsVerdict). The
// card only DISPLAYS the verdict; checkout re-checks it server side. FAIL-CLOSED: a Space whose
// verdict cannot be read shows Message to buy, never a Buy the checkout would refuse.
//
// Server-only.

import { sellerFaces, sellerNameKey } from './orders'
import { canTakePayments } from './selling'
import { spacePaymentsVerdict } from '@/lib/pricing/payments-gate'
import type { MarketItem } from './types'

export interface MarketSeller {
  name: string
  avatar: string | null
}

export interface MarketCardFacts {
  /** Keyed by product id. Absent when no name could be read. */
  sellers: Map<string, MarketSeller>
  /** Keyed by product id: true when the listing checks out on the page. */
  checkout: Map<string, boolean>
}

type Ref = Pick<MarketItem, 'id' | 'ownerKind' | 'ownerProfileId' | 'ownerSpaceId' | 'projected' | 'category'>

/** PURE: the checkout verdict for one item, given the Spaces that may take payment. */
export function itemChecksOut(p: Ref, payingSpaces: ReadonlySet<string>): boolean {
  if (p.projected) return true
  if (!canTakePayments(p.ownerKind)) return false
  if (p.ownerKind === 'platform') return true
  return !!p.ownerSpaceId && payingSpaces.has(p.ownerSpaceId)
}

export async function marketCardFacts(items: readonly Ref[]): Promise<MarketCardFacts> {
  const sellers = new Map<string, MarketSeller>()
  const checkout = new Map<string, boolean>()
  if (items.length === 0) return { sellers, checkout }

  const spaceIds = [...new Set(items.filter((p) => p.ownerKind === 'space' && p.ownerSpaceId).map((p) => p.ownerSpaceId as string))]

  const verdicts = await Promise.all(
    spaceIds.map(async (id) => [id, (await spacePaymentsVerdict(id, { also: 'space_storefront' })).ok] as const),
  )
  const paying = new Set(verdicts.filter(([, ok]) => ok).map(([id]) => id))
  for (const p of items) checkout.set(p.id, itemChecksOut(p, paying))

  const faces = await sellerFaces(
    items.map((p) => ({ kind: p.ownerKind, profileId: p.ownerProfileId, spaceId: p.ownerSpaceId })),
  )
  for (const p of items) {
    const s =
      p.ownerKind === 'platform'
        ? { name: 'Frequency', avatar: '/brand/frequency/frequency-icon-round.png' }
        : faces.get(sellerNameKey({ kind: p.ownerKind, profileId: p.ownerProfileId, spaceId: p.ownerSpaceId }))
    if (s) sellers.set(p.id, s)
  }
  return { sellers, checkout }
}
