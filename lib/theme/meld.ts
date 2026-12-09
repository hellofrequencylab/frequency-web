// THE MELD THEME (id `meld`, editor theme `Meld`): PRIVATE to the Space `meld`, Frequency's house coworking Program. Every value
// is read from the Claude Design export "Meld Core Design" (owner 2026-12-09, docs/design-systems/meld): tokens.css and
// tokens.json, ported mechanically by scripts/meld-port-css.mjs into lib/theme/meld-tokens-css.ts. Each name gains the `--ml-`
// prefix, `:root` becomes the theme root [data-house-theme="meld"], and the two faces read the self-hosted next/font variables
// first (components/sites/meld-fonts.ts). Day (cream, clay, sea, sun) is the root; Dusk is [data-theme="dusk"]; Print
// (black and white, for flyers run on an office printer) is [data-theme="print"].
// A value changes only with a new export from the owner, ported the same way.
// PURE: no React, no Supabase.

export { MELD_TOKEN_NAMES, MELD_TOKENS_CSS, MELD_DAY_TOKENS_CSS } from '@/lib/theme/meld-tokens-css'

/** The flat palette theme-aware mail and Spotlight read (a mail client cannot resolve a CSS variable). Day, from tokens.json:
 *  the cream page, white cards, ink text, the clay action and the sea accent. */
export const MELD_SURFACE = {
  dark: false,
  canvas: '#FBF5EC',
  raised: '#FFFFFF',
  elevated: '#F1E6D4',
  border: '#E3D5C2',
  text: '#2A1F1A',
  muted: '#5A4A40',
  subtle: '#6E5E52',
  solid: '#B4471F',
  onSolid: '#FFFFFF',
  accent: { accent: '#1F6F6B', text: '#1F6F6B', on: '#FFFFFF', bg: '#DCEDE9' },
  semantic: { success: '#1F6F6B', info: '#1F6F6B', danger: '#9E2A2B' },
} as const

/** The three inks the design draws: clay (every primary action, the default), sea (links and focus) and sun (warm highlights,
 *  always with ink text). */
export const MELD_ACCENTS = [
  { id: 'clay', label: 'Clay', accent: '#B4471F', text: '#B4471F', on: '#FFFFFF' },
  { id: 'sea', label: 'Sea', accent: '#1F6F6B', text: '#1F6F6B', on: '#FFFFFF' },
  { id: 'sun', label: 'Sun', accent: '#F2B33D', text: '#2A1F1A', on: '#2A1F1A' },
] as const
