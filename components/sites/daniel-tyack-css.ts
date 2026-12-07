import { SERVICES_CSS } from '@/components/sites/services-css'
import { DANIEL_TYACK_BASE_CSS, DANIEL_TYACK_TOKENS_CSS, DANIEL_TYACK_TOKEN_NAMES } from '@/lib/theme/daniel-tyack'

const A = '[data-house-theme="daniel-tyack"]'

// The supplied React kit uses the archive's original custom-property names. Expose those names only under this
// private root, backed by the canonical namespaced tokens, so kit components work without global token leakage.
export const DANIEL_TYACK_ARCHIVE_TOKEN_BRIDGE = `${A}{${DANIEL_TYACK_TOKEN_NAMES.map((token) => `--${token.slice(5)}:var(${token})`).join(';')}}`

// Shared website roles keep their full editor behavior while using this theme's named tokens. These are adapters for
// Frequency's native block layouts; the design kit components remain separate React components and are not faked here.
const BLOCK_ALIASES = `${A}{
--dt-role-ink-950:var(--dt-bg-page);--dt-role-ink-900:var(--dt-bg-page);--dt-role-ink-850:var(--dt-surface-card);--dt-role-ink-800:var(--dt-surface-raised);--dt-role-ink-700:var(--dt-leather-600);
--dt-role-chrome-50:var(--dt-fg-1);--dt-role-chrome-200:var(--dt-fg-2);
--dt-role-flare-300:var(--dt-hibiscus-300);--dt-role-flare-400:var(--dt-hibiscus-400);--dt-role-flare-500:var(--dt-accent);--dt-role-flare-600:var(--dt-hibiscus-600);--dt-role-flare-700:var(--dt-hibiscus-700);
--dt-role-accent:var(--dt-accent);--dt-role-accent-hover:var(--dt-accent-hover);--dt-role-accent-text:var(--dt-fg-on-accent);--dt-role-accent-tint:color-mix(in srgb,var(--dt-accent) 18%,var(--dt-bg-page));
--dt-role-surface-page:var(--dt-bg-page);--dt-role-surface-sunken:var(--dt-leather-950);--dt-role-surface-card:var(--dt-leather-800);--dt-role-surface-raised:var(--dt-leather-700);
--dt-role-text-primary:var(--dt-fg-1);--dt-role-text-secondary:var(--dt-fg-2);--dt-role-text-muted:var(--dt-fg-3);--dt-role-text-accent:var(--dt-hibiscus-300);
--dt-role-border-default:var(--dt-border-subtle);--dt-role-border-hairline:1px;--dt-role-border-strong:var(--dt-border-strong);--dt-role-border-subtle:var(--dt-border-subtle);
--dt-role-focus-ring:var(--dt-focus-ring);
--dt-role-swell-300:var(--dt-lagoon-300);--dt-role-swell-500:var(--dt-lagoon-500);--dt-role-halo-300:var(--dt-plumeria-300);--dt-role-halo-500:var(--dt-plumeria-500);
--dt-role-action-primary:var(--dt-accent);--dt-role-action-primary-text:var(--dt-fg-on-accent);
--dt-role-success-500:var(--dt-success);--dt-role-warning-500:var(--dt-warning);--dt-role-danger-500:var(--dt-danger);
--dt-role-font-body:var(--dt-font-sans);--dt-role-font-display:var(--dt-font-display);--dt-role-font-mono:var(--dt-font-sans);--dt-role-font-accent:var(--dt-font-serif);
--dt-role-fs-body-l:var(--dt-fs-lg);--dt-role-fw-regular:400;--dt-role-fw-medium:500;--dt-role-fw-bold:700;--dt-role-fw-heavy:700;
--dt-role-lh-body:var(--dt-lh-body);--dt-role-lh-display:var(--dt-lh-display);--dt-role-ls-display:var(--dt-ls-display);--dt-role-ls-button:var(--dt-ls-label);--dt-role-ls-mono:var(--dt-ls-label);--dt-role-stretch-display:100%;
--dt-role-dur-fast:var(--dt-dur-fast);--dt-role-dur-base:var(--dt-dur-base);--dt-role-ease-out:var(--dt-ease-out);
--dt-role-container-max:var(--dt-container-max);--dt-role-gutter:var(--dt-gutter);--dt-role-radius-sm:var(--dt-radius-sm);--dt-role-radius-md:var(--dt-radius-md);--dt-role-radius-lg:var(--dt-radius-lg);--dt-role-radius-xl:var(--dt-radius-xl);--dt-role-radius-pill:var(--dt-radius-pill);
--dt-role-sheen:var(--dt-shadow-sheen);--dt-role-shadow-${'sm'}:var(--dt-shadow-soft);--dt-role-shadow-${'md'}:var(--dt-shadow-print);--dt-role-shadow-${'lg'}:var(--dt-shadow-lift);--dt-role-shadow-${'glow'}:none;
--dt-role-glow-sunset:var(--dt-leather-panel);--dt-role-glow-sky:var(--dt-leather-panel);--dt-role-spread-tr:none;--dt-role-spread-tl:none;--dt-role-spread-br:none;
--dt-role-overlay-bottom:none;--dt-role-overlay-scrim:none;--dt-role-grad-lit:linear-gradient(90deg,var(--dt-accent),var(--dt-hibiscus-600));
--dt-role-min:280px;--dt-role-wm-len:0;
}`

const ROLE_BLOCKS = SERVICES_CSS.replaceAll('[data-house-theme="services"]', A)
  .replace(/--sv-/g, '--dt-role-')
  .replaceAll('sv-shimmer', 'dt-role-shimmer')
  .replaceAll('sv-drift', 'dt-role-drift')
  .replaceAll('sv-marquee', 'dt-role-marquee')

const FONT_BOUND_TOKENS = DANIEL_TYACK_TOKENS_CSS
  .replaceAll("'Anton','Arial Narrow',Impact,sans-serif", "var(--font-dt-display,'Anton','Arial Narrow',Impact,sans-serif)")
  .replaceAll("'Hanken Grotesk',ui-sans-serif,system-ui,sans-serif", "var(--font-dt-body,'Hanken Grotesk',ui-sans-serif,system-ui,sans-serif)")
  .replaceAll("'Cormorant Garamond',ui-serif,Georgia,serif", "var(--font-dt-voice,'Cormorant Garamond',ui-serif,Georgia,serif)")

export const DANIEL_TYACK_CSS = `${FONT_BOUND_TOKENS}${DANIEL_TYACK_ARCHIVE_TOKEN_BRIDGE}${DANIEL_TYACK_BASE_CSS}${BLOCK_ALIASES}${ROLE_BLOCKS}
${A}{
 color-scheme:dark;
 --color-canvas:var(--dt-bg-page);--color-surface:var(--dt-surface-card);--color-surface-post:var(--dt-surface-card);--color-surface-elevated:var(--dt-surface-raised);--color-surface-hover:var(--dt-leather-600);
 --color-border:var(--dt-border-subtle);--color-border-strong:var(--dt-border-strong);--color-text:var(--dt-fg-1);--color-text-muted:var(--dt-fg-2);--color-text-subtle:var(--dt-fg-3);
 --color-primary:var(--dt-accent);--color-primary-hover:var(--dt-accent-hover);--color-primary-strong:var(--dt-accent);--color-primary-bg:var(--dt-surface-raised);--color-text-on-primary:var(--dt-fg-on-accent);
 --color-focus-ring:var(--dt-focus-ring);--color-success:var(--dt-success);--color-warning:var(--dt-warning);--color-danger:var(--dt-danger);--color-info:var(--dt-info);--color-ink:var(--dt-leather-950);--color-on-ink:var(--dt-fg-1);
 --radius-control:var(--dt-radius-control);--radius-card:var(--dt-radius-md);--radius-cover:var(--dt-radius-lg);--radius-media:var(--dt-radius-control);
 --font-display:var(--dt-font-display);--font-body:var(--dt-font-sans);--font-label:var(--dt-font-sans);
 position:relative;background:var(--dt-bg-page);color:var(--dt-fg-1);font-family:var(--dt-font-sans);font-size:var(--dt-fs-md);line-height:var(--dt-lh-body);font-synthesis:none;text-wrap:pretty;
}
${A} h1,${A} h2,${A} .sv-display,${A} .hs-h1,${A} .hs-h2{font-family:var(--dt-font-display);font-weight:400;letter-spacing:var(--dt-ls-display);line-height:var(--dt-lh-display);text-transform:uppercase;text-wrap:balance;color:var(--dt-fg-1)}
${A} h3{font:var(--dt-type-h3);color:var(--dt-fg-1)}
${A} h1,${A} .hs-h1,${A} .sv-hero .sv-display{font-size:clamp(var(--dt-fs-3xl),10vw,var(--dt-fs-6xl))}
${A} h2,${A} .hs-h2,${A} .sv-sec .sv-display{font-size:clamp(var(--dt-fs-2xl),6vw,var(--dt-fs-5xl))}
${A} h3,${A} .sv-card .sv-display,${A} .sv-tile .sv-display,${A} .sv-row .sv-display{font-size:clamp(var(--dt-fs-xl),3vw,var(--dt-fs-3xl))}
${A} .sv-lede,${A} .hs-lede,${A} .sv-quote,${A} blockquote{font-family:var(--dt-font-serif);font-style:italic;font-weight:500;line-height:1.12}
${A} .sv-lede,${A} .hs-lede{font-size:clamp(var(--dt-fs-xl),4vw,var(--dt-fs-2xl));color:var(--dt-fg-2);max-width:68ch}
${A} .sv-eyebrow,${A} .sv-mono,${A} .hs-eyebrow,${A} .hs-label,${A} .hs-badge,${A} button{font-family:var(--dt-font-sans);font-weight:700;letter-spacing:var(--dt-ls-label)}
${A} .sv-card,${A} .sv-panel,${A} .sv-tile,${A} .sv-qf-card{border:1px solid var(--dt-border-subtle);border-radius:var(--dt-radius-md);background:var(--dt-surface-card);box-shadow:var(--dt-shadow-soft)}
${A} .sv-btn,${A} .hs-btn,${A} .hs-btn-primary,${A} .hs-btn-dark{border-radius:var(--dt-radius-control);background:var(--dt-accent);color:var(--dt-fg-on-accent);box-shadow:var(--dt-shadow-print);min-height:48px}
${A} .sv-btn{font-family:var(--dt-font-sans);font-stretch:100%;font-weight:700;letter-spacing:var(--dt-ls-label)}
${A} a{color:var(--dt-hibiscus-300);text-decoration-color:var(--dt-accent);text-underline-offset:4px}
${A} a:hover{color:var(--dt-hibiscus-400)}
${A} :focus-visible{outline:2px solid var(--dt-focus-ring);outline-offset:3px}
${A} img:not(.dt-misprint-img){filter:none!important}
${A} .sv-media::before,${A} .sv-media::after,${A} .sv-photo::before,${A} .sv-photo::after{content:none!important;background:none!important;opacity:1!important;mix-blend-mode:normal!important}
${A} ::selection{background:var(--dt-accent);color:var(--dt-fg-on-accent)}
@media(prefers-reduced-motion:reduce){${A} *,${A} *::before,${A} *::after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`

/** The editor-only canvas uses its own theme marker; this never enters the public skin registry. The private preview
 *  is a self-styled React kit (daniel-tyack-site-preview.module.css), so it takes the tokens, the archive bridge and
 *  the print utilities only. The native-block adapters and element rules (h1, h2, h3, button, a) stay out: at equal
 *  specificity they beat the kit's own rules and painted bone headings on bone and plumeria bands. */
export function danielTyackEditorPreviewCss(): string {
  const root = `${A}{color-scheme:dark;background:var(--dt-bg-page);color:var(--dt-fg-1);font-family:var(--dt-font-sans);font-synthesis:none;text-wrap:pretty}
${A} :focus-visible{outline:2px solid var(--dt-focus-ring);outline-offset:3px}
${A} ::selection{background:var(--dt-accent);color:var(--dt-fg-on-accent)}`
  return `${FONT_BOUND_TOKENS}${DANIEL_TYACK_ARCHIVE_TOKEN_BRIDGE}${DANIEL_TYACK_BASE_CSS}${root}`.replaceAll(A, '[data-website-theme="DanielTyack"]')
}
