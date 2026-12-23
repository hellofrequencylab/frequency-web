import 'server-only'
import { suppressTracing } from '@sentry/nextjs'

// The birth city search, asked from our server. The browser sends the typed text to Frequency only
// (app/(main)/apps/onesky/actions.ts), and this module is the single place that talks to the outside
// place index. It sends the text and four fixed settings: no cookie, no member, no address, no referrer.
// Nothing here writes a log line, and nothing is stored: every search is asked fresh.
//
// The place index takes the text in its address. Error reporting traces outgoing requests by address
// (a span, a breadcrumb and trace headers on the request itself), so the one request below is made
// with tracing suppressed. Nothing else is reported from this module.

export type BirthCityPlace = { label: string; lat: number; lng: number }
export type BirthCityResult =
  | { status: 'ok'; places: BirthCityPlace[] }
  | { status: 'invalid' | 'limited' | 'denied' | 'unavailable' }

const BIRTH_CITY_MIN = 2
const BIRTH_CITY_MAX = 80
/** Searches one member may make in a minute. A typed city is a handful of pauses, so this is generous. */
export const BIRTH_CITY_LIMIT = 30
export const BIRTH_CITY_TIMEOUT_MS = 4000
const RESULTS = 6
const LABEL_MAX = 120
const REPLY_MAX = 200_000
const PLACE_INDEX = 'https://photon.komoot.io/api/'
// Letters and digits in any script, spaces, and the punctuation place names use.
const PLACE_NAME = /^[\p{L}\p{M}\p{N} .,'’()-]+$/u

/** The text we are willing to look up, tidied, or null when it is not a place name. */
export function birthCityQuery(text: unknown): string | null {
  if (typeof text !== 'string' || text.length > BIRTH_CITY_MAX * 4) return null
  const q = text.normalize('NFC').trim().replace(/ {2,}/g, ' ')
  if (q.length < BIRTH_CITY_MIN || q.length > BIRTH_CITY_MAX) return null
  if (!PLACE_NAME.test(q) || !/\p{L}/u.test(q)) return null
  return q
}

function places(reply: unknown): BirthCityPlace[] | null {
  const features = (reply as { features?: unknown } | null)?.features
  if (!Array.isArray(features)) return null
  const seen = new Set<string>()
  const out: BirthCityPlace[] = []
  for (const feature of features) {
    if (out.length >= RESULTS) break
    const { properties, geometry } = (feature ?? {}) as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } }
    const point = geometry?.coordinates
    if (!properties || !Array.isArray(point)) continue
    const [lng, lat] = point as unknown[]
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue
    const label = [properties.name, properties.state, properties.country].filter(part => typeof part === 'string' && part.trim()).join(', ')
    if (!label || label.length > LABEL_MAX || seen.has(label)) continue
    seen.add(label)
    out.push({ label, lat, lng })
  }
  return out
}

/**
 * Look up a tidied query (from `birthCityQuery`). The caller has already decided who is asking.
 * Any failure is the one answer `unavailable`: the cause can quote the request, so it is dropped here.
 */
export async function lookUpBirthCity(q: string): Promise<BirthCityResult> {
  const params = new URLSearchParams({ q, limit: String(RESULTS), lang: 'en' })
  for (const layer of ['city', 'locality', 'district']) params.append('layer', layer)
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), BIRTH_CITY_TIMEOUT_MS)
  try {
    const res = await suppressTracing(() => fetch(PLACE_INDEX + '?' + params.toString(), {
      method: 'GET',
      headers: { accept: 'application/json' },
      credentials: 'omit',
      referrer: '',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-store',
      signal: stop.signal,
    }))
    if (!res.ok) return { status: 'unavailable' }
    const text = await res.text()
    if (text.length > REPLY_MAX) return { status: 'unavailable' }
    const found = places(JSON.parse(text))
    return found ? { status: 'ok', places: found } : { status: 'unavailable' }
  } catch {
    return { status: 'unavailable' }
  } finally {
    clearTimeout(timer)
  }
}
