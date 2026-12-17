// THE ALLOY THEME (id `alloy`, editor `Alloy`): the alchemist's study. A public theme any Space can wear, built on the
// shared `--ca-*` component kit (components/sites/copper-armory-kit.tsx) under its own root, `[data-house-theme="alloy"]`,
// with its own grounds, faces, art and metals, so it shares no look with the private theme that kit was first drawn for
// (ledger rows LIVE-4290 to LIVE-4294; the alchemist redesign LIVE-4436).
//
// The look: Night is the nigredo, a violet-black study with vellum ink; Day is the albedo, warm parchment with iron-gall
// ink. Cinzel's carved capitals over EB Garamond, fine gilt rules, and the METAL: the plate on every button, the rules and
// the accent ink are one ramp (`--ca-copper-200..800`, the kit's own token names, plus the two plate gradients). Alloy
// offers three metals, one per site and never shown together: Gold (the default, written on the root), Silver and Black
// gold (`data-ca-metal`). The kit's own art is drawn in plain ink so it sits under any of the three.
// PURE: no React, no Supabase.

/** The theme root every Alloy surface draws under. */
export const ALLOY_ROOT = '[data-house-theme="alloy"]'

export type AlloyMetalId = 'gold' | 'silver' | 'black-gold'

interface MetalRamp {
  /** The seven steps of the plate ramp, 200 (lightest on Night) to 800 (the deepest tint). */
  ramp: readonly [string, string, string, string, string, string, string]
  /** Day remaps the same seven names onto deep inks that read on parchment. */
  dayRamp: readonly [string, string, string, string, string, string, string]
  plate: string
  plateHover: string
  /** The ink on the plate. */
  onPlate: string
  /** The hairline rgb (the subtle border and the input edge are this at 22% and 42%). */
  hair: string
  dayHair: string
}

/** The three metals. */
const METALS: Record<AlloyMetalId, MetalRamp> = {
  gold: {
    ramp: ['#f4e4ab', '#e8cf83', '#dbb95f', '#c49c3f', '#93732b', '#5c481c', '#2c2310'],
    dayRamp: ['#4f3905', '#5f4508', '#6d500b', '#836213', '#9c771f', '#d9c181', '#f5ecd2'],
    plate: 'linear-gradient(100deg,#9a7428 0%,#d9b85e 26%,#f7e8ad 48%,#cfa94b 70%,#8c6a22 100%)',
    plateHover: 'linear-gradient(100deg,#a88131 0%,#e4c46c 26%,#fbefbf 48%,#dab659 70%,#9a772b 100%)',
    onPlate: '#17131b',
    hair: '219,185,95',
    dayHair: '109,80,11',
  },
  silver: {
    ramp: ['#eff1f4', '#d9dde3', '#c1c7d0', '#a0a8b3', '#767e89', '#4a5059', '#25292f'],
    dayRamp: ['#232831', '#2f3540', '#3b424e', '#4d5663', '#606a79', '#b4bbc5', '#eceef1'],
    plate: 'linear-gradient(100deg,#7b828c 0%,#c4cad2 26%,#f3f5f8 48%,#b4bbc4 70%,#717882 100%)',
    plateHover: 'linear-gradient(100deg,#888f99 0%,#d0d6dd 26%,#fafbfc 48%,#c1c8d0 70%,#7e858f 100%)',
    onPlate: '#17131b',
    hair: '193,199,208',
    dayHair: '59,66,78',
  },
  'black-gold': {
    ramp: ['#ecdcae', '#d9c28a', '#c4a86c', '#a68b50', '#7a663b', '#4a3e25', '#221c12'],
    dayRamp: ['#3a2e17', '#47391d', '#534322', '#66532c', '#7b6537', '#c8b78f', '#f1eadb'],
    plate: 'linear-gradient(100deg,#141217 0%,#2d2a2c 30%,#5e5236 50%,#2a2729 70%,#111014 100%)',
    plateHover: 'linear-gradient(100deg,#1b191e 0%,#383436 30%,#6f6142 50%,#343032 70%,#18161b 100%)',
    onPlate: '#efdca6',
    hair: '196,168,108',
    dayHair: '83,67,34',
  },
}

const STEPS = ['200', '300', '400', '500', '600', '700', '800'] as const
const ramp = (r: readonly string[]) => r.map((hex, i) => `--ca-copper-${STEPS[i]}:${hex}`).join(';')

const R = ALLOY_ROOT
const NIGHT = `${R},${R} [data-ca-mode="night"]`
const DAY = `${R}[data-ca-mode="day"],${R} [data-ca-mode="day"]`
const ANY = `${R},${R}[data-ca-mode],${R} [data-ca-mode]`

/** THE STUDY: Alloy's own grounds, inks, faces, type steps, corners and shadows over the kit's token names. It follows the
 *  kit's token sheet, so the same selectors win by order; the corners and spacing dials keep working on top. */
const STUDY_CSS =
  `${NIGHT}{--ca-forge-950:#08070b;--ca-forge-900:#0e0d12;--ca-forge-850:#131118;--ca-forge-800:#18161e;--ca-forge-700:#221f29;--ca-forge-600:#353140;--ca-steel-500:#4c4856;--ca-steel-400:#7d7788;--ca-cream-100:#f3eddf;--ca-cream-200:#ded7c6;--ca-cream-300:#bfb7a5;--ca-cream-400:#948c7e;--ca-ember-400:#e8a07f;--ca-ember-500:#e0745c;--ca-ember-600:#b8513d}\n` +
  `${DAY}{--ca-forge-950:#e8dfcb;--ca-forge-900:#f4eee0;--ca-forge-850:#f9f4ea;--ca-forge-800:#fffcf5;--ca-forge-700:#efe7d5;--ca-forge-600:#dcd0b6;--ca-steel-500:#b9ad95;--ca-steel-400:#7c7262;--ca-cream-100:#1a1520;--ca-cream-200:#2c2531;--ca-cream-300:#4b4350;--ca-cream-400:#655c67;--ca-ember-500:#a3361f}\n` +
  `${ANY}{--ca-bg-scrim:rgba(6,5,9,.74);--ca-text-disabled:#3a3542;--ca-grad-steel:linear-gradient(100deg,#2a2730 0%,#3d3944 50%,#2a2730 100%);--ca-grad-hero-scrim:linear-gradient(90deg,rgba(6,5,9,.95) 0%,rgba(10,9,14,.78) 48%,rgba(10,9,14,.22) 100%);--ca-grad-ember-glow:radial-gradient(55% 75% at 50% 120%,color-mix(in srgb,var(--ca-copper-400) 26%,transparent) 0%,color-mix(in srgb,var(--ca-copper-500) 8%,transparent) 50%,transparent 72%);--ca-shadow-header-rule:0 1px 0 var(--ca-copper-600),0 3px 0 -2px var(--ca-copper-700)}\n` +
  `${R}{--ca-font-display:var(--font-al-display,'Cinzel'),'Trajan Pro',Georgia,serif;--ca-font-body:var(--font-al-body,'EB Garamond'),Garamond,Georgia,serif;--ca-fs-hero:64px;--ca-fs-lede-caps:28px;--ca-fs-h2:40px;--ca-fs-h3:26px;--ca-fs-section:26px;--ca-fs-card-title:24px;--ca-fs-price:24px;--ca-fs-lede:27px;--ca-fs-body:21px;--ca-fs-small:17px;--ca-fs-nav:17px;--ca-fs-button:18px;--ca-fs-button-sub:15px;--ca-fs-label:14px;--ca-fs-badge:16px;--ca-fs-badge-sub:12px;--ca-fs-tab:18px;--ca-fs-door:18px;--ca-fs-control:19px;--ca-lh-tight:1.14;--ca-lh-snug:1.26;--ca-lh-body:1.45;--ca-ls-display:.05em;--ca-ls-label:.14em;--ca-radius-xs:2px;--ca-radius-sm:2px;--ca-radius-md:3px;--ca-radius-lg:4px}\n` +
  `${NIGHT}{--ca-shadow-card:0 14px 34px rgba(0,0,0,.5),inset 0 0 0 1px rgba(243,237,223,.03);--ca-shadow-lift:0 22px 48px rgba(0,0,0,.62),inset 0 0 0 1px rgba(243,237,223,.05);--ca-shadow-button:0 6px 18px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,251,236,.5),inset 0 -1px 0 rgba(0,0,0,.35);--ca-shadow-button-press:0 1px 3px rgba(0,0,0,.6),inset 0 2px 5px rgba(0,0,0,.4);--ca-shadow-badge:0 2px 6px rgba(0,0,0,.5);--ca-text-shadow-forged:0 2px 14px rgba(0,0,0,.55)}\n` +
  `${DAY}{--ca-shadow-card:0 10px 26px rgba(42,32,20,.10),0 1px 2px rgba(42,32,20,.08);--ca-shadow-lift:0 18px 38px rgba(42,32,20,.16),0 2px 4px rgba(42,32,20,.08);--ca-shadow-button:0 4px 12px rgba(42,32,20,.22),inset 0 1px 0 rgba(255,251,236,.55),inset 0 -1px 0 rgba(0,0,0,.25);--ca-shadow-inset:inset 0 1px 2px rgba(42,32,20,.14);--ca-shadow-drawer:-18px 0 48px rgba(42,32,20,.25);--ca-text-shadow-forged:none}\n`

/** One metal's sheet at a selector (the root for Gold, `[data-ca-metal]` for the others). */
function metalCss(id: AlloyMetalId, at: string): string {
  const m = METALS[id]
  const night = `${at},${at} [data-ca-mode="night"]`
  const day = `${at}[data-ca-mode="day"],${at} [data-ca-mode="day"]`
  return `${night}{${ramp(m.ramp)};--ca-logo-copper:${m.ramp[3]};--ca-border-input:rgba(${m.hair},.42);--ca-shadow-focus:0 0 0 3px rgba(${m.hair},.28),inset 0 2px 4px rgba(0,0,0,.5)}\n` +
    `${day}{${ramp(m.dayRamp)};--ca-logo-copper:${m.dayRamp[4]};--ca-border-input:rgba(${m.dayHair},.36);--ca-shadow-focus:0 0 0 3px rgba(${m.dayHair},.24),inset 0 1px 2px rgba(42,32,20,.14)}\n` +
    `${at},${at}[data-ca-mode],${at} [data-ca-mode]{--ca-grad-copper:${m.plate};--ca-grad-copper-hover:${m.plateHover};--ca-text-on-copper:${m.onPlate};--ca-border-subtle:rgba(${m.hair},.2)}\n` +
    `${day}{--ca-border-subtle:rgba(${m.dayHair},.24)}\n`
}

/** The study, then Gold on the root, then Silver and Black gold under their dial value. */
export const ALLOY_METAL_CSS = STUDY_CSS + metalCss('gold', R) +
  (['silver', 'black-gold'] as const).map((id) => metalCss(id, `${R}[data-ca-metal="${id}"]`)).join('')

/** The metals in picker order, Gold first. `accent` is the plate's solid fallback (mail and swatches); `text` is the ink the
 *  metal reads at on Day parchment; `on` is the ink on the plate. */
export const ALLOY_METALS = [
  { id: 'gold', label: 'Gold', accent: '#d4b154', text: '#6d500b', on: '#17131b' },
  { id: 'silver', label: 'Silver', accent: '#b9c0c9', text: '#3b424e', on: '#17131b' },
  { id: 'black-gold', label: 'Black gold', accent: '#3a342f', text: '#534322', on: '#efdca6' },
] as const satisfies readonly { id: AlloyMetalId; label: string; accent: string; text: string; on: string }[]

/** Picks saved before the alchemist redesign keep their place on the dial: Copper is Gold, Brass is Silver, Steel is Black gold. */
const RETIRED_METALS: Record<string, AlloyMetalId> = {
  copper: 'gold', '#c98663': 'gold', brass: 'silver', '#c4a253': 'silver', steel: 'black-gold', '#94a0ad': 'black-gold',
}

/** The flat palette theme-aware Spotlight and mail read: Night, with the Gold plate. */
export const ALLOY_SURFACE = {
  dark: true,
  canvas: '#0e0d12',
  raised: '#18161e',
  elevated: '#221f29',
  border: '#353140',
  text: '#ded7c6',
  muted: '#bfb7a5',
  subtle: '#948c7e',
  solid: '#d4b154',
  onSolid: '#17131b',
  accent: { accent: '#d4b154', text: '#dbb95f', on: '#17131b', bg: '#2c2310' },
  semantic: { success: '#93c47d', info: '#7d7788', danger: '#e0745c' },
} as const

/** The metal an owner's accent pick names: a metal id, its label, or its swatch hex (a retired metal maps onto its nearest).
 *  Anything else is Gold. */
export function alloyMetal(accent: string | null | undefined): AlloyMetalId {
  const want = (accent ?? '').trim().toLowerCase()
  return ALLOY_METALS.find((m) => m.id === want || m.label.toLowerCase() === want || m.accent === want)?.id ?? RETIRED_METALS[want] ?? 'gold'
}

/** The flat palette per metal that mail reads (a mail client cannot resolve a CSS variable). */
export function alloyMetalInks(id: AlloyMetalId): { night: string; day: string; plate: string; edge: string; on: string; plateGradient: string } {
  const m = METALS[id]
  return { night: m.ramp[2], day: m.dayRamp[2], plate: ALLOY_METALS.find((x) => x.id === id)?.accent ?? '#d4b154', edge: m.ramp[0], on: m.onPlate, plateGradient: m.plate }
}
