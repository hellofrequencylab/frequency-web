// The FULL birth-sky data shapes (Onesky port, ADR on the ledger row LIVE-ONESKY). Pure, no
// ephemeris import: everything that READS a stored sky (Human Design, the Chinese zodiac, the
// work-together lens) imports from here. The only writer is lib/astrology/chart.ts
// computeBirthSky(), behind the ephemeris seam.
//
// Two precisions, stated honestly:
//  - 'date-only': no birth time. Sampled at 12:00 UTC on the date, like the v1 chart. The
//    Moon can be off by a sign; no Human Design (gates move too fast), no angles.
//  - 'timed': a real UTC instant. Adds the Human Design Design side (the Sun 88 degrees of
//    arc before birth) and, when a place is known, the Ascendant and Midheaven.

export const SKY_BODIES = [
  'sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn',
  'uranus', 'neptune', 'pluto', 'northNode',
] as const
export type SkyBody = (typeof SKY_BODIES)[number]

/** Geocentric apparent tropical ecliptic longitude per body, degrees [0,360). */
export type SkyLongitudes = Record<SkyBody, number>

export interface BirthSky {
  v: 2
  precision: 'date-only' | 'timed'
  /** The UTC instant the sky was sampled at (ms since epoch). */
  instantMs: number
  /** Birth (Personality) positions. */
  personality: SkyLongitudes
  /** The Human Design Design positions (Sun 88 degrees earlier). Timed charts only. */
  design?: SkyLongitudes
  /** Ascendant / Midheaven longitudes. Timed charts with a place only. */
  angles?: { asc: number; mc: number }
}

export const norm360 = (lon: number): number => ((lon % 360) + 360) % 360

function isLongitudes(value: unknown): value is SkyLongitudes {
  if (typeof value !== 'object' || value === null) return false
  const rec = value as Record<string, unknown>
  return SKY_BODIES.every((b) => typeof rec[b] === 'number' && Number.isFinite(rec[b] as number))
}

/** Fail-safe read of a stored sky (jsonb). Returns null on any junk, never throws. */
export function parseBirthSky(value: unknown): BirthSky | null {
  if (typeof value !== 'object' || value === null) return null
  const s = value as Partial<BirthSky>
  if (s.v !== 2) return null
  if (s.precision !== 'date-only' && s.precision !== 'timed') return null
  if (typeof s.instantMs !== 'number' || !Number.isFinite(s.instantMs)) return null
  if (!isLongitudes(s.personality)) return null
  if (s.design !== undefined && !isLongitudes(s.design)) return null
  if (s.angles !== undefined) {
    const a = s.angles as { asc?: unknown; mc?: unknown }
    if (typeof a.asc !== 'number' || typeof a.mc !== 'number') return null
  }
  return s as BirthSky
}

/**
 * Convert a LOCAL wall-clock birth time in an IANA zone to a UTC instant. Pure (uses Intl,
 * which carries the tz database, so historical DST rules apply). Returns null on a malformed
 * date/time or an unknown zone. For a wall time that a DST jump skipped, the result lands on
 * the shifted side; for a repeated hour, the first occurrence.
 */
export function localBirthToUtc(date: string, time: string, timeZone: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!d || !t) return null
  const [y, mo, da, h, mi] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])]
  if (h > 23 || mi > 59) return null
  const asUtc = Date.UTC(y, mo - 1, da, h, mi)
  const check = new Date(asUtc)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== da) return null
  let fmt: Intl.DateTimeFormat
  try {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    })
  } catch {
    return null
  }
  const offsetAt = (ms: number): number => {
    const parts = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((p) => [p.type, p.value]))
    const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute))
    return wall - Math.floor(ms / 60000) * 60000
  }
  // Two passes settle the offset across a DST boundary.
  let guess = asUtc - offsetAt(asUtc)
  guess = asUtc - offsetAt(guess)
  return guess
}
