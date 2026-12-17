// THE ALLOY THEME (id `alloy`, editor `Alloy`): the forge at night. A public theme any Space can wear, for people who make
// things by hand: candles, blades, books, bowls, bottles and jewelry. Its source of truth is Daniel's own Claude Design system
// "Alloy" (owner 2026-12-16: "Overwrite the current Alloy theme in the Theme Kit with this one", LIVE-4490), which replaced the
// alchemist's study of LIVE-4436: no parchment, no violet, no Day.
//
// The look: black iron, one low fire, an engraved circle and ONE METAL per site. Cinzel Decorative sets the titles, Cinzel the
// names and controls (never all capitals), Spectral everything you read. Raised things are struck plaques with scooped corners.
// Alloy offers four metals and never shows two together: Gold (the default, written on the root), Silver, Black gold and Rose
// gold (`data-ca-metal`). Each metal also tempers the iron under it, so a metal restates the grounds and inks too.
//
// DARK ONLY (owner: "I want to stick with the dark theme with metal accents and wizard vibes. Not parchment."). A Space that
// saved the old Day register draws in the forge.
//
// The tokens keep the shared kit's `--ca-*` names, so native blocks and the corner and spacing dials keep working; what only
// Alloy has (the facets, the fire, the title face) is `--al-*`. Alloy draws with its own components (components/sites/alloy-kit.tsx).
// PURE: no React, no Supabase.

/** The theme root every Alloy surface draws under. */
export const ALLOY_ROOT = '[data-house-theme="alloy"]'

export type AlloyMetalId = 'gold' | 'silver' | 'black-gold' | 'rose-gold'

interface Metal {
  /** The iron, 950 (the pit) to 600 (a lit edge), tempered to this metal. */
  forge: readonly [string, string, string, string, string, string]
  steel: readonly [string, string]
  /** The reading inks, 100 (titles) to 400 (small print). */
  bone: readonly [string, string, string, string]
  /** The metal, 200 (its brightest line) to 800 (its deepest tint). */
  ramp: readonly [string, string, string, string, string, string, string]
  /** The seven cut facets of a stone or a forged object, dark to light. */
  facets: readonly [string, string, string, string, string, string, string]
  faces: readonly [string, string]
  plate: string
  /** The ink on the plate. */
  onPlate: string
  edgeHi: string
  edgeLo: string
  /** The metal and the fire as rgb triplets, for hairlines and glows. */
  rgb: string
  glow: string
}

const METALS: Record<AlloyMetalId, Metal> = {
  gold: {
    forge: ['#0a0908', '#0f0d0c', '#171412', '#1c1916', '#272320', '#39332d'],
    steel: ['#56504a', '#857d74'],
    bone: ['#f4ecdd', '#dcd3c3', '#bfb6a6', '#9f9687'],
    ramp: ['#f9e39a', '#ecc968', '#d8ac42', '#b4872a', '#7d5d1c', '#4a3711', '#221a09'],
    facets: ['#2a1c04', '#5a4110', '#8f6b1c', '#c3962f', '#e9c65c', '#f9e39a', '#fff8dc'],
    faces: ['#efcf73', '#bd8f2c'],
    plate: 'linear-gradient(180deg,#f3d57c 0%,#d8ac42 48%,#a97c22 100%)',
    onPlate: '#171106', edgeHi: 'rgba(255,248,220,.75)', edgeLo: 'rgba(58,38,2,.55)',
    rgb: '216,172,66', glow: '240,176,52',
  },
  silver: {
    forge: ['#08090a', '#0c0e10', '#13171a', '#191d21', '#23282d', '#333a40'],
    steel: ['#4e555c', '#7c848c'],
    bone: ['#f0f2f3', '#d4d8dc', '#b5bbc1', '#949ba2'],
    ramp: ['#eef2f5', '#d3dae0', '#b4bdc6', '#87919b', '#5a636c', '#383f46', '#1b1f23'],
    facets: ['#1a1d21', '#444b53', '#747d87', '#a3acb5', '#ced5db', '#ebeff2', '#ffffff'],
    faces: ['#dde3e8', '#9aa4ae'],
    plate: 'linear-gradient(180deg,#e6ebef 0%,#b9c2ca 48%,#828c96 100%)',
    onPlate: '#101317', edgeHi: 'rgba(255,255,255,.9)', edgeLo: 'rgba(24,30,36,.5)',
    rgb: '180,189,198', glow: '168,190,214',
  },
  'black-gold': {
    forge: ['#070706', '#0b0a09', '#12110f', '#171613', '#23211c', '#322e27'],
    steel: ['#504b43', '#807869'],
    bone: ['#f1e9d8', '#d8cfbd', '#bbb29f', '#9b9281'],
    ramp: ['#ecd08c', '#d2b368', '#b8984f', '#8a7038', '#5c4a24', '#362b15', '#1a150b'],
    facets: ['#1c1505', '#4d3c14', '#80662a', '#b08e45', '#d8b668', '#f0d694', '#fff0c4'],
    faces: ['#66522e', '#241d13'],
    plate: 'linear-gradient(180deg,#34302a 0%,#1c1a18 48%,#0a0a0b 100%)',
    onPlate: '#ecd08c', edgeHi: 'rgba(236,208,140,.5)', edgeLo: 'rgba(0,0,0,.8)',
    rgb: '184,152,79', glow: '156,118,44',
  },
  'rose-gold': {
    forge: ['#0a0809', '#0f0c0d', '#181314', '#1e1819', '#2a2223', '#3b3132'],
    steel: ['#584e4f', '#877b7b'],
    bone: ['#f5ebe8', '#ddd1ce', '#c0b3b0', '#a09391'],
    ramp: ['#f8d8d1', '#edbab2', '#dc9f97', '#b67772', '#824f4c', '#4e2f2e', '#261817'],
    facets: ['#2c1615', '#623836', '#97605c', '#c98e88', '#eab5ad', '#f8d8d1', '#fff3f0'],
    faces: ['#efc0b8', '#c08480'],
    plate: 'linear-gradient(180deg,#f3cbc3 0%,#dc9f97 48%,#ac6d68 100%)',
    onPlate: '#1c0f0e', edgeHi: 'rgba(255,243,240,.75)', edgeLo: 'rgba(66,24,22,.5)',
    rgb: '220,159,151', glow: '232,134,120',
  },
}

const R = ALLOY_ROOT
const set = (prefix: string, steps: readonly (string | number)[], values: readonly string[]) => values.map((v, i) => `--${prefix}-${steps[i]}:${v}`).join(';')

/** One metal's sheet at a selector (the root for Gold, `[data-ca-metal]` for the others). */
function metalCss(id: AlloyMetalId, at: string): string {
  const m = METALS[id]
  return `${at},${at}[data-ca-mode],${at} [data-ca-mode]{${set('ca-forge', [950, 900, 850, 800, 700, 600], m.forge)};${set('ca-steel', [500, 400], m.steel)};${set('ca-cream', [100, 200, 300, 400], m.bone)};` +
    `${set('ca-copper', [200, 300, 400, 500, 600, 700, 800], m.ramp)};${set('al-r', [0, 1, 2, 3, 4, 5, 6], m.facets)};--al-face-1:${m.faces[0]};--al-face-2:${m.faces[1]};` +
    `--ca-grad-copper:${m.plate};--ca-text-on-copper:${m.onPlate};--ca-logo-copper:${m.ramp[2]};--al-plate-hi:${m.edgeHi};--al-plate-lo:${m.edgeLo};--al-metal-rgb:${m.rgb};--al-metal-glow:${m.glow};--al-glow:rgb(${m.glow});` +
    `--ca-border-input:rgba(${m.rgb},.34);--ca-border-subtle:rgba(${m.rgb},.17);--ca-shadow-focus:0 0 0 3px rgba(${m.rgb},.3),inset 0 2px 5px rgba(0,0,0,.7);` +
    `--ca-shadow-button:0 2px 8px rgba(0,0,0,.55),inset 0 1px 0 ${m.edgeHi},inset 0 -1px 0 ${m.edgeLo};--ca-shadow-button-press:0 1px 2px rgba(0,0,0,.7),inset 0 2px 4px ${m.edgeLo};` +
    `--ca-shadow-lift:0 20px 46px rgba(0,0,0,.7),0 0 34px rgba(${m.glow},.1),inset 0 1px 0 rgba(255,255,255,.12);--ca-shadow-header-rule:0 1px 0 rgba(0,0,0,.9),0 6px 22px rgba(${m.glow},.07);` +
    `--ca-grad-ember-glow:radial-gradient(60% 62% at 50% 112%,rgba(${m.glow},.3) 0%,rgba(${m.glow},.09) 48%,transparent 74%)}\n`
}

/** THE FORGE: what every metal shares. It follows the kit's token sheet, so the same selectors win by order; the corners and
 *  spacing dials keep working on top. */
const FORGE_CSS =
  `${R},${R}[data-ca-mode],${R} [data-ca-mode]{--ca-ember-400:#ffb59f;--ca-ember-500:#ff8a73;--ca-ember-600:#c4503a;--ca-moss-400:#93c47d;--ca-moss-700:#1b271a;--ca-bg-page:var(--ca-forge-900);--ca-bg-footer:var(--ca-forge-950);--ca-bg-header:var(--ca-forge-850);--ca-bg-scrim:rgba(5,5,7,.78);--ca-surface-inset:var(--ca-forge-950);--ca-surface-card:var(--ca-forge-800);--ca-surface-raised:var(--ca-forge-700);--ca-text-disabled:#b9b6b0;--ca-status-warning:var(--ca-copper-300);` +
  `--al-iron:linear-gradient(180deg,rgba(var(--al-metal-rgb),.035),rgba(0,0,0,.42)),url(/sites/alloy/textures/iron.webp) 0 0/300px;--al-band:linear-gradient(180deg,var(--ca-forge-800),var(--ca-forge-850));--al-card:linear-gradient(180deg,var(--ca-forge-700),var(--ca-forge-800) 46%);` +
  `--al-title:linear-gradient(178deg,var(--ca-copper-200) 6%,var(--ca-copper-300) 34%,var(--ca-copper-400) 62%,var(--ca-copper-500) 100%);--ca-grad-copper-hover:linear-gradient(rgba(255,255,255,.14),rgba(255,255,255,.14)),var(--ca-grad-copper);--ca-grad-steel:linear-gradient(180deg,var(--ca-forge-700),var(--ca-forge-800));` +
  `--ca-grad-hero-scrim:linear-gradient(90deg,rgba(7,6,5,.93) 0%,rgba(7,6,5,.72) 34%,rgba(7,6,5,.12) 68%,rgba(7,6,5,.2) 100%),linear-gradient(0deg,var(--ca-forge-900) 0%,transparent 26%);` +
  `--ca-shadow-card:0 10px 28px rgba(0,0,0,.42),inset 0 1px 0 rgba(255,255,255,.05);--ca-shadow-inset:inset 0 2px 5px rgba(0,0,0,.75),inset 0 -1px 0 rgba(255,255,255,.05);--ca-shadow-drawer:-18px 0 48px rgba(0,0,0,.7);--ca-shadow-badge:0 2px 6px rgba(0,0,0,.6);--ca-text-shadow-forged:0 2px 2px rgba(0,0,0,.7)}\n` +
  `${R}{--al-font-title:var(--font-al-title,'Cinzel Decorative'),'Cinzel',Georgia,serif;--ca-font-display:var(--font-al-display,'Cinzel'),Georgia,serif;--ca-font-body:var(--font-al-body,'Spectral'),Georgia,serif;` +
  `--ca-fs-hero:76px;--ca-fs-lede-caps:24px;--ca-fs-h2:44px;--ca-fs-h3:24px;--ca-fs-section:26px;--ca-fs-card-title:20px;--ca-fs-price:19px;--ca-fs-lede:23px;--ca-fs-body:18px;--ca-fs-small:16px;--ca-fs-nav:17px;--ca-fs-button:17px;--ca-fs-button-sub:14px;--ca-fs-label:15px;--ca-fs-badge:14px;--ca-fs-badge-sub:13px;--ca-fs-micro:14px;--ca-fs-meta:15px;--ca-fs-tab:16px;--ca-fs-door:17px;--ca-fs-control:17px;--ca-fs-plan-price:46px;--ca-fs-figure:46px;` +
  `--ca-lh-tight:1.14;--ca-lh-snug:1.25;--ca-lh-body:1.55;--ca-ls-display:0;--ca-ls-label:.02em;--ca-sp-section:clamp(56px,8vw,104px);--ca-radius-xs:2px;--ca-radius-sm:3px;--ca-radius-md:3px;--ca-radius-lg:4px}\n` +
  `@media(max-width:700px){${R},${R}[data-ca-mode],${R} [data-ca-mode]{--ca-grad-hero-scrim:linear-gradient(0deg,var(--ca-forge-900) 0%,transparent 30%),linear-gradient(90deg,rgba(7,6,5,.9) 0%,rgba(7,6,5,.74) 55%,rgba(7,6,5,.4) 100%)}}\n` +
  `${R}[data-ca-corners="sharp"]{--ca-radius-xs:0px;--ca-radius-sm:0px;--ca-radius-md:0px;--ca-radius-lg:2px}\n${R}[data-ca-corners="soft"]{--ca-radius-xs:3px;--ca-radius-sm:5px;--ca-radius-md:6px;--ca-radius-lg:8px}\n` +
  `${R}[data-ca-spacing="tight"]{--ca-sp-section:clamp(32px,5vw,56px)}\n${R}[data-ca-spacing="roomy"]{--ca-sp-section:clamp(64px,9vw,128px)}\n`

/** The forge, then Gold on the root, then the other metals under their dial value. */
export const ALLOY_METAL_CSS = FORGE_CSS + metalCss('gold', R) +
  (['silver', 'black-gold', 'rose-gold'] as const).map((id) => metalCss(id, `${R}[data-ca-metal="${id}"]`)).join('')

/** The struck parts. `.al-frame` is one hairline with scooped corners; `.al-plate` cuts the same scoops right through a solid
 *  ground; `.al-foil` fills a title with the metal. */
export const ALLOY_PARTS_CSS = `
${R} .al-frame{position:relative;--al-q:15px;--al-c:var(--ca-copper-400);--al-in:10px;--al-o:.5}
${R} .al-frame::after{content:"";position:absolute;inset:var(--al-in);pointer-events:none;opacity:var(--al-o);transition:opacity var(--ca-dur-base) var(--ca-ease-forge);background-repeat:no-repeat;background-image:radial-gradient(circle at 0 0,transparent calc(var(--al-q) - 1px),var(--al-c) calc(var(--al-q) - .5px),var(--al-c) calc(var(--al-q) + .4px),transparent calc(var(--al-q) + 1px)),radial-gradient(circle at 100% 0,transparent calc(var(--al-q) - 1px),var(--al-c) calc(var(--al-q) - .5px),var(--al-c) calc(var(--al-q) + .4px),transparent calc(var(--al-q) + 1px)),radial-gradient(circle at 0 100%,transparent calc(var(--al-q) - 1px),var(--al-c) calc(var(--al-q) - .5px),var(--al-c) calc(var(--al-q) + .4px),transparent calc(var(--al-q) + 1px)),radial-gradient(circle at 100% 100%,transparent calc(var(--al-q) - 1px),var(--al-c) calc(var(--al-q) - .5px),var(--al-c) calc(var(--al-q) + .4px),transparent calc(var(--al-q) + 1px)),linear-gradient(var(--al-c),var(--al-c)),linear-gradient(var(--al-c),var(--al-c)),linear-gradient(var(--al-c),var(--al-c)),linear-gradient(var(--al-c),var(--al-c));background-size:calc(var(--al-q) + 2px) calc(var(--al-q) + 2px),calc(var(--al-q) + 2px) calc(var(--al-q) + 2px),calc(var(--al-q) + 2px) calc(var(--al-q) + 2px),calc(var(--al-q) + 2px) calc(var(--al-q) + 2px),calc(100% - 2*var(--al-q)) 1px,calc(100% - 2*var(--al-q)) 1px,1px calc(100% - 2*var(--al-q)),1px calc(100% - 2*var(--al-q));background-position:0 0,100% 0,0 100%,100% 100%,50% 0,50% 100%,0 50%,100% 50%}
${R} .al-frame:hover{--al-o:.95}
${R} .al-chip{isolation:isolate}${R} .al-chip::before{--al-pq:6px!important;content:"";position:absolute;inset:0;z-index:-1;background:var(--al-chip,none)}
${R} .al-plate,${R} .al-chip::before{--al-pq:8px;-webkit-mask:radial-gradient(circle at 0 0,transparent calc(var(--al-pq) - .5px),#000 calc(var(--al-pq) + .5px)) 0 0/51% 51% no-repeat,radial-gradient(circle at 100% 0,transparent calc(var(--al-pq) - .5px),#000 calc(var(--al-pq) + .5px)) 100% 0/51% 51% no-repeat,radial-gradient(circle at 0 100%,transparent calc(var(--al-pq) - .5px),#000 calc(var(--al-pq) + .5px)) 0 100%/51% 51% no-repeat,radial-gradient(circle at 100% 100%,transparent calc(var(--al-pq) - .5px),#000 calc(var(--al-pq) + .5px)) 100% 100%/51% 51% no-repeat;mask:radial-gradient(circle at 0 0,transparent calc(var(--al-pq) - .5px),#000 calc(var(--al-pq) + .5px)) 0 0/51% 51% no-repeat,radial-gradient(circle at 100% 0,transparent calc(var(--al-pq) - .5px),#000 calc(var(--al-pq) + .5px)) 100% 0/51% 51% no-repeat,radial-gradient(circle at 0 100%,transparent calc(var(--al-pq) - .5px),#000 calc(var(--al-pq) + .5px)) 0 100%/51% 51% no-repeat,radial-gradient(circle at 100% 100%,transparent calc(var(--al-pq) - .5px),#000 calc(var(--al-pq) + .5px)) 100% 100%/51% 51% no-repeat}
${R} .al-title{font-family:var(--al-font-title);font-weight:400;font-kerning:none;font-variant-ligatures:none;letter-spacing:-.012em;line-height:var(--ca-lh-tight);text-wrap:balance}
${R} .al-foil{background:var(--al-title);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none;filter:drop-shadow(0 1px 0 rgba(0,0,0,.9)) drop-shadow(0 6px 18px rgba(0,0,0,.5));padding-bottom:.12em}
${R} .al-frame>img{transition:transform 600ms var(--ca-ease-forge)}
${R} .al-row{position:relative;transition:background-color var(--ca-dur-base)}${R} .al-row::before{content:"";position:absolute;inset:0 -14px;pointer-events:none;opacity:0;background:linear-gradient(90deg,transparent,rgba(var(--al-metal-glow),.1) 18%,rgba(var(--al-metal-glow),.03) 70%,transparent);transition:opacity var(--ca-dur-base) var(--ca-ease-forge)}${R} .al-row>*{position:relative}
${R} .al-lift{transition:transform var(--ca-dur-base) var(--ca-ease-forge)}
@media(hover:hover){${R} .al-row:hover::before{opacity:1}${R} .al-row:hover h3,${R} .al-lift:hover h3{color:var(--ca-copper-200)}${R} .al-lift:hover>.al-frame{--al-o:1}${R} .al-lift:hover{transform:translateY(-3px)}}
@media(max-width:640px){${R} .al-row>button:last-child,${R} .al-row>a:last-child{margin-left:auto}}
${R} .al-sigil{background:var(--ca-copper-400);-webkit-mask:url(/sites/alloy/sigil.svg) center/contain no-repeat;mask:url(/sites/alloy/sigil.svg) center/contain no-repeat}
${R} .al-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:var(--ca-space-7) 0;list-style:none;margin:0;padding:0}
${R} .al-steps>li{display:flex;flex-direction:column;align-items:center;text-align:center}
${R} .al-steps .al-head{align-self:stretch;display:flex;align-items:center;justify-content:center;gap:14px;margin-bottom:30px}${R} .al-steps .al-head>i{flex:1;height:1px;background:var(--ca-copper-600)}${R} .al-steps>li:first-child .al-head>i:first-child,${R} .al-steps>li:last-child .al-head>i:last-child{background:none}
@media(max-width:759px){${R} .al-steps{gap:34px}${R} .al-steps .al-head>i{display:none}}
${R} .al-figures{display:flex;align-items:center;justify-content:center;margin:0;text-align:center}${R} .al-figures .al-between{display:flex;flex-direction:column;align-items:center;gap:9px}${R} .al-figures .al-between i{width:1px;height:20px;background:linear-gradient(transparent,var(--ca-copper-600))}${R} .al-figures .al-between i:last-child{transform:scaleY(-1)}
@media(max-width:639px){${R} .al-figures{flex-direction:column;gap:20px}${R} .al-figures .al-between i{display:none}}
@media(prefers-reduced-motion:reduce){${R} .al-lift:hover{transform:none}}
`

/** The metals in picker order, Gold first. `accent` is the plate's solid fallback (mail and swatches); `text` is the ink the
 *  metal reads at on a light page (a Space page, a light mail client); `on` is the ink on the plate. */
export const ALLOY_METALS = [
  { id: 'gold', label: 'Gold', accent: '#d8ac42', text: '#7d5d1c', on: '#171106' },
  { id: 'silver', label: 'Silver', accent: '#b9c2ca', text: '#5a636c', on: '#101317' },
  { id: 'black-gold', label: 'Black gold', accent: '#2a2622', text: '#5c4a24', on: '#ecd08c' },
  { id: 'rose-gold', label: 'Rose gold', accent: '#dc9f97', text: '#824f4c', on: '#1c0f0e' },
] as const satisfies readonly { id: AlloyMetalId; label: string; accent: string; text: string; on: string }[]

/** Picks saved before this design keep their place on the dial: the copper forge's three metals and the study's three swatches. */
const RETIRED_METALS: Record<string, AlloyMetalId> = {
  copper: 'gold', '#c98663': 'gold', brass: 'silver', '#c4a253': 'silver', steel: 'black-gold', '#94a0ad': 'black-gold',
  '#d4b154': 'gold', '#b9c0c9': 'silver', '#3a342f': 'black-gold',
}

/** The flat palette theme-aware Spotlight and mail read: the forge, with the Gold plate. */
export const ALLOY_SURFACE = {
  dark: true,
  canvas: '#0f0d0c',
  raised: '#1c1916',
  elevated: '#272320',
  border: '#39332d',
  text: '#dcd3c3',
  muted: '#bfb6a6',
  subtle: '#9f9687',
  solid: '#d8ac42',
  onSolid: '#171106',
  accent: { accent: '#d8ac42', text: '#d8ac42', on: '#171106', bg: '#221a09' },
  semantic: { success: '#93c47d', info: '#857d74', danger: '#ff8a73' },
} as const

/** The metal an owner's accent pick names: a metal id, its label, or its swatch hex (a retired metal maps onto its nearest).
 *  Anything else is Gold. */
export function alloyMetal(accent: string | null | undefined): AlloyMetalId {
  const want = (accent ?? '').trim().toLowerCase()
  return ALLOY_METALS.find((m) => m.id === want || m.label.toLowerCase() === want || m.accent === want)?.id ?? RETIRED_METALS[want] ?? 'gold'
}

/** The flat palette per metal that mail reads (a mail client cannot resolve a CSS variable). */
export function alloyMetalInks(id: AlloyMetalId): { forge: Metal['forge']; bone: Metal['bone']; ink: string; bright: string; line: string; plate: string; on: string; plateGradient: string } {
  const m = METALS[id]
  return { forge: m.forge, bone: m.bone, ink: m.ramp[2], bright: m.ramp[0], line: m.ramp[4], plate: ALLOY_METALS.find((x) => x.id === id)?.accent ?? '#d8ac42', on: m.onPlate, plateGradient: m.plate }
}
