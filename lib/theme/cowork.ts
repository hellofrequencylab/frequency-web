import { MELD_TOKENS_CSS } from '@/lib/theme/meld-tokens-css'

// THE CO-WORK THEME (code id `cowork`, editor theme `CoWork`): the PUBLIC duplicate of the private Meld theme (owner 2026-12-16:
// "I want all of these to be duplicate themes with the full kit, available in the theme store"). Every value is Meld's own (the
// Claude Design export "Meld Core Design", lib/theme/meld-tokens-css.ts), re-pointed at [data-house-theme="cowork"], so the two
// can never style each other and Meld's private files stay untouched. Nothing of Meld's brand comes across: no name, logo, photo
// or copy. Co-Work is for anyone who gathers people to work side by side: coworking tables, study halls, maker nights, writing groups.
//
// Cream paper, clay and sea, a sun highlight, arches and paper grain; Bricolage Grotesque over Hanken Grotesk (the faces Meld
// self-hosts, components/sites/meld-fonts.ts). DAY FIRST with a Dusk register: the export's [data-theme="dusk"] block also answers
// the site root's Register dial (data-th="night"). The export's black-and-white Print register stays Meld's (flyers only).
//
// Accents: the owner's accent names a family written as data-scheme on the site root (coworkScheme). Clay (every primary action,
// the default), Sea or Sun. Any other colour reads as Clay: the theme's ink is drawn from its own tokens, never a free hex.
// Scope: these tokens are only ever emitted by the stand-alone site render. A site theme never styles a member, Space console
// or admin area (ADR-1906). PURE: no React, no Supabase.

const MELD = '[data-house-theme="meld"]'
export const COWORK_ROOT = '[data-house-theme="cowork"]'

/** Meld's selectors re-pointed at Co-Work. Every Co-Work sheet is made this way, so Meld and Co-Work never share a rule. */
export function toCowork(css: string): string {
  return css.replaceAll(MELD, COWORK_ROOT)
}

/** The export's Dusk block, read out of the token sheet so the Register dial can wear it without a second copy of any value. */
function duskBody(css: string): string {
  const at = css.indexOf(`${MELD}[data-theme="dusk"]`)
  if (at < 0) return ''
  const open = css.indexOf('{', at)
  return css.slice(open + 1, css.indexOf('}', open))
}

/** Day (cream, clay, sea, sun) at the root; Dusk under [data-theme="dusk"] and the site's Night register (data-th="night"). */
export const COWORK_TOKENS_CSS = `${toCowork(MELD_TOKENS_CSS)}\n${COWORK_ROOT}[data-th="night"]{${duskBody(MELD_TOKENS_CSS)}}`

/** The three inks the design draws, for both registers: clay (every primary action, the default), sea (links and focus in Meld) and
 *  sun (warm highlights; by day a deep gold so it reads as text on the paper). `hover` is the pressed fill, `soft` the tint behind it, `on` the label on the fill. */
const COWORK_ACCENTS = {
  clay: {
    label: 'Clay',
    day: { accent: '#B4471F', hover: '#963A18', soft: '#F6DDD0', on: '#FFFFFF' },
    night: { accent: '#E9875F', hover: '#F0A07E', soft: '#4A2C20', on: '#221A16' },
  },
  sea: {
    label: 'Sea',
    day: { accent: '#1F6F6B', hover: '#185955', soft: '#DCEDE9', on: '#FFFFFF' },
    night: { accent: '#6FC2B8', hover: '#8DD0C8', soft: '#1E3A37', on: '#221A16' },
  },
  sun: {
    label: 'Sun',
    // Day Sun is the deep gold of the sun (4.7:1 on the paper, 5.1:1 under white): Meld's bright #F2B33D drawn as text on the
    // cream paper read at 1.7:1, so it stays the tint, the Dusk fill and the email's highlight (LIVE-4286).
    day: { accent: '#946508', hover: '#7A5306', soft: '#FCEBC4', on: '#FFFFFF' },
    night: { accent: '#F2B33D', hover: '#F6C665', soft: '#4A3A1A', on: '#221A16' },
  },
} as const

type CoworkAccentId = keyof typeof COWORK_ACCENTS

/** The swatches the editor and the look step offer, in order. */
export const COWORK_ACCENT_LIST = (Object.keys(COWORK_ACCENTS) as CoworkAccentId[]).map((id) => ({ id, label: COWORK_ACCENTS[id].label, ...COWORK_ACCENTS[id].day }))

/** Clay is the root's own action ink, so only Sea and Sun need a block; each re-points the clay tokens the whole sheet reads. */
export const COWORK_ACCENT_CSS = (Object.keys(COWORK_ACCENTS) as CoworkAccentId[])
  .filter((id) => id !== 'clay')
  .map((id) => {
    const { day: d, night: n } = COWORK_ACCENTS[id]
    return `${COWORK_ROOT}[data-scheme="${id}"]{--ml-clay:${d.accent};--ml-clay-strong:${d.hover};--ml-clay-soft:${d.soft};--ml-on-clay:${d.on}}
${COWORK_ROOT}[data-scheme="${id}"]:is([data-th="night"],[data-theme="dusk"]){--ml-clay:${n.accent};--ml-clay-strong:${n.hover};--ml-clay-soft:${n.soft};--ml-on-clay:${n.on}}`
  })
  .join('\n')

/** The family an owner's accent is (matched on either register's fill), Clay for anything else. */
export function coworkScheme(brandAccent: string | null | undefined): CoworkAccentId {
  const want = brandAccent?.trim().toUpperCase()
  if (!want) return 'clay'
  const ids = Object.keys(COWORK_ACCENTS) as CoworkAccentId[]
  return ids.find((id) => id === want.toLowerCase() || COWORK_ACCENTS[id].day.accent === want || COWORK_ACCENTS[id].night.accent === want) ?? 'clay'
}

/** The flat palette theme-aware mail and Spotlight read (a mail client cannot resolve a CSS variable). Day: the cream page, white
 *  cards, ink text, the clay action and the sea accent. */
export const COWORK_SURFACE = {
  dark: false,
  canvas: '#FBF5EC',
  raised: '#FFFFFF',
  elevated: '#F1E6D4',
  border: '#E3D5C2',
  text: '#2A1F1A',
  muted: '#5A4A40',
  subtle: '#6E5E52',
  solid: '#B4471F',
  onSolid: '#FFFFFF',
  accent: { accent: '#1F6F6B', text: '#1F6F6B', on: '#FFFFFF', bg: '#DCEDE9' },
  semantic: { success: '#1F6F6B', info: '#1F6F6B', danger: '#9E2A2B' },
} as const
