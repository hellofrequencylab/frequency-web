// The timer's ambient tracks.
//
//   GET /api/on-air/ambient/<forest | ocean | drift>
//
// The timer is for signed-in members, and so are its three tracks. They are stored in
// `recordings-media`, which is private because it also holds paid and members-only recordings
// (20270404170100), so this door signs a link for them. The path comes from the closed list in
// lib/on-air.ts and never from the request, so no recording can be reached through here.

import { getCallerProfile } from '@/lib/auth'
import { AMBIENT_TRACK_STORE, ambientTrackBySlug } from '@/lib/on-air'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const LINK_TTL_SECONDS = 60 * 60 * 2
/** Shorter than the link, so a browser never follows a remembered redirect to an expired one. */
const REDIRECT_MAX_AGE = 60 * 60

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!(await getCallerProfile())) return refuse(401)
  const track = ambientTrackBySlug((await params).slug)
  if (!track) return refuse(404)
  const [bucket, ...folder] = AMBIENT_TRACK_STORE.split('/')
  try {
    const { data } = await createAdminClient()
      .storage.from(bucket)
      .createSignedUrl(`${folder.join('/')}/${track.slug}.mp3`, LINK_TTL_SECONDS)
    if (!data?.signedUrl) return refuse(503)
    return new Response(null, {
      status: 302,
      headers: { Location: data.signedUrl, 'Cache-Control': `private, max-age=${REDIRECT_MAX_AGE}`, 'Referrer-Policy': 'no-referrer' },
    })
  } catch {
    return refuse(503)
  }
}

function refuse(status: 401 | 404 | 503) {
  return new Response('This track is not available.', {
    status,
    headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
