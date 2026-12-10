// THE CELESTIAL TABLE THEME (id `celestial-table`, editor theme `CelestialTable`): PRIVATE to the Space `celestial-table`,
// Frequency's house seasonal feast Program (celestialtable.com). Every value is read from the owner's Claude Design export
// "The Celestial Table" (owner 2026-12-10, "Build this into the frequency theme kits", docs/design-systems/celestial-table):
// tokens.css and components/bundle.css, ported mechanically by scripts/ct-port-css.mjs into lib/theme/celestial-table-tokens-css.ts
// and components/sites/celestial-table-kit-css.ts. Each export name gains the `--cel-` prefix, `:root` becomes the theme root
// [data-house-theme="celestial-table"], and the three faces read the self-hosted export files first ("CT Fraunces",
// "CT Outfit", "CT Marcellus", public/sites/celestial-table/fonts). Parchment is the root; Night is [data-theme="night"].
// The accent always follows the season ([data-season]: spring, summer, autumn, winter), set from the next feast.
// A value changes only with a new export from the owner, ported the same way.
// PURE: no React, no Supabase.

export { CT_TOKEN_NAMES, CT_TOKENS_CSS, CT_PARCHMENT_TOKENS_CSS } from '@/lib/theme/celestial-table-tokens-css'

/** The flat palette theme-aware mail and Spotlight read (a mail client cannot resolve a CSS variable), from tokens.json
 *  Parchment: the parchment page, the lighter card, ink text, the gilt action with its own light text, and the winter accent. */
export const CT_SURFACE = {
  dark: false,
  canvas: '#F1E5CD',
  raised: '#FBF2E1',
  elevated: '#E8D7B9',
  border: '#C6A878',
  text: '#2E2213',
  muted: '#64533B',
  subtle: '#64533B',
  solid: '#896119',
  onSolid: '#F5F0E5',
  accent: { accent: '#2F3A63', text: '#2F3A63', on: '#F5F0E5', bg: '#D6DBEF' },
  semantic: { success: '#4D6B3C', info: '#2F3A63', danger: '#A8321F' },
} as const

/** The inks the design draws: gilt (the brand, the default) and the four season accents, each with the light text it carries. */
export const CT_ACCENTS = [
  { id: 'gilt', label: 'Gilt', accent: '#896119', text: '#6F4D12', on: '#F5F0E5' },
  { id: 'spring', label: 'Spring', accent: '#4D6B3C', text: '#4D6B3C', on: '#F5F0E5' },
  { id: 'summer', label: 'Summer', accent: '#7A5C00', text: '#7A5C00', on: '#F5F0E5' },
  { id: 'autumn', label: 'Autumn', accent: '#9A4120', text: '#9A4120', on: '#F5F0E5' },
  { id: 'winter', label: 'Winter', accent: '#2F3A63', text: '#2F3A63', on: '#F5F0E5' },
] as const
