import 'server-only'
import type { ReactNode } from 'react'
import { getBuildViewer } from '@/lib/build-access/store'
import { BuildLocked } from './library-chrome'

// The /build page gate (LIVE-3691, owner 2026-12-13: every /build page sits behind it). A page calls
//   const locked = await buildGate('vision'); if (locked) return locked
// before it renders anything. Staff open everything; anyone else needs a grant covering the item
// (lib/build-access/access.ts). Not high security, by the owner's word: a light layer over noindex pages.
export async function buildGate(itemSlug: string, opts: { bare?: boolean } = {}): Promise<ReactNode | null> {
  const viewer = await getBuildViewer()
  if (viewer.isStaff || viewer.openable.has(itemSlug)) return null
  const item = viewer.library.items.find((i) => i.slug === itemSlug)
  return <BuildLocked signedIn={!!viewer.profileId} next={item?.href ?? '/build'} bare={opts.bare} />
}
