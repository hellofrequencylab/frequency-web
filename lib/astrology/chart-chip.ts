// THE CHART CHIP AND HOW SURE A CHART IS (Birth Chart Resonance M1, owner 2026-12-17; LIVE-4403). PURE.
//
// A member may show a small chip on their profile: Sun, Moon, Rising and Human Design type, and nothing else.
// Never the Chinese animal and never a slow planet's sign: those name a birth year to anyone who knows the sky.
// The chip only names what the chart is sure of:
//   - A date-only chart is sampled at noon, and the Moon moves about 13 degrees a day, so the Moon sign shows
//     only when the noon Moon sits well inside its sign. Rising and Human Design need a birth time.
//   - A member can say their time is "about right" (within an hour and a half). Then the save looks at the sky at
//     both ends of that window (stableAcross) and each placement shows only when it holds across the window.

import { signFromLongitude } from './chart-data'
import { humanDesignFromSky, type HumanDesignChart } from './human-design'
import { norm360, type BirthSky } from './sky-data'
import { SIGN_INFO, type ZodiacSign } from './signs'

/** How far either side of an "about right" birth time the save checks, in minutes. */
export const TIME_WINDOW_MINUTES = 90

export type TimeConfidence = 'exact' | 'about'

/** Which placements hold across the whole birth-time window. */
export interface StableUnderWindow {
  moon: boolean
  rising: boolean
  hdType: boolean
  profile: boolean
}

interface ChartChip {
  sun: ZodiacSign
  moon: ZodiacSign | null
  rising: ZodiacSign | null
  hdType: HumanDesignChart['type'] | null
}

/** Degrees the Moon can drift from noon either way across a birth day (about 13 a day, so half that, rounded up). */
const NOON_MOON_DRIFT = 7

/** The noon Moon names the day's Moon sign only when it sits at least a half-day's drift inside the sign. */
export function moonSureFromDate(moonLon: number): boolean {
  const into = norm360(moonLon) % 30
  return into >= NOON_MOON_DRIFT && into <= 30 - NOON_MOON_DRIFT
}

function factsOf(sky: BirthSky) {
  const hd = humanDesignFromSky(sky)
  return {
    moon: signFromLongitude(sky.personality.moon),
    rising: sky.angles ? signFromLongitude(sky.angles.asc) : null,
    hdType: hd?.type ?? null,
    profile: hd?.profile ?? null,
  }
}

/** Compare the chart at the stated time with the charts at both ends of the window. A missing edge is not stable. */
export function stableAcross(center: BirthSky, edges: (BirthSky | null)[]): StableUnderWindow {
  const c = factsOf(center)
  const all = edges.map((e) => (e ? factsOf(e) : null))
  const holds = (k: keyof typeof c) => c[k] !== null && all.every((e) => e !== null && e[k] === c[k])
  return { moon: holds('moon'), rising: holds('rising'), hdType: holds('hdType'), profile: holds('profile') }
}

/** What the chip may name for this chart. null with no chart. */
export function chartChip(
  sky: BirthSky | null,
  birth: { timeConfidence?: TimeConfidence | null; stable?: StableUnderWindow | null } | null,
): ChartChip | null {
  if (!sky) return null
  const f = factsOf(sky)
  const sun = signFromLongitude(sky.personality.sun)
  if (sky.precision !== 'timed') {
    return { sun, moon: moonSureFromDate(sky.personality.moon) ? f.moon : null, rising: null, hdType: null }
  }
  if (birth?.timeConfidence === 'about') {
    const s = birth.stable
    return { sun, moon: s?.moon ? f.moon : null, rising: s?.rising ? f.rising : null, hdType: s?.hdType ? f.hdType : null }
  }
  return { sun, moon: f.moon, rising: f.rising, hdType: f.hdType }
}

/** "Aries Sun · Leo Moon · Libra Rising · Projector". */
export function chipLine(chip: ChartChip | null): string | null {
  if (!chip) return null
  return [
    `${SIGN_INFO[chip.sun].label} Sun`,
    chip.moon ? `${SIGN_INFO[chip.moon].label} Moon` : null,
    chip.rising ? `${SIGN_INFO[chip.rising].label} Rising` : null,
    chip.hdType,
  ].filter(Boolean).join(' · ')
}

/** The sky matching may read (LIVE-4404). An "about right" time whose Rising or Human Design type does not hold
 *  across the window falls back to the date-only planets, so matching never leans on a guessed placement. */
export function skyForMatching(
  sky: BirthSky | null,
  birth: { timeConfidence?: TimeConfidence | null; stable?: StableUnderWindow | null } | null,
): BirthSky | null {
  if (!sky || sky.precision !== 'timed' || birth?.timeConfidence !== 'about') return sky
  if (birth.stable?.rising && birth.stable.hdType) return sky
  return { v: 2, precision: 'date-only', instantMs: sky.instantMs, personality: sky.personality }
}
