import '@/app/themes/active/members-a'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { FqCopyLink } from '@/components/frequency/members/shared/copy-link'
import { PostItem } from '@/components/frequency/members/feed/posts'
import { FocusTemplate } from '@/components/templates/focus-template'
import { buttonClasses } from '@/components/ui/button'
import { getCallerProfile } from '@/lib/auth'
import type { CommunityRole } from '@/lib/community-roles'
import { loadPostForViewer } from '@/lib/feed/load-post'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { getSpaceById } from '@/lib/spaces/store'

// ONE FEED POST (LIVE-4613): what a search result, a mention, a reply notice and a copied link open.
// lib/feed/load-post.ts decides who may read it, by the Feed's own rules. Every no is the same 404, and
// a signed-out visitor is asked to sign in whether or not the post is there, so nothing here hints at a
// post somebody may not see. The title says "Post" for the same reason.
export const metadata: Metadata = { title: 'Post', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const me = await getCallerProfile()
  if (!me) redirect(`/sign-in?next=/posts/${id}`)

  const loaded = await loadPostForViewer(id.toLowerCase(), me.id)
  if (loaded.kind === 'error') throw new Error('The post could not be read.')
  if (loaded.kind === 'none') notFound()
  if (loaded.kind === 'reply') redirect(`/posts/${loaded.parentId}`)

  // On a Space's wall the menu is the wall team's; everywhere else it is the one the Feed gives.
  const role: CommunityRole = !loaded.wallSpaceId
    ? ((me.community_role ?? 'member') as CommunityRole)
    : (await getSpaceCapabilities(await getSpaceById(loaded.wallSpaceId), me.id)).canModerateWall ? 'host' : 'member'

  return (
    <FocusTemplate
      title="Post"
      back={loaded.scope ? { href: loaded.scope.href, label: loaded.scope.name } : { href: '/feed', label: 'Feed' }}
      adminBar={false}
    >
      <PostItem post={loaded.post} scope={loaded.scope} why={null} myProfileId={me.id} viewerRole={role} />
      <FqCopyLink label="Copy link" done="Link copied" path={`/posts/${loaded.post.id}`} className={buttonClasses('secondary', 'sm')} />
    </FocusTemplate>
  )
}
