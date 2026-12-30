import type { BirthSky } from '@/lib/astrology/sky-data'
import type { BirthData } from '@/lib/match/prefs'

/** A cached calculation is usable only for the current birth details. Do not relabel an
 * earlier timed calculation as date-only. Even its positions would reveal the former time. */
export function currentSky(birth: BirthData | null, sky: BirthSky | null): BirthSky | null {
  if (!birth || !sky || typeof birth.date !== 'string') return null
  if (sky.precision === 'date-only') {
    if (sky.instantMs !== Date.parse(birth.date + 'T12:00:00Z')) return null
    return { v: 2, precision: 'date-only', instantMs: sky.instantMs, personality: sky.personality }
  }
  if (!birth.time || !birth.tz || birth.place?.lat == null || birth.place.lng == null) return null
  // Read the actual local minute back. This also rejects a wall time skipped by a clock change.
  try {
    const local = new Intl.DateTimeFormat('en-GB', {
      timeZone: birth.tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(sky.instantMs)
    const p = Object.fromEntries(local.map(part => [part.type, part.value]))
    return birth.date === [p.year, p.month, p.day].join('-') && birth.time === p.hour + ':' + p.minute ? sky : null
  } catch {
    return null
  }
}
