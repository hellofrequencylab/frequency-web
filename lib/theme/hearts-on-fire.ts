// THE HEARTS ON FIRE THEME (id `hearts-on-fire`, editor theme `HeartsOnFire`): PRIVATE to the Space `heart-on-fire`, Frequency's
// house men's Program. Every value is read from the Claude Design export "Hearts on Fire Design System" (owner 2026-12-10, "Get
// every line of code locked in"): tokens/{colors,typography,spacing,shape,patterns,depth}.css, ported mechanically by
// scripts/hof-port-css.mjs into lib/theme/hearts-on-fire-tokens-css.ts. Each export name gains the `--hf-` prefix, `:root` becomes
// the theme root [data-house-theme="hearts-on-fire"], and the three faces read the self-hosted export faces first ("HoF Display",
// "HoF Body", "HoF Mono", public/sites/hearts-on-fire/fonts). Night only: charcoal ground, teal action, and the season accent
// (winter, spring, summer, fall) set by [data-season].
// A value changes only with a new export from the owner, ported the same way.
// PURE: no React, no Supabase.

export { HOF_TOKEN_NAMES, HOF_TOKENS_CSS } from '@/lib/theme/hearts-on-fire-tokens-css'

/** The flat palette theme-aware mail and Spotlight read (a mail client cannot resolve a CSS variable), from tokens/colors.css:
 *  the charcoal page, surface cards, primary text, the teal action with charcoal text, and the fall season accent. */
export const HOF_SURFACE = {
  dark: true,
  canvas: '#111418',
  raised: '#181C22',
  elevated: '#222831',
  border: '#2E3642',
  text: '#E9ECF1',
  muted: '#A9B2C0',
  subtle: '#7C8798',
  solid: '#00A6C8',
  onSolid: '#111418',
  accent: { accent: '#D4703E', text: '#D4703E', on: '#111418', bg: '#222831' },
  semantic: { success: '#93B57A', info: '#2CC4E0', danger: '#D4703E' },
} as const

/** The inks the design draws: teal (every action, the default) and the four season accents, always with charcoal text on a fill. */
export const HOF_ACCENTS = [
  { id: 'teal', label: 'Teal', accent: '#00A6C8', text: '#2CC4E0', on: '#111418' },
  { id: 'winter', label: 'Winter', accent: '#97A3D4', text: '#97A3D4', on: '#111418' },
  { id: 'spring', label: 'Spring', accent: '#93B57A', text: '#93B57A', on: '#111418' },
  { id: 'summer', label: 'Summer', accent: '#DDB24E', text: '#DDB24E', on: '#111418' },
  { id: 'fall', label: 'Fall', accent: '#D4703E', text: '#D4703E', on: '#111418' },
] as const
