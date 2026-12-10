import { SERVICES_CSS } from '@/components/sites/services-css'
import { CT_KIT_CSS } from '@/components/sites/celestial-table-kit-css'
import { CT_TOKENS_CSS } from '@/lib/theme/celestial-table'

const A = '[data-house-theme="celestial-table"]'

// THE CELESTIAL TABLE SKIN (private to the Space `celestial-table`, owner 2026-12-10). The token sheet
// (lib/theme/celestial-table.ts) plus Frequency's native role blocks restyled through the theme: the Services role sheet
// re-pointed at the export's Theme Kit contract, so every block keeps its editor behaviour and wears parchment, gilt and the
// season's accent. The export binds the 45 contract names itself (components/bundle.css, THEME KIT CONTRACT) and sets
// `--c-accent` from the season ([data-season], on the page root), so every alias below reads a contract name and follows the
// season with no edit. The export's own component sheet (components/sites/celestial-table-kit-css.ts, ported by
// scripts/ct-port-css.mjs) loads last, so a `.ct-*` or role rule is never beaten by a native element rule of the same weight.

const BLOCK_ALIASES = `${A},${A} [data-theme],${A} [data-season]{
--ce-role-ink-950:var(--c-band);--ce-role-ink-900:var(--c-canvas);--ce-role-ink-850:var(--c-surface);--ce-role-ink-800:var(--c-raised);--ce-role-ink-700:var(--c-sunken);
--ce-role-chrome-50:var(--c-text);--ce-role-chrome-200:var(--c-text-muted);
--ce-role-flare-300:var(--c-accent-soft);--ce-role-flare-400:var(--c-accent);--ce-role-flare-500:var(--c-accent);--ce-role-flare-600:var(--c-accent-hover);--ce-role-flare-700:var(--c-accent-deep);
--ce-role-accent:var(--c-accent);--ce-role-accent-hover:var(--c-accent-hover);--ce-role-accent-text:var(--c-on-accent);--ce-role-accent-tint:var(--c-accent-soft);
--ce-role-surface-page:var(--c-canvas);--ce-role-surface-sunken:var(--c-sunken);--ce-role-surface-card:var(--c-surface);--ce-role-surface-raised:var(--c-raised);
--ce-role-text-primary:var(--c-text);--ce-role-text-secondary:var(--c-text-muted);--ce-role-text-muted:var(--c-text-subtle);--ce-role-text-accent:var(--c-accent-text);
--ce-role-border-default:var(--c-line);--ce-role-border-hairline:1px;--ce-role-border-strong:var(--c-line-strong);--ce-role-border-subtle:var(--c-line);
--ce-role-focus-ring:var(--c-focus);
--ce-role-swell-300:var(--c-accent-soft);--ce-role-swell-500:var(--cel-gilt);--ce-role-halo-300:var(--c-accent-soft);--ce-role-halo-500:var(--c-accent);
--ce-role-action-primary:var(--c-accent);--ce-role-action-primary-text:var(--c-on-accent);
--ce-role-success-500:var(--c-success);--ce-role-warning-500:var(--c-warning);--ce-role-danger-500:var(--c-danger);
--ce-role-font-body:var(--f-body);--ce-role-font-display:var(--f-display);--ce-role-font-mono:var(--f-label);--ce-role-font-accent:var(--f-voice);
--ce-role-fs-body-l:var(--cel-type-body-l-size);--ce-role-fw-regular:400;--ce-role-fw-medium:500;--ce-role-fw-bold:600;--ce-role-fw-heavy:700;
--ce-role-lh-body:1.6;--ce-role-lh-display:var(--lead-display);--ce-role-ls-display:var(--track-display);--ce-role-ls-button:.02em;--ce-role-ls-mono:.16em;--ce-role-stretch-display:100%;
--ce-role-dur-fast:var(--dur-fast);--ce-role-dur-base:var(--dur);--ce-role-ease-out:var(--ease);
--ce-role-container-max:var(--cel-page-max);--ce-role-gutter:var(--sp-gutter);--ce-role-radius-sm:var(--cel-radius-sm);--ce-role-radius-md:var(--r-control);--ce-role-radius-lg:var(--r-card);--ce-role-radius-xl:var(--r-panel);--ce-role-radius-pill:var(--cel-radius-round);
--ce-role-sheen:none;--ce-role-depth-sm:var(--cel-shadow-float);--ce-role-depth-md:var(--shadow-card);--ce-role-depth-lg:var(--shadow-lift);--ce-role-shadow-glow:none;
--ce-role-glow-sunset:none;--ce-role-glow-sky:none;--ce-role-spread-tr:none;--ce-role-spread-tl:none;--ce-role-spread-br:none;
--ce-role-overlay-bottom:linear-gradient(180deg,transparent,var(--c-band) 88%);--ce-role-overlay-scrim:linear-gradient(180deg,transparent,var(--c-band));--ce-role-grad-lit:var(--c-accent);
--ce-role-min:270px;--ce-role-wm-len:0;
}`

const ROLE_BLOCKS = SERVICES_CSS.replaceAll('[data-house-theme="services"]', A)
  .replace(/--sv-shadow-(sm|md|lg)\b/g, '--ce-role-depth-$1')
  .replace(/--sv-/g, '--ce-role-')
  .replaceAll('sv-shimmer', 'ce-role-shimmer')
  .replaceAll('sv-drift', 'ce-role-drift')
  .replaceAll('sv-marquee', 'ce-role-marquee')

/** The export's element rules for native blocks (tokens.json type, components/bundle.css buttons and fields): Fraunces in its
 *  soft cut with a gilt italic second phrase, Outfit labels, rounded candle-lit cards, season-accent buttons, warm fields. */
const ELEMENTS = `
${A}{
 --color-canvas:var(--c-canvas);--color-surface:var(--c-surface);--color-surface-post:var(--c-surface);--color-surface-elevated:var(--c-raised);--color-surface-hover:var(--c-sunken);
 --color-border:var(--c-line);--color-border-strong:var(--c-line-strong);--color-text:var(--c-text);--color-text-muted:var(--c-text-muted);--color-text-subtle:var(--c-text-subtle);
 --color-primary:var(--c-accent);--color-primary-hover:var(--c-accent-hover);--color-primary-strong:var(--c-accent-deep);--color-primary-bg:var(--c-accent-soft);--color-text-on-primary:var(--c-on-accent);
 --color-focus-ring:var(--c-focus);--color-success:var(--c-success);--color-warning:var(--c-warning);--color-danger:var(--c-danger);--color-info:var(--c-info);--color-ink:var(--c-band);--color-on-ink:var(--c-on-band);
 --radius-control:var(--r-control);--radius-card:var(--r-card);--radius-cover:var(--r-panel);--radius-media:var(--r-card);
 --font-display:var(--f-display);--font-body:var(--f-body);--font-label:var(--f-label);
 --shadow-float:var(--cel-shadow-float);--design-display-tracking:var(--track-display);--design-display-leading:var(--lead-display);
 --space-section:var(--sp-section);--space-gutter:var(--sp-gutter);--ease-out:var(--ease);
 position:relative;text-wrap:pretty;
}
${A} .sv-display,${A} .hs-h1,${A} .hs-h2{font-family:var(--f-display);font-weight:var(--w-display);font-variation-settings:var(--ct-soft);letter-spacing:var(--track-display);line-height:var(--lead-display);text-wrap:balance;color:var(--c-text)}
${A} .sv-display em,${A} .hs-h1 em,${A} .hs-h2 em{font-style:italic;font-variation-settings:var(--ct-soft-it);color:var(--c-accent-text)}
${A} .sv-hero .sv-display,${A} .hs-h1{font-size:clamp(48px,6.4vw,92px)}
${A} .sv-sec .sv-display,${A} .hs-h2{font-size:clamp(34px,4.2vw,56px)}
${A} .sv-lede,${A} .hs-lede{font-size:var(--cel-type-body-l-size);line-height:var(--cel-type-body-l-line);color:var(--c-text-muted);max-width:var(--measure)}
${A} .sv-eyebrow,${A} .sv-mono,${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge{font:600 13px/18px var(--f-label);letter-spacing:.16em;text-transform:uppercase;color:var(--c-accent-text)}
${A} .sv-card,${A} .sv-panel,${A} .sv-tile,${A} .sv-qf-card{border:0;border-radius:var(--r-card);background:var(--c-surface);box-shadow:var(--shadow-card)}
${A} .sv-btn,${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{border:1px solid transparent;border-radius:var(--cel-radius-round);background:var(--c-accent);color:var(--c-on-accent);min-height:var(--cel-tap-min);font:500 var(--cel-type-button-size)/var(--cel-type-button-line) var(--f-label);letter-spacing:.02em;text-transform:none}
${A} .sv-btn:hover,${A} .hs-btn:hover{background:var(--c-accent-hover)}
${A} input,${A} textarea,${A} select{background:var(--c-surface);border:1px solid var(--c-line-strong);border-radius:var(--r-control);color:var(--c-text);font-family:var(--f-label);min-height:var(--cel-tap-min)}
${A} input:focus,${A} textarea:focus,${A} select:focus{border-color:var(--c-focus);outline:none}
${A} ::placeholder{color:var(--c-text-subtle);opacity:1}
${A} ::selection{background:var(--c-accent-soft);color:var(--c-text)}
`

export const CT_CSS = `${CT_TOKENS_CSS}${BLOCK_ALIASES}${ROLE_BLOCKS}${ELEMENTS}${CT_KIT_CSS}`

/** The editor canvas wears the theme under its own marker, like every editor-only skin. */
export function celestialTableEditorCss(): string {
  return CT_CSS.replaceAll(A, '[data-website-theme="CelestialTable"]')
}
