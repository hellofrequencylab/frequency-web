// Daniel Tyack theme tokens. Values derive directly from the supplied private design system archive.
// The source declarations are namespaced and scoped so the private theme cannot leak into Frequency chrome.

export const DANIEL_TYACK_TOKEN_NAMES = [
  "--dt-accent",
  "--dt-accent-hover",
  "--dt-bg-page",
  "--dt-bg-page-light",
  "--dt-bone-100",
  "--dt-bone-200",
  "--dt-bone-300",
  "--dt-bone-400",
  "--dt-bone-50",
  "--dt-bone-500",
  "--dt-border-on-light",
  "--dt-border-strong",
  "--dt-border-subtle",
  "--dt-container-max",
  "--dt-danger",
  "--dt-dur-base",
  "--dt-dur-fast",
  "--dt-dur-slow",
  "--dt-ease-out",
  "--dt-ease-swing",
  "--dt-fg-1",
  "--dt-fg-2",
  "--dt-fg-3",
  "--dt-fg-on-accent",
  "--dt-fg-on-light-1",
  "--dt-fg-on-light-2",
  "--dt-focus-ring",
  "--dt-font-display",
  "--dt-font-sans",
  "--dt-font-serif",
  "--dt-fs-2xl",
  "--dt-fs-3xl",
  "--dt-fs-4xl",
  "--dt-fs-5xl",
  "--dt-fs-6xl",
  "--dt-fs-lg",
  "--dt-fs-md",
  "--dt-fs-sm",
  "--dt-fs-xl",
  "--dt-fs-xs",
  "--dt-gutter",
  "--dt-hibiscus-300",
  "--dt-hibiscus-400",
  "--dt-hibiscus-500",
  "--dt-hibiscus-600",
  "--dt-hibiscus-700",
  "--dt-info",
  "--dt-ink-slip-a",
  "--dt-ink-slip-b",
  "--dt-lagoon-300",
  "--dt-lagoon-500",
  "--dt-lagoon-700",
  "--dt-leather-400",
  "--dt-leather-500",
  "--dt-leather-600",
  "--dt-leather-700",
  "--dt-leather-800",
  "--dt-leather-900",
  "--dt-leather-950",
  "--dt-leather-panel",
  "--dt-lh-body",
  "--dt-lh-display",
  "--dt-ls-display",
  "--dt-ls-label",
  "--dt-misprint-x",
  "--dt-misprint-y",
  "--dt-palm-300",
  "--dt-palm-500",
  "--dt-palm-700",
  "--dt-plumeria-300",
  "--dt-plumeria-500",
  "--dt-plumeria-700",
  "--dt-radius-control",
  "--dt-radius-lg",
  "--dt-radius-md",
  "--dt-radius-pill",
  "--dt-radius-sm",
  "--dt-radius-xl",
  "--dt-shadow-deep",
  "--dt-shadow-lift",
  "--dt-shadow-print",
  "--dt-shadow-sheen",
  "--dt-shadow-soft",
  "--dt-space-1",
  "--dt-space-10",
  "--dt-space-2",
  "--dt-space-3",
  "--dt-space-4",
  "--dt-space-5",
  "--dt-space-6",
  "--dt-space-7",
  "--dt-space-8",
  "--dt-space-9",
  "--dt-space-section",
  "--dt-success",
  "--dt-surface-card",
  "--dt-surface-light",
  "--dt-surface-raised",
  "--dt-type-body",
  "--dt-type-display",
  "--dt-type-h1",
  "--dt-type-h2",
  "--dt-type-h3",
  "--dt-type-label",
  "--dt-type-lede",
  "--dt-type-small",
  "--dt-warning"
] as const

export const DANIEL_TYACK_TOKENS_CSS = `
[data-house-theme="daniel-tyack"]{--dt-leather-950:#0B0908;--dt-leather-900:#131010;--dt-leather-800:#1C1817;--dt-leather-700:#292321;--dt-leather-600:#3B3330;--dt-leather-500:#574D48;--dt-leather-400:#7A6F69;
--dt-bone-50:#F8F4EE;--dt-bone-100:#F2EDE4;--dt-bone-200:#ECE6DC;--dt-bone-300:#D8CFC0;--dt-bone-400:#B5AB9B;--dt-bone-500:#8C8275;

--dt-hibiscus-300:#F58CA3;--dt-hibiscus-400:#F0557A;--dt-hibiscus-500:#E8305A;--dt-hibiscus-600:#C21E45;--dt-hibiscus-700:#8F1532;
--dt-lagoon-300:#7FDCD0;--dt-lagoon-500:#19B5A5;--dt-lagoon-700:#0C6F68;
--dt-plumeria-300:#F9D77E;--dt-plumeria-500:#F2B632;--dt-plumeria-700:#B07F12;

--dt-palm-300:#8CC79F;--dt-palm-500:#2F8F57;--dt-palm-700:#1B5936;
--dt-leather-panel:linear-gradient(160deg,#2B2523 0%,#1C1817 45%,#141110 100%);

--dt-bg-page:var(--dt-leather-950);--dt-bg-page-light:var(--dt-bone-200);
--dt-surface-card:var(--dt-leather-800);--dt-surface-raised:var(--dt-leather-700);--dt-surface-light:var(--dt-bone-100);
--dt-fg-1:var(--dt-bone-200);--dt-fg-2:var(--dt-bone-400);--dt-fg-3:var(--dt-bone-500);
--dt-fg-on-light-1:var(--dt-leather-950);--dt-fg-on-light-2:var(--dt-leather-500);
--dt-accent:var(--dt-hibiscus-500);--dt-accent-hover:var(--dt-hibiscus-400);--dt-fg-on-accent:var(--dt-leather-950);
--dt-ink-slip-a:var(--dt-lagoon-500);--dt-ink-slip-b:var(--dt-plumeria-500);
--dt-border-subtle:rgba(236,230,220,.14);--dt-border-strong:rgba(236,230,220,.4);--dt-border-on-light:rgba(11,9,8,.18);
--dt-focus-ring:var(--dt-plumeria-500);
--dt-success:var(--dt-palm-500);--dt-warning:var(--dt-plumeria-500);--dt-danger:var(--dt-hibiscus-600);--dt-info:var(--dt-lagoon-500);--dt-font-display:'Anton','Arial Narrow',Impact,sans-serif;
--dt-font-sans:'Hanken Grotesk',ui-sans-serif,system-ui,sans-serif;
--dt-font-serif:'Cormorant Garamond',ui-serif,Georgia,serif;
--dt-fs-xs:12px;--dt-fs-sm:14px;--dt-fs-md:17px;--dt-fs-lg:21px;--dt-fs-xl:28px;--dt-fs-2xl:38px;--dt-fs-3xl:54px;--dt-fs-4xl:76px;--dt-fs-5xl:108px;--dt-fs-6xl:160px;
--dt-lh-display:.92;
--dt-lh-body:1.6;
--dt-ls-display:.005em;
--dt-ls-label:.18em;
--dt-type-display:400 var(--dt-fs-5xl)/var(--dt-lh-display) var(--dt-font-display);
--dt-type-h1:400 var(--dt-fs-4xl)/var(--dt-lh-display) var(--dt-font-display);
--dt-type-h2:400 var(--dt-fs-3xl)/.96 var(--dt-font-display);
--dt-type-h3:700 var(--dt-fs-lg)/1.2 var(--dt-font-sans);
--dt-type-lede:italic 500 var(--dt-fs-2xl)/1.12 var(--dt-font-serif);
--dt-type-body:400 var(--dt-fs-md)/var(--dt-lh-body) var(--dt-font-sans);
--dt-type-small:400 var(--dt-fs-sm)/1.5 var(--dt-font-sans);
--dt-type-label:700 var(--dt-fs-xs)/1 var(--dt-font-sans);--dt-space-1:4px;--dt-space-2:8px;--dt-space-3:12px;--dt-space-4:16px;--dt-space-5:24px;--dt-space-6:32px;--dt-space-7:48px;--dt-space-8:64px;--dt-space-9:96px;--dt-space-10:144px;
--dt-space-section:clamp(96px,12vw,176px);
--dt-container-max:1240px;
--dt-gutter:clamp(20px,4vw,48px);
--dt-radius-control:6px;--dt-radius-sm:8px;--dt-radius-md:16px;--dt-radius-lg:28px;--dt-radius-xl:44px;--dt-radius-pill:999px;
--dt-shadow-sheen:inset 0 1px 0 rgba(255,255,255,.12),inset 0 -1px 0 rgba(0,0,0,.55),0 1px 2px rgba(0,0,0,.5),0 14px 28px -20px rgba(0,0,0,.8);
--dt-shadow-soft:inset 0 1px 0 rgba(255,255,255,.06),0 1px 2px rgba(0,0,0,.5),0 10px 22px -14px rgba(0,0,0,.7);
--dt-shadow-lift:inset 0 1px 0 rgba(255,255,255,.08),0 2px 3px rgba(0,0,0,.5),0 8px 16px -10px rgba(0,0,0,.6),0 28px 54px -30px rgba(0,0,0,.9);
--dt-shadow-print:inset 0 1px 0 rgba(255,255,255,.5),0 1px 1px rgba(11,9,8,.28),0 14px 26px -18px rgba(11,9,8,.5);
--dt-shadow-deep:0 30px 60px -30px rgba(0,0,0,.85);
--dt-misprint-x:.035em;
--dt-misprint-y:.03em;
--dt-ease-out:cubic-bezier(.2,.7,.2,1);
--dt-ease-swing:cubic-bezier(.34,1.5,.5,1);
--dt-dur-fast:140ms;
--dt-dur-base:260ms;
--dt-dur-slow:600ms;}
[data-house-theme="daniel-tyack"] .dt-slip-tight{--dt-misprint-x:.02em;--dt-misprint-y:.018em}
[data-house-theme="daniel-tyack"] .dt-slip-loose{--dt-misprint-x:.05em;--dt-misprint-y:.042em}
`

/** Scoped port of the archive's print/material and motion primitives. Global reset/body rules stay out of a site skin. */
export const DANIEL_TYACK_BASE_CSS = `
[data-house-theme="daniel-tyack"] .dt-grain{position:relative;isolation:isolate}
[data-house-theme="daniel-tyack"] .dt-grain::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.75;mix-blend-mode:soft-light;z-index:1;border-radius:inherit;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n' x='0' y='0' width='100%25' height='100%25'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' seed='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1 0'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>"),url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n' x='0' y='0' width='100%25' height='100%25'><feTurbulence type='fractalNoise' baseFrequency='.42' numOctaves='2' seed='11' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1 0'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>");background-size:180px 180px,240px 240px}
[data-house-theme="daniel-tyack"] .dt-halftone{pointer-events:none;background-image:radial-gradient(circle,currentColor 1.7px,transparent 2.1px);background-size:9px 9px;-webkit-mask-image:linear-gradient(135deg,#000 0%,transparent 72%);mask-image:linear-gradient(135deg,#000 0%,transparent 72%)}
[data-house-theme="daniel-tyack"] .dt-rings{pointer-events:none;background:repeating-radial-gradient(circle at center,transparent 0 22px,rgba(11,9,8,.18) 22px 23.5px)}
[data-house-theme="daniel-tyack"] .dt-misprint{text-shadow:var(--dt-misprint-x) var(--dt-misprint-y) 0 var(--dt-misprint,var(--dt-ink-slip-a))}
[data-house-theme="daniel-tyack"] .dt-misprint-2{text-shadow:var(--dt-misprint-x) var(--dt-misprint-y) 0 var(--dt-misprint,var(--dt-ink-slip-a)),calc(var(--dt-misprint-x)*-.6) calc(var(--dt-misprint-y)*-.55) 0 var(--dt-misprint-b,var(--dt-ink-slip-b))}
[data-house-theme="daniel-tyack"] .dt-offprint{color:transparent;-webkit-text-stroke:1.5px var(--dt-outline-color,var(--dt-bone-200));text-shadow:calc(var(--dt-misprint-x)*1.5) calc(var(--dt-misprint-y)*1.5) 0 var(--dt-misprint,var(--dt-hibiscus-500))}
[data-house-theme="daniel-tyack"] .dt-slip-tight{--dt-misprint-x:.02em;--dt-misprint-y:.018em}
[data-house-theme="daniel-tyack"] .dt-slip-loose{--dt-misprint-x:.05em;--dt-misprint-y:.042em}
[data-house-theme="daniel-tyack"] .dt-plate{box-shadow:12px 10px 0 var(--dt-misprint,var(--dt-ink-slip-a)),-7px -6px 0 var(--dt-misprint-b,var(--dt-ink-slip-b))}
[data-house-theme="daniel-tyack"] .dt-misprint-img{filter:drop-shadow(.5vw .4vw 0 var(--dt-misprint,var(--dt-hibiscus-500))) drop-shadow(-.25vw -.2vw 0 var(--dt-misprint-b,var(--dt-ink-slip-a)))}
[data-house-theme="daniel-tyack"] .dt-overprint{mix-blend-mode:screen}
[data-house-theme="daniel-tyack"] .dt-overprint-bone{mix-blend-mode:multiply}
[data-house-theme="daniel-tyack"] .dt-regmark{display:inline-block;flex:none;width:26px;height:26px;border-radius:50%;pointer-events:none;background:linear-gradient(currentColor,currentColor) center/100% 1.5px no-repeat,linear-gradient(currentColor,currentColor) center/1.5px 100% no-repeat,radial-gradient(circle,transparent 6.5px,currentColor 7px 8.5px,transparent 9px)}
[data-house-theme="daniel-tyack"] .dt-inkbar{display:inline-block;flex:none;width:104px;height:10px;background:linear-gradient(90deg,var(--dt-hibiscus-500) 0 25%,var(--dt-lagoon-500) 25% 50%,var(--dt-plumeria-500) 50% 75%,var(--dt-bone-200) 75%)}
[data-house-theme="daniel-tyack"] .dt-reveal{transition:opacity var(--dt-dur-slow) var(--dt-ease-out),translate var(--dt-dur-slow) var(--dt-ease-out);transition-delay:var(--dt-delay,0ms)}
[data-house-theme="daniel-tyack"][data-dt-reveal-ready] .dt-reveal{opacity:0;translate:0 22px}
[data-house-theme="daniel-tyack"][data-dt-reveal-ready] .dt-reveal.is-in{opacity:1;translate:0 0}
@keyframes dt-bob{50%{translate:0 -12px}}
@keyframes dt-drift{from{rotate:-3deg}to{rotate:3deg}}
[data-house-theme="daniel-tyack"] .dt-bob{animation:dt-bob 7s ease-in-out infinite}
[data-house-theme="daniel-tyack"] .dt-drift{animation:dt-drift 9s ease-in-out infinite alternate}
[data-house-theme="daniel-tyack"] .dt-nudge{transition:rotate var(--dt-dur-base) var(--dt-ease-swing),translate var(--dt-dur-base) var(--dt-ease-swing)}
[data-house-theme="daniel-tyack"] .dt-nudge:hover{rotate:-1.5deg;translate:0 -4px}
@media(prefers-reduced-motion:reduce){[data-house-theme="daniel-tyack"] .dt-reveal{opacity:1;translate:none;transition:none}[data-house-theme="daniel-tyack"] .dt-bob,[data-house-theme="daniel-tyack"] .dt-drift{animation:none}[data-house-theme="daniel-tyack"] .dt-nudge{transition:none}}
`

/** The flat palette used by theme-aware mail and Spotlight previews. */
export const DANIEL_TYACK_SURFACE = {
  dark: true,
  canvas: '#0B0908',
  raised: '#1C1817',
  elevated: '#292321',
  border: 'rgba(236,230,220,.14)',
  text: '#ECE6DC',
  muted: '#B5AB9B',
  subtle: '#8C8275',
  solid: '#E8305A',
  onSolid: '#0B0908',
  accent: { accent: '#E8305A', text: '#E8305A', on: '#0B0908', bg: '#292321' },
  semantic: { success: '#2F8F57', info: '#19B5A5', danger: '#C21E45' },
} as const

/** Brand palette families are fixed by the design. Lagoon and plumeria remain slip inks, not primary UI accents. */
export const DANIEL_TYACK_INKS = {
  hibiscus: { label: 'Hibiscus', accent: '#E8305A', text: '#E8305A', on: '#0B0908', bg: '#292321' },
  lagoon: { label: 'Lagoon slip', accent: '#19B5A5', text: '#0C6F68', on: '#0B0908', bg: '#1C1817' },
  plumeria: { label: 'Plumeria slip', accent: '#F2B632', text: '#B07F12', on: '#0B0908', bg: '#1C1817' },
} as const
