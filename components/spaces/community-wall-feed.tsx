import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { readFeedRpc } from '@/lib/feed/load-feed'
import { PostCard, type FeedPost, type RawPost } from '@/components/feed/post-card'
import { buttonClasses } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

// THE COMMUNITY WALL'S POSTS (ADR-1938, LIVE-2077).
//
// One read, public.space_wall_feed, gated in the database by the same rule the posts policy uses
// (private.can_read_space_wall), so this component never decides who may read. A wall the viewer may
// not read comes back as zero rows, and the page, not this list, says why (the join prompt on a
// members-only wall). The viewer may be signed out: the RPC is callable by anon, which is the whole
// point of a public communications hub. Cards are the same <PostCard> the Circle feed uses, so a post
// reads identically here and in a Circle.

const WALL_PAGE = 30
/** One list stops here: a page this long is as much as a phone will scroll. */
const WALL_MOST = 990
/** What the database hands back for one read, whatever is asked. */
const READ_MOST = 100

/** How many posts `?posts=` asks for, in whole steps of 30. Anything else is the first 30. */
export function wallPostsShown(raw: string | string[] | undefined): number {
  const n = Math.ceil(Number(Array.isArray(raw) ? raw[0] : raw) / WALL_PAGE) * WALL_PAGE
  return Number.isFinite(n) ? Math.min(WALL_MOST, Math.max(WALL_PAGE, n)) : WALL_PAGE
}

/** The first `want` posts and whether there are more, read on from the oldest one so far. Pinned posts lead
 *  every read, so they neither move the place reached nor count twice. */
async function readWall(spaceId: string, want: number): Promise<{ posts: RawPost[]; more: boolean; failed: boolean }> {
  const supabase = await createClient()
  const posts = new Map<string, RawPost>()
  let before: string | undefined
  for (;;) {
    const limit = Math.min(READ_MOST, want + 1)
    const loaded = readFeedRpc<RawPost>('space_wall_feed', await supabase.rpc('space_wall_feed', { _space_id: spaceId, _limit: limit, ...(before ? { _before: before } : {}) }))
    if (loaded.kind === 'error') return { posts: [...posts.values()], more: true, failed: true }
    for (const p of loaded.items) if (!posts.has(p.id)) posts.set(p.id, p)
    if (posts.size > want) return { posts: [...posts.values()].slice(0, want), more: true, failed: false }
    const oldest = loaded.items.filter((p) => !p.is_pinned).at(-1)?.created_at
    if (loaded.items.length < limit || !oldest || oldest === before) return { posts: [...posts.values()], more: false, failed: false }
    before = oldest
  }
}

export type WallFeedProps = {
  spaceId: string
  /** The Space's address, for the Show more link. */
  slug: string
  /** How many posts to show (wallPostsShown). */
  shown?: number
  myProfileId: string | null
  /** 'host' for the Space team (they can pin and remove), 'member' otherwise. */
  viewerRole: 'host' | 'member'
  emptyTitle: string
  emptyBody: string
}

export async function CommunityWallFeed({
  spaceId,
  slug,
  shown = WALL_PAGE,
  myProfileId,
  viewerRole,
  emptyTitle,
  emptyBody,
}: WallFeedProps) {
  const wall = await readWall(spaceId, shown)

  if (wall.failed && wall.posts.length === 0) {
    return (
      <EmptyState
        title="The wall did not load"
        description="Something went wrong on our side. Refresh the page and it should be back."
      />
    )
  }

  const posts: FeedPost[] = wall.posts.map((p) => ({
    ...p,
    replyCount: p.comment_count ?? 0,
  })) as FeedPost[]

  if (posts.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyBody} />
  }

  return (
    <div className="space-y-4">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} myProfileId={myProfileId} viewerRole={viewerRole} />
      ))}
      {wall.failed ? <p role="alert" className="text-body-sm text-muted">The older posts did not load. Try again in a moment.</p> : null}
      {wall.more && (wall.failed || shown < WALL_MOST) ? (
        <div className="flex justify-center">
          <Link
            href={`/spaces/${slug}/community?posts=${wall.failed ? shown : shown + WALL_PAGE}`}
            scroll={false}
            className={buttonClasses('secondary', 'sm')}
          >
            {wall.failed ? 'Try again' : 'Show more'}
          </Link>
        </div>
      ) : null}
    </div>
  )
}
