// Airwaves — THE MEDIA DOOR. Every request for a Recording's file comes here.
//
//   GET /api/airwaves/media/<recording id>/<audio.mp3 | video.mp4 | ...>
//
// A feed enclosure, a player and a saved episode all carry this address and never the file's own
// storage address. Each request is authorized again against the listener's CURRENT access
// (lib/airwaves/playback.ts): Space visibility, membership, publish state, the Show, any paid or
// entitled access, and the file's licence. Only then does the door redirect to a short-lived link.
// So an address that was shared, saved or copied out of a feed stops working when the item is
// withdrawn, expires or is refunded.
//
// The file name is there for podcast apps that read the extension; it is ignored. A podcast app
// sends no cookie, so an anonymous request is judged as a visitor: it gets what the public feed
// lists and nothing else.
//
// Refusals are one plain 404 whatever the reason, so a probe cannot tell a withdrawn item from one
// that never existed. Nothing here may be cached: a stored redirect would outlive the decision.

import { getMyProfileId } from '@/lib/auth'
import { resolveMediaRedirect } from '@/lib/airwaves/playback'

export const dynamic = 'force-dynamic'

const NEVER_CACHED = { 'Cache-Control': 'no-store' }
const RECORDING_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id } = await params
  let location: string | null = null
  if (RECORDING_ID.test(id)) {
    try {
      location = await resolveMediaRedirect(id, await getMyProfileId())
    } catch {
      location = null
    }
  }
  if (!location) {
    return new Response('This recording is not available.', {
      status: 404,
      headers: { ...NEVER_CACHED, 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
  return new Response(null, {
    status: 302,
    headers: { ...NEVER_CACHED, Location: location, 'Referrer-Policy': 'no-referrer' },
  })
}
