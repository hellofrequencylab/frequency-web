import { CT_CSS } from '@/components/sites/celestial-table-css'
import { CT_FACES } from '@/components/sites/celestial-table-faces'
import { CELESTIAL_ROOT } from '@/lib/theme/celestial'
import { CT_TOKENS_CSS } from '@/lib/theme/celestial-table-tokens-css'

// THE CELESTIAL SKIN (public, lib/theme/celestial.ts). The private Celestial Table sheet (tokens, Frequency's role blocks
// re-pointed at the design's contract, element rules and the design's own component sheet) carries its root on every rule, so
// this sheet is the same bytes re-rooted at [data-house-theme="celestial"]: the private theme is read, never changed. The
// design's own faces (SIL OFL, public/sites/celestial-table/fonts) load first, so the site needs no font class of its own.

const PRIVATE_ROOT = '[data-house-theme="celestial-table"]'

/** Headings take their section's colour (the house heading colour never wins on the design's dark bands); nothing scrolls sideways. */
const FRAME = `${CELESTIAL_ROOT}{overflow-x:clip}${CELESTIAL_ROOT} :is(h1,h2,h3,h4,h5,h6){color:inherit}`

/** The design's contract, restated so it wins. The private sheet names the contract on the root (--c-accent: var(--cel-gilt))
 *  and points the house names back at it (--color-primary: var(--c-accent)); the role blocks' map, emitted after the skin on a
 *  site of role blocks, points the contract at the house names again (--c-accent: var(--color-primary)) at the same weight, so
 *  the two close a loop and every colour, face, gutter and corner resolves to nothing (LIVE-4341). The same declarations, read
 *  from the private rule itself and set one element-weight heavier, settle it: they beat the map (0,1,0) and still yield to the
 *  season's accent (0,2,0) and to a night panel's own rule. */
const CONTRACT_BODY = (() => {
  const at = CT_CSS.indexOf(`${PRIVATE_ROOT}.ct-root,`)
  const open = CT_CSS.indexOf('{', at)
  const body = at < 0 ? '' : CT_CSS.slice(open + 1, CT_CSS.indexOf('}', open))
  return body.includes('--c-accent:') ? body : ''
})()
const CONTRACT = `:is(div,section,main,article,body)${CELESTIAL_ROOT}{${CONTRACT_BODY}}${CELESTIAL_ROOT}.hs-root,${CELESTIAL_ROOT}[data-house-site]{background:var(--cel-surface-100);color:var(--cel-ink)}`

/** The theme sheet: faces, the design's --cel-* tokens (parchment and night; the private pages load them beside their own template,
 *  so CT_CSS alone leaves every contract name unresolved, LIVE-4341), role blocks, elements and the design's components, under the
 *  public root. */
export const CELESTIAL_CSS = `${CT_FACES}${CT_TOKENS_CSS.replaceAll(PRIVATE_ROOT, CELESTIAL_ROOT)}${CT_CSS.replaceAll(PRIVATE_ROOT, CELESTIAL_ROOT)}${CONTRACT}${FRAME}`

/** The editor canvas wears the theme under its own marker, like every editor-only skin. */
export function celestialEditorCss(): string {
  return CELESTIAL_CSS.replaceAll(CELESTIAL_ROOT, '[data-website-theme="Celestial"]')
}
