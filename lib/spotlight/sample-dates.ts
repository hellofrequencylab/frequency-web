// SAMPLE DATES FOR KIT SPOTLIGHTS (LIVE-4399). A kit's sample openings (the gallery card, the editor preview, a theme's demo
// Spotlight) used to name fixed November days, so in any other month the sample read as stale. These dates roll: the first one
// lands four days from today and the rest keep the kit's own spacing. A live Spotlight never shows sample openings.

interface SampleDate {
  /** Short month, `Dec`. */
  mon: string
  /** Day of the month, `6`. */
  day: number
  /** Day of the month, two digits, `06`. */
  dd: string
}

const LEAD_DAYS = 4

/** One upcoming date per offset (days after the first sample date), in UTC so the server and the browser agree. */
export function sampleDates(offsets: readonly number[], now: Date = new Date()): SampleDate[] {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + LEAD_DAYS)
  return offsets.map((o) => {
    const d = new Date(start + o * 86_400_000)
    return { mon: d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), day: d.getUTCDate(), dd: String(d.getUTCDate()).padStart(2, '0') }
  })
}
