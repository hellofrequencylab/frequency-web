import type { DestinationId } from '@/lib/apps/products'
import type { AppId } from '../app-studio/app-stories'
import { illustrated } from './illustration'

// Built-in tools and folded features have no drawing of their own, so each borrows the closest app's.
// One table, so an app looks the same on /tools, My apps, the library and every app page.
const borrowed: Partial<Record<DestinationId, AppId>> = {
  chat: 'messages', sales: 'messages', academy: 'learn', matrix: 'chart', match: 'network',
  team: 'staff', home: 'web', money: 'insight', billing: 'insight', publishing: 'program',
  orders: 'shop', listen: 'audio', media: 'audio', housing: 'market', pass: 'hunt', loyal: 'cards',
}

/** The drawing for an app or built-in tool, or null when there is none. */
export function artFor(id: DestinationId): AppId | null {
  if ((illustrated as string[]).includes(id)) return id as AppId
  return borrowed[id] ?? null
}
