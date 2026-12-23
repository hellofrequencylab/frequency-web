import 'server-only'
import { isBlockedBetween } from '@/lib/blocking'
import { keepPostsViewerMayRead } from '@/lib/circles/post-audience'
import type { PostScopeContext } from '@/components/feed/post-card'
import { createClient } from '@/lib/supabase/server'
import type { FeedRow } from './feed-page'
import { readFeedRpc } from './load-feed'
import { buildScopeContextResolver } from './post-origin'

// ONE POST, UNDER THE FEED'S OWN RULES (LIVE-4613), for /posts/<id>.
//
// There is no second copy of the reach model here. The post is read on the member's own session, so the
// posts policy answers for Circles, regions, Channels and Space walls. When that says no, the post may
// still be one the Feed shows (the open feed switch lifts the reach gate inside feed_for_viewer), so the
// Feed's own reader is asked and the post counts only if it is in what comes back. A hidden, deleted or
// unreadable post, and one by somebody blocked in either direction, are all the same 'none'.

type LoadedPost =
  | { kind: 'post'; post: FeedRow; scope: PostScopeContext | undefined; wallSpaceId: string | null }
  /** A reply: its words live in the thread of this post. */
  | { kind: 'reply'; parentId: string }
  | { kind: 'none' }
  | { kind: 'error' }

type DirectRow = FeedRow & { parent_id: string | null; scope_space_id: string | null; scope_circle_id: string | null }

const COLUMNS = `id, body, post_type, is_pinned, created_at, media_urls, reaction_count, comment_count, engagement_score,
  scope_id, scope_space_id, scope_circle_id, visibility, parent_id,
  author:profiles!author_id ( id, display_name, handle, avatar_url ),
  reactions:post_reactions ( id, reaction_type, profile_id )`

/** The most the Feed's reader returns for one call. */
const FEED_MAX = 100

export async function loadPostForViewer(postId: string, profileId: string): Promise<LoadedPost> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('posts').select(COLUMNS).eq('id', postId).is('hidden_at', null).maybeSingle()
  if (error) {
    console.error('[post page] read failed', { code: error.code ?? null, message: error.message })
    return { kind: 'error' }
  }
  const direct = data as unknown as DirectRow | null
  if (direct?.parent_id) return { kind: 'reply', parentId: direct.parent_id }

  // A post in a Circle this member may not know about is left out of the Feed even when the post is
  // public. The Feed's reader holds that rule, so it decides those.
  let sure = !!direct?.author
  if (sure && direct?.scope_circle_id) {
    const { data: circle } = await supabase.from('circles').select('id').eq('id', direct.scope_circle_id).maybeSingle()
    sure = !!circle
  }

  let post: FeedRow | null = sure ? direct : null
  if (!post) {
    for (const sort of ['recent', 'relevant'] as const) {
      const loaded = readFeedRpc<FeedRow>('feed_for_viewer', await supabase.rpc('feed_for_viewer', { _sort: sort, _limit: FEED_MAX }))
      if (loaded.kind === 'error') return { kind: 'error' }
      post = loaded.items.find((p) => p.id === postId) ?? null
      if (post) break
    }
  }
  if (!post) return { kind: 'none' }

  const [readable] = await keepPostsViewerMayRead(supabase, [post], profileId)
  if (!readable) return { kind: 'none' }
  if (readable.author.id !== profileId && (await isBlockedBetween(profileId, readable.author.id))) return { kind: 'none' }

  const scope = (await buildScopeContextResolver([readable.scope_id]))(readable.scope_id, readable.author.id)
  // A Space's wall decides who reads it, and the posts policy is that decision: the Feed's reader does
  // not get to answer for a wall the policy refused.
  if (!direct && scope?.type === 'space') return { kind: 'none' }
  return { kind: 'post', post: readable, scope, wallSpaceId: direct?.scope_space_id ?? null }
}
