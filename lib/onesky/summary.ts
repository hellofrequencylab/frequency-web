// THE OPT-IN ONESKY SUMMARY (Path B produces it; Team and Energy Matrix are the only consumers).
//
// One narrow, typed value that another surface may show about a person. It carries no birth date, time, city,
// time zone, coordinates, birth instant, planet longitudes or degrees. It also leaves out the Chinese year and the
// numerology numbers: with a rough age, either can narrow down a birth date (the profile chip follows the same rule).
//
// The function is pure. The consumer reads the subject's stored preferences and makes the current Team check on the
// server for this request, then passes both in. A missing or withdrawn consent returns null, never a partial value.
import { chartChip } from '@/lib/astrology/chart-chip'
import { SIGN_INFO } from '@/lib/astrology/signs'
import type { MatchPrefs } from '@/lib/match/prefs'
import { oneskyReading } from './reading'

const oneskySummaryAudiences = ['team', 'energy-matrix'] as const
type OneskySummaryAudience = typeof oneskySummaryAudiences[number]

export type OneskySummary = {
  v: 1
  audience: OneskySummaryAudience
  /** How much the chart can say. A date-only chart never carries a rising sign or a Human Design type. */
  precision: 'timed' | 'approximate' | 'date-only'
  /** Sign names. null when the chart cannot be sure of it. */
  sun: string | null
  moon: string | null
  rising: string | null
  humanDesignType: string | null
  /** Theme words that at least two systems share. No scores. */
  themes: string[]
}

export type OneskySummaryRequest = {
  audience: OneskySummaryAudience
  /** The stored record of the person the summary describes. */
  subject: Pick<MatchPrefs, 'astrologyOptIn' | 'birthData' | 'birthSky'>
  /** True when the signed-in viewer is that person. */
  viewerIsSubject: boolean
  /** Team only: the subject holds a current Team seat, checked on the server for this request. */
  subjectOnTeam?: boolean
}

export function oneskySummary(request: OneskySummaryRequest): OneskySummary | null {
  if (!request || !oneskySummaryAudiences.includes(request.audience)) return null
  const { audience, subject, viewerIsSubject, subjectOnTeam } = request
  const birth = subject?.birthData
  const sky = subject?.birthSky
  // Using the chart at all is the first consent. Without it a stored sky is treated as absent.
  if (subject?.astrologyOptIn !== true || !birth?.date || !sky) return null
  // Energy Matrix is the member's own page. Nobody else receives that summary.
  if (audience === 'energy-matrix' && viewerIsSubject !== true) return null
  // Team needs a current seat and the member's explicit choice to share. An unset choice is not consent.
  if (audience === 'team' && (subjectOnTeam !== true || birth.teamSharing !== 'shared')) return null

  const about = birth.timeConfidence === 'about'
  const reading = oneskyReading(birth.date, sky, about)
  const chip = chartChip(sky, birth)
  if (!reading || !chip) return null
  const name = (sign: keyof typeof SIGN_INFO | null) => (sign ? SIGN_INFO[sign].label : null)
  const humanDesignType = chip.hdType
  // A shared theme must still rest on two systems once an unsure Human Design type is set aside.
  const themes = reading.recurring
    .filter(row => row.sources.filter(source => source !== 'Human Design' || humanDesignType).length > 1)
    .map(row => row.theme)
  return Object.freeze({
    v: 1 as const,
    audience,
    precision: !reading.timed ? 'date-only' as const : reading.approximate ? 'approximate' as const : 'timed' as const,
    sun: reading.sun,
    moon: reading.timed ? name(chip.moon) : reading.moon,
    rising: name(chip.rising),
    humanDesignType,
    themes,
  })
}
