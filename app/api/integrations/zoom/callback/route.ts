import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { appOrigin } from '@/lib/sites/host'
import { getCallerProfile } from '@/lib/auth'
import { exchangeZoomCode, zoomReady } from '@/lib/integrations/zoom/oauth'
import { zoomWhoAmI } from '@/lib/integrations/zoom/api'
import { completeZoomConnection, deleteZoomConnection, findPendingZoomConnection } from '@/lib/integrations/zoom/store'

// THE ZOOM OAUTH CALLBACK (BOOK-024). Zoom sends the browser back here with a one-use `state` and a code.
// The state names a pending connection that must belong to the signed-in person, and its nonce must match
// and be fresh before anything is exchanged. Every outcome redirects to the booking settings the person
// came from (else Spaces) with a short `zoom=` word and nothing else, no-store, no referrer.

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Outcome = 'connected' | 'cancelled' | 'unavailable' | 'expired' | 'failed'
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/

async function back(outcome: Outcome) {
  const jar = await cookies()
  const slug = jar.get('zoom_connect_return')?.value ?? ''
  const path = SLUG.test(slug) ? `/spaces/${slug}/settings/offerings?tab=bookings&zoom=${outcome}` : `/spaces?zoom=${outcome}`
  const response = NextResponse.redirect(`${appOrigin()}${path}`)
  response.cookies.set('zoom_connect_return', '', { maxAge: 0, path: '/api/integrations/zoom' })
  response.headers.set('cache-control', 'no-store')
  response.headers.set('referrer-policy', 'no-referrer')
  return response
}

export async function GET(request: Request) {
  if (!zoomReady()) return back('unavailable')
  const query = new URL(request.url).searchParams
  const states = query.getAll('state')
  if (states.length !== 1) return back('expired')

  const caller = await getCallerProfile()
  if (!caller?.id) return back('expired')
  const pending = await findPendingZoomConnection(caller.id, states[0])
  if (!pending) return back('expired')

  const code = query.get('code')
  if (query.has('error') || !code) {
    await deleteZoomConnection(caller.id)
    return back('cancelled')
  }
  const tokens = await exchangeZoomCode(code)
  const who = tokens ? await zoomWhoAmI(tokens.accessToken) : null
  if (!tokens || !who || !(await completeZoomConnection(pending, caller.id, tokens, who))) {
    await deleteZoomConnection(caller.id)
    return back('failed')
  }
  return back('connected')
}
