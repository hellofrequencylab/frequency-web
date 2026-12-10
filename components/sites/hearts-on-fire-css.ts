import { SERVICES_CSS } from '@/components/sites/services-css'
import { HOF_KIT_CSS } from '@/components/sites/hearts-on-fire-kit-css'
import { HOF_TOKENS_CSS } from '@/lib/theme/hearts-on-fire'

const A = '[data-house-theme="hearts-on-fire"]'

// THE HEARTS ON FIRE SKIN (private to the Space `heart-on-fire`, owner 2026-12-10). The token sheet (lib/theme/hearts-on-fire.ts)
// plus Frequency's native role blocks restyled through the theme: the Services role sheet re-pointed at the export's tokens, so
// every block keeps its editor behaviour and wears charcoal, teal and the season. The export's own element sheet
// (components/sites/hearts-on-fire-kit-css.ts, ported by scripts/hof-port-css.mjs) loads last. Every value below names an export
// token or restates an export rule (tokens/typography.css, tokens/shape.css, kit/kit-*.jsx): square corners, one 60 degree chamfer
// on actions, condensed uppercase display, mono labels at .12em. The export draws no shadows: depth is the edge light, grain and
// brushed backgrounds (tokens/depth.css).

const BLOCK_ALIASES = `${A},${A} [data-season]{
--hf-role-ink-950:var(--hf-hof-charcoal);--hf-role-ink-900:var(--hf-bg-page);--hf-role-ink-850:var(--hf-surface-card);--hf-role-ink-800:var(--hf-surface-raised);--hf-role-ink-700:var(--hf-border-hairline);
--hf-role-chrome-50:var(--hf-text-primary);--hf-role-chrome-200:var(--hf-text-secondary);
--hf-role-flare-300:var(--hf-hof-teal-text);--hf-role-flare-400:var(--hf-fill-primary);--hf-role-flare-500:var(--hf-fill-primary);--hf-role-flare-600:var(--hf-fill-primary-pressed);--hf-role-flare-700:var(--hf-fill-primary-pressed);
--hf-role-accent:var(--hf-fill-primary);--hf-role-accent-hover:var(--hf-fill-primary-pressed);--hf-role-accent-text:var(--hf-text-on-fill);--hf-role-accent-tint:var(--hf-surface-raised);
--hf-role-surface-page:var(--hf-bg-page);--hf-role-surface-sunken:var(--hf-hof-charcoal);--hf-role-surface-card:var(--hf-surface-card);--hf-role-surface-raised:var(--hf-surface-raised);
--hf-role-text-primary:var(--hf-text-primary);--hf-role-text-secondary:var(--hf-text-secondary);--hf-role-text-muted:var(--hf-text-muted);--hf-role-text-accent:var(--hf-text-link);
--hf-role-border-default:var(--hf-border-hairline);--hf-role-border-hairline:1px;--hf-role-border-strong:var(--hf-border-strong);--hf-role-border-subtle:var(--hf-border-hairline);
--hf-role-focus-ring:var(--hf-focus-ring);
--hf-role-swell-300:var(--hf-accent);--hf-role-swell-500:var(--hf-accent);--hf-role-halo-300:var(--hf-hof-teal-text);--hf-role-halo-500:var(--hf-fill-primary);
--hf-role-action-primary:var(--hf-fill-primary);--hf-role-action-primary-text:var(--hf-text-on-fill);
--hf-role-success-500:var(--hf-hof-spring);--hf-role-warning-500:var(--hf-hof-summer);--hf-role-danger-500:var(--hf-hof-fall);
--hf-role-font-body:var(--hf-font-body);--hf-role-font-display:var(--hf-font-display);--hf-role-font-mono:var(--hf-font-mono);--hf-role-font-accent:var(--hf-font-display);
--hf-role-fs-body-l:18px;--hf-role-fw-regular:400;--hf-role-fw-medium:500;--hf-role-fw-bold:700;--hf-role-fw-heavy:800;
--hf-role-lh-body:1.5;--hf-role-lh-display:.92;--hf-role-ls-display:var(--hf-tracking-display);--hf-role-ls-button:var(--hf-tracking-label);--hf-role-ls-mono:var(--hf-tracking-label);--hf-role-stretch-display:100%;
--hf-role-dur-fast:var(--dur-fast);--hf-role-dur-base:var(--hf-dur-base);--hf-role-ease-out:var(--ease);
--hf-role-container-max:1280px;--hf-role-gutter:var(--hf-space-6);--hf-role-radius-sm:var(--hf-radius-xs);--hf-role-radius-md:var(--hf-radius-xs);--hf-role-radius-lg:var(--hf-radius-xs);--hf-role-radius-xl:var(--hf-radius-xs);--hf-role-radius-pill:var(--hf-radius-xs);
--hf-role-sheen:none;--hf-role-depth-sm:var(--hf-shadow-none);--hf-role-depth-md:var(--hf-shadow-none);--hf-role-depth-lg:var(--hf-shadow-none);--hf-role-shadow-glow:none;
--hf-role-glow-sunset:none;--hf-role-glow-sky:none;--hf-role-spread-tr:none;--hf-role-spread-tl:none;--hf-role-spread-br:none;
--hf-role-overlay-bottom:linear-gradient(180deg,transparent,var(--hf-hof-charcoal) 88%);--hf-role-overlay-scrim:linear-gradient(180deg,transparent,var(--hf-hof-charcoal));--hf-role-grad-lit:var(--hf-fill-primary);
--hf-role-min:270px;--hf-role-wm-len:0;
}`

const ROLE_BLOCKS = SERVICES_CSS.replaceAll('[data-house-theme="services"]', A)
  .replace(/--sv-shadow-(sm|md|lg)\b/g, '--hf-role-depth-$1')
  .replace(/--sv-/g, '--hf-role-')
  .replaceAll('sv-shimmer', 'hf-role-shimmer')
  .replaceAll('sv-drift', 'hf-role-drift')
  .replaceAll('sv-marquee', 'hf-role-marquee')

/** The export's element rules for native blocks (tokens/typography.css, kit/kit-buttons.jsx): Sofia Sans Extra Condensed 800
 *  uppercase headlines, IBM Plex Mono labels at .12em, teal buttons with charcoal text cut by the small chamfer, square fields. */
const ELEMENTS = `
${A}{
 --color-canvas:var(--hf-bg-page);--color-surface:var(--hf-surface-card);--color-surface-post:var(--hf-surface-card);--color-surface-elevated:var(--hf-surface-raised);--color-surface-hover:var(--hf-surface-raised);
 --color-border:var(--hf-border-hairline);--color-border-strong:var(--hf-border-strong);--color-text:var(--hf-text-primary);--color-text-muted:var(--hf-text-secondary);--color-text-subtle:var(--hf-text-muted);
 --color-primary:var(--hf-fill-primary);--color-primary-hover:var(--hf-fill-primary-pressed);--color-primary-strong:var(--hf-fill-primary-pressed);--color-primary-bg:var(--hf-surface-raised);--color-text-on-primary:var(--hf-text-on-fill);
 --color-focus-ring:var(--hf-focus-ring);--color-success:var(--hf-hof-spring);--color-warning:var(--hf-hof-summer);--color-danger:var(--hf-hof-fall);--color-info:var(--hf-hof-teal-text);--color-ink:var(--hf-hof-charcoal);--color-on-ink:var(--hf-text-primary);
 --radius-control:var(--hf-radius-xs);--radius-card:var(--hf-radius-none);--radius-cover:var(--hf-radius-none);--radius-media:var(--hf-radius-none);
 --font-display:var(--hf-font-display);--font-body:var(--hf-font-body);--font-label:var(--hf-font-mono);
 --shadow-float:var(--hf-shadow-none);--design-display-tracking:var(--hf-tracking-display);--design-display-leading:.92;
 --space-section:var(--hf-space-9);--space-gutter:var(--hf-space-6);--ease-out:var(--ease);
 position:relative;text-wrap:pretty;
}
${A} .sv-display,${A} .hs-h1,${A} .hs-h2{font-family:var(--hf-font-display);font-weight:800;letter-spacing:var(--hf-tracking-display);line-height:.92;text-transform:uppercase;text-wrap:balance;color:var(--hf-text-primary)}
${A} .sv-hero .sv-display,${A} .hs-h1{font-size:clamp(56px,8vw,120px);line-height:.88}
${A} .sv-sec .sv-display,${A} .hs-h2{font-size:clamp(38px,5vw,60px)}
${A} .sv-lede,${A} .hs-lede{font:var(--hf-type-body-l);color:var(--hf-text-secondary);max-width:var(--measure)}
${A} .sv-eyebrow,${A} .sv-mono,${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge{font:var(--hf-type-label);letter-spacing:var(--hf-tracking-label);text-transform:uppercase;color:var(--hf-text-muted)}
${A} .sv-card,${A} .sv-panel,${A} .sv-tile,${A} .sv-qf-card{border:1px solid var(--hf-border-hairline);border-radius:0;background:var(--hf-depth-card);box-shadow:var(--hf-shadow-none)}
${A} .sv-btn,${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{border:0;border-radius:0;background:var(--hf-fill-primary);color:var(--hf-text-on-fill);min-height:48px;font:var(--hf-type-label-l);font-weight:600;letter-spacing:var(--hf-tracking-label);text-transform:uppercase;clip-path:var(--hf-clip-chamfer-sm)}
${A} .sv-btn:hover,${A} .hs-btn:hover{background:var(--hf-fill-primary-pressed)}
${A} input,${A} textarea,${A} select{background:var(--hf-hof-charcoal);border:1px solid var(--hf-border-strong);border-radius:0;color:var(--hf-text-primary);font:var(--hf-type-body);min-height:48px}
${A} input:focus,${A} textarea:focus,${A} select:focus{border-color:var(--hf-focus-ring);outline:none}
${A} ::placeholder{color:var(--hf-text-muted);opacity:1}
`

export const HOF_CSS = `${HOF_TOKENS_CSS}${BLOCK_ALIASES}${ROLE_BLOCKS}${ELEMENTS}${HOF_KIT_CSS}`

/** The editor canvas wears the theme under its own marker, like every editor-only skin. */
export function heartsOnFireEditorCss(): string {
  return HOF_CSS.replaceAll(A, '[data-website-theme="HeartsOnFire"]')
}
