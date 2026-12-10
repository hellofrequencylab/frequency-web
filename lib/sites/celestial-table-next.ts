import type { MwEvent } from '@/lib/sites/menswork-data'
import { celestialTableSky, type CtFeast } from '@/lib/sites/celestial-table-sky'

// THE CELESTIAL TABLE'S NEXT FEAST, shared by the website (components/sites/celestial-table-public.tsx) and the Spotlight
// (components/spotlight/celestial-table-kit-layouts.tsx): the Space's next live event, read against the export's own feast
// list (lib/sites/celestial-table-sky.ts). PURE: no React, no I/O.

export type CtSeason = CtFeast['season']
// Stored starts are the wall clock written as UTC parts (lib/time/zone.ts), so they are read back in UTC. The export writes
// "Sat, Dec 19".
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })

/** The season a date falls in, on the export's own grouping of its feasts (Imbolc opens spring; Samhain closes autumn). */
function seasonOf(day: Date): CtSeason {
  const m = day.getUTCMonth()
  return m === 11 || m === 0 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn'
}
/** "The Celestial Table: Winter Solstice (Yule)" -> "Winter Solstice". */
export function ctFeastName(title: string): string {
  return title.replace(/^the celestial table\s*[:·–—-]\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim()
}
function feastFor(name: string): CtFeast | null {
  const n = name.toLowerCase()
  return celestialTableSky.FEASTS.find((f) => f.name.toLowerCase() === n || f.old?.toLowerCase() === n) ?? null
}
export const firstSentences = (s: string, max = 260) => {
  const t = s.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const stop = cut.lastIndexOf('. ')
  return stop > 80 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

export interface NextFeast {
  name: string
  feast: CtFeast | null
  event: MwEvent | null
  season: CtSeason
  date: string
}

/** The next feast: the Space's next live event, read against the export's feast list; else the export's next feast, undated. */
export function ctNextFeast(events: MwEvent[], now: Date): NextFeast | null {
  const next = events.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  if (next) {
    const name = ctFeastName(next.title)
    const feast = feastFor(name)
    const at = new Date(next.startsAt)
    return { name, feast, event: next, season: feast?.season ?? seasonOf(at), date: DAY.format(at) }
  }
  const nf = celestialTableSky.nextFeast(now)
  return nf ? { name: nf.feast.name, feast: nf.feast, event: null, season: nf.feast.season, date: 'Date to come' } : null
}

/** "Winter Solstice" -> ["Winter", "Solstice"]: the export sets the last word in the gilt italic. */
export const splitName = (name: string): [string, string] => {
  const i = name.lastIndexOf(' ')
  return i < 0 ? ['', name] : [name.slice(0, i), name.slice(i + 1)]
}
