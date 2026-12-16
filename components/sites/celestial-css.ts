import { CT_CSS } from '@/components/sites/celestial-table-css'
import { CT_FACES } from '@/components/sites/celestial-table-faces'
import { CELESTIAL_ROOT } from '@/lib/theme/celestial'

// THE CELESTIAL SKIN (public, lib/theme/celestial.ts). The private Celestial Table sheet (tokens, Frequency's role blocks
// re-pointed at the design's contract, element rules and the design's own component sheet) carries its root on every rule, so
// this sheet is the same bytes re-rooted at [data-house-theme="celestial"]: the private theme is read, never changed. The
// design's own faces (SIL OFL, public/sites/celestial-table/fonts) load first, so the site needs no font class of its own.

const PRIVATE_ROOT = '[data-house-theme="celestial-table"]'

/** Headings take their section's colour (the house heading colour never wins on the design's dark bands); nothing scrolls sideways. */
const FRAME = `${CELESTIAL_ROOT}{overflow-x:clip}${CELESTIAL_ROOT} :is(h1,h2,h3,h4,h5,h6){color:inherit}`

/** The theme sheet: faces, tokens, role blocks, elements and the design's components, under the public root. */
export const CELESTIAL_CSS = `${CT_FACES}${CT_CSS.replaceAll(PRIVATE_ROOT, CELESTIAL_ROOT)}${FRAME}`

/** The editor canvas wears the theme under its own marker, like every editor-only skin. */
export function celestialEditorCss(): string {
  return CELESTIAL_CSS.replaceAll(CELESTIAL_ROOT, '[data-website-theme="Celestial"]')
}
