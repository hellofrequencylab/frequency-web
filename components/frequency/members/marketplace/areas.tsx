import Link from 'next/link'
import { FqMarketHeader, type FqAreaDoor } from './area-nav'
import {
  AREA_LABEL,
  AREA_PREFIX,
  browsableAreas,
  isMarketplaceOperator,
  marketplaceVisibility,
  type MarketArea,
} from '@/lib/marketplace/visibility'

import { FqIcon, type FqIconName } from '@/components/frequency/icon'

// The Marketplace's doors (design_handoff_marketplace_redesign §2): the areas THIS viewer may browse
// (browsableAreas, the same read both commerce navs use), in the design's order, plus Events. An
// operator looking at an area members cannot see gets one reward-tone bar saying so (requirement 11).

const ICON: Record<string, FqIconName> = { makers: 'space', events: 'ticket', market: 'tag', housing: 'home', shop: 'gem' }
const ORDER = ['makers', 'events', 'market', 'housing', 'shop']

/** The Events door. Tickets are bought on the event page (Daniel's call pending, design §10.1). */
export const EVENTS_DOOR_HREF = '/events?price=paid'

export async function FqMarketAreas() {
  const areas = await browsableAreas()
  const doors: FqAreaDoor[] = [
    ...areas.map((a) => ({ key: a as string, href: AREA_PREFIX[a], label: AREA_LABEL[a], icon: ICON[a] })),
    { key: 'events', href: EVENTS_DOOR_HREF, label: 'Events', icon: ICON.events },
  ].sort((x, y) => ORDER.indexOf(x.key) - ORDER.indexOf(y.key))
  if (doors.length < 2) return null
  return <FqMarketHeader doors={doors} />
}

export async function FqHiddenAreaNote({ area }: { area: MarketArea }) {
  const [vis, operator] = await Promise.all([marketplaceVisibility(), isMarketplaceOperator()])
  if (vis[area] || !operator) return null
  return (
    <div className="mk-op" role="status">
      <FqIcon name="shield" />
      <span>{AREA_LABEL[area]} is hidden from members. Only operators can see it.</span>
      <Link href="/admin/marketplace">Visibility settings</Link>
    </div>
  )
}
