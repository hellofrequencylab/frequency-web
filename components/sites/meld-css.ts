import { SERVICES_CSS } from '@/components/sites/services-css'
import { MELD_KIT_CSS } from '@/components/sites/meld-kit-css'
import { MELD_TOKENS_CSS } from '@/lib/theme/meld'

const A = '[data-house-theme="meld"]'

// THE MELD SKIN (private to the Space `meld`, LIVE-3381). The token sheet (lib/theme/meld.ts) plus Frequency's native role
// blocks restyled through the theme: the Services role sheet re-pointed at Meld's tokens, so every block keeps its editor
// behaviour and wears cream, clay and sea. The export's own component sheet (components/sites/meld-kit-css.ts: its role
// structure, chrome, Spotlight and Space page, ported by scripts/meld-port-css.mjs) loads last, so a `.m-*` rule is never beaten
// by a native element rule of the same weight. The export binds the Theme Kit contract itself (its ThemeContract block).

const BLOCK_ALIASES = `${A},${A} [data-theme]{
--ml-role-ink-950:var(--ml-ink);--ml-role-ink-900:var(--ml-surface);--ml-role-ink-850:var(--ml-surface-raised);--ml-role-ink-800:var(--ml-surface-raised);--ml-role-ink-700:var(--ml-surface-sand);
--ml-role-chrome-50:var(--ml-ink);--ml-role-chrome-200:var(--ml-ink-soft);
--ml-role-flare-300:var(--ml-clay-soft);--ml-role-flare-400:var(--ml-clay);--ml-role-flare-500:var(--ml-clay);--ml-role-flare-600:var(--ml-clay-strong);--ml-role-flare-700:var(--ml-clay-strong);
--ml-role-accent:var(--ml-clay);--ml-role-accent-hover:var(--ml-clay-strong);--ml-role-accent-text:var(--ml-on-clay);--ml-role-accent-tint:var(--ml-clay-soft);
--ml-role-surface-page:var(--ml-surface);--ml-role-surface-sunken:var(--ml-surface-sand);--ml-role-surface-card:var(--ml-surface-raised);--ml-role-surface-raised:var(--ml-surface-raised);
--ml-role-text-primary:var(--ml-ink);--ml-role-text-secondary:var(--ml-ink-soft);--ml-role-text-muted:var(--ml-ink-muted);--ml-role-text-accent:var(--ml-clay);
--ml-role-border-default:var(--ml-line);--ml-role-border-hairline:1px;--ml-role-border-strong:var(--ml-border-control);--ml-role-border-subtle:var(--ml-line);
--ml-role-focus-ring:var(--ml-focus-ring);
--ml-role-swell-300:var(--ml-sun-soft);--ml-role-swell-500:var(--ml-sun);--ml-role-halo-300:var(--ml-sea-soft);--ml-role-halo-500:var(--ml-sea);
--ml-role-action-primary:var(--ml-clay);--ml-role-action-primary-text:var(--ml-on-clay);
--ml-role-success-500:var(--ml-sea);--ml-role-warning-500:var(--ml-sun);--ml-role-danger-500:var(--ml-danger);
--ml-role-font-body:var(--ml-font-sans);--ml-role-font-display:var(--ml-font-display);--ml-role-font-mono:var(--ml-font-sans);--ml-role-font-accent:var(--ml-font-display);
--ml-role-fs-body-l:23px;--ml-role-fw-regular:400;--ml-role-fw-medium:600;--ml-role-fw-bold:700;--ml-role-fw-heavy:800;
--ml-role-lh-body:1.7;--ml-role-lh-display:1.04;--ml-role-ls-display:-.025em;--ml-role-ls-button:0;--ml-role-ls-mono:.02em;--ml-role-stretch-display:100%;
--ml-role-dur-fast:140ms;--ml-role-dur-base:260ms;--ml-role-ease-out:cubic-bezier(.2,.8,.2,1);
--ml-role-container-max:var(--ml-page-max);--ml-role-gutter:var(--ml-space-6);--ml-role-radius-sm:var(--ml-radius-s);--ml-role-radius-md:var(--ml-radius-m);--ml-role-radius-lg:var(--ml-radius-l);--ml-role-radius-xl:var(--ml-radius-xl);--ml-role-radius-pill:var(--ml-radius-pill);
--ml-role-sheen:none;--ml-role-depth-sm:var(--ml-shadow-1);--ml-role-depth-md:var(--ml-shadow-1);--ml-role-depth-lg:var(--ml-shadow-2);--ml-role-shadow-glow:none;
--ml-role-glow-sunset:none;--ml-role-glow-sky:none;--ml-role-spread-tr:none;--ml-role-spread-tl:none;--ml-role-spread-br:none;
--ml-role-overlay-bottom:linear-gradient(180deg,transparent,var(--ml-scrim) 62%);--ml-role-overlay-scrim:linear-gradient(180deg,transparent,var(--ml-scrim));--ml-role-grad-lit:var(--ml-clay);
--ml-role-min:270px;--ml-role-wm-len:0;
}`

const ROLE_BLOCKS = SERVICES_CSS.replaceAll('[data-house-theme="services"]', A)
  .replace(/--sv-shadow-(sm|md|lg)\b/g, '--ml-role-depth-$1')
  .replace(/--sv-/g, '--ml-role-')
  .replaceAll('sv-shimmer', 'ml-role-shimmer')
  .replaceAll('sv-drift', 'ml-role-drift')
  .replaceAll('sv-marquee', 'ml-role-marquee')

/** Meld's element rules for native blocks (tokens.json type and components/Button): Bricolage 800 headlines with tight tracking,
 *  pill buttons in clay with 56px taps, 20px body on a 34px line, the sea focus ring. */
const ELEMENTS = `
${A}{
 --color-canvas:var(--ml-surface);--color-surface:var(--ml-surface-raised);--color-surface-post:var(--ml-surface-raised);--color-surface-elevated:var(--ml-surface-raised);--color-surface-hover:var(--ml-surface-sand);
 --color-border:var(--ml-line);--color-border-strong:var(--ml-border-control);--color-text:var(--ml-ink);--color-text-muted:var(--ml-ink-soft);--color-text-subtle:var(--ml-ink-muted);
 --color-primary:var(--ml-clay);--color-primary-hover:var(--ml-clay-strong);--color-primary-strong:var(--ml-clay-strong);--color-primary-bg:var(--ml-clay-soft);--color-text-on-primary:var(--ml-on-clay);
 --color-focus-ring:var(--ml-focus-ring);--color-success:var(--ml-sea);--color-warning:var(--ml-sun);--color-danger:var(--ml-danger);--color-info:var(--ml-sea);--color-ink:var(--ml-ink);--color-on-ink:var(--ml-on-ink);
 --radius-control:var(--ml-radius-pill);--radius-card:var(--ml-radius-l);--radius-cover:var(--ml-radius-xl);--radius-media:var(--ml-radius-l);
 --font-display:var(--ml-font-display);--font-body:var(--ml-font-sans);--font-label:var(--ml-font-sans);
 --shadow-float:var(--ml-shadow-2);--design-display-tracking:-.025em;--design-display-leading:1.04;
 --space-section:var(--ml-space-9);--space-gutter:var(--ml-space-6);--ease-out:cubic-bezier(.2,.8,.2,1);
 position:relative;text-wrap:pretty;
}
${A} .sv-display,${A} .hs-h1,${A} .hs-h2{font-family:var(--ml-font-display);font-weight:800;letter-spacing:-.025em;line-height:1.04;text-wrap:balance;color:var(--ml-ink)}
${A} .sv-hero .sv-display,${A} .hs-h1{font-size:clamp(50px,7vw,96px)}
${A} .sv-sec .sv-display,${A} .hs-h2{font-size:clamp(30px,4vw,44px)}
${A} .sv-lede,${A} .hs-lede{font-size:23px;line-height:36px;color:var(--ml-ink-soft);max-width:var(--measure)}
${A} .sv-eyebrow,${A} .sv-mono,${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge{font:700 16px/20px var(--ml-font-sans);letter-spacing:.02em;text-transform:none;color:var(--ml-clay)}
${A} .sv-card,${A} .sv-panel,${A} .sv-tile,${A} .sv-qf-card{border:0;border-radius:var(--ml-radius-l);background:var(--ml-surface-raised);box-shadow:var(--ml-shadow-1)}
${A} .sv-btn,${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{border:2px solid transparent;border-radius:var(--ml-radius-pill);background:var(--ml-clay);color:var(--ml-on-clay);min-height:var(--ml-tap-button);font:700 19px/24px var(--ml-font-sans);letter-spacing:0;text-transform:none}
${A} .sv-btn:hover,${A} .hs-btn:hover{background:var(--ml-clay-strong)}
${A} input,${A} textarea,${A} select{background:var(--ml-surface-raised);border:2px solid var(--ml-border-control);border-radius:var(--ml-radius-s);color:var(--ml-ink);font-family:var(--ml-font-sans);min-height:var(--ml-tap-min)}
${A} input:focus,${A} textarea:focus,${A} select:focus{border-color:var(--ml-focus-ring);outline:none}
${A} ::placeholder{color:var(--ml-ink-muted);opacity:1}
${A} ::selection{background:var(--ml-sun-soft);color:var(--ml-ink)}
`

export const MELD_CSS = `${MELD_TOKENS_CSS}${BLOCK_ALIASES}${ROLE_BLOCKS}${ELEMENTS}${MELD_KIT_CSS}`

/** The editor canvas wears the theme under its own marker, like every editor-only skin. */
export function meldEditorCss(): string {
  return MELD_CSS.replaceAll(A, '[data-website-theme="Meld"]')
}
