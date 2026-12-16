// THE ALLOY THEME (id `alloy`, editor `Alloy`): the public, generic twin of the private Conscious Copper Armory theme. The
// same forge (charred grounds, cream inks, Oswald caps over Roboto Condensed, the brushed plate button, Night first with a
// Day register) under its own root, `[data-house-theme="alloy"]`, so a Space anywhere can wear it while the private original
// stays its owner's. None of the original's names, product, words or photographs come across (ledger rows
// LIVE-4290 to LIVE-4292).
//
// One thing Alloy adds: the METAL. The brushed plate, the rules and the accent ink are one ramp (`--ca-copper-200..800` and
// the two plate gradients), and Alloy offers three metals for it: Copper (the default), Brass and Steel. The metal is set on
// the root as `data-ca-metal`; Copper writes nothing, so a Copper Alloy page is token for token the forge it came from.
// PURE: no React, no Supabase.

/** The theme root every Alloy surface draws under. */
export const ALLOY_ROOT = '[data-house-theme="alloy"]'

export type AlloyMetalId = 'copper' | 'brass' | 'steel'

interface MetalRamp {
  /** The seven steps of the plate ramp, 200 (lightest on Night) to 800 (the deepest tint). */
  ramp: readonly [string, string, string, string, string, string, string]
  /** Day remaps the same seven names onto deep inks that read on paper (the original's own Day swap). */
  dayRamp: readonly [string, string, string, string, string, string, string]
  plate: string
  plateHover: string
  /** The hairline rgb (the subtle border and the input edge are this at 22% and 42%). */
  hair: string
  dayHair: string
}

/** The three metals. Copper is the original forge, so its values are the token sheet's own. */
const METALS: Record<AlloyMetalId, MetalRamp> = {
  copper: {
    ramp: ['#f0c4a9', '#e2aa8a', '#d08f6c', '#bd7654', '#985a3e', '#6c3e2a', '#3f2519'],
    dayRamp: ['#86380f', '#9c4316', '#ad4b19', '#c85a24', '#d8632b', '#eaa883', '#f8e6da'],
    plate: 'linear-gradient(100deg,#a9694a 0%,#d79a79 28%,#eab99c 50%,#c98663 74%,#a5654a 100%)',
    plateHover: 'linear-gradient(100deg,#b87656 0%,#e3aa8a 28%,#f4c9ae 50%,#d89674 74%,#b47357 100%)',
    hair: '208,143,108',
    dayHair: '173,75,25',
  },
  brass: {
    ramp: ['#f2dfa6', '#e4c77e', '#d1ad5c', '#b89443', '#8f7032', '#5f4a22', '#372a14'],
    dayRamp: ['#5e4408', '#6f510b', '#7d5c0f', '#946f17', '#a98022', '#d9bd78', '#f6eed6'],
    plate: 'linear-gradient(100deg,#9c7d3a 0%,#d3b366 28%,#ecd796 50%,#c4a253 74%,#977834 100%)',
    plateHover: 'linear-gradient(100deg,#ab8b45 0%,#e0c177 28%,#f5e3a8 50%,#d1b062 74%,#a6873f 100%)',
    hair: '209,173,92',
    dayHair: '125,92,15',
  },
  steel: {
    ramp: ['#dbe2ea', '#bfc9d4', '#a1adbb', '#828f9e', '#626e7b', '#404953', '#252b32'],
    dayRamp: ['#1f2a36', '#2b3846', '#364657', '#465a6e', '#56697e', '#a9b6c3', '#e6ebf0'],
    plate: 'linear-gradient(100deg,#6c7784 0%,#a9b4c0 28%,#d3dbe3 50%,#94a0ad 74%,#67727e 100%)',
    plateHover: 'linear-gradient(100deg,#7a8592 0%,#b8c2cd 28%,#e0e6ec 50%,#a3aebb 74%,#75808c 100%)',
    hair: '161,173,187',
    dayHair: '54,70,87',
  },
}

const STEPS = ['200', '300', '400', '500', '600', '700', '800'] as const
const ramp = (r: readonly string[]) => r.map((hex, i) => `--ca-copper-${STEPS[i]}:${hex}`).join(';')

/** The Brass and Steel overrides. Copper needs none: the base sheet already is copper. */
export const ALLOY_METAL_CSS = (['brass', 'steel'] as const).map((id) => {
  const m = METALS[id]
  const at = `${ALLOY_ROOT}[data-ca-metal="${id}"]`
  const night = `${at},${at} [data-ca-mode="night"]`
  const day = `${at}[data-ca-mode="day"],${at} [data-ca-mode="day"]`
  return `${night}{${ramp(m.ramp)};--ca-logo-copper:${m.ramp[3]}}\n` +
    `${day}{${ramp(m.dayRamp)};--ca-logo-copper:${m.dayRamp[4]}}\n` +
    `${at},${at}[data-ca-mode],${at} [data-ca-mode]{--ca-grad-copper:${m.plate};--ca-grad-copper-hover:${m.plateHover};--ca-border-subtle:rgba(${m.hair},.22);--ca-border-input:rgba(${m.hair},.42);--ca-shadow-header-rule:0 1px 0 var(--ca-copper-600),0 2px 8px rgba(${m.hair},.25)}\n` +
    `${day}{--ca-border-subtle:rgba(${m.dayHair},.26)}\n`
}).join('')

/** The metals in picker order, Copper first. `accent` is the plate's solid fallback (mail and swatches); `text` is the ink the
 *  metal reads at on Day paper; `on` is the ink on the plate. */
export const ALLOY_METALS = [
  { id: 'copper', label: 'Copper', accent: '#c98663', text: '#ad4b19', on: '#1b1512' },
  { id: 'brass', label: 'Brass', accent: '#c4a253', text: '#7d5c0f', on: '#1b1512' },
  { id: 'steel', label: 'Steel', accent: '#94a0ad', text: '#364657', on: '#1b1512' },
] as const satisfies readonly { id: AlloyMetalId; label: string; accent: string; text: string; on: string }[]

/** The metal an owner's accent pick names: a metal id, its label, or its swatch hex. Anything else is Copper. */
export function alloyMetal(accent: string | null | undefined): AlloyMetalId {
  const want = (accent ?? '').trim().toLowerCase()
  return ALLOY_METALS.find((m) => m.id === want || m.label.toLowerCase() === want || m.accent === want)?.id ?? 'copper'
}

/** The flat palette per metal that mail reads (a mail client cannot resolve a CSS variable). */
export function alloyMetalInks(id: AlloyMetalId): { night: string; day: string; plate: string; edge: string } {
  const m = METALS[id]
  return { night: m.ramp[2], day: m.dayRamp[2], plate: ALLOY_METALS.find((x) => x.id === id)?.accent ?? '#c98663', edge: m.ramp[0] }
}

/** The flat palette theme-aware Spotlight and mail read: Night, with the Copper plate. */
export const ALLOY_SURFACE = {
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
