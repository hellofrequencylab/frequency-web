import { CT_ACCENTS, CT_SURFACE } from '@/lib/theme/celestial-table'

// THE CELESTIAL THEME (id `celestial`, editor theme `Celestial`): the PUBLIC twin of the private Celestial Table theme (owner
// 2026-12-16: "I want all of these to be duplicate themes with the full kit, available in the theme store"). Same design system,
// line for line: candlelit parchment, gilt, one accent that follows the season, arched windows, Fraunces soft over Outfit, a
// Night register. Nothing of The Celestial Table program travels with it: no name, feast list, dates, logo or program copy.
//
// The values are NOT copied. The private theme's sheets are rooted at [data-house-theme="celestial-table"] and every rule
// carries that root, so this theme re-roots the same bytes at [data-house-theme="celestial"] (components/sites/celestial-css.ts)
// and the private theme stays exactly as it is. A new export of the design changes both together. PURE: no React, no I/O.

export const CELESTIAL_ROOT = '[data-house-theme="celestial"]'

/** The flat palette theme-aware mail and Spotlight read: the same parchment, card and ink, with the design's brand gilt as the accent
 *  (the private table's surface carries its winter feast ink; a public Spotlight opens on the gilt the swatches list first). */
export const CELESTIAL_SURFACE = { ...CT_SURFACE, accent: { accent: CT_ACCENTS[0].accent, text: CT_ACCENTS[0].text, on: CT_ACCENTS[0].on, bg: '#ECD9AB' } } as const

/** The inks the design draws: gilt (the default) and the four season accents. */
export const CELESTIAL_ACCENTS = CT_ACCENTS

export type CelestialSeason = 'spring' | 'summer' | 'autumn' | 'winter'

/** The season a day falls in, on the design's own grouping (December and January are winter; Imbolc opens spring). */
function celestialSeason(day: Date): CelestialSeason {
  const m = day.getUTCMonth()
  return m === 11 || m === 0 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn'
}

/** The season the site wears: the owner's picked season swatch, Gilt (no season: the root's own gilt), or, with no pick or a
 *  colour of their own, the season of the day, so the accent turns with the year the way the design intends. */
export function celestialSiteSeason(brandAccent: string | null | undefined, now: Date): CelestialSeason | null {
  const picked = brandAccent ? CELESTIAL_ACCENTS.find((a) => a.accent.toLowerCase() === brandAccent.toLowerCase()) : undefined
  if (picked?.id === 'gilt') return null
  if (picked) return picked.id as CelestialSeason
  return celestialSeason(now)
}
