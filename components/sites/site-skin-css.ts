import { HOUSE_CSS } from './house-css'
import { MENSWORK_CSS } from './menswork-css'
import { MENSWORK_PAGE_CSS } from './menswork-page-css'
import { FREQUENCY_PAGE_CSS } from './frequency-page-css'
import { WILDHEART_CSS } from './wildheart-css'
import { NETWORK_CSS } from './network-css'
import { TEMPLE_CSS } from './temple-css'
import { MIDNIGHT_CSS } from './midnight-css'
import { TEMPLE_KIT_CSS } from './temple-kit-css'
import { NETWORK_KIT_CSS } from './network-kit-css'
import { DESIGNER_CSS } from './designer-css'
import { FREE_HUMAN_CSS } from './free-human-css'
import { NEW_WORLD_CSS } from './new-world-css'
import { CYBERWITCH_CSS } from './cyberwitch-css'
import { MINDLESS_CSS } from './mindless-css'
import { AIDEN_TYACK_CSS } from './aiden-tyack-css'
import { CRAFTSMAN_CSS } from './craftsman-css'
import { JUV_CSS } from './jack-up-the-vibe-css'
import { SHEAR_CSS } from './shear-css'
import { BOUTIQUE_CSS } from './boutique-css'
import { COWORK_CSS } from './cowork-css'
import { danielTyackEditorPreviewCss } from './daniel-tyack-css'
import { copperArmoryEditorCss } from './copper-armory-css'
import { ALLOY_CSS, alloyEditorCss } from './alloy-css'
import { TRAVEL_SITE_SKIN_CSS, travelEditorCss } from './travel-css'
import { meldEditorCss } from './meld-css'
import { heartsOnFireEditorCss } from './hearts-on-fire-css'
import { celestialTableEditorCss } from './celestial-table-css'
import { CELESTIAL_CSS, celestialEditorCss } from './celestial-css'
import { NEW_WORLD_DIALS_CSS } from './new-world-dials-css'
import { SERVICES_SITE_CSS } from './services-css'
import { SITE_LOOK_CSS } from './site-look-css'
import type { SiteLook } from '@/lib/theme/site-style'

const SKINS = {
  menswork: MENSWORK_CSS + MENSWORK_PAGE_CSS,
  wildheart: FREQUENCY_PAGE_CSS + WILDHEART_CSS,
  network: FREQUENCY_PAGE_CSS + NETWORK_CSS,
  'network-kit': FREQUENCY_PAGE_CSS + NETWORK_KIT_CSS,
  temple: FREQUENCY_PAGE_CSS + TEMPLE_CSS,
  'temple-kit': FREQUENCY_PAGE_CSS + TEMPLE_KIT_CSS,
  midnight: FREQUENCY_PAGE_CSS + MIDNIGHT_CSS,
  designer: FREQUENCY_PAGE_CSS + DESIGNER_CSS,
  'free-human': FREQUENCY_PAGE_CSS + FREE_HUMAN_CSS,
  'new-world': FREQUENCY_PAGE_CSS + NEW_WORLD_CSS + NEW_WORLD_DIALS_CSS,
  cyberwitch: FREQUENCY_PAGE_CSS + CYBERWITCH_CSS,
  mindless: FREQUENCY_PAGE_CSS + MINDLESS_CSS,
  'aiden-tyack': FREQUENCY_PAGE_CSS + AIDEN_TYACK_CSS,
  craftsman: FREQUENCY_PAGE_CSS + CRAFTSMAN_CSS,
  'jack-up-the-vibe': FREQUENCY_PAGE_CSS + JUV_CSS,
  shear: FREQUENCY_PAGE_CSS + SHEAR_CSS,
  boutique: FREQUENCY_PAGE_CSS + BOUTIQUE_CSS,
  cowork: FREQUENCY_PAGE_CSS + COWORK_CSS,
  services: FREQUENCY_PAGE_CSS + SERVICES_SITE_CSS,
  travel: FREQUENCY_PAGE_CSS + TRAVEL_SITE_SKIN_CSS,
  celestial: FREQUENCY_PAGE_CSS + CELESTIAL_CSS,
  alloy: FREQUENCY_PAGE_CSS + ALLOY_CSS,
}

export type SiteSkinName = keyof typeof SKINS
export const SITE_SKIN_NAMES = Object.keys(SKINS) as SiteSkinName[]

export function siteSkinCss(theme: SiteSkinName | undefined, look: Partial<SiteLook> = {}): string {
  const lookCss = look.corners || look.spacing || look.header ? SITE_LOOK_CSS : ''
  // Network Kit reads its radius tokens after the owner’s layout choices set them.
  if (theme === 'network-kit') return HOUSE_CSS + FREQUENCY_PAGE_CSS + lookCss + NETWORK_KIT_CSS
  return HOUSE_CSS + (theme ? SKINS[theme] : '') + lookCss
}

/** A private editor-only stylesheet. It is intentionally absent from SKINS/SITE_SKIN_NAMES and public rendering. */
export function privateEditorSkinCss(theme: string): string | null {
  if (theme === 'copper-armory') return HOUSE_CSS + copperArmoryEditorCss()
  if (theme === 'alloy') return HOUSE_CSS + alloyEditorCss()
  if (theme === 'meld') return HOUSE_CSS + meldEditorCss()
  if (theme === 'hearts-on-fire') return HOUSE_CSS + heartsOnFireEditorCss()
  if (theme === 'celestial-table') return HOUSE_CSS + celestialTableEditorCss()
  if (theme === 'travel') return HOUSE_CSS + FREQUENCY_PAGE_CSS + travelEditorCss()
  if (theme === 'celestial') return HOUSE_CSS + FREQUENCY_PAGE_CSS + celestialEditorCss()
  return theme === 'daniel-tyack' ? HOUSE_CSS + danielTyackEditorPreviewCss() : null
}
