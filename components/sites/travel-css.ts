import { SERVICES_CSS } from '@/components/sites/services-css'
import { TRAVEL_KIT_CSS } from '@/components/sites/travel-kit-css'
import { TRAVEL_TOKENS_CSS } from '@/lib/theme/travel'
import { TRAVEL_OWNER_ACCENT_CSS } from '@/lib/theme/travel-accent'

const A = '[data-house-theme="travel"]'

// THE TRAVEL SKIN (LIVE-3230). The token sheet (lib/theme/travel.ts, the export's tokens line for line) plus Frequency's native
// role blocks restyled through the theme: the Services role sheet re-pointed at Travel's tokens, so every block keeps its editor
// behaviour and wears paper, ink, lagoon and coral. The Travel block family's kit sheet (the export's ui_kits/site/travel.css and
// modern.css, components/sites/travel-kit-css.ts, LIVE-3231) loads last: tokens, then the native role blocks, then the kit, so a
// `.tv-*` rule is never beaten by a native element rule of the same weight.

const BLOCK_ALIASES = `${A},${A} [data-time],${A} [data-ground]{
--tv-role-ink-950:var(--tv-sea-950);--tv-role-ink-900:var(--tv-bg-canvas);--tv-role-ink-850:var(--tv-surface-card);--tv-role-ink-800:var(--tv-surface-raised);--tv-role-ink-700:var(--tv-bg-sunken);
--tv-role-chrome-50:var(--tv-text-strong);--tv-role-chrome-200:var(--tv-text-body);
--tv-role-flare-300:var(--tv-lagoon-300);--tv-role-flare-400:var(--tv-lagoon-500);--tv-role-flare-500:var(--tv-accent);--tv-role-flare-600:var(--tv-lagoon-600);--tv-role-flare-700:var(--tv-lagoon-700);
--tv-role-accent:var(--tv-action-primary);--tv-role-accent-hover:var(--tv-action-primary-hover);--tv-role-accent-text:var(--tv-action-primary-text);--tv-role-accent-tint:var(--tv-action-soft);
--tv-role-surface-page:var(--tv-bg-canvas);--tv-role-surface-sunken:var(--tv-bg-sunken);--tv-role-surface-card:var(--tv-surface-card);--tv-role-surface-raised:var(--tv-surface-raised);
--tv-role-text-primary:var(--tv-text-strong);--tv-role-text-secondary:var(--tv-text-body);--tv-role-text-muted:var(--tv-text-muted);--tv-role-text-accent:var(--tv-accent);
--tv-role-border-default:var(--tv-border-hair);--tv-role-border-hairline:1px;--tv-role-border-strong:var(--tv-border-strong);--tv-role-border-subtle:var(--tv-border-hair);
--tv-role-focus-ring:var(--tv-focus-ring);
--tv-role-swell-300:var(--tv-gold-400);--tv-role-swell-500:var(--tv-accent-2);--tv-role-halo-300:var(--tv-lagoon-300);--tv-role-halo-500:var(--tv-lagoon-500);
--tv-role-action-primary:var(--tv-action-primary);--tv-role-action-primary-text:var(--tv-action-primary-text);
--tv-role-success-500:var(--tv-success);--tv-role-warning-500:var(--tv-warning);--tv-role-danger-500:var(--tv-danger);
--tv-role-font-body:var(--tv-font-sans);--tv-role-font-display:var(--tv-font-display);--tv-role-font-mono:var(--tv-font-sans);--tv-role-font-accent:var(--tv-font-display);
--tv-role-fs-body-l:var(--tv-fs-xl);--tv-role-fw-regular:400;--tv-role-fw-medium:500;--tv-role-fw-bold:600;--tv-role-fw-heavy:700;
--tv-role-lh-body:var(--tv-leading-body);--tv-role-lh-display:var(--tv-leading-tight);--tv-role-ls-display:var(--tv-tracking-display);--tv-role-ls-button:0;--tv-role-ls-mono:.01em;--tv-role-stretch-display:100%;
--tv-role-dur-fast:var(--tv-dur);--tv-role-dur-base:var(--tv-dur);--tv-role-ease-out:var(--tv-ease);
--tv-role-container-max:var(--tv-maxw);--tv-role-gutter:var(--tv-gutter);--tv-role-radius-sm:var(--tv-radius-control);--tv-role-radius-md:var(--tv-radius-photo);--tv-role-radius-lg:var(--tv-radius-card);--tv-role-radius-xl:var(--tv-radius-panel);--tv-role-radius-pill:var(--tv-radius-pill);
--tv-role-sheen:none;--tv-role-depth-sm:var(--tv-shadow-soft);--tv-role-depth-md:var(--tv-shadow-soft);--tv-role-depth-lg:var(--tv-shadow-lift);--tv-role-shadow-glow:none;
--tv-role-glow-sunset:none;--tv-role-glow-sky:none;--tv-role-spread-tr:none;--tv-role-spread-tl:none;--tv-role-spread-br:none;
--tv-role-overlay-bottom:linear-gradient(180deg,transparent,color-mix(in srgb,var(--tv-photo-scrim) 78%,transparent) 62%);--tv-role-overlay-scrim:linear-gradient(180deg,color-mix(in srgb,var(--tv-photo-scrim) 20%,transparent),color-mix(in srgb,var(--tv-photo-scrim) 72%,transparent));--tv-role-grad-lit:var(--tv-action-primary);
--tv-role-min:270px;--tv-role-wm-len:0;
}`

const ROLE_BLOCKS = SERVICES_CSS.replaceAll('[data-house-theme="services"]', A)
  .replace(/--sv-shadow-(sm|md|lg)\b/g, '--tv-role-depth-$1')
  .replace(/--sv-/g, '--tv-role-')
  .replaceAll('sv-shimmer', 'tv-role-shimmer')
  .replaceAll('sv-drift', 'tv-role-drift')
  .replaceAll('sv-marquee', 'tv-role-marquee')

/** Travel's element rules for native blocks (tokens/base.css): Funnel Display headlines at weight 600 and tight tracking, the
 *  coral action on every filled button, 14px controls, 24px cards, the lagoon focus ring. */
const ELEMENTS = `
${A}{
 --color-canvas:var(--tv-bg-canvas);--color-surface:var(--tv-surface-card);--color-surface-post:var(--tv-surface-card);--color-surface-elevated:var(--tv-surface-raised);--color-surface-hover:var(--tv-bg-sunken);
 --color-border:var(--tv-border-hair);--color-border-strong:var(--tv-border-strong);--color-text:var(--tv-text-body);--color-text-muted:var(--tv-text-muted);--color-text-subtle:var(--tv-text-faint);
 --color-primary:var(--tv-action-primary);--color-primary-hover:var(--tv-action-primary-hover);--color-primary-strong:var(--tv-accent);--color-primary-bg:var(--tv-action-soft);--color-text-on-primary:var(--tv-action-primary-text);
 --color-focus-ring:var(--tv-focus-ring);--color-success:var(--tv-success);--color-warning:var(--tv-warning);--color-danger:var(--tv-danger);--color-info:var(--tv-accent);--color-ink:var(--tv-surface-deep);--color-on-ink:var(--tv-sand-50);
 --radius-control:var(--tv-radius-control);--radius-card:var(--tv-radius-card);--radius-cover:var(--tv-radius-panel);--radius-media:var(--tv-radius-photo);
 --font-display:var(--tv-font-display);--font-body:var(--tv-font-sans);--font-label:var(--tv-font-sans);
 --space-section:var(--tv-section);--space-gutter:var(--tv-gutter);--ease-out:var(--tv-ease);
 position:relative;text-wrap:pretty;
}
${A} .sv-display,${A} .hs-h1,${A} .hs-h2{font-family:var(--tv-font-display);font-weight:var(--tv-display-weight);letter-spacing:var(--tv-tracking-display);line-height:var(--tv-leading-tight);text-wrap:balance;color:var(--tv-text-strong)}
${A} .sv-hero .sv-display,${A} .hs-h1{font-size:var(--tv-display-lg)}
${A} .sv-sec .sv-display,${A} .hs-h2{font-size:var(--tv-display-md)}
${A} .sv-lede,${A} .hs-lede{font-size:var(--tv-fs-xl);line-height:1.5;color:var(--tv-text-body);max-width:var(--tv-measure)}
${A} .sv-eyebrow,${A} .sv-mono,${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge{font:600 var(--tv-fs-xs)/1.3 var(--tv-font-sans);letter-spacing:.01em;text-transform:none;color:var(--tv-text-muted)}
${A} .sv-card,${A} .sv-panel,${A} .sv-tile,${A} .sv-qf-card{border:0;border-radius:var(--tv-radius-card);background:var(--tv-surface-card);box-shadow:var(--tv-shadow-soft)}
${A} .sv-btn,${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{border:0;border-radius:var(--tv-radius-control);background:var(--tv-action-primary);color:var(--tv-action-primary-text);min-height:var(--tv-tap);font:600 var(--tv-fs-md)/1 var(--tv-font-sans);letter-spacing:0;text-transform:none;transition:background var(--tv-dur) var(--tv-ease),transform var(--tv-dur) var(--tv-ease)}
${A} .sv-btn:hover,${A} .hs-btn:hover{background:var(--tv-action-primary-hover)}
${A} .sv-btn:active,${A} .hs-btn:active{transform:translateY(1px)}
${A} input,${A} textarea,${A} select{background:var(--tv-surface-raised);border:1.5px solid var(--tv-border-strong);border-radius:var(--tv-radius-control);color:var(--tv-text-strong);font-family:var(--tv-font-sans)}
${A} input:focus,${A} textarea:focus,${A} select:focus{border-color:var(--tv-focus-ring);outline:none}
${A} ::placeholder{color:var(--tv-text-faint);opacity:1}
${A} ::selection{background:var(--tv-accent-soft);color:var(--tv-text-strong)}
`

/** On the site each block sits in its own section wrapper (components/sites/website-document.tsx), so two blocks are never
 *  siblings and the kit sheet's neighbour rules (the 12px seam between two sunken panels, the full top padding after a deep band,
 *  a closing photo or a full-screen hero) cannot match. They are restated here through the wrappers, declarations unchanged
 *  (LIVE-3234). The page also ends flush on the footer, as the export's does: the house page's bottom padding is off. Body copy
 *  takes the kit's own text colour (the house site root would hand Night the Day ink), and the phone book bar's wrapper is the
 *  thing that sticks, since the bar is alone inside it. */
const NEXT = (a: string, b: string) => `${A} .site-doc-section:has(>[data-mw-own]>div>${a}:last-child)+.site-doc-section>[data-mw-own]>div>${b}:first-child`
const SITE = `
${A}[data-house-site] .mw-page{padding-bottom:0}
${A} .tv-page{color:var(--tv-text-body)}
${A} .site-doc-section:has(.tv-bookbar){position:sticky;bottom:0;z-index:15}
${[NEXT('.tv-sec--sunken', '.tv-cta'), NEXT('.tv-sec--sunken', '.tv-sec--sunken')].join(',')}{margin-top:12px}
${[NEXT('.tv-sec', '.tv-sec--deep'), NEXT('.tv-sec--deep', '.tv-sec'), NEXT('.tv-closer', '.tv-sec'), NEXT('.tv-hero--screen', '.tv-sec'), NEXT('.tv-sec', '.tv-railsec')].join(',')}{padding-top:var(--tv-section)!important}
`

export const TRAVEL_CSS = `${TRAVEL_TOKENS_CSS}${TRAVEL_OWNER_ACCENT_CSS}${BLOCK_ALIASES}${ROLE_BLOCKS}${ELEMENTS}${TRAVEL_KIT_CSS}`

/** The sheet a published Travel site sends: the skin, then the kit's neighbour rules restated for the site's section wrappers. */
export const TRAVEL_SITE_SKIN_CSS = `${TRAVEL_CSS}${SITE}`

/** The editor canvas wears the theme under its own marker, like every editor-only skin. */
export function travelEditorCss(): string {
  return TRAVEL_CSS.replaceAll(A, '[data-website-theme="Travel"]')
}
