import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readFeedRpc, type FeedLoad } from '@/lib/feed/load-feed'
import { rankFeedPosts } from '@/lib/feed-rank'
import { blendRank, feedNowMs } from '@/lib/feed/blend-rank'
import { getPostInterest } from '@/lib/feed/post-interest'
import { getViewerResonanceMap } from '@/lib/feed/viewer-resonance'
import { keepPostsViewerMayRead } from '@/lib/circles/post-audience'

// One page of the feed for /api/v1/feed (LIVE-716). The same two RPCs the web's FeedList reads
// (components/feed/feed-list.tsx `loadPosts`), on the caller's own client so the reach model stays
// in the database, and the same ranking: 'relevant' is the blended resonance rank, 'popular' is pure
// engagement, 'recent' is recency. The web's furniture (the lead Dispatch, the nearest event) is
// page chrome and stays on the web.
//
// The RPCs take a limit and no cursor, so this is one page today (`nextCursor` null). A cursor is
// an additive change once the RPC takes one; filtering after the limit would starve a page.

export interface FeedRow {
  id: string
  body: string | null
  post_type: string
  is_pinned: boolean
  created_at: string
  media_urls: string[] | null
  reaction_count: number | null
  comment_count: number | null
  engagement_score: number | null
  scope_id: string | null
  visibility: string | null
  distance_m?: number | null
  author: { id: string; display_name: string | null; handle: string | null; avatar_url: string | null }
  reactions: Array<{ id: string; reaction_type: string; profile_id: string }> | null
}

const PAGE = 40

export async function loadFeedPage(args: {
  profileId: string
  sort: 'recent' | 'relevant' | 'popular' | 'nearby'
  scopeId?: string | null
  /** The member's home + radius. Feeds the 'nearby' lens (filter + order by distance) and
   *  populates distance_m for the 'relevant' blend, exactly as the web FeedList passes it. */
  nearby?: { lat: number; lng: number; radiusM: number } | null
}): Promise<FeedLoad<FeedRow>> {
  const { profileId, sort, scopeId, nearby } = args
  const fetchSort = sort === 'popular' ? 'relevant' : sort
  const geo =
    nearby && (sort === 'nearby' || sort === 'relevant')
      ? { _lat: nearby.lat, _lng: nearby.lng, _radius_m: nearby.radiusM }
      : {}
  const supabase = await createClient()
  const [loaded, resonance] = await Promise.all([
    scopeId
      ? supabase
          .rpc('scoped_feed_for_viewer', { _scope_ids: [scopeId], _sort: fetchSort, _limit: 30 })
          .then((res) => readFeedRpc<FeedRow>('scoped_feed_for_viewer', res))
      : supabase
          .rpc('feed_for_viewer', { _sort: fetchSort, _limit: PAGE, ...geo })
          .then((res) => readFeedRpc<FeedRow>('feed_for_viewer', res)),
    sort === 'relevant' ? getViewerResonanceMap(profileId) : null,
  ])
  if (loaded.kind === 'error') return loaded
  // feed_for_viewer lifts its reach gate while the open feed switch is on. A closed Circle's
  // members-only posts stay with its members whatever the switch says (20270402040100 says the
  // same in the database; this holds before it is applied).
  loaded.items = await keepPostsViewerMayRead(supabase, loaded.items, profileId)
  if (resonance) {
    const items = loaded.items.map((p) => ({ ...p, authorId: p.author.id, distance_m: p.distance_m ?? null }))
    // LIVE-677: the content-interest term, for the posts the viewer's RLS read returned.
    const interest = await getPostInterest(profileId, items.map((p) => p.id))
    return { kind: 'ok', items: blendRank(items, { nowMs: feedNowMs(), resonance, interest, radiusM: nearby?.radiusM ?? 25000 }, PAGE) }
  }
  return { kind: 'ok', items: rankFeedPosts(loaded.items, fetchSort, PAGE) }
}
