// Rate limiting (P8 security) — sliding-window limits on abuse-prone public endpoints,
// backed by Upstash Redis. Server-only.
//
// The Vercel↔Upstash integration injects the creds as KV_REST_API_URL / KV_REST_API_TOKEN
// (Vercel's KV naming), not the SDK's default UPSTASH_* — so we build the client from
// those explicitly. When they're absent in dev/test/preview the limiter NO-OPS (allows
// everything) so nothing breaks; in PRODUCTION an absent limiter FAILS CLOSED (denies) so a
// missing integration can't silently unthrottle public endpoints. A Redis hiccup at runtime
// still FAILS OPEN — rate limiting must never take the site down.

import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

type Window = Parameters<typeof Ratelimit.slidingWindow>[1]

const url = process.env.KV_REST_API_URL
const token = process.env.KV_REST_API_TOKEN
const redis = url && token ? new Redis({ url, token }) : null

// Are we running in a real production deployment? If so, an UNCONFIGURED limiter must FAIL CLOSED
// (deny) rather than silently no-op — a missing Upstash integration in prod would otherwise leave
// abuse-prone public endpoints wide open. In dev/test/preview we still no-op so local flows work.
// 2026-09-05 (scan2 L3-03): the line above was only half true. Next forces NODE_ENV=production on
// every Vercel build, PREVIEWS included, so `NODE_ENV === 'production'` denied the default-policy
// call sites on any preview without KV. "Production deployment" is VERCEL_ENV === 'production';
// NODE_ENV is consulted only when VERCEL_ENV is unset (a local build, a non-Vercel host).
const DEPLOY_ENV = process.env.VERCEL_ENV || process.env.NODE_ENV
const IS_PRODUCTION = DEPLOY_ENV === 'production'

// One Ratelimit per (limit, window) config — reused across requests.
const limiters = new Map<string, Ratelimit>()
function limiterFor(limit: number, window: Window): Ratelimit | null {
  if (!redis) return null
  const key = `${limit}:${window}`
  let rl = limiters.get(key)
  if (!rl) {
    rl = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(limit, window), prefix: 'rl', analytics: false })
    limiters.set(key, rl)
  }
  return rl
}

/**
 * Is a rate limiter actually wired in this deployment?
 *
 * 🔴 EXISTS SO THE UNCONFIGURED STATE IS VISIBLE (LIVE-195). Every AI door passes
 * `whenUnconfigured: 'allow'`, because denying would switch all of them off at once with no error
 * anywhere for an operator to see. That is the right call — the daily budget caps still bound
 * abuse — but allow-and-SILENT is the failure AGENTS.md names: "every fail-safe needs a gate that
 * notices it fired". `/api/status` publishes this so "is throttling on in this deployment?" is one
 * curl, exactly as `monitoring.sentry` answers the same question for the error recorder.
 *
 * Booleanised on purpose: it reports whether a client was built, never a URL or a token.
 */
export function rateLimitConfigured(): boolean {
  return redis !== null
}

/** The caller's IP (Vercel sets x-forwarded-for / x-real-ip). Falls back to a constant so
 *  the limiter still applies a shared bucket rather than failing. */
export function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for')
  return xff?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown'
}

/** 429 JSON for a rate-limited request. */
export function tooMany(): Response {
  return new Response(JSON.stringify({ error: 'rate_limited' }), {
    status: 429,
    headers: { 'content-type': 'application/json', 'retry-after': '30' },
  })
}

/**
 * What an UNCONFIGURED limiter should answer in production. Default `'deny'` — the existing
 * behaviour for every caller, and the right one for an abuse-prone endpoint: a missing Upstash
 * integration must not silently unthrottle a public write.
 *
 * `'allow'` is for the handful of endpoints where a denial is WORSE THAN NO LIMIT. Sign-in is
 * the case that forced this option to exist. A fail-closed limiter on the front door turns one
 * absent environment variable into a total outage: nobody signs in, nobody signs up, and every
 * member is locked out of a product that is otherwise running perfectly. That is ADR-1041's
 * lesson ("a gate whose only outcome is no is not a gate, it is an outage") applied before the
 * fact rather than after it. The cost of the other choice is bounded and recoverable: for as
 * long as KV is absent, sign-in is throttled by nothing, which is exactly where it stood before
 * any limiter existed.
 *
 * Choose `'allow'` only when the endpoint's failure mode is LOCKOUT rather than ABUSE, and say
 * so at the call site.
 */
export type UnconfiguredPolicy = 'deny' | 'allow'

/**
 * Is this request within the limit? `true` = allowed. Scoped by `bucket` (the endpoint
 * name) + `id` (usually the IP), so each endpoint has its own window. When Upstash isn't
 * configured it FAILS CLOSED in production (deny) so a missing integration can't leave public
 * endpoints unthrottled, but no-ops to `true` in dev/test/preview. Still fails OPEN on a Redis
 * error at runtime — a transient KV hiccup must never take the site down.
 *
 * `whenUnconfigured: 'allow'` overrides the production half of that for endpoints where being
 * denied is worse than being unthrottled. See `UnconfiguredPolicy`.
 */
export async function rateLimitOk(
  bucket: string,
  id: string,
  limit: number,
  window: Window,
  { whenUnconfigured = 'deny' }: { whenUnconfigured?: UnconfiguredPolicy } = {},
): Promise<boolean> {
  const rl = limiterFor(limit, window)
  if (!rl) return whenUnconfigured === 'allow' || !IS_PRODUCTION
  try {
    const { success } = await rl.limit(`${bucket}:${id}`)
    return success
  } catch {
    return true
  }
}

/**
 * Claim `key` once for `ttlSeconds` (Redis SET NX EX). `true` = this caller is the first. Used to refuse
 * a replayed device nonce (a scan relayed through the USB cable, lib/devices/http.ts). Without Upstash
 * it answers `true`: the caller's own time window and the check-in ledger's once-a-day rule still bound
 * a replay. A Redis error also answers `true`, like the limiter above.
 */
export async function claimOnce(key: string, ttlSeconds: number): Promise<boolean> {
  if (!redis) return true
  try {
    return (await redis.set(`once:${key}`, 1, { nx: true, ex: ttlSeconds })) === 'OK'
  } catch {
    return true
  }
}

/**
 * Mark `key` for `ttlSeconds` (Redis SET EX). The scraper trap (lib/security/event-scrape-guard.ts) marks
 * an address that followed a link no person can see. Without Upstash, or on a Redis error, nothing is
 * marked: a missing mark only means the address is limited by the rate window alone.
 */
export async function markFor(key: string, ttlSeconds: number): Promise<void> {
  if (!redis) return
  try {
    await redis.set(`mark:${key}`, 1, { ex: ttlSeconds })
  } catch {
    // Fail open, like the limiter: a KV hiccup never takes a page down.
  }
}

/** Is `key` marked (see markFor)? `false` without Upstash or on a Redis error. */
export async function isMarked(key: string): Promise<boolean> {
  if (!redis) return false
  try {
    return (await redis.get(`mark:${key}`)) != null
  } catch {
    return false
  }
}
