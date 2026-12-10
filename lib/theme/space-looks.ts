// THE FOUR SPACE PAGE LOOKS (ADR-2019, owner ask 2026-12-10: "I want the spaces to have 4 core styles they
// can choose from, that correspond with the theme styles").
//
// A Space page (/spaces/<slug>, the member profile and the signed-out share page) wears one of four looks. Each
// is drawn ONLY from the Frequency design's own registers, never from a website theme's skin, so the theme fence
// (ADR-1906, ADR-1907) holds: a website theme decides WHICH of the four looks the page starts on, and nothing of
// the website itself (its ground, faces or sheets) crosses into the Frequency page.
//
//   Bright  the house day room (Commons sand and linen), the house faces, round cards. Today's page.
//   Warm    paper: a warmer sand ground, a soft serif headline (Fraunces), softer, larger corners.
//   Night   the Thermal night room (charred ground, bone type, amber), an elegant serif (Playfair), tight frames.
//   Bold    the Stage room (blue-black void, bright accent), tall condensed caps (Sofia Sans Extra Condensed),
//           near-square cuts.
//
// The four families, and which theme kits sit in each, are grouped by what a visitor feels first: the ground
// (light or dark) and the headline voice (sans, serif or condensed caps). See THEME_SPACE_LOOK below.
//
// PERSISTENCE: the owner's pick lives on `spaces.preferences.spaceLook` (jsonb, no migration). No pick (or a
// pick equal to the theme's own look) stores nothing, so switching the website theme brings that theme's look.
// The CSS lives in app/themes/frequency/space-page.css under `[data-space-look]`, stamped only by the Space
// page chrome (components/frequency/members/space/space-chrome.tsx), never by the console's AccentScope.

import { readSiteStyle, type SiteThemeId } from '@/lib/theme/site-style'
import { readMegaTheme } from '@/lib/theme/mega-theme'
import { DEFAULT_SPACE_THEME, type SpaceThemeId } from '@/lib/theme/space-themes'

export type SpaceLookId = 'bright' | 'warm' | 'night' | 'bold'

interface SpaceLookDef {
  id: SpaceLookId
  /** Member-facing name (docs/NAMING.md "Space page look"). */
  label: string
  /** One plain sentence on the feel (no em dashes). */
  description: string
  /** The font set the look wears when the owner has not picked Space page fonts of their own. */
  fonts: SpaceThemeId
}

export const SPACE_LOOKS: readonly SpaceLookDef[] = [
  { id: 'bright', label: 'Bright', description: 'The house look: light sand, clean type and round cards.', fonts: 'frequency' },
  { id: 'warm', label: 'Warm', description: 'Paper and daylight: a warm ground, a soft serif headline and gentle corners.', fonts: 'editorial' },
  { id: 'night', label: 'Night', description: 'After dark: a charred ground, bone type, an elegant serif and tight frames.', fonts: 'classic' },
  { id: 'bold', label: 'Bold', description: 'Loud and graphic: a deep ground, tall condensed caps and sharp cuts.', fonts: 'menswork' },
]

export const DEFAULT_SPACE_LOOK: SpaceLookId = 'bright'

/** Which look each website theme starts its Space page on. Every theme is listed, so a new theme fails the
 *  type check until it is placed in a family. */
export const THEME_SPACE_LOOK: Record<SiteThemeId, SpaceLookId> = {
  // Bright: light, clean and modern, the house grammar.
  frequency: 'bright',
  'new-world': 'bright',
  network: 'bright',
  'network-kit': 'bright',
  // Warm: paper, plaster and limewash grounds with a serif or friendly headline.
  temple: 'warm',
  'temple-kit': 'warm',
  designer: 'warm',
  'free-human': 'warm',
  wildheart: 'warm',
  travel: 'warm',
  meld: 'warm',
  'jack-up-the-vibe': 'warm',
  'aiden-tyack': 'warm',
  // Night: dark first, quiet and elegant.
  midnight: 'night',
  services: 'night',
  'copper-armory': 'night',
  // Bold: dark and graphic, loud display type.
  bold: 'bold',
  cyberwitch: 'bold',
  mindless: 'bold',
  'daniel-tyack': 'bold',
}

export function isSpaceLookId(v: unknown): v is SpaceLookId {
  return SPACE_LOOKS.some((l) => l.id === v)
}

export function spaceLookDef(id: SpaceLookId): SpaceLookDef {
  return SPACE_LOOKS.find((l) => l.id === id) ?? SPACE_LOOKS[0]
}

function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/** The theme the Space wears: its website theme, else the Theme Kit it chose (a kit picked before its website
 *  style was written still counts). */
function wornTheme(preferences: unknown): SiteThemeId {
  const site = readSiteStyle(preferences).theme
  if (site !== 'frequency') return site
  const mega = readMegaTheme(preferences).theme
  return mega && mega in THEME_SPACE_LOOK ? (mega as SiteThemeId) : site
}

/** The look the Space's theme maps to. */
export function themeSpaceLook(preferences: unknown): SpaceLookId {
  return THEME_SPACE_LOOK[wornTheme(preferences)] ?? DEFAULT_SPACE_LOOK
}

/** The look the owner picked, or null when the page follows its theme. */
export function pickedSpaceLook(preferences: unknown): SpaceLookId | null {
  const raw = record(preferences) ? preferences.spaceLook : null
  return isSpaceLookId(raw) ? raw : null
}

/** The look the Space page wears: the owner's pick, else its theme's. Pure and total. */
export function readSpaceLook(preferences: unknown): SpaceLookId {
  return pickedSpaceLook(preferences) ?? themeSpaceLook(preferences)
}

/** Save a pick, keeping every other key. Null, or the theme's own look, clears the key so a later theme
 *  switch brings that theme's look. An unknown value changes nothing. */
export function withSpaceLook(preferences: unknown, look: string | null): Record<string, unknown> {
  const next = { ...(record(preferences) ? preferences : {}) }
  if (look !== null && !isSpaceLookId(look)) return next
  if (look === null || look === themeSpaceLook(preferences)) delete next.spaceLook
  else next.spaceLook = look
  return next
}

/** The Frequency night register a dark look borrows (core.css): Thermal for Night, Stage for Bold. Stamped on a
 *  node, it re-resolves every --fq- and --color- role there (app/themes/frequency.css), so no new palette. */
export function spaceLookRegister(look: SpaceLookId): Record<string, string> {
  if (look === 'night') return { 'data-time': 'night', 'data-night': 'thermal' }
  if (look === 'bold') return { 'data-surface': 'stage' }
  return {}
}

/** The attributes the Space page chrome stamps for a look: the look, its register, and its font set, which
 *  rides `data-space-fonts` only when the owner has no Space page fonts of their own. Bright stamps none. */
export function spaceLookAttrs(look: SpaceLookId, ownFonts: SpaceThemeId = DEFAULT_SPACE_THEME): Record<string, string> {
  if (look === 'bright') return {}
  const attrs: Record<string, string> = { 'data-space-look': look, ...spaceLookRegister(look) }
  if (ownFonts === DEFAULT_SPACE_THEME) attrs['data-space-fonts'] = spaceLookDef(look).fonts
  return attrs
}
