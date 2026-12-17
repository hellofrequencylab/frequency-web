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

/** THE SIGNATURE (LIVE-4347). The design's own pages (the private Website template) read as candlelit and celestial: centred heads
 *  under a ruled eyebrow, an arched frame with a star on its crown, a starfield on every night band, Roman numerals on the steps and
 *  the seasons pinned up as prints. Frequency's role blocks carry none of that markup, so this layer dresses their own parts in it,
 *  on the public root only: the private theme is not touched. Every colour is a --cel-* token or the contract's accent. */
const R = CELESTIAL_ROOT
const STARS = `radial-gradient(1.4px 1.4px at 12% 18%,color-mix(in srgb,var(--cel-on-band) 85%,transparent) 50%,transparent 51%),radial-gradient(1.4px 1.4px at 68% 12%,color-mix(in srgb,var(--cel-on-band) 70%,transparent) 50%,transparent 51%),radial-gradient(2px 2px at 84% 64%,color-mix(in srgb,var(--cel-on-band) 75%,transparent) 50%,transparent 51%),radial-gradient(1.4px 1.4px at 32% 76%,color-mix(in srgb,var(--cel-on-band) 60%,transparent) 50%,transparent 51%),radial-gradient(1.4px 1.4px at 52% 40%,color-mix(in srgb,var(--cel-on-band) 55%,transparent) 50%,transparent 51%),radial-gradient(2px 2px at 6% 58%,color-mix(in srgb,var(--cel-on-band) 60%,transparent) 50%,transparent 51%),radial-gradient(1.4px 1.4px at 92% 30%,color-mix(in srgb,var(--cel-on-band) 70%,transparent) 50%,transparent 51%)`
const CENTRED = `section[data-role]:is([data-role="statement"],[data-role="gatherings"],[data-role="steps"],[data-role="gallery"],[data-role="proof"],[data-role="membership"],[data-role="offerings"],[data-role="cta"],[data-role="hero"][data-variant="center"])`
const SIGNATURE = [
  // Centred heads, as every section of the design opens.
  `${R} ${CENTRED} :is([data-part="heading"],[data-part="copy"]){text-align:center;margin-inline:auto;max-width:46rem;align-items:center}`,
  `${R} ${CENTRED} :is([data-part="heading"],[data-part="copy"]) [data-part="lead"]{margin-inline:auto}`,
  `${R} ${CENTRED} :is([data-part="heading"],[data-part="copy"]) [data-part="actions"]{justify-content:center}`,
  // The ruled eyebrow: a short gilt line either side, in the design's caps.
  `${R} ${CENTRED} [data-part="eyebrow"]{display:inline-flex;align-items:center;gap:.9em;justify-content:center}`,
  `${R} ${CENTRED} [data-part="eyebrow"]::before,${R} ${CENTRED} [data-part="eyebrow"]::after{content:"";width:1.6em;height:1px;background:currentColor;opacity:.55}`,
  // Night bands: the sky. A starfield over the band, and a gilt star over the closing call.
  `${R} section[data-tone="band"]{background-image:${STARS};background-size:380px 260px;border-radius:var(--cel-radius-tile);overflow:hidden}`,
  `${R} section[data-role="cta"][data-tone="band"] [data-part="copy"]::before{content:"✦";display:block;margin:0 auto .9rem;color:var(--cel-gilt-strong);font-size:1.05rem;line-height:1}`,
  // The statement reads as the design's pull quote: an open-quote mark in gilt over an italic serif line.
  `${R} section[data-role="statement"] [data-part="title"]::before{content:"\\201C";display:block;font-family:var(--cel-font-display);font-style:normal;font-size:2.6rem;line-height:.6;margin-bottom:.35em;color:var(--cel-gilt-strong)}`,
  // Steps: the design numbers its moments I, II, III, IV, in the italic serif.
  `${R} section[data-role="steps"] ol[data-part="list"]{counter-reset:cel-step}`,
  `${R} section[data-role="steps"] li[data-part="item"]{counter-increment:cel-step}`,
  `${R} section[data-role="steps"] [data-part="index"]{font-size:0 !important}`,
  `${R} section[data-role="steps"] [data-part="index"]::after{content:counter(cel-step,upper-roman);font-family:var(--cel-font-display);font-style:italic;font-size:1.6rem;line-height:1;color:var(--c-accent,var(--cel-gilt-text))}`,
  // The centred hero opens close under the header, as the design's invitation does, so the arch shows on the first screen.
  `${R} section[data-role="hero"][data-variant="center"][data-variant]{padding-top:clamp(20px,3vw,44px) !important}`,
  `${R} section[data-role="hero"][data-variant="center"] [data-part="inner"]{row-gap:clamp(28px,3vw,40px)}`,
  // The centred hero's picture sits in an arch, with a hairline arch and a star on its crown.
  `${R} section[data-role="hero"][data-variant="center"] [data-part="media"]{position:relative;width:min(100%,500px);aspect-ratio:5/4;margin-inline:auto;border-radius:250px 250px var(--cel-radius-lg) var(--cel-radius-lg);overflow:visible;box-shadow:none;background:none}`,
  `${R} section[data-role="hero"][data-variant="center"] [data-part="media"] img{width:100%;height:100%;object-fit:cover;border-radius:inherit;box-shadow:var(--cel-shadow-lifted)}`,
  `${R} section[data-role="hero"][data-variant="center"] [data-part="media"]::before{content:"";position:absolute;inset:-14px;border:1px solid var(--cel-gilt);border-bottom:0;border-radius:264px 264px 0 0;opacity:.6;pointer-events:none}`,
  `${R} section[data-role="hero"][data-variant="center"] [data-part="media"]::after{content:"✦";position:absolute;top:-26px;left:50%;transform:translateX(-50%);color:var(--cel-gilt-strong);font-size:.95rem;line-height:1}`,
  // The seasons, pinned up as prints: a paper border, a caption in the accent face, each a little askew.
  `${R} section[data-role="gallery"][data-variant="mosaic"][data-variant] ul[data-part="list"]{display:grid !important;grid-template-columns:repeat(4,minmax(0,1fr)) !important;grid-template-rows:none !important;gap:clamp(14px,2.4vw,32px) !important;align-items:start}`,
  `${R} section[data-role="gallery"][data-variant="mosaic"][data-variant] li[data-part="item"]{grid-column:auto !important;grid-row:auto !important;background:var(--cel-surface-200);padding:10px 10px 0;box-shadow:var(--cel-shadow-lifted);transform:rotate(-2deg)}`,
  `${R} section[data-role="gallery"][data-variant="mosaic"][data-variant] li[data-part="item"]:nth-child(even){transform:rotate(1.6deg) translateY(18px)}`,
  `${R} section[data-role="gallery"][data-variant="mosaic"][data-variant] [data-part="media"]{position:relative !important;display:block !important;width:100% !important;aspect-ratio:4/5 !important;height:auto !important;border-radius:0 !important;clip-path:none !important;margin:0;overflow:hidden}`,
  `${R} section[data-role="gallery"][data-variant="mosaic"][data-variant] [data-part="media"] img{position:absolute !important;inset:0 !important;width:100% !important;height:100% !important;object-fit:cover;border-radius:0 !important;clip-path:none !important}`,
  `${R} section[data-role="gallery"][data-variant="mosaic"][data-variant] [data-part="caption"]{font-family:var(--cel-font-accent);font-size:1rem;text-align:center;padding:.7rem 0 .8rem;margin:0;color:var(--cel-ink-muted);text-transform:lowercase}`,
  // Side pictures (the split hero, the host's story) stand in the same arch as the design's frames.
  `${R} section:is([data-role="hero"][data-variant="split"],[data-role="story"]) [data-part="media"][data-part]{border-radius:999px 999px var(--cel-radius-lg) var(--cel-radius-lg) !important;clip-path:none !important;aspect-ratio:4/5 !important;height:auto !important;overflow:hidden;box-shadow:var(--cel-shadow-lifted);outline:1px solid color-mix(in srgb,var(--cel-gilt) 55%,transparent);outline-offset:8px}`,
  `${R} section:is([data-role="hero"][data-variant="split"],[data-role="story"]) [data-part="media"][data-part] img{width:100%;height:100%;object-fit:cover;border-radius:inherit !important;clip-path:none !important}`,
  // Four cards sit as one row of four (two by two on a phone), never three and an orphan.
  `@media (min-width:900px){${R} section[data-role="offerings"] [data-part="list"]:has(> :nth-child(4):last-child){grid-template-columns:repeat(4,minmax(0,1fr)) !important}}`,
  `@media (min-width:480px) and (max-width:899px){${R} section[data-role="offerings"] [data-part="list"]:has(> :nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr)) !important}}`,
  // The gathering rows keep their name readable on a phone: tighter gaps and padding, the date chip stays.
  `@media (max-width:560px){${R} section[data-role="gatherings"] li[data-part="item"][data-part]{gap:14px !important;padding-inline:4px !important;grid-template-columns:auto minmax(0,1fr) auto !important}}`,
  `@media (max-width:720px){${R} section[data-role="gallery"][data-variant="mosaic"][data-variant] ul[data-part="list"]{grid-template-columns:repeat(2,minmax(0,1fr)) !important}}`,
].join('')

/** THE MASTHEAD AND FOOTER (LIVE-4349). The block pages share the site frame, so they wear the design's own masthead and footer
 *  (the home and next-feast pages draw the design's markup itself, LIVE-4348): a flat parchment bar under a gilt double rule, the
 *  name centred in the display face between the links, links in small spaced capitals, the call as an underlined accent link; and a
 *  centred footer with the name and its line in the accent face. */
const FRAME_DESIGN = [
  `${R} .hs-header{padding:0 !important}`,
  `${R} .hs-header .hs-pill{max-width:none !important;border-radius:0 !important;background:var(--cel-surface-100) !important;box-shadow:none !important;-webkit-backdrop-filter:none !important;backdrop-filter:none !important;animation:none !important;border-bottom:3px double color-mix(in srgb,var(--cel-gilt) 45%,transparent);padding:10px clamp(16px,4vw,48px) !important}`,
  `${R} .hs-header .hs-brand{font-family:var(--cel-font-display);font-weight:600;font-size:22px;letter-spacing:-.01em;color:var(--cel-ink)}`,
  `${R} .hs-nav a,${R} .hs-nav-mega{font-family:var(--cel-font-sans);text-transform:uppercase;letter-spacing:.14em;font-size:12px !important;font-weight:600;color:var(--cel-ink) !important;background:none !important;padding:8px 11px !important}`,
  `${R} .hs-nav a:hover,${R} .hs-nav a[aria-current="page"]{color:var(--c-accent,var(--cel-gilt-text)) !important;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:7px}`,
  `${R} .hs-header .hs-header-actions .hs-btn{background:none !important;color:var(--c-accent,var(--cel-gilt-text)) !important;box-shadow:none !important;border-radius:0 !important;padding:4px 0 !important;border-bottom:1px solid currentColor;font-family:var(--cel-font-sans);text-transform:uppercase;letter-spacing:.14em;font-size:12px;font-weight:600}`,
  `@media (min-width:940px){${R} .hs-header .hs-pill{grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) !important;grid-template-areas:"nav logo cta" !important}${R} .hs-header .hs-brand{justify-self:center;padding:0 18px}${R} .hs-header .hs-nav-track{margin:0 !important;padding-left:0 !important}${R} .hs-header .hs-header-actions{justify-self:end}}`,
  `${R} .hs-footer-top{grid-template-columns:1fr !important;justify-items:center;text-align:center;border-top:1px solid color-mix(in srgb,var(--cel-gilt) 35%,transparent) !important}`,
  `${R} .hs-footer-brand{align-items:center !important}`,
  `${R} .hs-footer-brand .hs-brand{font-family:var(--cel-font-display);font-weight:600;font-size:26px;color:var(--cel-ink)}`,
  `${R} .hs-footer-brand p{font-family:var(--cel-font-accent);font-size:18px;color:var(--c-accent,var(--cel-gilt-text)) !important}`,
  `${R} .hs-footer-links{justify-content:center}`,
  `${R} .hs-footer-links a{font-family:var(--cel-font-sans);font-size:14px}`,
  `${R} .hs-footer{justify-content:center !important;flex-direction:column;gap:12px !important;text-align:center}`,
].join('')

/** The theme sheet: faces, the design's --cel-* tokens (parchment and night; the private pages load them beside their own template,
 *  so CT_CSS alone leaves every contract name unresolved, LIVE-4341), role blocks, elements and the design's components, under the
 *  public root. */
export const CELESTIAL_CSS = `${CT_FACES}${CT_TOKENS_CSS.replaceAll(PRIVATE_ROOT, CELESTIAL_ROOT)}${CT_CSS.replaceAll(PRIVATE_ROOT, CELESTIAL_ROOT)}${CONTRACT}${FRAME}${SIGNATURE}${FRAME_DESIGN}`

/** The editor canvas wears the theme under its own marker, like every editor-only skin. */
export function celestialEditorCss(): string {
  return CELESTIAL_CSS.replaceAll(CELESTIAL_ROOT, '[data-website-theme="Celestial"]')
}
