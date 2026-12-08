import { SERVICES_CSS } from '@/components/sites/services-css'
import { COPPER_ARMORY_TOKENS_CSS } from '@/lib/theme/copper-armory'

const A = '[data-house-theme="copper-armory"]'

// THE CONSCIOUS COPPER ARMORY SKIN (private, LIVE-3170). The token sheet (lib/theme/copper-armory.ts) bound to the self-hosted
// faces, then Frequency's native role blocks restyled through the theme presentation: the Services role sheet re-pointed at this
// theme's tokens, so every block keeps its editor behaviour and wears the forge. The website's own pages are a self-styled kit
// (components/sites/copper-armory-site.tsx); this sheet dresses any other page the owner builds and the editor canvas.

const FONT_BOUND_TOKENS = COPPER_ARMORY_TOKENS_CSS
  .replaceAll("'Oswald','Bebas Neue','Arial Narrow',sans-serif", "var(--font-ca-display,'Oswald'),'Bebas Neue','Arial Narrow',sans-serif")
  .replaceAll("'Roboto Condensed','Arial Narrow',sans-serif", "var(--font-ca-body,'Roboto Condensed'),'Arial Narrow',sans-serif")

const BLOCK_ALIASES = `${A},${A} [data-ca-mode]{
--ca-role-ink-950:var(--ca-forge-950);--ca-role-ink-900:var(--ca-bg-page);--ca-role-ink-850:var(--ca-surface-card);--ca-role-ink-800:var(--ca-surface-raised);--ca-role-ink-700:var(--ca-forge-600);
--ca-role-chrome-50:var(--ca-text-heading);--ca-role-chrome-200:var(--ca-text-body);
--ca-role-flare-300:var(--ca-copper-300);--ca-role-flare-400:var(--ca-copper-400);--ca-role-flare-500:var(--ca-copper-500);--ca-role-flare-600:var(--ca-copper-600);--ca-role-flare-700:var(--ca-copper-700);
--ca-role-accent:var(--ca-copper-500);--ca-role-accent-hover:var(--ca-copper-400);--ca-role-accent-text:var(--ca-text-on-copper);--ca-role-accent-tint:var(--ca-copper-800);
--ca-role-surface-page:var(--ca-bg-page);--ca-role-surface-sunken:var(--ca-surface-inset);--ca-role-surface-card:var(--ca-surface-card);--ca-role-surface-raised:var(--ca-surface-raised);
--ca-role-text-primary:var(--ca-text-heading);--ca-role-text-secondary:var(--ca-text-body);--ca-role-text-muted:var(--ca-text-muted);--ca-role-text-accent:var(--ca-text-accent);
--ca-role-border-default:var(--ca-border-subtle);--ca-role-border-hairline:1px;--ca-role-border-strong:var(--ca-border-strong);--ca-role-border-subtle:var(--ca-border-subtle);
--ca-role-focus-ring:var(--ca-copper-200);
--ca-role-swell-300:var(--ca-ember-400);--ca-role-swell-500:var(--ca-ember-500);--ca-role-halo-300:var(--ca-copper-200);--ca-role-halo-500:var(--ca-copper-300);
--ca-role-action-primary:var(--ca-copper-500);--ca-role-action-primary-text:var(--ca-text-on-copper);
--ca-role-success-500:var(--ca-status-in-stock);--ca-role-warning-500:var(--ca-status-warning);--ca-role-danger-500:var(--ca-status-error);
--ca-role-font-body:var(--ca-font-body);--ca-role-font-display:var(--ca-font-display);--ca-role-font-mono:var(--ca-font-display);--ca-role-font-accent:var(--ca-font-body);
--ca-role-fs-body-l:var(--ca-fs-lede);--ca-role-fw-regular:400;--ca-role-fw-medium:500;--ca-role-fw-bold:700;--ca-role-fw-heavy:700;
--ca-role-lh-body:var(--ca-lh-body);--ca-role-lh-display:var(--ca-lh-tight);--ca-role-ls-display:var(--ca-ls-display);--ca-role-ls-button:var(--ca-ls-label);--ca-role-ls-mono:.14em;--ca-role-stretch-display:100%;
--ca-role-dur-fast:var(--ca-dur-fast);--ca-role-dur-base:var(--ca-dur-base);--ca-role-ease-out:var(--ca-ease-forge);
--ca-role-container-max:var(--ca-page-wide);--ca-role-gutter:var(--ca-page-gutter);--ca-role-radius-sm:var(--ca-radius-sm);--ca-role-radius-md:var(--ca-radius-md);--ca-role-radius-lg:var(--ca-radius-lg);--ca-role-radius-xl:var(--ca-radius-lg);--ca-role-radius-pill:var(--ca-radius-lg);
--ca-role-sheen:var(--ca-shadow-button);--ca-role-depth-sm:var(--ca-shadow-badge);--ca-role-depth-md:var(--ca-shadow-card);--ca-role-depth-lg:var(--ca-shadow-lift);--ca-role-shadow-glow:none;
--ca-role-glow-sunset:var(--ca-grad-ember-glow);--ca-role-glow-sky:var(--ca-grad-ember-glow);--ca-role-spread-tr:none;--ca-role-spread-tl:none;--ca-role-spread-br:none;
--ca-role-overlay-bottom:linear-gradient(180deg,transparent,color-mix(in srgb,var(--ca-forge-950) 92%,transparent) 62%);--ca-role-overlay-scrim:var(--ca-grad-hero-scrim);--ca-role-grad-lit:var(--ca-grad-copper);
--ca-role-min:270px;--ca-role-wm-len:0;
}`

const ROLE_BLOCKS = SERVICES_CSS.replaceAll('[data-house-theme="services"]', A)
  .replace(/--sv-shadow-(sm|md|lg)\b/g, '--ca-role-depth-$1')
  .replace(/--sv-/g, '--ca-role-')
  .replaceAll('sv-shimmer', 'ca-role-shimmer')
  .replaceAll('sv-drift', 'ca-role-drift')
  .replaceAll('sv-marquee', 'ca-role-marquee')

/** The forge's element rules for native blocks: Oswald caps headings with the forged text shadow, the brushed plate on every
 *  filled button, the input well, focus ring and selection. */
const ELEMENTS = `
${A}{
 color-scheme:dark;
 --color-canvas:var(--ca-bg-page);--color-surface:var(--ca-surface-card);--color-surface-post:var(--ca-surface-card);--color-surface-elevated:var(--ca-surface-raised);--color-surface-hover:var(--ca-forge-700);
 --color-border:var(--ca-border-subtle);--color-border-strong:var(--ca-border-strong);--color-text:var(--ca-text-body);--color-text-muted:var(--ca-text-muted);--color-text-subtle:var(--ca-steel-400);
 --color-primary:var(--ca-copper-500);--color-primary-hover:var(--ca-copper-400);--color-primary-strong:var(--ca-text-accent);--color-primary-bg:var(--ca-copper-800);--color-text-on-primary:var(--ca-text-on-copper);
 --color-focus-ring:var(--ca-copper-200);--color-success:var(--ca-status-in-stock);--color-warning:var(--ca-status-warning);--color-danger:var(--ca-status-error);--color-info:var(--ca-steel-400);--color-ink:var(--ca-forge-950);--color-on-ink:var(--ca-cream-100);
 --radius-control:var(--ca-radius-sm);--radius-card:var(--ca-radius-lg);--radius-cover:var(--ca-radius-lg);--radius-media:var(--ca-radius-md);
 --font-display:var(--ca-font-display);--font-body:var(--ca-font-body);--font-label:var(--ca-font-display);
 position:relative;background:var(--ca-bg-page);color:var(--ca-text-body);font-family:var(--ca-font-body);font-size:var(--ca-fs-body);line-height:var(--ca-lh-body);-webkit-font-smoothing:antialiased;text-wrap:pretty;
}
${A}[data-ca-mode="day"]{color-scheme:light}
${A} h1,${A} h2,${A} .sv-display,${A} .hs-h1,${A} .hs-h2{font-family:var(--ca-font-display);font-weight:700;letter-spacing:var(--ca-ls-display);line-height:var(--ca-lh-tight);text-transform:uppercase;text-wrap:balance;color:var(--ca-text-heading);text-shadow:var(--ca-text-shadow-forged)}
${A} h1,${A} .hs-h1,${A} .sv-hero .sv-display{font-size:clamp(40px,6.4vw,var(--ca-fs-hero))}
${A} h2,${A} .hs-h2,${A} .sv-sec .sv-display{font-size:clamp(32px,4.4vw,48px)}
${A} h3{font-family:var(--ca-font-body);font-weight:700;font-size:var(--ca-fs-card-title);line-height:var(--ca-lh-snug);color:var(--ca-text-heading)}
${A} .sv-lede,${A} .hs-lede{font-weight:300;font-size:clamp(20px,2.6vw,var(--ca-fs-lede));line-height:1.3;color:var(--ca-text-body);max-width:62ch}
${A} .sv-eyebrow,${A} .sv-mono,${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge{font-family:var(--ca-font-display);font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--ca-text-accent)}
${A} .sv-card,${A} .sv-panel,${A} .sv-tile,${A} .sv-qf-card{border:1px solid var(--ca-border-subtle);border-radius:var(--ca-radius-lg);background:var(--ca-surface-card);box-shadow:var(--ca-shadow-card)}
${A} .sv-btn,${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{border:1px solid var(--ca-copper-200);border-radius:var(--ca-radius-sm);background:var(--ca-grad-copper);color:var(--ca-text-on-copper);box-shadow:var(--ca-shadow-button);min-height:56px;font-family:var(--ca-font-display);font-weight:500;letter-spacing:var(--ca-ls-label);text-transform:uppercase;transition:box-shadow var(--ca-dur-fast) var(--ca-ease-forge),transform var(--ca-dur-fast) var(--ca-ease-forge)}
${A} .sv-btn:hover,${A} .hs-btn:hover{background:var(--ca-grad-copper-hover)}
${A} .sv-btn:active,${A} .hs-btn:active{box-shadow:var(--ca-shadow-button-press);transform:translateY(1px)}
${A} input,${A} textarea,${A} select{background:var(--ca-surface-inset);border:1px solid var(--ca-border-input);border-radius:var(--ca-radius-sm);box-shadow:var(--ca-shadow-inset);color:var(--ca-text-heading);font-family:var(--ca-font-body)}
${A} input:focus,${A} textarea:focus,${A} select:focus{border-color:var(--ca-copper-300);box-shadow:var(--ca-shadow-focus);outline:none}
${A} a{color:var(--ca-text-accent);text-underline-offset:4px}
${A} a:hover{color:var(--ca-copper-200)}
${A} :where(button,a,[role="tab"]):focus-visible{outline:2px solid var(--ca-copper-200);outline-offset:3px}
${A} ::placeholder{color:var(--ca-text-muted);opacity:1}
${A} select option{background:var(--ca-forge-800);color:var(--ca-cream-100)}
${A} ::selection{background:var(--ca-copper-500);color:var(--ca-text-on-copper)}
@media(prefers-reduced-motion:reduce){${A} *,${A} *::before,${A} *::after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`

export const COPPER_ARMORY_CSS = `${FONT_BOUND_TOKENS}${BLOCK_ALIASES}${ROLE_BLOCKS}${ELEMENTS}`

/** The editor canvas wears the theme under its own marker; it never enters the public skin registry (SITE_SKIN_NAMES). */
export function copperArmoryEditorCss(): string {
  return COPPER_ARMORY_CSS.replaceAll(A, '[data-website-theme="CopperArmory"]')
}

/** THE PUBLIC KIT'S SHEET (LIVE-3171). The kit draws its own components with inline styles over the `--ca-*` tokens, so
 *  it takes only the tokens and a page base: none of the element rules above, which would fight the kit's own headings
 *  and buttons (the Daniel Tyack preview trap, LIVE-3125). The shared Select's chevron is the one piece styled here,
 *  because hosted sites never load the member sheet that draws it. The component type steps the design sets in pixels
 *  (labels 14, meta 15, controls 18, door titles 19, tabs 22, plan price 48, figures 56) are named here once. */
const KIT_BASE = `
${A}{--ca-fs-micro:14px;--ca-fs-meta:15px;--ca-fs-control:18px;--ca-fs-door:19px;--ca-fs-tab:22px;--ca-fs-plan-price:48px;--ca-fs-figure:56px;position:relative;min-height:100vh;display:flex;flex-direction:column;background:var(--ca-bg-page);color:var(--ca-text-body);font-family:var(--ca-font-body);font-size:var(--ca-fs-body);line-height:var(--ca-lh-body);-webkit-font-smoothing:antialiased;color-scheme:dark}
${A}[data-ca-mode="day"]{color-scheme:light}
${A} *,${A} *::before,${A} *::after{box-sizing:border-box}
${A} img{max-width:100%}
${A} p{margin:0}
${A} .mu-select{position:relative;display:block;min-width:0}
${A} .mu-select>svg{position:absolute;right:16px;top:50%;width:18px;height:18px;transform:translateY(-50%);color:var(--ca-copper-400);pointer-events:none}
${A} select option{background:var(--ca-surface-raised);color:var(--ca-text-heading)}
${A} :where(a,button,[role="tab"],select,input,textarea):focus-visible{outline:2px solid var(--ca-copper-200);outline-offset:3px}
${A} ::placeholder{color:var(--ca-text-muted);opacity:1}
${A} ::selection{background:var(--ca-copper-500);color:var(--ca-text-on-copper)}
@media(prefers-reduced-motion:reduce){${A} *,${A} *::before,${A} *::after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`

export const COPPER_ARMORY_KIT_CSS = `${FONT_BOUND_TOKENS}${KIT_BASE}`
