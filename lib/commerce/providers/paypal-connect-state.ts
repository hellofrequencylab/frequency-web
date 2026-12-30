// THE PAYPAL CONNECT RETURN STATE (LIVE-4992, Aikido review on #6983). Binds PayPal's return to the browser
// and the person that started it. Connect PayPal mints an HMAC-signed envelope (Space id, profile id, a
// random nonce, the time), keeps it in an httpOnly cookie, and puts only the nonce on PayPal's return URL.
// Finishing needs the cookie, a matching nonce, the same Space and person, and an envelope under an hour
// old; the cookie is deleted the moment it is read, so a return link works once, in one browser. A stale
// or forwarded link (a former admin's, say) finds no matching cookie and connects nothing.
//
// PURE except for reading the signing secret from env at call time, so it is unit-testable alone.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const PAYPAL_CONNECT_COOKIE = 'fq_paypal_connect'
/** PayPal's sign-up can take a while; an hour is plenty, and the cookie dies with it. */
export const PAYPAL_CONNECT_MAX_AGE_S = 60 * 60
const CLOCK_SKEW_MS = 60 * 1000
/** Keeps a state minted here from verifying anywhere else that shares the secret. */
const PURPOSE = 'paypal-connect-return'

interface Envelope {
  sp: string
  p: string
  n: string
  iat: number
}

function secret(): string {
  return (
    process.env.OAUTH_STATE_SECRET?.trim() ||
    process.env.UNSUBSCRIBE_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    ''
  )
}

function mac(key: string, body: string): string {
  return createHmac('sha256', key).update(`${PURPOSE}.${body}`).digest('base64url')
}

/** A signed envelope for the cookie and its nonce for the URL, or null with no secret. */
export function mintPayPalConnectState(spaceId: string, profileId: string, now = Date.now()): { cookie: string; nonce: string } | null {
  const key = secret()
  if (!key || !spaceId || !profileId) return null
  const env: Envelope = { sp: spaceId, p: profileId, n: randomBytes(16).toString('base64url'), iat: now }
  const body = Buffer.from(JSON.stringify(env)).toString('base64url')
  return { cookie: `${body}.${mac(key, body)}`, nonce: env.n }
}

/** True only for an untampered, fresh envelope naming this Space, this person and this nonce. Fails closed. */
export function payPalConnectStateMatches(
  cookie: string | null | undefined,
  want: { spaceId: string; profileId: string; nonce: string },
  now = Date.now(),
): boolean {
  const key = secret()
  if (!key || !cookie || cookie.length > 2048 || !want.nonce) return false
  const dot = cookie.indexOf('.')
  if (dot <= 0) return false
  const body = cookie.slice(0, dot)
  const a = Buffer.from(cookie.slice(dot + 1))
  const b = Buffer.from(mac(key, body))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false
  let env: Envelope
  try {
    env = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Envelope
  } catch {
    return false
  }
  if (typeof env?.iat !== 'number' || env.iat > now + CLOCK_SKEW_MS || now - env.iat > PAYPAL_CONNECT_MAX_AGE_S * 1000) return false
  const n1 = Buffer.from(String(env.n))
  const n2 = Buffer.from(want.nonce)
  return env.sp === want.spaceId && env.p === want.profileId && n1.length === n2.length && timingSafeEqual(n1, n2)
}
