// Member match preferences (Resonance Feed Phase 5, ADR-419). Reads the Phase 0
// member_match_prefs row that Phases 0 to 4 only RESERVED: the opt-in connect intent,
// romance mode, astrology opt-in, and birth data. Activated here. Owner-RLS table,
// reached untyped until the generated types regenerate (ADR-246). Fail-safe defaults.

import { createAdminClient } from '@/lib/supabase/admin'
// chart-data is pure (types + a fail-safe parser); the ephemeris itself stays behind
// lib/astrology/chart.ts, which only the save action imports (ADR-1138).
import { parseStoredChart, type NatalChart } from '@/lib/astrology/chart-data'
import { parseBirthSky, type BirthSky } from '@/lib/astrology/sky-data'
import { currentSky } from '@/lib/onesky/current-sky'
import { chartChip, chipLine, type StableUnderWindow, type TimeConfidence } from '@/lib/astrology/chart-chip'

export interface BirthData {
  /** 'YYYY-MM-DD'. The only field the sun-sign engine needs. */
  date: string
  /** New personal saves opt in to Team visibility separately from personal use. */
  teamSharing?: 'private' | 'shared'
  /** Optional local birth time 'HH:MM' (24h). With a place, it unlocks Human Design and the
   *  Ascendant (ADR-2020). */
  time?: string | null
  place?: { label: string; lat?: number | null; lng?: number | null } | null
  /** The IANA zone the time was read in, derived from the place at save. */
  tz?: string | null
  /** How sure the birth time is (LIVE-4403): 'about' = within an hour and a half. Absent = exact. */
  timeConfidence?: TimeConfidence | null
  /** For an 'about' time: which placements hold across the window (lib/astrology/chart-chip.ts). */
  stable?: StableUnderWindow | null
}

export interface MatchPrefs {
  /** What kinds of connection the member is open to. 'community' is the default. */
  connectIntent: string[]
  /** Opted into romance matching (off by default). Only ever paired with other opt-ins. */
  romanceMode: boolean
  /** Opted into the astrology compatibility signal (off by default). */
  astrologyOptIn: boolean
  /** Birth data, when provided. null until the member enters it. */
  birthData: BirthData | null
  /** The stored date-only natal chart (ADR-1138), computed at save time. null until the
   *  member (re)saves a birth date, or when the stored value fails the shape check. */
  natalChart: NatalChart | null
  /** The stored full birth sky (ADR-2020): every planet, and with a birth time the Human
   *  Design Design side and the angles. null until saved, or when the shape check fails. */
  birthSky: BirthSky | null
  /** Birth Chart Resonance (LIVE-4402 column, LIVE-4403): the chart counts in member matching. Off by default. */
  chartResonanceOptIn: boolean
  /** The chart counts in Housing roommate matches, when both people said yes. Off by default. */
  housingChartOptIn: boolean
  /** The profile chart chip (Sun, Moon, Rising, Human Design type only). Off by default. */
  chartPublic: boolean
}

const DEFAULT_MATCH_PREFS: MatchPrefs = {
  connectIntent: ['community'],
  romanceMode: false,
  astrologyOptIn: false,
  birthData: null,
  natalChart: null,
  birthSky: null,
  chartResonanceOptIn: false,
  housingChartOptIn: false,
  chartPublic: false,
}

interface RawPrefRow {
  profile_id: string
  connect_intent: string[] | null
  romance_mode: boolean | null
  astrology_opt_in: boolean | null
  birth_data: BirthData | null
  natal_chart?: unknown
  birth_sky?: unknown
  chart_resonance_opt_in?: boolean | null
  housing_chart_opt_in?: boolean | null
  chart_public?: boolean | null
}

function toPrefs(r: RawPrefRow | null): MatchPrefs {
  if (!r) return DEFAULT_MATCH_PREFS
  return {
    connectIntent: Array.isArray(r.connect_intent) && r.connect_intent.length ? r.connect_intent : ['community'],
    romanceMode: r.romance_mode === true,
    astrologyOptIn: r.astrology_opt_in === true,
    birthData: r.birth_data ?? null,
    natalChart: parseStoredChart(r.natal_chart),
    birthSky: parseBirthSky(r.birth_sky),
    chartResonanceOptIn: r.chart_resonance_opt_in === true,
    housingChartOptIn: r.housing_chart_opt_in === true,
    chartPublic: r.chart_public === true,
  }
}

/** Untyped handle for member_match_prefs (ADR-246). */
function prefsTable() {
  return createAdminClient() as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        eq: (col: string, v: string) => { maybeSingle: () => Promise<{ data: RawPrefRow | null }> }
        in: (col: string, v: string[]) => Promise<{ data: RawPrefRow[] | null }>
      }
    }
  }
}

/** The caller's match prefs, defaults when no row exists. Fail-safe. */
export async function getMyMatchPrefs(profileId: string): Promise<MatchPrefs> {
  try {
    const { data } = await prefsTable().from('member_match_prefs').select('*').eq('profile_id', profileId).maybeSingle()
    return toPrefs(data)
  } catch {
    return DEFAULT_MATCH_PREFS
  }
}

/** Match prefs for many profiles at once (the matching reads). Missing rows omitted. */
export async function getMatchPrefsFor(profileIds: string[]): Promise<Map<string, MatchPrefs>> {
  const out = new Map<string, MatchPrefs>()
  if (profileIds.length === 0) return out
  try {
    const { data } = await prefsTable().from('member_match_prefs').select('*').in('profile_id', profileIds)
    for (const r of (data ?? []) as RawPrefRow[]) out.set(r.profile_id, toPrefs(r))
  } catch {
    // fail-safe: empty map -> callers treat everyone as default (no romance, no astro)
  }
  return out
}

/** A member's profile chart chip line (LIVE-4403), or null unless they use their chart AND turned the chip on.
 *  Sun, Moon, Rising and Human Design type only (lib/astrology/chart-chip.ts). Fail-safe. */
export async function profileChartChip(profileId: string): Promise<string | null> {
  const p = await getMyMatchPrefs(profileId)
  if (!p.astrologyOptIn || !p.chartPublic) return null
  return chipLine(chartChip(currentSky(p.birthData, p.birthSky), p.birthData))
}
