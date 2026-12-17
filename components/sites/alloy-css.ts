import { COPPER_ARMORY_CSS, COPPER_ARMORY_KIT_CSS } from '@/components/sites/copper-armory-css'
import { ALLOY_METAL_CSS, ALLOY_PARTS_CSS, ALLOY_ROOT } from '@/lib/theme/alloy'

// THE ALLOY SKIN. The sheets start from the shared `--ca-*` kit's own with the root renamed, never retyped, less its Day rules
// (Alloy is dark only), then the forge and its four metals (ALLOY_METAL_CSS, lib/theme/alloy.ts) restate every ground, ink, face
// and plate under Alloy's root, and the parts the design strikes itself (the tooled frame, the scooped plaque, the foil title)
// follow. ALLOY_KIT_CSS dresses the website kit and the Spotlight (components/sites/alloy-kit.tsx); ALLOY_CSS dresses native
// blocks on any other page and the editor canvas.

const KIT_ROOT = '[data-house-theme="copper-armory"]'
const A = ALLOY_ROOT

/** The kit's sheet under Alloy's root, with every Day rule dropped. Each Day rule is a line of its own in the kit's sheet. */
const forged = (css: string) => css.split('\n').filter((line) => !line.startsWith(`${KIT_ROOT}[data-ca-mode="day"]`)).join('\n').replaceAll(KIT_ROOT, A)

/** The kit's sheet: the page base and tokens, the forge and the metals, then the struck parts. */
export const ALLOY_KIT_CSS = forged(COPPER_ARMORY_KIT_CSS) + ALLOY_METAL_CSS + ALLOY_PARTS_CSS + `
${A} h1,${A} h2,${A} h3{font-weight:500}
${A} .mu-select>svg{right:14px}
${A} input:-webkit-autofill{-webkit-text-fill-color:var(--ca-cream-100);box-shadow:inset 0 0 0 99px var(--ca-forge-800)!important}
`

/** Native blocks at the forge: titles in Cinzel Decorative with the first one in foil, names in Cinzel, nothing in capitals,
 *  struck plaques for buttons and iron for cards. */
const BLOCKS = `
${A}{--font-display:var(--al-font-title);--font-label:var(--ca-font-display)}
${A} h1,${A} h2,${A} .sv-display,${A} .hs-h1,${A} .hs-h2{font-family:var(--al-font-title);font-weight:400;font-kerning:none;font-variant-ligatures:none;letter-spacing:-.012em;text-transform:none}
${A} h1,${A} .hs-h1,${A} .sv-hero .sv-display{background:var(--al-title);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none;padding-bottom:.12em;font-size:clamp(40px,6vw,var(--ca-fs-hero))}
${A} h2,${A} .hs-h2,${A} .sv-sec .sv-display{font-size:clamp(34px,4.6vw,52px)}
${A} h3{font-family:var(--ca-font-display);font-weight:500;letter-spacing:.02em}
${A} .sv-eyebrow,${A} .sv-mono,${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge{letter-spacing:.06em;text-transform:none}
${A} .sv-card,${A} .sv-panel,${A} .sv-tile,${A} .sv-qf-card{background:var(--al-card)}
${A} [data-role] :is([data-part="name"],[data-part="group-title"],[data-part="day"],[data-part="address"],[data-part="question"]){font-family:var(--ca-font-display);font-weight:500;letter-spacing:.02em}
${A} [data-role] :is([data-part="price"],[data-part="per"],[data-part="value"],[data-part="meta"]),${A} [data-role="shop"] [data-part="item"] :is([data-part="body"],[data-part="detail"]){font-family:var(--ca-font-body);font-weight:500;letter-spacing:0;font-variant-numeric:lining-nums}
${A} [data-role] [data-part="price"]{color:var(--ca-text-accent)}
${A} [data-role] [data-part="quote"]{font-family:var(--ca-font-body);font-weight:300;font-style:italic;letter-spacing:0}
${A} [data-role] [data-card]{background:var(--al-card);box-shadow:var(--ca-shadow-card)}
${A} [data-role] [data-part="media"] img{box-shadow:0 0 0 1px var(--ca-copper-700),var(--ca-shadow-card)}
${A} [data-role][data-role] [data-part="cta"][data-part="cta"][data-part="cta"][data-part="cta"]{border-color:var(--ca-copper-300);background:var(--ca-grad-copper);color:var(--ca-text-on-copper);box-shadow:var(--ca-shadow-button);letter-spacing:.045em;text-decoration:none}
${A} [data-role][data-role] [data-part="cta"][data-part="cta"][data-part="cta"][data-part="cta"]:hover{background:var(--ca-grad-copper-hover)}
${A} [data-role][data-role] [data-part="cta"][data-part="cta"][data-part="cta"][data-part="cta"][data-kind="secondary"]{border-color:var(--ca-copper-500);background:color-mix(in srgb,var(--ca-copper-400) 5%,transparent);color:var(--ca-text-accent);box-shadow:none}
${A} [data-role][data-role] [data-part="cta"][data-part="cta"][data-part="cta"][data-part="cta"][data-kind="secondary"]:hover{border-color:var(--ca-copper-300);background:color-mix(in srgb,var(--ca-copper-400) 14%,transparent);color:var(--ca-copper-200)}
${A} .sv-btn,${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{min-height:52px;border-color:var(--ca-copper-300);letter-spacing:.045em;text-transform:none}
`

export const ALLOY_CSS = forged(COPPER_ARMORY_CSS) + ALLOY_METAL_CSS + BLOCKS

/** The editor canvas wears the theme under its own marker. */
export function alloyEditorCss(): string {
  return ALLOY_CSS.replaceAll(ALLOY_ROOT, '[data-website-theme="Alloy"]')
}
