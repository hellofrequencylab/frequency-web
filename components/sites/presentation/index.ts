import type { RoleId } from '@/lib/blocks/roles/roles'
import type { WebsiteTheme } from '@/lib/sites/editor/state'
import cyberwitch from './cyberwitch'
import dawn from './dawn'
import designer from './designer'
import freeHuman from './free-human'
import menswork from './menswork'
import midnight from './midnight'
import network from './network'
import networkKit from './network-kit'
import services from './services'
import newWorld from './new-world'
import temple from './temple'
import templeKit from './temple-kit'
import wildheart from './wildheart'
import aidenTyack from './aiden-tyack'
import danielTyack from './daniel-tyack'
import copperArmory from './copper-armory'
import jackUpTheVibe from './jack-up-the-vibe'
import travel from './travel'
import meld from './meld'
import cowork from './cowork'
import heartsOnFire from './hearts-on-fire'
import celestialTable from './celestial-table'
import shear from './shear'
import boutique from './boutique'
import celestial from './celestial'

// THE PRESENTATION LAYER (docs/THEME-COHESION.md section 2, ADR-1923, LIVE-1861). A theme never names a role block;
// it supplies the layout each role takes by default, so the same Hero block is full-bleed on Nocturne and split on
// Network. Only a block with no layout picked follows the theme; a layout the owner chose stays through a switch.
// Defaults only: no new art. DAWN is empty, so it draws each role's own default.

export type PresentationDefaults = Partial<Record<RoleId, string>>

const BY_THEME: Record<WebsiteTheme, PresentationDefaults> = {
  DAWN: dawn, Menswork: menswork, Midnight: midnight, Wildheart: wildheart, Network: network, NetworkKit: networkKit,
  Temple: temple, TempleKit: templeKit, Designer: designer, FreeHuman: freeHuman, Services: services, NewWorld: newWorld, CyberWitch: cyberwitch,
  // Mindless draws each role's own default layout until its blocks carry their own looks.
  Mindless: {},
  AidenTyack: aidenTyack,
  // Craftsman is Aiden Tyack's public twin (lib/theme/craftsman.ts): the same default layouts.
  Craftsman: aidenTyack,
  DanielTyack: danielTyack,
  CopperArmory: copperArmory,
  JackUpTheVibe: jackUpTheVibe,
  Travel: travel,
  Meld: meld,
  CoWork: cowork,
  HeartsOnFire: heartsOnFire,
  CelestialTable: celestialTable,
  Shear: shear,
  Boutique: boutique,
  Celestial: celestial,
  // Alloy is the forge's public twin, so it opens on the forge's own role defaults.
  Alloy: copperArmory,
}

/** The layout this theme draws a role in when the owner has not picked one, or undefined for the role's own default. */
export function presentationDefault(theme: unknown, role: RoleId): string | undefined {
  return typeof theme === 'string' ? BY_THEME[theme as WebsiteTheme]?.[role] : undefined
}
