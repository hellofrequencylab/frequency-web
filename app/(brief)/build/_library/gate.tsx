import 'server-only'
import type { ReactNode } from 'react'
import { getBuildViewer } from '@/lib/build-access/store'
import { BuildLocked } from '@/components/frequency/site/shell/library-chrome'
import { isStandardItem } from '@/lib/build-access/access'

// All pages and downloads use the same request-scoped, server-side decision.
export async function buildGate(itemSlug: string, opts: { bare?: boolean } = {}): Promise<ReactNode | null> {
  const viewer = await getBuildViewer()
  if (viewer.profileId && viewer.openable.has(itemSlug)) return null
  const item = viewer.library.items.find((i) => i.slug === itemSlug)
  return <BuildLocked restricted={!item || !isStandardItem(item)} signedIn={!!viewer.profileId} next={item?.href ?? '/build'} bare={opts.bare} />
}
