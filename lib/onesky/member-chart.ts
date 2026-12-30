import type { MatchPrefs } from '@/lib/match/prefs'
import { isTeamChartVisible } from '@/lib/team/chart-visibility'
import { currentSky } from '@/lib/onesky/current-sky'
import { chartChip, chipLine } from '@/lib/astrology/chart-chip'
import { oneskyReading } from './reading'

// Both member routes render the caller's record only. No stale sky may survive withdrawing use.
export function memberChart(prefs: MatchPrefs, onTeam: boolean) {
  const birth = prefs.birthData
  const enabled = prefs.astrologyOptIn && !!birth?.date
  const sky = enabled ? currentSky(birth, prefs.birthSky) : null
  const reading = enabled ? oneskyReading(birth.date, sky, birth.timeConfidence === 'about') : null
  const chip = reading && prefs.chartPublic ? chipLine(chartChip(sky, birth)) : null
  const timeSure: 'unknown' | 'about' | 'exact' = !birth?.time ? 'unknown' : birth.timeConfidence === 'about' ? 'about' : 'exact'
  return {
    reading, chip, sky,
    initial: {
      date: birth?.date ?? '',
      time: birth?.time ?? '',
      timeSure,
      place: birth?.place && typeof birth.place.lat === 'number' && typeof birth.place.lng === 'number'
        ? { label: birth.place.label, lat: birth.place.lat, lng: birth.place.lng } : null,
      useChart: enabled,
      resonance: enabled && prefs.chartResonanceOptIn,
      chartPublic: enabled && prefs.chartPublic,
      teamSharing: onTeam ? isTeamChartVisible(enabled, birth) : undefined,
    } as const,
  }
}
