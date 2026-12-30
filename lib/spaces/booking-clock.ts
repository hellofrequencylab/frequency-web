// The visitor preview and the authenticated availability check share this clock.
const cache = new Map<string, Intl.DateTimeFormat>()

/** The wall-clock parts of a UTC instant AS SEEN in an IANA timezone. Uses Intl (no tz library):
 *  formatToParts gives the local Y/M/D/H/M for `date` in `timezone`. Returns null for an invalid
 *  timezone (fail-safe: the caller falls back to UTC). */
export function wallPartsInZone(
  date: Date,
  timezone: string,
): { year: number; month: number; day: number; hour: number; minute: number } | null {
  try {
    const fmt =
      cache.get(timezone) ??
      new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    if (!cache.has(timezone)) {
      if (cache.size >= 64) cache.clear()
      cache.set(timezone, fmt)
    }
    const parts = fmt.formatToParts(date)
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
    let hour = get('hour')
    // Intl can emit '24' for midnight in some engines; normalize to 0.
    if (hour === 24) hour = 0
    const year = get('year')
    const month = get('month')
    const day = get('day')
    const minute = get('minute')
    if ([year, month, day, hour, minute].some((n) => Number.isNaN(n))) return null
    return { year, month, day, hour, minute }
  } catch {
    return null
  }
}

/** The offset (in minutes) `timezone` is ahead of UTC at the instant `date`. Computed by comparing
 *  the zone's wall-clock to the same fields read as UTC. Positive east of UTC (e.g. +120 for
 *  Europe/Athens in summer), negative west (e.g. -300 for America/New_York in winter). Fail-safe to
 *  0 (UTC) on an invalid zone. */
export function zoneOffsetMinutes(date: Date, timezone: string): number {
  const parts = wallPartsInZone(date, timezone)
  if (!parts) return 0
  // The wall-clock fields interpreted AS IF they were UTC, minus the real instant, is the offset.
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
  return Math.round((asUtc - date.getTime()) / 60000)
}

/** The absolute UTC instant for a LOCAL wall-clock time (a calendar date plus minutes-from-midnight)
 *  in `timezone`. The robust two-pass offset solve: guess the instant as if the wall time were UTC,
 *  read the zone's offset there, correct, then re-read the offset at the corrected instant (handles
 *  DST transitions where the offset itself shifts). Pure. */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  minutesFromMidnight: number,
  timezone: string,
): Date {
  const hour = Math.floor(minutesFromMidnight / 60)
  const minute = minutesFromMidnight % 60
  // First guess: treat the wall time as if it were already UTC.
  const guess = Date.UTC(year, month - 1, day, hour, minute)
  const offset1 = zoneOffsetMinutes(new Date(guess), timezone)
  const corrected = guess - offset1 * 60000
  // Re-read the offset at the corrected instant; if it changed (a DST edge), apply the new one.
  const offset2 = zoneOffsetMinutes(new Date(corrected), timezone)
  const finalMs = offset2 === offset1 ? corrected : guess - offset2 * 60000
  return new Date(finalMs)
}

// A wall time in a spring-forward gap can round-trip into a closed hour.
// Reject that candidate instead of silently moving it. Repeated hours keep
// the same single instant selected by the existing booking rule.
export function exactSlotTime(year: number, month: number, day: number, minute: number, timezone: string) {
  const date = zonedTimeToUtc(year, month, day, minute, timezone)
  const actual = wallPartsInZone(date, timezone)
  return actual &&
    actual.year === year &&
    actual.month === month &&
    actual.day === day &&
    actual.hour * 60 + actual.minute === minute
    ? date.getTime()
    : null
}
