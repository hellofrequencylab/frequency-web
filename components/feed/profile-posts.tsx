import { MessageSquare } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { EmptyState } from '@/components/ui/empty-state'
import { PostCard, type FeedPost, type RawPost } from './post-card'
import { buildScopeContextResolver } from '@/lib/feed/post-origin'
import { keepPostsViewerMayRead } from '@/lib/circles/post-audience'

// The same column shape the profile feed selects, so the post-card has every
// field it needs. Kept local rather than exported from profile-feed to avoid a
// circular-feeling dependency between the two feed views.
const POST_SELECT = `
  id, body, post_type, is_pinned, created_at, media_urls,
  reaction_count, comment_count, engagement_score, scope_id, visibility,
  author:profiles!author_id ( id, display_name, handle, avatar_url, community_role ),
  reactions:post_reactions ( id, reaction_type, profile_id )
`

// A member's complete authored post history, newest first. Unlike the merged
// activity stream this is ONLY their own top-level posts: no wall, mentions,
// events or dispatches, and no 30-post cap. Same admin-client read path and
// visibility filters as ProfileFeed (top-level only, nothing hidden).
export async function ProfilePosts({
  profileId,
  firstName,
  isOwner,
  myProfileId,
  viewerRole,
}: {
  profileId: string
  firstName: string
  isOwner: boolean
  myProfileId: string | null
  viewerRole?: string
}) {
  const admin = createAdminClient()

  const { data } = await admin
    .from('posts')
    .select(POST_SELECT)
    .eq('author_id', profileId)
    .is('parent_id', null)
    .is('hidden_at', null)
    .order('created_at', { ascending: false })

  // This read is on the service role, so the Circle's rule is applied by hand: a members-only post
  // from a closed Circle shows here only to a viewer who holds a place in that Circle.
  const posts = await keepPostsViewerMayRead(admin, (data ?? []) as unknown as RawPost[], myProfileId)

  if (posts.length === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title={isOwner ? 'You have not posted yet' : `${firstName} has not posted yet`}
        description={
          isOwner
            ? 'Your posts will collect here once you share your first one.'
            : 'When they share a post it will show up here.'
        }
      />
    )
  }

  // Where each post was posted (wall / Circle / Channel / event / Space) rides the
  // card's own attribution header, same as the feed and the activity tab.
  const resolveScope = await buildScopeContextResolver(posts.map((p) => p.scope_id))

  const toFeedPost = (p: RawPost): FeedPost =>
    ({ ...p, replyCount: p.comment_count ?? 0, scopeContext: resolveScope(p.scope_id, p.author.id) }) as FeedPost

  return (
    <div className="space-y-4">
      {posts.map((p) => (
        <PostCard
          key={p.id}
          post={toFeedPost(p)}
          myProfileId={myProfileId}
          viewerRole={viewerRole}
        />
      ))}
    </div>
  )
}
