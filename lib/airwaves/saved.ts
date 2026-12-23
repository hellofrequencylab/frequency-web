import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { mediaDoorPath } from './types'
import { getAssetMetaMap, listPublicEpisodesByIds } from './shows'
import type { ShowEpisodeItem } from '@/components/airwaves/show-episodes'
import { formatTime } from '@/components/airwaves/player/playback'

// A bookmark is a pointer, never a playback grant. Recheck the episode, parent show, Space
// visibility and current Loom availability independently. Return only public playback fields.
// `src` is the media door, which asks the playback rule again when the player requests the file.
//
// This file holds no service-role client. The Airwaves tables have no grants for a signed-in
// session, so the two reads that need the bypass live in lib/airwaves/shows.ts
// (listPublicEpisodesByIds, getAssetMetaMap), which answer only what a public feed would list. The
// Space read below runs as the listener, under row security.
export async function savedEpisodes(profileId: string, ids: string[]): Promise<ShowEpisodeItem[] | null> {
  if (!profileId || !Array.isArray(ids) || ids.length > 8 ||
    !ids.every((id) => typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))) return null
  if (!ids.length) return []
  try {
    // Only public, published, free episodes of a show that is live on its public feed come back.
    const episodes = await listPublicEpisodesByIds(ids)
    if (!episodes) return null
    if (!episodes.length) return []
    const spaceIds = [...new Set(episodes.map(({ recording }) => recording.spaceId))]
    const session = await createClient()
    const [spaces, assets] = await Promise.all([
      session.from('spaces').select('id,slug').in('id', spaceIds),
      getAssetMetaMap(episodes.map(({ recording }) => recording.loomAssetId)),
    ])
    if (spaces.error || !spaces.data) return null
    const visible = await Promise.all(spaces.data.map(async ({ id, slug }) => {
      const space = slug ? await getVisibleSpaceBySlug(slug, profileId) : null
      return space?.id === id ? { id, name: space.name } : null
    }))
    const results: ShowEpisodeItem[] = []
    for (const id of new Set(ids)) {
      const found = episodes.find(({ recording }) => recording.id === id)
      if (!found) continue
      const { recording: ep, showTitle } = found
      const publisher = visible.find((space) => space?.id === ep.spaceId)
      if (!publisher) continue
      const media = assets.get(ep.loomAssetId)
      if (!media) continue
      results.push({
        id: ep.id, anchor: ep.id, kind: ep.mediaKind, src: mediaDoorPath(ep.id, media.mime), title: ep.title,
        description: ep.description, dateLabel: showTitle, spaceName: publisher.name || showTitle,
        durationLabel: ep.durationSeconds ? formatTime(ep.durationSeconds) : '',
        durationSec: ep.durationSeconds ?? undefined, transcript: ep.transcript ?? undefined,
        chapters: ep.chapters?.map((c) => ({ startSec: c.startMs / 1000, title: c.title })),
      })
    }
    return results
  } catch {
    return null
  }
}
