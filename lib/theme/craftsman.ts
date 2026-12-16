import { AIDEN_TYACK_ACCENTS, AIDEN_TYACK_SURFACE, AIDEN_TYACK_TOKENS_CSS, aidenTyackAccentVars, aidenTyackScheme } from '@/lib/theme/aiden-tyack'

// THE CRAFTSMAN THEME (code id `craftsman`, editor theme `Craftsman`). PUBLIC: the generic twin of the private Aiden Tyack theme
// (lib/theme/aiden-tyack.ts), offered to every Space in the theme library (owner 2026-12-16: "duplicate themes with the full kit,
// available in the theme store"). PURE.
//
// The feel: workshop leather under redwood shade, stitched by hand, built to last. Bone canvas, chalk surfaces, ink text, a walnut accent
// and pine bands. Grenze Gotisch 700 headings in Title Case over Archivo, one Cormorant Garamond italic aside per section, and the
// stitch (a 1.5px dashed line inside buttons, cards and photos). Day first with a Night register, five accents.
//
// ONE SOURCE, TWO SCOPES. The design system is the private theme's own, measured once: every token, dial and accent block below is the
// private sheet with its root moved from [data-house-theme="aiden-tyack"] to [data-house-theme="craftsman"]. The private original is
// never edited for Craftsman, and nothing client-specific lives here: names, photos, copy and the logo are the Craftsman kit's own
// (lib/sites/kits/craftsman-site.ts, public/sites/craftsman). Tokens stay --at-*, which is safe because one site root wears one theme.
//
// Scope: these tokens are only ever emitted by the stand-alone site render. A site theme never styles a member, Space console or admin
// area (ADR-1906), and never the core Frequency theme.

const PRIVATE_ROOT = '[data-house-theme="aiden-tyack"]'
const ROOT = '[data-house-theme="craftsman"]'

/** Move a sheet drawn for the private root onto the Craftsman root, and point its art at the Craftsman assets (public/sites/craftsman):
 *  the generic stitched-tag mark in place of the private lockup, and the forest silhouette behind the band hero. */
export function toCraftsmanScope(css: string): string {
  return css
    .replaceAll(PRIVATE_ROOT, ROOT)
    .replaceAll('/sites/aiden-tyack/logo/logo-mark.svg', '/sites/craftsman/mark.svg')
    .replaceAll('/sites/aiden-tyack/redwood-forest-silhouette.webp', '/sites/craftsman/forest-silhouette.webp')
}

/** The five accent families, each for both registers. Walnut is the main one. */
export const CRAFTSMAN_ACCENTS = AIDEN_TYACK_ACCENTS

/** The token block (Day root, Night block) on the Craftsman root. The whole skin (components/sites/craftsman-css.ts) carries it. */
export const CRAFTSMAN_TOKENS_CSS = toCraftsmanScope(AIDEN_TYACK_TOKENS_CSS)

/** The data-scheme a Craftsman website root carries for the owner's accent: its family, Walnut when none is set, `custom` otherwise. */
export const craftsmanScheme = aidenTyackScheme

/** The flat token set mail and previews wear for Craftsman (Day, Walnut). Literal hex, because a mail client reads no variable. */
export const CRAFTSMAN_SURFACE = AIDEN_TYACK_SURFACE

/** The Space's --color-primary* family on a Craftsman website (Day values; Night re-points the skin's own tokens). */
export const craftsmanAccentVars = aidenTyackAccentVars

/** The line under the name in the Craftsman lockup until the Space writes a tagline of its own. */
export const CRAFTSMAN_TAGLINE = 'Handmade'
