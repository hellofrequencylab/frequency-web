import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { objectPathFromSegments, storageRedirectTarget, storedFormsFor } from '@/lib/feed/post-photo-path'
import { supabaseUrl } from '@/lib/supabase/env'

// SEC-083 (Aikido 1593382568): feed post photos were in a PUBLIC bucket, so a photo from a
// circle-only post opened for anyone holding its link. The bucket is private now and this route
// is the only way in. It asks, AS THE VIEWER (RLS), for a post that carries the photo; the posts
// policies already decide who may read a post, so the photo follows them exactly. The uploader
// may also read it, which is what the composer preview needs before the post exists.
// A yes is a redirect to a 5 minute signed URL; anything else is a plain 404, so the route does
// not confirm that a photo exists to someone who may not see it.

export const dynamic = 'force-dynamic'

const SIGNED_SECONDS = 300

function notFound() {
  return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: raw } = await ctx.params
  const path = objectPathFromSegments((raw ?? []).map((s) => decodeURIComponent(s)))
  if (!path) return notFound()

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  const isUploader = !!auth.user && path.startsWith(`${auth.user.id}/`)

  if (!isUploader) {
    // The photo must sit on a post by its own uploader (the folder is their auth id). Without this, a
    // member could paste someone else's photo path into a public post of their own and re-expose it.
    const ownerAuthId = path.slice(0, path.indexOf('/'))
    // auth_user_id is not unique on profiles, so take every profile of that login.
    const { data: owners } = await createAdminClient()
      .from('profiles')
      .select('id')
      .eq('auth_user_id', ownerAuthId)
    const ownerIds = (owners ?? []).map((o) => o.id)
    if (ownerIds.length === 0) return notFound()
    const { data, error } = await supabase
      .from('posts')
      .select('id')
      .in('author_id', ownerIds)
      .overlaps('media_urls', storedFormsFor(path))
      .is('hidden_at', null)
      .limit(1)
    if (error) {
      console.error('[post-photo] visibility read failed', error.message)
      return notFound()
    }
    if (!data || data.length === 0) return notFound()
  }

  const { data: signed, error: signError } = await createAdminClient()
    .storage.from('posts')
    .createSignedUrl(path, SIGNED_SECONDS)
  if (signError || !signed?.signedUrl) return notFound()
  // Only ever our own Storage host (Aikido 1597246490): a surprise answer is a 404, not a redirect.
  const target = storageRedirectTarget(signed.signedUrl, supabaseUrl())
  if (!target) return notFound()

  return NextResponse.redirect(target, {
    status: 302,
    // Private: the answer depends on who is asking. Shorter than the signed URL's life.
    headers: { 'Cache-Control': 'private, max-age=240' },
  })
}
