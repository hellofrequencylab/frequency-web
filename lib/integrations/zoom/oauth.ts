import 'server-only'
import { envStringOrNull } from '@/lib/env/string'
import { appOrigin } from '@/lib/sites/host'
import { zoomSealReady } from './seal'

// ZOOM OAUTH (BOOK-024). A user-managed Zoom "General app": each host connects their own Zoom account,
// and Frequency makes, moves and deletes meetings on it for their bookings. Off until the owner sets
// ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET (and the shared seal key is set); until then the settings show
// "not set up yet" and every booking keeps the service's own link. Confidential client: the token call
// carries HTTP Basic client auth, and the one-use `state` nonce is the replay guard. Fixed hosts, fixed
// redirect, no caller-supplied URL. Scopes live on the Zoom app itself (meeting:write:meeting,
// meeting:update:meeting, meeting:delete:meeting, user:read:user), not in the authorize link.

export interface ZoomTokens {
  accessToken: string
  refreshToken: string
  expiresAt: string
}

/** A token answer: tokens, a refusal (the grant is dead, connect again), or a passing failure. */
export type ZoomTokenOutcome = { kind: 'ok'; tokens: ZoomTokens } | { kind: 'refused' } | { kind: 'retry' }

const AUTHORIZE_URL = 'https://zoom.us/oauth/authorize'
const TOKEN_URL = 'https://zoom.us/oauth/token'

function zoomClient(): { clientId: string; clientSecret: string } | null {
  const clientId = envStringOrNull('ZOOM_CLIENT_ID')
  const clientSecret = envStringOrNull('ZOOM_CLIENT_SECRET')
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

/** True when a host can press Connect Zoom. */
export function zoomReady(): boolean {
  return !!zoomClient() && zoomSealReady()
}

export function zoomRedirectUri(): string {
  return `${appOrigin()}/api/integrations/zoom/callback`
}

export function zoomAuthorizationUrl(state: string): string | null {
  const client = zoomClient()
  if (!client || !zoomReady()) return null
  const url = new URL(AUTHORIZE_URL)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', client.clientId)
  url.searchParams.set('redirect_uri', zoomRedirectUri())
  url.searchParams.set('state', state)
  return url.href
}

const token = (v: unknown): v is string => typeof v === 'string' && /^[\x21-\x7e]{1,8192}$/.test(v)

/** Read Zoom's token answer into tokens, or null when it is not one. Pure. */
export function parseZoomTokenResponse(data: unknown, nowMs: number = Date.now()): ZoomTokens | null {
  if (typeof data !== 'object' || data === null) return null
  const d = data as Record<string, unknown>
  if (!token(d.access_token) || !token(d.refresh_token)) return null
  if (typeof d.expires_in !== 'number' || !Number.isInteger(d.expires_in) || d.expires_in < 10 || d.expires_in > 86_400) return null
  return { accessToken: d.access_token, refreshToken: d.refresh_token, expiresAt: new Date(nowMs + d.expires_in * 1000).toISOString() }
}

async function tokenOutcome(grant: Record<string, string>, request: typeof fetch = fetch): Promise<ZoomTokenOutcome> {
  const client = zoomClient()
  if (!client) return { kind: 'refused' }
  try {
    const response = await request(TOKEN_URL, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: new URLSearchParams(grant),
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
      cache: 'no-store',
    })
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined)
      return response.status >= 500 || response.status === 429 ? { kind: 'retry' } : { kind: 'refused' }
    }
    const tokens = parseZoomTokenResponse(await response.json())
    return tokens ? { kind: 'ok', tokens } : { kind: 'refused' }
  } catch {
    return { kind: 'retry' }
  }
}

export async function exchangeZoomCode(code: string, request?: typeof fetch): Promise<ZoomTokens | null> {
  if (!token(code)) return null
  const outcome = await tokenOutcome({ grant_type: 'authorization_code', code, redirect_uri: zoomRedirectUri() }, request)
  return outcome.kind === 'ok' ? outcome.tokens : null
}

/** Fresh tokens when the access token is within a minute of expiring. Zoom hands back a NEW refresh token
 *  each time, and the caller must store it before the old one is used again. */
export async function refreshZoomTokens(tokens: ZoomTokens, request?: typeof fetch, nowMs: number = Date.now()): Promise<ZoomTokenOutcome> {
  if (Date.parse(tokens.expiresAt) - nowMs > 60_000) return { kind: 'ok', tokens }
  return tokenOutcome({ grant_type: 'refresh_token', refresh_token: tokens.refreshToken }, request)
}
