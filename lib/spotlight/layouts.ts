// SPOTLIGHT LAYOUTS: the registry that says which whole-page layouts a Spotlight theme can wear. PURE.
// A theme with no entry here has no layouts and renders exactly as before (the block body, nothing swapped).
// The Network (`network-kit`), Designer (`designer-kit`), Temple (`temple-kit`), Free Human (`free-human`), New World, Services, CyberWitch and Mindless Theme Kits each register the six layouts of
// their design's Spotlight Layouts page. The components live in components/spotlight/network-kit-layouts.tsx and
// designer-kit-layouts.tsx and temple-kit-layouts.tsx; this file is ids and labels only, so the theme validator and the editor can read it
// without pulling React in.

type LayoutName = 'stack' | 'card-wall' | 'story' | 'calendar-first' | 'shop-front' | 'profile'

/** A layout is named `<theme>:<layout>` everywhere it is stored, so two themes can both have a `stack`. */
export type NetworkKitLayoutId = `network-kit:${LayoutName}`
export type DesignerKitLayoutId = `designer-kit:${LayoutName}`
export type TempleKitLayoutId = `temple-kit:${LayoutName}`
export type FreeHumanLayoutId = `free-human:${LayoutName}`
export type NewWorldKitLayoutId = `new-world-kit:${LayoutName}`
export type ServicesKitLayoutId = `services-kit:${LayoutName}`
export type CyberWitchKitLayoutId = `cyberwitch-kit:${LayoutName}`
export type MindlessKitLayoutId = `mindless-kit:${LayoutName}`
/** The private Conscious Copper Armory theme's own six (LIVE-3172, components/spotlight/copper-armory-kit-layouts.tsx). */
export type CopperArmoryKitLayoutId = `copper-armory-kit:${LayoutName}`
/** Alloy's six (LIVE-4290, components/spotlight/alloy-kit-layouts.tsx): the generic twin of the forge theme, in copper, brass or steel. */
export type AlloyKitLayoutId = `alloy-kit:${LayoutName}`
/** The Travel theme's own six (LIVE-3233, components/spotlight/travel-kit-layouts.tsx), from the design export's ui_kits/spotlight. */
export type TravelKitLayoutId = `travel-kit:${LayoutName}`
/** The private Meld theme's own six (LIVE-3384, components/spotlight/meld-kit-layouts.tsx), from the design export's Spotlight template. */
export type MeldKitLayoutId = `meld-kit:${LayoutName}`
/** The public Co-Work theme's six (LIVE-4284, components/spotlight/cowork-kit-layouts.tsx): Meld's looks with the Space's own name and logo. */
export type CoworkKitLayoutId = `cowork-kit:${LayoutName}`
/** The private Hearts on Fire theme's own six (LIVE-3403, components/spotlight/hearts-on-fire-kit-layouts.tsx), from the design export's Spotlight. */
export type HofKitLayoutId = `hearts-on-fire-kit:${LayoutName}`
/** The private Celestial Table theme's own six (components/spotlight/celestial-table-kit-layouts.tsx), from the design export's Spotlight. */
export type CelestialTableKitLayoutId = `celestial-table-kit:${LayoutName}`
/** The private Shear theme's own six (components/spotlight/shear-kit-layouts.tsx), from the Shear Karma design system's Spotlight. */
export type ShearKitLayoutId = `shear-kit:${LayoutName}`
/** The public Boutique theme's own six (LIVE-4281, components/spotlight/boutique-kit-layouts.tsx): Shear's looks with the Space's own logo. */
export type BoutiqueKitLayoutId = `boutique-kit:${LayoutName}`
/** Bold, Wildheart and Nocturne share one layout set (LIVE-2357, components/spotlight/house-kit-layouts.tsx), each in its own tokens.
 *  The private Aiden Tyack theme wears it too (LIVE-2515): it has no Spotlight preset, so only its own Space's Spotlight reaches it. */
type HouseKitLayoutId = `bold-kit:${LayoutName}` | `wildheart-kit:${LayoutName}` | `nocturne-kit:${LayoutName}` | `aiden-tyack-kit:${LayoutName}` | `craftsman-kit:${LayoutName}` | `jack-up-the-vibe-kit:${LayoutName}` | `celestial-kit:${LayoutName}`
export type SpotlightLayoutId = NetworkKitLayoutId | DesignerKitLayoutId | TempleKitLayoutId | FreeHumanLayoutId | NewWorldKitLayoutId | ServicesKitLayoutId | CyberWitchKitLayoutId | MindlessKitLayoutId | HouseKitLayoutId | CopperArmoryKitLayoutId | AlloyKitLayoutId | TravelKitLayoutId | MeldKitLayoutId | CoworkKitLayoutId | HofKitLayoutId | CelestialTableKitLayoutId | ShearKitLayoutId | BoutiqueKitLayoutId

interface SpotlightLayoutInfo {
  id: SpotlightLayoutId
  label: string
  /** What the layout is for, in the design's words. */
  blurb: string
}

const LAYOUT_BLURBS: readonly [LayoutName, string, string][] = [
  ['stack', 'Stack', 'Every way in, stacked'],
  ['card-wall', 'Card wall', 'Two columns of square cards'],
  ['story', 'Story', 'One photo, a few lines, one button'],
  ['calendar-first', 'Calendar first', 'Dates lead, booking follows'],
  ['shop-front', 'Shop front', 'Sessions as products'],
  ['profile', 'Profile', 'Who you are, then one thing to do'],
]

const SPOTLIGHT_LAYOUTS_BY_THEME: Record<string, readonly SpotlightLayoutInfo[]> = {
  'network-kit': [
    { id: 'network-kit:stack', label: 'Stack', blurb: 'Every way in, stacked' },
    { id: 'network-kit:card-wall', label: 'Card wall', blurb: 'Two columns of square cards' },
    { id: 'network-kit:story', label: 'Story', blurb: 'One photo, a few lines, one button' },
    { id: 'network-kit:calendar-first', label: 'Calendar first', blurb: 'Dates lead, booking follows' },
    { id: 'network-kit:shop-front', label: 'Shop front', blurb: 'Sessions as products' },
    { id: 'network-kit:profile', label: 'Profile', blurb: 'Who you are, then one thing to do' },
  ],
  'designer-kit': LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `designer-kit:${n}` as DesignerKitLayoutId, label, blurb })),
  'temple-kit': LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `temple-kit:${n}` as TempleKitLayoutId, label, blurb })),
  'free-human': LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `free-human:${n}` as FreeHumanLayoutId, label, blurb })),
  'new-world': LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `new-world-kit:${n}` as NewWorldKitLayoutId, label, blurb })),
  services: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `services-kit:${n}` as ServicesKitLayoutId, label, blurb })),
  cyberwitch: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `cyberwitch-kit:${n}` as CyberWitchKitLayoutId, label, blurb })),
  mindless: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `mindless-kit:${n}` as MindlessKitLayoutId, label, blurb })),
  bold: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `bold-kit:${n}` as HouseKitLayoutId, label, blurb })),
  wildheart: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `wildheart-kit:${n}` as HouseKitLayoutId, label, blurb })),
  midnight: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `nocturne-kit:${n}` as HouseKitLayoutId, label, blurb })),
  'aiden-tyack': LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `aiden-tyack-kit:${n}` as HouseKitLayoutId, label, blurb })),
  // Craftsman (public, LIVE-4331): Aiden Tyack's generic twin, drawn by the same house kit with neutral words and photos.
  craftsman: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `craftsman-kit:${n}` as HouseKitLayoutId, label, blurb })),
  'jack-up-the-vibe': LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `jack-up-the-vibe-kit:${n}` as HouseKitLayoutId, label, blurb })),
  celestial: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `celestial-kit:${n}` as HouseKitLayoutId, label, blurb })),
  'copper-armory': LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `copper-armory-kit:${n}` as CopperArmoryKitLayoutId, label, blurb })),
  alloy: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `alloy-kit:${n}` as AlloyKitLayoutId, label, blurb })),
  travel: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `travel-kit:${n}` as TravelKitLayoutId, label, blurb })),
  meld: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `meld-kit:${n}` as MeldKitLayoutId, label, blurb })),
  cowork: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `cowork-kit:${n}` as CoworkKitLayoutId, label, blurb })),
  'hearts-on-fire': LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `hearts-on-fire-kit:${n}` as HofKitLayoutId, label, blurb })),
  'celestial-table': LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `celestial-table-kit:${n}` as CelestialTableKitLayoutId, label, blurb })),
  shear: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `shear-kit:${n}` as ShearKitLayoutId, label, blurb })),
  boutique: LAYOUT_BLURBS.map(([n, label, blurb]) => ({ id: `boutique-kit:${n}` as BoutiqueKitLayoutId, label, blurb })),
}

/** Layouts of a PRIVATE theme (lib/theme/site-style.ts RETIRED_FROM_PICKERS): drawn only for the Space that wears the theme, through
 *  spaceLayoutId, so a stored member Spotlight can never name one (validateSpotlightTheme reads this set). */
const PRIVATE_LAYOUT_PREFIXES = ['aiden-tyack-kit:'] as const
/** The private Conscious Copper Armory (LIVE-3172) and Jack Up the Vibe (LIVE-3165) themes' layouts, kept out of member Spotlights the same way.
 *  Travel's (LIVE-3233) sit here too: the theme is public (LIVE-3245) but its layouts are drawn for a Space, never a member Spotlight.
 *  So do Alloy's (LIVE-4291): drawn for the Space that wears Alloy, never a member Spotlight. */
const MORE_PRIVATE_LAYOUT_PREFIXES = ['copper-armory-kit:', 'alloy-kit:', 'jack-up-the-vibe-kit:', 'travel-kit:', 'celestial-kit:', 'shear-kit:', 'boutique-kit:', 'cowork-kit:', 'meld-kit:', 'hearts-on-fire-kit:', 'celestial-table-kit:'] as const
const ALL_IDS: ReadonlySet<string> = new Set(
  Object.values(SPOTLIGHT_LAYOUTS_BY_THEME).flatMap((l) => l.map((i) => i.id)).filter((id) => ![...PRIVATE_LAYOUT_PREFIXES, ...MORE_PRIVATE_LAYOUT_PREFIXES].some((p) => id.startsWith(p))),
)

/** The layouts a theme offers (empty for a theme with none). */
export function spotlightLayoutsFor(themeId: string): readonly SpotlightLayoutInfo[] {
  return SPOTLIGHT_LAYOUTS_BY_THEME[themeId] ?? []
}

/** A stored layout value, or null when it is not a registered layout id (or is a private theme's). */
export function asSpotlightLayoutId(v: unknown): SpotlightLayoutId | null {
  return typeof v === 'string' && ALL_IDS.has(v) ? (v as SpotlightLayoutId) : null
}

/** True for a layout the Designer Theme Kit draws (components/spotlight/designer-kit-layouts.tsx). */
export function isDesignerKitLayout(id: SpotlightLayoutId): id is DesignerKitLayoutId {
  return id.startsWith('designer-kit:')
}

/** True for a layout the Temple Theme Kit draws (components/spotlight/temple-kit-layouts.tsx). */
export function isTempleKitLayout(id: SpotlightLayoutId): id is TempleKitLayoutId {
  return id.startsWith('temple-kit:')
}

/** True for a layout the Free Human Theme Kit draws (components/spotlight/free-human-layouts.tsx). */
export function isFreeHumanLayout(id: SpotlightLayoutId): id is FreeHumanLayoutId {
  return id.startsWith('free-human:')
}

/** True for a layout the New World kit draws (components/spotlight/new-world-kit-layouts.tsx). */
export function isNewWorldKitLayout(id: SpotlightLayoutId): id is NewWorldKitLayoutId {
  return id.startsWith('new-world-kit:')
}

/** True for a layout the Services theme draws (components/spotlight/services-kit-layouts.tsx). */
export function isServicesKitLayout(id: SpotlightLayoutId): id is ServicesKitLayoutId {
  return id.startsWith('services-kit:')
}

/** True for a layout the CyberWitch theme draws (components/spotlight/cyberwitch-kit-layouts.tsx). */
export function isCyberWitchKitLayout(id: SpotlightLayoutId): id is CyberWitchKitLayoutId {
  return id.startsWith('cyberwitch-kit:')
}

/** True for a layout the shared house kit draws for Bold, Wildheart, Nocturne or Aiden Tyack (components/spotlight/house-kit-layouts.tsx). */
export function isHouseKitLayout(id: SpotlightLayoutId): id is HouseKitLayoutId {
  return id.startsWith('bold-kit:') || id.startsWith('wildheart-kit:') || id.startsWith('nocturne-kit:') || id.startsWith('aiden-tyack-kit:') || id.startsWith('craftsman-kit:') || id.startsWith('jack-up-the-vibe-kit:') || id.startsWith('celestial-kit:')
}

/** True for a layout the Mindless theme draws (components/spotlight/mindless-kit-layouts.tsx). */
export function isMindlessKitLayout(id: SpotlightLayoutId): id is MindlessKitLayoutId {
  return id.startsWith('mindless-kit:')
}

/** True for a layout the private Conscious Copper Armory theme draws (components/spotlight/copper-armory-kit-layouts.tsx). */
export function isCopperArmoryKitLayout(id: SpotlightLayoutId): id is CopperArmoryKitLayoutId {
  return id.startsWith('copper-armory-kit:')
}

/** True for a layout the Alloy theme draws (components/spotlight/alloy-kit-layouts.tsx). */
export function isAlloyKitLayout(id: SpotlightLayoutId): id is AlloyKitLayoutId {
  return id.startsWith('alloy-kit:')
}

/** True for a layout the private Meld theme draws (components/spotlight/meld-kit-layouts.tsx). */
export function isMeldKitLayout(id: SpotlightLayoutId): id is MeldKitLayoutId {
  return id.startsWith('meld-kit:')
}

/** True for a layout the public Co-Work theme draws (components/spotlight/cowork-kit-layouts.tsx). */
export function isCoworkKitLayout(id: SpotlightLayoutId): id is CoworkKitLayoutId {
  return id.startsWith('cowork-kit:')
}

/** True for a layout the private Hearts on Fire theme draws (components/spotlight/hearts-on-fire-kit-layouts.tsx). */
export function isHofKitLayout(id: SpotlightLayoutId): id is HofKitLayoutId {
  return id.startsWith('hearts-on-fire-kit:')
}

/** True for a layout the private Celestial Table theme draws (components/spotlight/celestial-table-kit-layouts.tsx). */
export function isCelestialTableKitLayout(id: SpotlightLayoutId): id is CelestialTableKitLayoutId {
  return id.startsWith('celestial-table-kit:')
}

/** True for a layout the private Shear theme draws (components/spotlight/shear-kit-layouts.tsx). */
export function isShearKitLayout(id: SpotlightLayoutId): id is ShearKitLayoutId {
  return id.startsWith('shear-kit:')
}

/** True for a layout the Boutique theme draws (components/spotlight/boutique-kit-layouts.tsx). */
export function isBoutiqueKitLayout(id: SpotlightLayoutId): id is BoutiqueKitLayoutId {
  return id.startsWith('boutique-kit:')
}

/** True for a layout the Travel theme draws (components/spotlight/travel-kit-layouts.tsx). */
export function isTravelKitLayout(id: SpotlightLayoutId): id is TravelKitLayoutId {
  return id.startsWith('travel-kit:')
}

/** The whole-page looks, in the design's order. A Space's Spotlight stores one of these (`preferences.spotlight.look`). */
const SPOTLIGHT_LOOKS = ['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile'] as const
export type SpotlightLook = (typeof SPOTLIGHT_LOOKS)[number]

/** A stored look name, or null when it is not one of the six. */
export function asSpotlightLook(v: unknown): SpotlightLook | null {
  return typeof v === 'string' && (SPOTLIGHT_LOOKS as readonly string[]).includes(v) ? (v as SpotlightLook) : null
}

/** A Space's website theme id to the registry key that holds its Spotlight layouts. A theme missing here (the older Network and
 *  Temple) has no whole-page layouts, so its Spotlight stays the block page. Bold, Wildheart and Nocturne have the shared house
 *  layouts (LIVE-2357) but are OPT-IN: a Space on one of them keeps its block page until its owner picks a look
 *  (HOUSE_KIT_OPT_IN), so no Space that already wears them changes on its own. */
const SPACE_THEME_LAYOUT_KEY: Record<string, string> = {
  'new-world': 'new-world', services: 'services', cyberwitch: 'cyberwitch', mindless: 'mindless', designer: 'designer-kit',
  'temple-kit': 'temple-kit', 'free-human': 'free-human', 'network-kit': 'network-kit', bold: 'bold', wildheart: 'wildheart', midnight: 'midnight',
  'aiden-tyack': 'aiden-tyack', craftsman: 'craftsman', 'copper-armory': 'copper-armory', alloy: 'alloy', 'jack-up-the-vibe': 'jack-up-the-vibe', travel: 'travel', meld: 'meld', cowork: 'cowork', 'hearts-on-fire': 'hearts-on-fire', 'celestial-table': 'celestial-table', shear: 'shear', celestial: 'celestial', boutique: 'boutique',
}
/** The themes whose Space Spotlight wears a layout only once the owner has stored a look. */
export const HOUSE_KIT_OPT_IN: ReadonlySet<string> = new Set(['bold', 'wildheart', 'midnight'])

/** The looks a Space on `siteTheme` can pick for its Spotlight (empty for a theme with none). */
export function spaceLooksFor(siteTheme: string): readonly { look: SpotlightLook; label: string; blurb: string }[] {
  const key = SPACE_THEME_LAYOUT_KEY[siteTheme]
  if (!key) return []
  return spotlightLayoutsFor(key).map((l) => ({ look: l.id.split(':')[1] as SpotlightLook, label: l.label, blurb: l.blurb }))
}

/** The registered layout id for a Space's theme and look, or null when the theme has none. */
export function spaceLayoutId(siteTheme: string, look: SpotlightLook): SpotlightLayoutId | null {
  const key = SPACE_THEME_LAYOUT_KEY[siteTheme]
  const hit = key ? spotlightLayoutsFor(key).find((l) => l.id.endsWith(`:${look}`)) : undefined
  return hit?.id ?? null
}
