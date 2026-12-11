// LIVE-3593: where a /join visitor is, read from Vercel's IP geo headers, so the beta offer can speak to them.
// North County keeps "Find your people in North County"; the rest of San Diego gets its own city name with
// the local proof (the calendar is a short drive away); anywhere else gets its city and an honest "started in
// North County" line; no header (local dev, a VPN, a bot) gets a plain version. Pure, so it is unit-checkable.
import { FOUNDING_CITIES } from '@/lib/site'

export type JoinArea =
  | { kind: 'north-county'; city: string | null }
  | { kind: 'nearby'; city: string }
  | { kind: 'away'; city: string }
  | { kind: 'unknown'; city: null }

const NORTH_COUNTY = new Set(
  [
    ...FOUNDING_CITIES,
    'Fallbrook',
    'Poway',
    'Rancho Santa Fe',
    'Valley Center',
    'Bonsall',
    'Ramona',
    'La Costa',
    'Carmel Valley',
    'Rancho Bernardo',
  ].map((c) => c.toLowerCase()),
)

const SAN_DIEGO_METRO = new Set(
  [
    'San Diego',
    'La Jolla',
    'Chula Vista',
    'El Cajon',
    'La Mesa',
    'Santee',
    'Coronado',
    'National City',
    'Lemon Grove',
    'Imperial Beach',
    'Spring Valley',
    'Lakeside',
  ].map((c) => c.toLowerCase()),
)

/** Vercel URI-encodes the city header ("San%20Marcos"). Anything odd reads as unknown, never as text. */
function cleanCity(raw: string | null | undefined): string | null {
  if (!raw) return null
  let city: string
  try {
    city = decodeURIComponent(raw).trim()
  } catch {
    return null
  }
  if (!city || city.length > 40 || !/^[\p{L}\p{M} .'’-]+$/u.test(city)) return null
  return city
}

/** Reads `x-vercel-ip-city` and `x-vercel-ip-country-region` (ISO 3166-2 subdivision, "CA"). */
export function joinAreaFrom(get: (name: string) => string | null): JoinArea {
  const city = cleanCity(get('x-vercel-ip-city'))
  if (!city) return { kind: 'unknown', city: null }
  const key = city.toLowerCase()
  const region = (get('x-vercel-ip-country-region') ?? '').toUpperCase()
  const californian = !region || region === 'CA'
  if (californian && NORTH_COUNTY.has(key)) return { kind: 'north-county', city }
  if (californian && SAN_DIEGO_METRO.has(key)) return { kind: 'nearby', city }
  return { kind: 'away', city }
}
