// CONSCIOUS COPPER ARMORY theme tokens (id `copper-armory`, private to the Space `consciouscopperarmory`). Every value is read
// from the Claude Design export "Conscious Copper Armory Design System" (tokens/colors.css, spacing.css, typography.css,
// effects.css, dials.css; theme-kit/tokens.json), renamed under the `--ca-` prefix and scoped to the theme root so nothing
// leaks into Frequency chrome. Night is the default register; Day (`data-ca-mode="day"`) remaps the same names onto the logo's
// navy and paper. Corners and spacing are owner dials (`data-ca-corners`, `data-ca-spacing`).
// PURE: no React, no Supabase.

export const COPPER_ARMORY_TOKEN_NAMES = [
  "--ca-bg-footer",
  "--ca-bg-header",
  "--ca-bg-page",
  "--ca-bg-scrim",
  "--ca-border-copper",
  "--ca-border-hair",
  "--ca-border-input",
  "--ca-border-rule",
  "--ca-border-strong",
  "--ca-border-subtle",
  "--ca-card-pad",
  "--ca-card-pad-lg",
  "--ca-caution-400",
  "--ca-copper-200",
  "--ca-copper-300",
  "--ca-copper-400",
  "--ca-copper-500",
  "--ca-copper-600",
  "--ca-copper-700",
  "--ca-copper-800",
  "--ca-cream-100",
  "--ca-cream-200",
  "--ca-cream-300",
  "--ca-cream-400",
  "--ca-dur-base",
  "--ca-dur-fast",
  "--ca-ease-forge",
  "--ca-ember-400",
  "--ca-ember-500",
  "--ca-ember-600",
  "--ca-font-body",
  "--ca-font-display",
  "--ca-forge-600",
  "--ca-forge-700",
  "--ca-forge-800",
  "--ca-forge-850",
  "--ca-forge-900",
  "--ca-forge-950",
  "--ca-fs-badge",
  "--ca-fs-badge-sub",
  "--ca-fs-body",
  "--ca-fs-button",
  "--ca-fs-button-sub",
  "--ca-fs-card-title",
  "--ca-fs-h2",
  "--ca-fs-h3",
  "--ca-fs-hero",
  "--ca-fs-label",
  "--ca-fs-lede",
  "--ca-fs-lede-caps",
  "--ca-fs-nav",
  "--ca-fs-price",
  "--ca-fs-section",
  "--ca-fs-small",
  "--ca-fw-bold",
  "--ca-fw-light",
  "--ca-fw-medium",
  "--ca-fw-regular",
  "--ca-fw-semibold",
  "--ca-grad-copper",
  "--ca-grad-copper-hover",
  "--ca-grad-ember-glow",
  "--ca-grad-hero-scrim",
  "--ca-grad-steel",
  "--ca-grid-gap",
  "--ca-lh-body",
  "--ca-lh-snug",
  "--ca-lh-tight",
  "--ca-logo-copper",
  "--ca-ls-display",
  "--ca-ls-label",
  "--ca-moss-400",
  "--ca-moss-700",
  "--ca-navy-700",
  "--ca-navy-900",
  "--ca-page-gutter",
  "--ca-page-inset",
  "--ca-page-max",
  "--ca-page-wide",
  "--ca-paper-100",
  "--ca-paper-300",
  "--ca-radius-lg",
  "--ca-radius-md",
  "--ca-radius-sm",
  "--ca-radius-xs",
  "--ca-shadow-badge",
  "--ca-shadow-button",
  "--ca-shadow-button-press",
  "--ca-shadow-card",
  "--ca-shadow-drawer",
  "--ca-shadow-focus",
  "--ca-shadow-header-rule",
  "--ca-shadow-inset",
  "--ca-shadow-lift",
  "--ca-sp-section",
  "--ca-space-1",
  "--ca-space-2",
  "--ca-space-3",
  "--ca-space-4",
  "--ca-space-5",
  "--ca-space-6",
  "--ca-space-7",
  "--ca-space-8",
  "--ca-space-9",
  "--ca-status-error",
  "--ca-status-in-stock",
  "--ca-status-limited",
  "--ca-status-sold-out",
  "--ca-status-warning",
  "--ca-steel-400",
  "--ca-steel-500",
  "--ca-surface-card",
  "--ca-surface-disabled",
  "--ca-surface-inset",
  "--ca-surface-raised",
  "--ca-text-accent",
  "--ca-text-body",
  "--ca-text-disabled",
  "--ca-text-heading",
  "--ca-text-muted",
  "--ca-text-on-copper",
  "--ca-text-shadow-forged"
] as const

export const COPPER_ARMORY_TOKENS_CSS = `
[data-house-theme="copper-armory"],[data-house-theme="copper-armory"] [data-ca-mode="night"]{--ca-forge-950:#0d0b09;--ca-forge-900:#14110e;--ca-forge-850:#1a1714;--ca-forge-800:#1e1b17;--ca-forge-700:#29241f;--ca-forge-600:#3a332c;--ca-steel-500:#57524c;--ca-steel-400:#7a746c;--ca-cream-100:#f3e8d4;--ca-cream-200:#e6d8bf;--ca-cream-300:#cdbfa8;--ca-cream-400:#9d917f;--ca-copper-200:#f0c4a9;--ca-copper-300:#e2aa8a;--ca-copper-400:#d08f6c;--ca-copper-500:#bd7654;--ca-copper-600:#985a3e;--ca-copper-700:#6c3e2a;--ca-copper-800:#3f2519;--ca-ember-400:#ffb347;--ca-ember-500:#f5921e;--ca-ember-600:#d9641c;--ca-moss-400:#93c47d;--ca-moss-700:#243320;--ca-caution-400:#f5c518;--ca-navy-700:#14296b;--ca-navy-900:#0c1a45;--ca-logo-copper:#d8632b;--ca-paper-100:#f4f4f5;--ca-paper-300:#d9d9dc}
[data-house-theme="copper-armory"][data-ca-mode="day"],[data-house-theme="copper-armory"] [data-ca-mode="day"]{--ca-forge-950:#e8e8ec;--ca-forge-900:#f4f4f5;--ca-forge-850:#fbfbfc;--ca-forge-800:#ffffff;--ca-forge-700:#eeeef1;--ca-forge-600:#d9d9dc;--ca-steel-500:#b4b4bd;--ca-steel-400:#7d8096;--ca-cream-100:#0c1a45;--ca-cream-200:#1c2b5c;--ca-cream-300:#3b4873;--ca-cream-400:#596185;--ca-copper-200:#86380f;--ca-copper-300:#9c4316;--ca-copper-400:#ad4b19;--ca-copper-500:#c85a24;--ca-copper-600:#d8632b;--ca-copper-700:#eaa883;--ca-copper-800:#f8e6da;--ca-ember-500:#b0500c}
[data-house-theme="copper-armory"],[data-house-theme="copper-armory"][data-ca-mode],[data-house-theme="copper-armory"] [data-ca-mode]{--ca-bg-page:var(--ca-forge-900);--ca-bg-footer:var(--ca-forge-950);--ca-bg-scrim:rgba(8,6,5,.72);--ca-surface-inset:var(--ca-forge-950);--ca-border-input:rgba(208,143,108,.42);--ca-status-error:var(--ca-ember-500);--ca-bg-header:var(--ca-forge-850);--ca-surface-card:var(--ca-forge-800);--ca-surface-raised:var(--ca-forge-700);--ca-surface-disabled:var(--ca-steel-500);--ca-text-heading:var(--ca-cream-100);--ca-text-body:var(--ca-cream-200);--ca-text-muted:var(--ca-cream-400);--ca-text-accent:var(--ca-copper-400);--ca-text-on-copper:#1b1512;--ca-text-disabled:#2f2b27;--ca-border-subtle:rgba(208,143,108,.22);--ca-border-copper:var(--ca-copper-500);--ca-border-strong:var(--ca-copper-300);--ca-status-in-stock:var(--ca-moss-400);--ca-status-limited:var(--ca-copper-300);--ca-status-sold-out:var(--ca-steel-400);--ca-status-warning:var(--ca-caution-400);--ca-grad-copper:linear-gradient(100deg,#a9694a 0%,#d79a79 28%,#eab99c 50%,#c98663 74%,#a5654a 100%);--ca-grad-copper-hover:linear-gradient(100deg,#b87656 0%,#e3aa8a 28%,#f4c9ae 50%,#d89674 74%,#b47357 100%);--ca-grad-steel:linear-gradient(100deg,#4a4641 0%,#625d57 50%,#4a4641 100%);--ca-grad-hero-scrim:linear-gradient(90deg,rgba(8,6,5,.96) 0%,rgba(13,11,9,.82) 45%,rgba(13,11,9,.35) 100%);--ca-grad-ember-glow:radial-gradient(60% 70% at 100% 100%,rgba(245,146,30,.38) 0%,rgba(217,100,28,.12) 45%,transparent 70%)}
[data-house-theme="copper-armory"][data-ca-mode="day"],[data-house-theme="copper-armory"] [data-ca-mode="day"]{--ca-border-subtle:rgba(173,75,25,.26);--ca-border-input:rgba(12,26,69,.3)}
[data-house-theme="copper-armory"]{--ca-space-1:4px;--ca-space-2:8px;--ca-space-3:12px;--ca-space-4:16px;--ca-space-5:24px;--ca-space-6:32px;--ca-space-7:48px;--ca-space-8:64px;--ca-space-9:96px;--ca-page-gutter:clamp(20px,5vw,64px);--ca-page-max:1100px;--ca-page-wide:1240px;--ca-page-inset:max(var(--ca-page-gutter),calc(50% - 620px));--ca-sp-section:clamp(48px,7vw,88px);--ca-grid-gap:24px;--ca-card-pad:16px;--ca-card-pad-lg:24px;--ca-radius-xs:3px;--ca-radius-sm:5px;--ca-radius-md:7px;--ca-radius-lg:10px;--ca-border-hair:1px;--ca-border-rule:2px}
[data-house-theme="copper-armory"]{--ca-font-display:'Oswald','Bebas Neue','Arial Narrow',sans-serif;--ca-font-body:'Roboto Condensed','Arial Narrow',sans-serif;--ca-fw-light:300;--ca-fw-regular:400;--ca-fw-medium:500;--ca-fw-semibold:600;--ca-fw-bold:700;--ca-fs-hero:72px;--ca-fs-lede-caps:36px;--ca-fs-h2:44px;--ca-fs-h3:32px;--ca-fs-section:30px;--ca-fs-card-title:26px;--ca-fs-price:26px;--ca-fs-lede:28px;--ca-fs-body:20px;--ca-fs-small:16px;--ca-fs-nav:24px;--ca-fs-button:26px;--ca-fs-button-sub:16px;--ca-fs-label:16px;--ca-fs-badge:20px;--ca-fs-badge-sub:13px;--ca-lh-tight:1.08;--ca-lh-snug:1.22;--ca-lh-body:1.38;--ca-ls-display:.01em;--ca-ls-label:.03em}
[data-house-theme="copper-armory"],[data-house-theme="copper-armory"] [data-ca-mode="night"]{--ca-shadow-card:0 10px 28px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.03);--ca-shadow-lift:0 18px 40px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.04);--ca-shadow-button:0 4px 10px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,235,220,.55),inset 0 -1px 0 rgba(60,30,15,.45);--ca-shadow-button-press:0 1px 3px rgba(0,0,0,.6),inset 0 2px 5px rgba(60,30,15,.5);--ca-shadow-inset:inset 0 2px 4px rgba(0,0,0,.5);--ca-shadow-focus:0 0 0 3px rgba(208,143,108,.28),inset 0 2px 4px rgba(0,0,0,.5);--ca-shadow-drawer:-18px 0 48px rgba(0,0,0,.6);--ca-shadow-badge:0 2px 6px rgba(0,0,0,.5);--ca-text-shadow-forged:0 2px 3px rgba(0,0,0,.65),0 0 18px rgba(0,0,0,.35);--ca-ease-forge:cubic-bezier(.2,.7,.2,1);--ca-dur-fast:120ms;--ca-dur-base:220ms}
[data-house-theme="copper-armory"][data-ca-mode="day"],[data-house-theme="copper-armory"] [data-ca-mode="day"]{--ca-shadow-card:0 8px 22px rgba(12,26,69,.10),0 1px 2px rgba(12,26,69,.08);--ca-shadow-lift:0 16px 36px rgba(12,26,69,.16),0 2px 4px rgba(12,26,69,.08);--ca-shadow-button:0 3px 8px rgba(12,26,69,.22),inset 0 1px 0 rgba(255,235,220,.55),inset 0 -1px 0 rgba(60,30,15,.45);--ca-shadow-inset:inset 0 1px 2px rgba(12,26,69,.14);--ca-shadow-focus:0 0 0 3px rgba(173,75,25,.24),inset 0 1px 2px rgba(12,26,69,.14);--ca-shadow-drawer:-18px 0 48px rgba(12,26,69,.25);--ca-text-shadow-forged:none}
[data-house-theme="copper-armory"],[data-house-theme="copper-armory"][data-ca-mode],[data-house-theme="copper-armory"] [data-ca-mode]{--ca-shadow-header-rule:0 1px 0 var(--ca-copper-600),0 2px 8px rgba(189,118,84,.25)}
[data-house-theme="copper-armory"][data-ca-corners="sharp"],[data-house-theme="copper-armory"] [data-ca-corners="sharp"]{--ca-radius-xs:0px;--ca-radius-sm:0px;--ca-radius-md:0px;--ca-radius-lg:2px}
[data-house-theme="copper-armory"][data-ca-corners="soft"],[data-house-theme="copper-armory"] [data-ca-corners="soft"]{--ca-radius-xs:4px;--ca-radius-sm:8px;--ca-radius-md:12px;--ca-radius-lg:18px}
[data-house-theme="copper-armory"][data-ca-spacing="tight"],[data-house-theme="copper-armory"] [data-ca-spacing="tight"]{--ca-sp-section:clamp(32px,5vw,56px);--ca-grid-gap:16px;--ca-card-pad-lg:18px}
[data-house-theme="copper-armory"][data-ca-spacing="roomy"],[data-house-theme="copper-armory"] [data-ca-spacing="roomy"]{--ca-sp-section:clamp(64px,9vw,128px);--ca-grid-gap:32px;--ca-card-pad-lg:30px}
`

/** The design's text-on-copper ink: dark in both registers, on the brushed plate. */
export const COPPER_ARMORY_ON_COPPER = '#1b1512'

/** The flat palette theme-aware mail and Spotlight read (a mail client cannot resolve a CSS variable). Night, from
 *  theme-kit/tokens.json `email.night`; the filled button is the plate's solid fallback #c98663 with dark ink. */
export const COPPER_ARMORY_SURFACE = {
  dark: true,
  canvas: '#14110e',
  raised: '#1e1b17',
  elevated: '#29241f',
  border: '#3a332c',
  text: '#e6d8bf',
  muted: '#cdbfa8',
  subtle: '#9d917f',
  solid: '#c98663',
  onSolid: '#1b1512',
  accent: { accent: '#c98663', text: '#d08f6c', on: '#1b1512', bg: '#3f2519' },
  semantic: { success: '#93c47d', info: '#7a746c', danger: '#f5921e' },
} as const

/** The Day register's flat palette (theme-kit/tokens.json `email.day`), for Day mail and the Day Spotlight. */
export const COPPER_ARMORY_DAY_SURFACE = {
  dark: false,
  canvas: '#f4f4f5',
  raised: '#ffffff',
  elevated: '#eeeef1',
  border: '#d9d9dc',
  text: '#1c2b5c',
  muted: '#3b4873',
  subtle: '#596185',
  solid: '#c98663',
  onSolid: '#1b1512',
  accent: { accent: '#c98663', text: '#ad4b19', on: '#1b1512', bg: '#f8e6da' },
  semantic: { success: '#3f7a2c', info: '#596185', danger: '#b0500c' },
} as const

/** The accents the design draws: the copper plate (the brand) and the ember the hero glow carries. Copper is the default. */
export const COPPER_ARMORY_ACCENTS = [
  { id: 'copper', label: 'Copper', accent: '#c98663', text: '#ad4b19', on: '#1b1512' },
  { id: 'ember', label: 'Ember', accent: '#f5921e', text: '#b0500c', on: '#1b1512' },
] as const

/** The four looks the theme kit names (theme-kit/manifest.json `looks`): register, corners, spacing, header, footer, image. */
export const COPPER_ARMORY_LOOKS = [
  { name: 'Forge', register: 'night', corners: 'subtle', spacing: 'balanced', header: 'bar', footer: 'full', image: 'ember' },
  { name: 'Anvil', register: 'night', corners: 'square', spacing: 'compact', header: 'bar', footer: 'minimal', image: 'clean' },
  { name: 'Paper', register: 'day', corners: 'subtle', spacing: 'airy', header: 'pill', footer: 'full', image: 'clean' },
  { name: 'Market', register: 'day', corners: 'soft', spacing: 'balanced', header: 'bar', footer: 'full', image: 'ember' },
] as const

/** The site dials (manifest `dials.*.maps`) to the attribute values the token sheet reads. */
export const COPPER_ARMORY_CORNERS = { square: 'sharp', subtle: 'forged', soft: 'soft' } as const
export const COPPER_ARMORY_SPACING = { compact: 'tight', balanced: 'standard', airy: 'roomy' } as const
