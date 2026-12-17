// BIRTH CHART RESONANCE: THE CHART TERM (M2, owner 2026-12-17; LIVE-4404). PURE.
//
// How well two members' charts fit, for the Resonance re-ranker (lib/resonance/score.ts chartFit, at most 30
// percent of affinity). Read ONLY between two people who both turned Birth Chart Resonance on (and "Use my
// chart"). The fit is the same personality match the Team uses (astrology, Human Design and the Chinese year,
// no Venus or Mars), on the sky each person is sure of (skyForMatching).
//
// The why-line never names anything the other person did not make public: with their chip on it may name their
// Sun sign (always on their chip); without it, it says only that the charts click. A growth pair gets no line.

import { chartChip, skyForMatching, type StableUnderWindow, type TimeConfidence } from '@/lib/astrology/chart-chip'
import { personalityMatch } from '@/lib/astrology/personality'
import { SIGN_INFO } from '@/lib/astrology/signs'
import type { BirthSky } from '@/lib/astrology/sky-data'

export interface ChartSide {
  sky: BirthSky | null
  birth: { date: string; timeConfidence?: TimeConfidence | null; stable?: StableUnderWindow | null } | null
  /** Both switches: Use my chart and Birth Chart Resonance. */
  optedIn: boolean
  /** The profile chip is on, so its placements are public. */
  chartPublic: boolean
}

/** The chart fit between the anchor and a candidate, and the why-line the anchor may see. Null when either side
 *  has not opted in or has no chart. */
export function chartFit(anchor: ChartSide, other: ChartSide): { fit: number; why: string | null } | null {
  if (!anchor.optedIn || !other.optedIn || !anchor.birth || !other.birth) return null
  const a = skyForMatching(anchor.sky, anchor.birth)
  const b = skyForMatching(other.sky, other.birth)
  if (!a || !b) return null
  const m = personalityMatch({ sky: a, birthDate: anchor.birth.date }, { sky: b, birthDate: other.birth.date })
  if (!m) return null
  if (m.band === 'growth pair') return { fit: m.score, why: null }
  const verb = m.band === 'natural fit' ? 'your charts click' : 'your charts balance'
  const chip = other.chartPublic ? chartChip(other.sky, other.birth) : null
  return { fit: m.score, why: chip ? `${verb} (they are a ${SIGN_INFO[chip.sun].label} Sun)` : verb }
}
