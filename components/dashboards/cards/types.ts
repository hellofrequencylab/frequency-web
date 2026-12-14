import type { ReactNode } from 'react'
import type { StaffRole } from '@/lib/core/staff-roles'
import type { WebRole } from '@/lib/core/roles'

/** What every dashboard card is handed (LIVE-3730). The card's gate in lib/dashboards/cards.ts has already
 *  passed; a card reads with the service role only what that gate covers. */
export interface CardContext {
  viewerId: string
  webRole: WebRole
  staffRole: StaffRole | null
}

/** A card panel: an async Server Component that renders one <Tile> (components/admin/dash) or nothing. */
export type CardPanel = (props: { ctx: CardContext }) => Promise<ReactNode>
