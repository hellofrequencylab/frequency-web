'use server'

import { cookies } from 'next/headers'
import { getCallerProfile } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { zoomAuthorizationUrl, zoomReady } from './oauth'
import { sandboxRefusalForSlug } from '@/lib/spaces/sandbox-guard'
import { beginZoomConnection, deleteZoomConnection, readZoomConnection, type ZoomConnectionState } from './store'

// ZOOM CONNECT, server half (BOOK-024). A person connects THEIR OWN Zoom: every action reads the caller's
// profile from the session and only ever touches that person's row. Nothing sealed is returned.

export interface ZoomStatus {
  /** ZOOM_CLIENT_ID / _SECRET and the seal key are set. */
  ready: boolean
  state: ZoomConnectionState | 'none'
  email: string | null
  lastError: string | null
}

/** The cookie that remembers which Space settings page to come back to after Zoom's consent screen. */
const RETURN_COOKIE = 'zoom_connect_return'
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/

export async function readZoomStatus(): Promise<ZoomStatus> {
  const ready = zoomReady()
  const caller = await getCallerProfile()
  if (!caller?.id) return { ready, state: 'none', email: null, lastError: null }
  const row = await readZoomConnection(caller.id)
  // A connect left halfway (the person closed Zoom's screen) reads as not connected.
  if (!row || row.state === 'pending') return { ready, state: 'none', email: null, lastError: null }
  return { ready, state: row.state, email: row.email, lastError: row.lastError }
}

/** Start Zoom's consent screen. The browser follows the returned address. */
export async function connectZoom(returnSlug?: string): Promise<ActionResult<{ url: string }>> {
  if (!zoomReady()) return fail('Zoom is not set up on Frequency yet.')
  const caller = await getCallerProfile()
  if (!caller?.id) return fail('Sign in to connect Zoom.')
  // LIVE-3782: not from a practice sandbox. Its bookings never make Zoom meetings (lib/spaces/booking-meeting.ts).
  const sandbox = await sandboxRefusalForSlug(returnSlug)
  if (sandbox) return fail(sandbox)
  const started = await beginZoomConnection(caller.id)
  const url = started ? zoomAuthorizationUrl(started.state) : null
  if (!url) return fail('The connection could not be started. Try again in a moment.')
  if (typeof returnSlug === 'string' && SLUG.test(returnSlug)) {
    ;(await cookies()).set(RETURN_COOKIE, returnSlug, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/api/integrations/zoom' })
  }
  return ok({ url })
}

export async function disconnectZoom(): Promise<ActionResult> {
  const caller = await getCallerProfile()
  if (!caller?.id) return fail('Sign in to disconnect Zoom.')
  return (await deleteZoomConnection(caller.id)) ? ok() : fail('It could not be disconnected. Try again in a moment.')
}
