// Natal-chart COMPUTATION (DEF-HOUS, ADR-1138). Charts are computed by an IN-PROCESS JS
// ephemeris (astronomy-engine: pure JS, zero dependencies, no native module, no WASM,
// 1.8 MB installed), server-side AT SAVE TIME, and STORED on member_match_prefs.natal_chart.
// Matching reads the stored chart; nothing ever computes a chart per-request. Owner ruling
// 2026-08-25; no external astrology API.
//
// 🔴 IMPORT SEAM (build-budget, DEPLOY-SAFETY): this file is the ONLY module that may import
// 'astronomy-engine', and this file may only be imported from the profile-save path
// (app/(main)/settings/connections/match-actions.ts), the team birth chart save
// (lib/astrology/birth-input.ts, server-only, imported only by app/(main)/team/birth-actions.ts) and tests. Never from a root layout, a
// shared server module, or anything reachable from the app shell — anything reachable from a
// shared module is multiplied by every route beneath it. chart.test.ts pins both directions
// of this seam. The data shapes live in ./chart-data and pairwise compatibility in
// ./synastry (pure math) plus the SQL mirror public.housing_natal_compat, so READERS of
// stored charts never pull the ephemeris.
//
// PRECISION, stated honestly: we collect a birth DATE only, so the chart is computed at
// 12:00 UTC on that date and marked precision 'date-only'. The Sun and the slower bodies are
// solid at that precision; the Moon moves ~13 degrees a day, so its longitude is a midpoint
// estimate and its sign can be off on the roughly one day in three when the Moon changes
// sign. That is acceptable for a quiet 5% matching signal and is recorded on the chart so a
// future timed chart (birth_data reserves time + place for it) can supersede it cleanly.

import {
  Body, Ecliptic, EclipticGeoMoon, GeoMoonState, GeoVector, RotateState, Rotation_EQJ_ECT, SiderealTime, SunPosition,
} from 'astronomy-engine'
import { signFromLongitude, type ChartPoint, type NatalChart } from './chart-data'
import { norm360, type BirthSky, type SkyLongitudes } from './sky-data'

const round3 = (n: number) => Math.round(n * 1000) / 1000

/**
 * Compute a date-only natal chart for a 'YYYY-MM-DD' birth date. Deterministic: the same
 * date always yields the same chart, so re-saving is idempotent. Returns null on any
 * malformed or impossible date, or if the ephemeris throws — the caller stores null and
 * matching falls back to the sun-sign signal, never an error.
 */
export function computeNatalChart(birth: { date: string | null | undefined }): NatalChart | null {
  const raw = (birth.date ?? '').trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  // Reject impossible dates (2000-02-30 silently rolls over in Date.UTC; round-trip check).
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null

  try {
    const point = (lon: number): ChartPoint => ({ lon: round3(((lon % 360) + 360) % 360), sign: signFromLongitude(lon) })
    const planet = (b: Body): ChartPoint => point(Ecliptic(GeoVector(b, dt, true)).elon)
    return {
      v: 1,
      precision: 'date-only',
      bodies: {
        sun: point(SunPosition(dt).elon),
        moon: point(EclipticGeoMoon(dt).lon),
        mercury: planet(Body.Mercury),
        venus: planet(Body.Venus),
        mars: planet(Body.Mars),
        jupiter: planet(Body.Jupiter),
        saturn: planet(Body.Saturn),
      },
    }
  } catch {
    return null
  }
}

// ── The FULL birth sky (Onesky port) ───────────────────────────────────────────────────
// Ported from Onesky (hellofrequencylab/energetics), which computes with the Swiss Ephemeris.
// That library is AGPL or paid-licence and a native module, so it is NOT imported here: the
// same math runs on astronomy-engine, behind this same seam. Readers use ./sky-data.

const DEG = Math.PI / 180
const SOLAR_DEG_PER_DAY = 0.9856473
const DAY_MS = 86_400_000

/** True (osculating) lunar ascending node, degrees: the node of the plane the Moon's
 *  instantaneous orbit sits in (angular momentum r x v, rotated to the ecliptic of date). This
 *  is the "true node" Human Design and the Swiss Ephemeris use; the mean node can be ~1.7
 *  degrees away, which is enough to move a gate. */
function trueNode(dt: Date): number {
  const state = RotateState(Rotation_EQJ_ECT(dt), GeoMoonState(dt))
  const hx = state.y * state.vz - state.z * state.vy
  const hy = state.z * state.vx - state.x * state.vz
  return norm360(Math.atan2(hx, -hy) / DEG)
}

function longitudesAt(dt: Date): SkyLongitudes {
  const planet = (b: Body) => round3(norm360(Ecliptic(GeoVector(b, dt, true)).elon))
  return {
    sun: round3(norm360(SunPosition(dt).elon)),
    moon: round3(norm360(EclipticGeoMoon(dt).lon)),
    mercury: planet(Body.Mercury),
    venus: planet(Body.Venus),
    mars: planet(Body.Mars),
    jupiter: planet(Body.Jupiter),
    saturn: planet(Body.Saturn),
    uranus: planet(Body.Uranus),
    neptune: planet(Body.Neptune),
    pluto: planet(Body.Pluto),
    northNode: round3(trueNode(dt)),
  }
}

/** The Human Design Design instant: when the Sun stood 88 degrees of arc before birth. */
function designInstant(birthMs: number, birthSun: number): number {
  const target = norm360(birthSun - 88)
  let t = birthMs - 88.5 * DAY_MS
  for (let i = 0; i < 12; i++) {
    let d = norm360(SunPosition(new Date(t)).elon - target)
    if (d > 180) d -= 360
    if (Math.abs(d) < 1e-6) break
    t -= (d / SOLAR_DEG_PER_DAY) * DAY_MS
  }
  return t
}

/** Ascendant + Midheaven for a UTC instant and place (latitude north +, longitude east +). */
function anglesAt(dt: Date, lat: number, lng: number): { asc: number; mc: number } {
  const T = (dt.getTime() / DAY_MS + 2440587.5 - 2451545.0) / 36525
  const eps = (23.4392911 - 0.0130042 * T) * DEG
  const ramc = norm360(SiderealTime(dt) * 15 + lng) * DEG
  const mc = norm360(Math.atan2(Math.sin(ramc), Math.cos(ramc) * Math.cos(eps)) / DEG)
  const asc = norm360(
    Math.atan2(Math.cos(ramc), -(Math.sin(ramc) * Math.cos(eps) + Math.tan(lat * DEG) * Math.sin(eps))) / DEG,
  )
  return { asc: round3(asc), mc: round3(mc) }
}

/**
 * Compute the full birth sky. Pass `instantMs` (a real UTC birth instant, see
 * localBirthToUtc) for a timed chart, or a 'YYYY-MM-DD' `date` alone for a date-only one.
 * Deterministic; returns null on bad input or if the ephemeris throws.
 */
export function computeBirthSky(birth: {
  date?: string | null
  instantMs?: number | null
  lat?: number | null
  lng?: number | null
}): BirthSky | null {
  try {
    if (typeof birth.instantMs === 'number' && Number.isFinite(birth.instantMs)) {
      const dt = new Date(birth.instantMs)
      const personality = longitudesAt(dt)
      const design = longitudesAt(new Date(designInstant(birth.instantMs, personality.sun)))
      const hasPlace =
        typeof birth.lat === 'number' && typeof birth.lng === 'number' &&
        Math.abs(birth.lat) <= 66 && Math.abs(birth.lng) <= 180
      return {
        v: 2,
        precision: 'timed',
        instantMs: birth.instantMs,
        personality,
        design,
        ...(hasPlace ? { angles: anglesAt(dt, birth.lat as number, birth.lng as number) } : {}),
      }
    }
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((birth.date ?? '').trim())
    if (!m) return null
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    const dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0))
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null
    return { v: 2, precision: 'date-only', instantMs: dt.getTime(), personality: longitudesAt(dt) }
  } catch {
    return null
  }
}
