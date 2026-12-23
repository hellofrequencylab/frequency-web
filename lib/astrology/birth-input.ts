import 'server-only'

// BIRTH DETAILS IN, STORED CHART OUT (ADR-1138, ADR-2020). The team save path into the ephemeris seam (the other is
// the member's own match-actions.ts; chart.test.ts pins both):
// a birth date (and an optional time and city) is checked here and turned into the three stored fields every
// reader uses (birth_data, natal_chart, birth_sky), with the same rules as the match settings save. Matching and
// the Team pages only ever read what this stored. Used by the team profile birth chart editor (LIVE-4095).

import { computeBirthSky, computeNatalChart } from '@/lib/astrology/chart'
import { localBirthToUtc } from '@/lib/astrology/sky-data'
import { tzFromLatLng } from '@/lib/time/zone'
import type { BirthData } from '@/lib/match/prefs'
import { stableAcross, TIME_WINDOW_MINUTES, type TimeConfidence } from '@/lib/astrology/chart-chip'

type BirthPlaceInput = { label: string; lat: number; lng: number }

interface BirthInput {
  /** 'YYYY-MM-DD'. */
  date: string
  /** Local 'HH:MM'; empty or absent means unknown. */
  time?: string | null
  /** The birth city; null means unknown. */
  place?: BirthPlaceInput | null
  /** How sure the time is (LIVE-4403). 'about' = within an hour and a half; absent = treated as exact. */
  timeConfidence?: TimeConfidence | null
}

/** The three stored fields, written together so the chart always matches the details. */
interface BirthRecord {
  birth_data: BirthData
  natal_chart: unknown
  birth_sky: unknown
}

/** Check one set of birth details and compute the stored chart. Returns an error message a person can act on. */
export function buildBirthRecord(input: BirthInput): { record: BirthRecord } | { error: string } {
  const d = typeof input?.date === 'string' ? input.date.trim() : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { error: 'Enter the birth date as YYYY-MM-DD.' }
  const year = Number(d.slice(0, 4))
  if (year < 1900 || year > 2025) return { error: 'That birth year looks off.' }

  const day = new Date(d + 'T00:00:00Z')
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== d) {
    return { error: 'Choose a valid calendar date.' }
  }
  if (input.time != null && typeof input.time !== 'string') return { error: 'Enter the birth time as HH:MM.' }
  const t = (input.time ?? '').trim()
  if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return { error: 'Enter the birth time as HH:MM.' }

  let place: BirthData['place'] = null
  const p = input.place
  if (p) {
    const okPlace =
      typeof p.label === 'string' && p.label.trim().length > 0 && p.label.length <= 200 &&
      Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 &&
      Number.isFinite(p.lng) && Math.abs(p.lng) <= 180
    if (!okPlace) return { error: 'Pick the birth city from the list.' }
    place = { label: p.label.trim(), lat: p.lat, lng: p.lng }
  }

  const tz = place?.lat != null && place.lng != null ? tzFromLatLng(place.lat, place.lng) : null
  const birth: BirthData = { date: d, time: t || null, place, tz }
  // A birth time only counts with a place: without the zone we would guess the instant, and Human Design would
  // invent a chart. Time + place gives a timed sky; anything less, a date-only one.
  const instantMs = t && tz ? localBirthToUtc(d, t, tz) : null
  if (t && tz) {
    if (instantMs === null) return { error: 'Check the birth date, local time and city.' }
    const local = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(instantMs)
    const parts = Object.fromEntries(local.map(part => [part.type, part.value]))
    if ([parts.year, parts.month, parts.day].join('-') !== d || parts.hour + ':' + parts.minute !== t) {
      return { error: 'That local time was skipped by a clock change. Check the time or choose unknown.' }
    }
  }
  const at = (ms: number) => computeBirthSky({ instantMs: ms, lat: place?.lat ?? undefined, lng: place?.lng ?? undefined })
  const sky = instantMs !== null ? at(instantMs) : computeBirthSky({ date: d })
  if (!sky) return { error: 'We could not calculate this sky. Check the birth details and try again.' }
  // An "about right" time (LIVE-4403): read the sky at both ends of the window and keep only what holds across it.
  if (t && input.timeConfidence) birth.timeConfidence = input.timeConfidence
  if (sky && instantMs !== null && input.timeConfidence === 'about') {
    const w = TIME_WINDOW_MINUTES * 60_000
    birth.stable = stableAcross(sky, [at(instantMs - w), at(instantMs + w)])
  }
  return {
    record: {
      birth_data: birth,
      natal_chart: computeNatalChart(birth),
      birth_sky: sky,
    },
  }
}
