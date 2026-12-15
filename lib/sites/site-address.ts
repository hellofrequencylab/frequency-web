// A site is live when its address loads (VLS-04). Attaching the free subdomain to the Vercel project is
// a request, not a result: the certificate follows a little later. So a freshly published starter site is
// 'finishing' until the address answers 200, and only then 'live'. The team rule: never call a site live
// until its URL loads. Server-only, relative imports only so a probe can run it under node.

import { siteSubdomainHost } from './host.ts'

export type SiteAddressState = 'live' | 'finishing'

export interface SiteAddressDeps {
  fetchImpl?: typeof fetch
  /** Give up on one look at the address after this many milliseconds. */
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 4000

/** 'live' only when `https://<host>/` answers 200 now. A refusal, a redirect, a timeout, a certificate error
 *  or any throw is 'finishing': the address is not ready, which is a state, not a failure. */
export async function siteAddressState(host: string | null, deps: SiteAddressDeps = {}): Promise<SiteAddressState> {
  if (!host) return 'finishing'
  const doFetch = deps.fetchImpl ?? fetch
  try {
    const res = await doFetch(`https://${host}/`, {
      method: 'GET',
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    })
    return res.status === 200 ? 'live' : 'finishing'
  } catch {
    return 'finishing'
  }
}

/** The state of a Space's free website address, by slug. A slug that cannot be a subdomain (reserved or
 *  invalid) has no free address, so it is never 'live' from here; its /sites address is the other door. */
export function starterSiteState(slug: string, deps: SiteAddressDeps = {}): Promise<SiteAddressState> {
  return siteAddressState(siteSubdomainHost(slug), deps)
}

// A GUEST'S LINKS STAY ON THE WEBSITE ONCE ITS FREE ADDRESS LOADS (LIVE-3887). BOOK-027 took a guest's booking
// links off every free subdomain because one (hq, 2026-12-04) had no certificate: there is no wildcard domain, a
// subdomain gets its certificate only once it is attached, and an attach can miss. The reason was never the
// subdomain itself, only one that does not load. So the mail asks the same question the publish flow asks
// (starterSiteState): does the address answer over https right now? A yes is remembered for a while, a no for a
// minute, so one booking's three links cost one look and a site that just came up is picked up quickly.
const SERVES_TTL_MS = 10 * 60 * 1000
const NOT_SERVING_TTL_MS = 60 * 1000
const GUEST_LINK_TIMEOUT_MS = 2500
const served = new Map<string, { at: number; host: string | null }>()

/** The Space's free website host (`<slug>.frequencylocal.com`) when it answers 200 over https now, else null.
 *  A slug with no free address, a certificate error, a timeout or any throw is null. Never throws. */
export async function servedFreeAddress(slug: string, deps: SiteAddressDeps & { now?: () => number } = {}): Promise<string | null> {
  const host = siteSubdomainHost(slug)
  if (!host) return null
  const now = (deps.now ?? Date.now)()
  const hit = served.get(host)
  if (hit && now - hit.at < (hit.host ? SERVES_TTL_MS : NOT_SERVING_TTL_MS)) return hit.host
  const state = await siteAddressState(host, { timeoutMs: GUEST_LINK_TIMEOUT_MS, ...deps })
  const result = state === 'live' ? host : null
  served.set(host, { at: now, host: result })
  return result
}

/** Tests only: forget every remembered answer. */
export function forgetServedAddresses(): void {
  served.clear()
}

export type SiteAddressAttach = (host: string) => Promise<{ ok: true } | { ok: false; error: string }>

/** Ask Vercel to attach `<slug>.frequencylocal.com`. Best effort: it never throws, and the result says
 *  whether the request landed so the caller can log a miss (every fail-safe needs a gate that notices it
 *  fired). A slug with no free address resolves `skipped`. */
export async function requestSiteAddress(
  slug: string,
  attach: SiteAddressAttach,
): Promise<{ host: string; requested: true } | { host: string | null; requested: false; error: string }> {
  const host = siteSubdomainHost(slug)
  if (!host) return { host: null, requested: false, error: 'no-free-address' }
  try {
    const attached = await attach(host)
    return attached.ok ? { host, requested: true } : { host, requested: false, error: attached.error }
  } catch (err) {
    return { host, requested: false, error: err instanceof Error ? err.message : 'attach-failed' }
  }
}
