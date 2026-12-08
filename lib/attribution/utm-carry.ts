// Carry a visitor's utm_* tags across our own redirects and links (LIVE-3181).
//
// First-touch capture (first-touch.ts) only sees the URL the visitor lands on. When a route
// redirects before anything renders, or a page links on to /join, the tags must ride along or the
// arrival reads as direct. This module is the one place that picks the five standard tags off a
// request and puts them back onto an internal href. Pure and edge-safe: no server-only imports, so a
// page, a server action and a client component can all use it.

export const UTM_CARRY_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const
export type UtmCarryKey = (typeof UTM_CARRY_KEYS)[number]
export type UtmCarry = Partial<Record<UtmCarryKey, string>>

type ParamReader = { get(key: string): string | null | undefined }
type ParamBag = Record<string, string | string[] | undefined>

/** Pick the utm_* tags from a URLSearchParams, a Next searchParams object, or an untrusted record
 *  (a server action argument). Values are trimmed and clipped; anything else is dropped. */
export function utmFrom(params: ParamReader | ParamBag | null | undefined): UtmCarry {
  const out: UtmCarry = {}
  if (!params || typeof params !== 'object') return out
  const reader = typeof (params as ParamReader).get === 'function' ? (params as ParamReader) : null
  for (const key of UTM_CARRY_KEYS) {
    const raw = reader ? reader.get(key) : (params as ParamBag)[key]
    const v = Array.isArray(raw) ? raw[0] : raw
    if (typeof v !== 'string') continue
    const t = v.trim().slice(0, 200)
    if (t) out[key] = t
  }
  return out
}

/** Append the carried tags to an internal href, keeping its own query and hash. A tag the href
 *  already names is left as it is. */
export function withUtm(href: string, utm: UtmCarry): string {
  const entries = UTM_CARRY_KEYS.filter((k) => utm[k]).map((k) => [k, utm[k] as string] as const)
  if (entries.length === 0) return href
  const hashAt = href.indexOf('#')
  const hash = hashAt >= 0 ? href.slice(hashAt) : ''
  const base = hashAt >= 0 ? href.slice(0, hashAt) : href
  const qAt = base.indexOf('?')
  const path = qAt >= 0 ? base.slice(0, qAt) : base
  const q = new URLSearchParams(qAt >= 0 ? base.slice(qAt + 1) : '')
  for (const [k, v] of entries) if (!q.has(k)) q.set(k, v)
  return `${path}?${q.toString()}${hash}`
}
