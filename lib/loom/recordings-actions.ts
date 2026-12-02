'use server'

// The Loom picker's Recordings tab (LIVE-2683): Airwaves in every Loom. Lists the audio and video
// Recordings a Loom scope holds, plus the Space a new upload lands in. A Recording always belongs to a
// Space, so:
//   - a Space scope (id or slug) lists that Space's Recordings and uploads into it, when the caller can
//     edit it (canEditProfile, the same gate as the rest of the Loom);
//   - the personal scope ('mine') lists the Recordings of every Space the caller OWNS and uploads into
//     the first one; a member who owns no Space gets an empty list and no upload target.
// FAIL-SAFE: any miss returns an empty list, never a throw.

import { getCallerProfile } from '@/lib/auth'
import { getSpaceById, getSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import { listRecordingsForSpace } from '@/lib/airwaves/recordings'
import { getAssetMetaMap } from '@/lib/airwaves/shows'

export interface LoomRecording {
  id: string
  title: string
  mediaKind: 'audio' | 'video'
  durationSeconds: number | null
  /** The file's public address: what a pick stores, and what a "Copy link" copies. */
  url: string
  /** The library_assets row behind the file (an AssetRef for a caller that stores one). */
  assetId: string
  spaceName: string
}

export interface LoomRecordingsResult {
  recordings: LoomRecording[]
  /** The Space id an upload from this scope lands in, or null when there is none. */
  uploadSpaceId: string | null
  uploadSpaceName: string | null
}

const EMPTY: LoomRecordingsResult = { recordings: [], uploadSpaceId: null, uploadSpaceName: null }

export async function loomRecordings(scopeKey: string): Promise<LoomRecordingsResult> {
  try {
    const caller = await getCallerProfile()
    if (!caller) return EMPTY

    let spaces: { id: string; name: string }[] = []
    if (scopeKey === 'mine') {
      spaces = (await listOperatedSpaces(caller.id)).filter((s) => s.via === 'owner').map((s) => ({ id: s.id, name: s.name }))
    } else {
      const key = (scopeKey ?? '').trim()
      const space = key ? ((await getSpaceById(key).catch(() => null)) ?? (await getSpaceBySlug(key).catch(() => null))) : null
      if (!space) return EMPTY
      const caps = await getSpaceCapabilities(space, caller.id)
      if (!caps.canEditProfile) return EMPTY
      spaces = [{ id: space.id, name: space.brandName ?? space.name }]
    }
    if (spaces.length === 0) return EMPTY

    const lists = await Promise.all(spaces.map(async (s) => ({ s, rows: await listRecordingsForSpace(s.id) })))
    const all = lists.flatMap(({ s, rows }) => rows.map((r) => ({ r, spaceName: s.name })))
    const meta = await getAssetMetaMap(all.map(({ r }) => r.loomAssetId))
    const recordings: LoomRecording[] = []
    for (const { r, spaceName } of all) {
      const m = meta.get(r.loomAssetId)
      if (!m?.url) continue
      recordings.push({
        id: r.id,
        title: r.title,
        mediaKind: r.mediaKind,
        durationSeconds: r.durationSeconds,
        url: m.url,
        assetId: r.loomAssetId,
        spaceName,
      })
    }
    return { recordings, uploadSpaceId: spaces[0].id, uploadSpaceName: spaces[0].name }
  } catch {
    return EMPTY
  }
}
