import { ownMapDocument } from '@/components/frequency/site/pages/system-map/own-document'
import { getCallerProfile } from '@/lib/auth'

// The empty map renderer. It holds no map and reads nothing: the Studio sends the map to this frame in the browser.
// The document carries its own content policy (OWN_MAP_POLICY) and the Studio frames it without this site's origin.
export async function GET() {
  if (!(await getCallerProfile())) return new Response('Sign in to see this map.', { status: 401 })
  return new Response(await ownMapDocument(), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex, nofollow' },
  })
}
