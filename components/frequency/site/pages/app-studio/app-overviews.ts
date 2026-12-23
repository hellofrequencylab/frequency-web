import { appIds, appSlug, type ProductId } from '@/lib/apps/products'
import { stories, type AppId } from './app-stories'

export { stories, type AppId }

export type Links = {
  library: string
  planner: string
  map?: string
  launcher?: string
  entries?: Partial<Record<ProductId, string>>
  space?: {launcher:string; entries:Partial<Record<ProductId,string>>}
  demos?: Partial<Record<ProductId, string>>
  audit?: string
  externalNav?: boolean
  trial?: import('@/lib/apps/plan-rehearsal').ServerResult
}

export function hasOverview(id: ProductId): id is AppId {
  return appIds.includes(id)
}
export function findOverview(slug: string) {
  return appIds.find((id): id is AppId => hasOverview(id) && appSlug(id) === slug)
}

export function overviewUrl(id: AppId, standalone = false) {
  return (standalone ? '#about/' : '/build/apps/') + appSlug(id)
}

/** The app's real screen, photographed in the sample workspace with made-up people. */
export const screenUrl = (id: AppId) => '/brand/app-screens/' + id + '.webp'

export function relatedApps(id: AppId, related: ProductId[]) {
  const parents: Partial<Record<ProductId,AppId>> = {
    sales:'messages', housing:'market', loyal:'door', pass:'hunt', listen:'audio',
  }
  return [...new Set(related.map(key => parents[key] ?? key))]
    .filter(hasOverview).filter(key => key !== id).slice(0, 3)
}
