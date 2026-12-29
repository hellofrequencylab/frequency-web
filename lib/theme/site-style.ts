import { MENSWORK_PALETTE } from '@/lib/theme/menswork'
import { WILDHEART_PALETTE } from '@/lib/theme/wildheart'
import { NETWORK_SCHEMES } from '@/lib/theme/network'
import { NETWORK_KIT_ACCENT } from '@/lib/theme/network-kit-accent'
import { TEMPLE_ACCENT } from '@/lib/theme/temple'
import { MIDNIGHT_ACCENT } from '@/lib/theme/midnight'
import { TEMPLE_KIT_ACCENT } from '@/lib/theme/temple-kit'
import { FREE_HUMAN_ACCENT } from '@/lib/theme/free-human'
import { DESIGNER_ACCENT } from '@/lib/theme/designer'
import { NEW_WORLD_ACCENTS } from '@/lib/theme/new-world'
import { DEFAULT_SPACE_THEME, isSpaceThemeId, parseSpaceTheme, type SpaceThemeId } from '@/lib/theme/space-themes'
import type { SiteFacesId } from '@/lib/theme/site-faces'
import { readMegaTheme } from '@/lib/theme/mega-theme'
import { SITE_DIAL_KEYS, isDialAccent, isSiteDialValue, type SiteDialKey } from '@/lib/theme/dials'

// THE SITE STYLE (owner ask 2026-10-11, ADR-1726). A Space and its website wear one of four THEMES:
//
//   · Frequency (the default): the house look danieltyack.com wears (components/sites/house-css.ts).
//   · Bold: the look Heart on Fire wears, until now called Menswork (components/sites/menswork-css.ts).
//   · Wildheart (2026-10-12): light, ancient and organic; parchment, violet, petal corners and the astrology
//     calendar (components/sites/wildheart-css.ts, lib/theme/wildheart.ts). A stock theme: nothing applies
//     it on its own; an owner picks it in Identity and branding or the website editor's Theme tab.
//   · Network (2026-10-13): coastal and warm for community and business groups; butter-cream grounds, deep
//     ink, one solid hero color in four schemes (Marigold, Ocean, Lagoon, Coral), pill buttons and soft
//     28px cards (components/sites/network-css.ts, lib/theme/network.ts). A stock theme, first worn by The Group.
//   · Network Theme Kit (2026-10-28, code id `network-kit`, shown as Network; the earlier `network` theme above is no longer offered):
//     the Network design system's paper, card tint and deep ink with one solid hero color in four schemes
//     (lib/theme/network-kit.ts). Published to a live site (WEBSITE_THEMES_LIVE).
//   · Temple Theme Kit (2026-10-28, code id `temple-kit`, shown as Temple; the earlier `temple` theme below is no longer offered):
//     the Temple design system's plaster, umber and one clay accent, thirteen profile accents (lib/theme/temple-kit.ts).
//     Not published to a live site until its render is finished.
//   · Free Human Theme Kit (2026-10-29, code id `free-human`): the Free Human Movement design system's limewash, gilt and
//     candle-dark registers with one madder accent, thirteen profile accents (lib/theme/free-human.ts). Not offered in a
//     picker until its pages and starter kits ship (HELD_FROM_PICKERS).
//   · Temple (2026-10-22): a lime-washed Mediterranean house; plaster grounds, umber ink, one clay hero color,
//     arch-shaped photos and cards, Branch and Marcellus type (components/sites/temple-css.ts,
//     lib/theme/temple.ts). A stock theme, first worn by Royal Temple.
//
// Inside a theme the owner picks a FONT SET (lib/theme/space-themes.ts: Frequency, Editorial, Classic,
// Playful, Accessible, Modern, Bold). The website's style leads: the Space page follows it unless the
// owner turns syncing off, and then the Space page keeps its own fonts.
//
// STORED: `preferences.theme` stays the website's font set (every existing value keeps working), and
// `preferences.siteStyle` holds the rest: `{ theme, synced, spaceFonts }`. A Space that never saved a
// style reads from its legacy font set: `menswork` meant the Bold theme, anything else Frequency.
//
// GLOBAL STYLES (ADR-1728): on top of the theme the owner can set CORNERS (soft, subtle, square), SPACING
// (airy, balanced, compact), the HEADER (a floating pill or a full-width bar) and the FOOTER (full or
// minimal). Each is stored only when the owner picked it (`null` means "the theme's own"), so switching
// themes keeps an explicit choice and otherwise brings the new theme's defaults.
//
// THEME EDITOR DIALS (LIVE-1997, lib/theme/dials.ts): register, type voice, motion, hero, image treatment and an accent sit
// beside those four, stored the same sparse way (`null` is the theme's own, so a site that never set one reads back
// identically). They live on `SiteStyle.dials` and appear on the node only when set.
//
// A THEME PER PAGE (LIVE-699): `preferences.siteStyle.pages` maps a page slug to its own theme. A page with
// no entry wears the site's theme ("same as site", the default); a page on the other theme wears that
// theme's own fonts and shapes, and the owner's explicit global style choices still hold. The site's theme
// stays the one source for every page that has not said otherwise.
//
// Pure and fail-safe: a malformed node reads as the defaults.

export type SiteThemeId = 'frequency' | 'bold' | 'wildheart' | 'network' | 'network-kit' | 'temple' | 'temple-kit' | 'midnight' | 'designer' | 'free-human' | 'services' | 'new-world' | 'cyberwitch' | 'mindless' | 'aiden-tyack' | 'daniel-tyack' | 'copper-armory' | 'jack-up-the-vibe' | 'travel' | 'meld' | 'cowork' | 'hearts-on-fire' | 'celestial-table' | 'shear' | 'boutique' | 'celestial' | 'craftsman' | 'alloy'

interface SiteThemeDef {
  id: SiteThemeId
  label: string
  description: string
  /** The font set a Space gets when it switches to this theme. */
  defaultFonts: SpaceThemeId
}

/** Every theme a site can wear, offered or not: the validator, the render maps and the defaults read this. */
export const SITE_THEME_DEFS: readonly SiteThemeDef[] = [
  {
    // Labelled Default since ADR-1748 (2026-10-13): "Frequency" now names the platform's design system.
    // The id stays `frequency`, because it is the value every saved site style holds.
    id: 'frequency',
    label: 'Default',
    description: 'Warm, bright and airy: soft cards, a frosted menu bar and generous space.',
    defaultFonts: 'frequency',
  },
  {
    id: 'bold',
    label: 'Bold',
    description: 'Dark, graphic and direct: charcoal, a bright accent and angled cuts.',
    defaultFonts: 'menswork',
  },
  {
    // The Space page stays typography-only (ADR-578): Wildheart's own faces load on the website alone, so
    // a synced Space page wears the Classic serif pairing, the nearest set the root layout already carries.
    id: 'wildheart',
    label: 'Wildheart',
    description: 'Light, ancient and organic: parchment, violet, soft petal corners and a turning sky.',
    defaultFonts: 'classic',
  },
  {
    // Typography-only on the Space page too (ADR-578): Bricolage Grotesque and Outfit load on the website
    // alone, so a synced Space page wears Modern (a crisp geometric headline over friendly body text).
    id: 'network',
    // Not offered in any picker since 2026-10-28 (SITE_THEMES below leaves it out): the new Network Theme Kit took the
    // name. The id, label and every render map stay, because The Group's live site and any saved site style wear it.
    label: 'Network',
    description: 'Coastal and warm: butter-cream grounds, one bold color, pill buttons and real photos up front.',
    defaultFonts: 'modern',
  },
  {
    // Typography-only on the Space page too (ADR-578): the Network Theme Kit's faces load on the website alone, so
    // a synced Space page wears Modern, as the earlier Network does. Published to a live site since 2026-10-29
    // (WEBSITE_THEMES_LIVE), once its pages and thirteen profile kits shipped.
    id: 'network-kit',
    label: 'Network',
    description: 'The new Network Theme Kit: paper, card tint and deep ink with one solid hero color in four schemes, pill buttons and real photos up front.',
    defaultFonts: 'modern',
  },
  {
    // Typography-only on the Space page too (ADR-578): Branch and Marcellus load on the website alone, so a
    // synced Space page wears Classic (a serif headline over a quiet body).
    // Not offered in any picker since 2026-10-28 (SITE_THEMES below leaves it out): the Temple Theme Kit took the name.
    // The id, label and every render map stay, because Royal Temple's live site and any saved site style wear it.
    id: 'temple',
    label: 'Temple',
    description: 'A lime-washed house: plaster and umber, one clay color, arched photos and cards, warm and unhurried.',
    defaultFonts: 'classic',
  },
  {
    // THE TEMPLE THEME KIT (id `temple-kit`, shown as Temple): the Temple owners pick and the /themes page shows. The
    // older `temple` entry above (Royal Temple) leaves the pickers. On the Space page a synced Temple website wears the
    // kit's DISPLAY face only (Marcellus, spacePageSiteFaces; ADR-1728, ADR-1906): the body, the UI and every size stay
    // Frequency's, and Branch, Jost and Cormorant load on the website alone. Not published to a
    // live site until its render is finished (WEBSITE_THEMES_LIVE).
    id: 'temple-kit',
    label: 'Temple',
    description: 'Warm plaster and umber with one clay color, arches and soft corners, for every kind of gathering.',
    defaultFonts: 'classic',
  },
  {
    // Typography-only on the Space page too (ADR-578): Bodoni Moda, Marcellus and Geist load on the website
    // alone, so a synced Space page wears Classic (a serif headline over a quiet body).
    id: 'midnight',
    // Shown as Nocturne since 2026-10-27. The id stays `midnight`: it is the value every saved site style holds.
    label: 'Nocturne',
    description: 'After dark: deep night grounds, bone type, one violet accent, square frames and monochrome photos.',
    defaultFonts: 'classic',
  },
  {
    // Typography-only on the Space page too (ADR-578): Cormorant and Jost load on the website alone, so a
    // synced Space page wears Classic (a serif headline over a quiet body).
    id: 'designer',
    label: 'Designer',
    description: 'Limewash and daylight: plaster grounds, charcoal type, one ochre accent, arched photos and a quiet serif.',
    defaultFonts: 'classic',
  },
  {
    // THE FREE HUMAN THEME KIT (id `free-human`): limewash, gilt and candle-dark, one madder accent. On the Space page a
    // synced Free Human website wears Classic (a serif headline over a quiet body); Cormorant Garamond, Marcellus and
    // Hanken Grotesk load on the website alone.
    id: 'free-human',
    label: 'Honey',
    description: 'Limewash and honey light: a gilt arch, a madder accent and a candle-dark night, for movement, ritual and the village around it.',
    defaultFonts: 'classic',
  },
  {
    // THE SERVICES THEME (id `services`, lib/theme/services.ts): night-first and glossy with a day register, for people who
    // book, sell and show up for clients. Private like House of Fates until its surfaces ship (LIVE-1992 to 1996).
    id: 'services',
    label: 'Services',
    description: 'Night-first and glossy, with a day register: for people who book, sell and show up for clients. Six accents, sixteen starter kits.',
    defaultFonts: 'modern',
  },
  {
    // THE NEW WORLD THEME (id `new-world`, lib/theme/new-world.ts): the mega template every new Space starts in. Private until its
    // chrome, blocks and kits ship (LIVE-2055 to 2057), then it becomes the default (LIVE-2058). Separate from Services.
    id: 'new-world',
    label: 'New World',
    description: 'The Frequency house look: Night and Day in one theme, Tide teal to start, and a kit for every kind of gathering.',
    defaultFonts: 'modern',
  },
  {
    // THE CYBERWITCH THEME (id `cyberwitch`, lib/theme/cyberwitch.ts): industrial street-punk witch, dark only, one neon accent, blackletter,
    // marker and Spectral. Hidden from every picker until its pages, emails, Spotlight and Space page ship, then it leaves RETIRED_FROM_PICKERS.
    id: 'cyberwitch',
    label: 'CyberWitch',
    description: 'Concrete and chain-link under a blackletter grimoire, one neon accent sprayed over everything. Dark only, five accents, six starter kits.',
    defaultFonts: 'classic',
  },
  {
    // THE MINDLESS THEME (id `mindless`, lib/theme/mindless.ts): meditation for loud lives. Warm ink and bone, one paint accent (Yellow, Pink
    // or Blue) and a small offset paint per section, the Rubik Wet Paint drip display over Archivo. Night first with a Day register.
    // Offered since 2026-11-19 (owner: "use frequency pics in the mindless them."): its photo library is Frequency's own photos in the paint treatment.
    id: 'mindless',
    label: 'Mindless',
    description: 'Warm ink and bone, one paint accent and a drip headline. Night first with a Day register, three accents, six starter kits.',
    defaultFonts: 'modern',
  },
  {
    // THE AIDEN TYACK THEME (id `aiden-tyack`, lib/theme/aiden-tyack.ts): PRIVATE, drawn for aidentyack.com (the Claude Design handoff
    // "Aiden Tyack Design System", owner 2026-11-22). Workshop leather under redwood shade: bone and pine grounds, a walnut accent, the
    // hand stitch on every edge, Grenze Gotisch headings in Title Case over Archivo. Day first with a Night register, five accents.
    id: 'aiden-tyack',
    label: 'Aiden Tyack',
    description: 'Workshop leather under redwood shade, stitched by hand. Day first with a Night register, five accents.',
    defaultFonts: 'classic',
  },
  {
    // THE CRAFTSMAN THEME (id `craftsman`, lib/theme/craftsman.ts): PUBLIC, the generic twin of Aiden Tyack (owner 2026-12-16: "duplicate
    // themes with the full kit, available in the theme store"). The same measured design system on its own root, with neutral sample copy
    // and generic photos (public/sites/craftsman). Offered in the pickers with its Workshop kit (LIVE-4332).
    id: 'craftsman',
    label: 'Craftsman',
    description: 'Workshop leather under redwood shade, stitched by hand. Day first with a Night register, five accents.',
    defaultFonts: 'classic',
  },
  {
    // THE DANIEL TYACK THEME: PRIVATE to Daniel's own Space/site. Built from the supplied "Daniel Tyack Design System" archive.
    // Leather and bone stocks, hibiscus lead ink, lagoon and plumeria slip inks, Anton/Hanken/Cormorant, and print registration marks.
    // Deliberately not published until the full page kit, assets and native block coverage have landed and been reviewed.
    id: 'daniel-tyack',
    label: 'Daniel Tyack',
    description: 'Hand-printed SoCal spiritual punk: leather and bone stocks, hibiscus ink, and subtle misregistration.',
    defaultFonts: 'classic',
  },
  {
    // THE CONSCIOUS COPPER ARMORY THEME (id `copper-armory`, lib/theme/copper-armory.ts): PRIVATE to the Space `consciouscopperarmory`,
    // built from the Claude Design export "Conscious Copper Armory Design System" (owner 2026-12-08). Charred forge grounds, cream
    // inks and a brushed copper plate; Oswald caps over Roboto Condensed. Night first with a Day register drawn from the logo's navy.
    id: 'copper-armory',
    label: 'Conscious Copper Armory',
    description: 'Hand-forged bare copper: charred forge grounds, cream inks and a brushed copper plate. Night first, with a Day register.',
    defaultFonts: 'modern',
  },
  {
    // THE JACK UP THE VIBE THEME (id `jack-up-the-vibe`, lib/theme/jack-up-the-vibe.ts): PRIVATE, drawn for the Space
    // `jack-up-the-vibe` (the Claude Design handoff "Jack Up the Vibe Design System", owner 2026-12-08). A tuner's field notes: warm
    // paper, a sturdy serif speaking plainly, fine measured lines and the tuning fork emblem. Young Serif headings with one italic
    // phrase, Questrial for the interface, Source Serif 4 for reading, Orbitron for labels. Day first with a Night register, five accents.
    id: 'jack-up-the-vibe',
    label: 'Jack Up the Vibe',
    description: 'A tuner\'s field notes: warm paper, a plain serif, fine measured lines and the tuning fork. Day first with a Night register.',
    defaultFonts: 'classic',
  },  {
    // THE TRAVEL THEME (id `travel`, lib/theme/travel.ts): trips, retreats and hosted groups, from the owner's Claude Design export
    // "Travel Design System" (2026-12-08). Paper and sea by day, dusk at the water by night: warm paper grounds, ink text, a lagoon
    // accent, the coral action and gold stamps; Funnel Display over Funnel Sans. The Travel setup preset starts here.
    id: 'travel',
    label: 'Travel',
    description: 'Paper and sea: warm paper, a lagoon accent, the coral button and gold stamps, with a dusk register at night.',
    defaultFonts: 'modern',
  },
  {
    // THE MELD THEME (id `meld`, lib/theme/meld.ts): PRIVATE to the Space `meld`, Frequency's house coworking Program, from the
    // owner's Claude Design export "Meld Core Design" (2026-12-09). Cream paper, clay and sea, a sun highlight, arches and paper
    // grain; Bricolage Grotesque over Hanken Grotesk. Day first, with Dusk and a black-and-white Print register.
    id: 'meld',
    label: 'Meld',
    description: 'Cream paper, clay and sea: arches, paper grain and big friendly type. Day first, with Dusk and Print registers.',
    defaultFonts: 'modern',
  },
  {
    // THE CO-WORK THEME (id `cowork`, lib/theme/cowork.ts): the public duplicate of the private Meld theme (owner 2026-12-16:
    // "duplicate themes with the full kit, available in the theme store"). Meld's exact look (its tokens, role-block skin and
    // component sheet, re-pointed at [data-house-theme="cowork"]) with every Meld name, logo, photo and line of copy taken out:
    // the header wears the Space's own name and logo, and the kit pages carry neutral sample words. Meld itself is untouched.
    id: 'cowork',
    label: 'Co-Work',
    description: 'Cream paper, clay and sea: arches, paper grain and big friendly type, for coworking, study and maker groups. Day first, with a Dusk register.',
    defaultFonts: 'modern',
  },
  {
    // THE HEARTS ON FIRE THEME (id `hearts-on-fire`, lib/theme/hearts-on-fire.ts): PRIVATE to the Space `heart-on-fire`, Frequency's
    // house men's work Program, from the owner's Claude Design export "Hearts on Fire Design System" (2026-12-10). Charcoal,
    // one constant teal, one seasonal accent; the 60° chamfer; Sofia Sans Extra Condensed over Barlow and IBM Plex Mono.
    id: 'hearts-on-fire',
    label: 'Hearts on Fire',
    description: 'Charcoal, teal and the season: one 60 degree chamfer, condensed uppercase headlines and mono labels. Night only.',
    defaultFonts: 'modern',
  },
  {
    // THE CELESTIAL TABLE THEME (id `celestial-table`, lib/theme/celestial-table.ts): PRIVATE to the Space `celestial-table`,
    // Frequency's house seasonal feast Program, from the owner's Claude Design export "The Celestial Table" (2026-12-10).
    // Candlelit parchment, gilt, and one accent that follows the season; arched windows; Fraunces soft over Outfit.
    id: 'celestial-table',
    label: 'The Celestial Table',
    description: 'Candlelit parchment and gilt, with one accent that follows the season: arched windows, a printed masthead and soft serif type.',
    defaultFonts: 'classic',
  },
  {
    // THE SHEAR THEME (id `shear`, lib/theme/shear.ts): PRIVATE to the Space `shearkarma`, the holistic salon, spa and healing
    // collective in Carlsbad, from the owner's Claude Design system "Shear Karma" (2026-12-14). Linen and film grain, a deep sage for
    // every action, one clay ember, the forest band over leaf texture, the arch on portraits; Playfair wide and light over Mona Sans.
    id: 'shear',
    label: 'Shear',
    description: 'Linen, sage and a deep forest band: arched portraits, film grain, a wide hairline serif and expanded caps. Linen first, with an Evening register.',
    defaultFonts: 'classic',
  },
  {
    // THE BOUTIQUE THEME (id `boutique`, lib/theme/boutique.ts): the PUBLIC twin of the private Shear theme (owner 2026-12-16: "duplicate
    // themes with the full kit, available in the theme store"). The same linen, sage, clay ember, forest band and arch, with its own
    // neutral kit, so any salon, spa or wellness boutique can wear it. Shear stays private to the Space it was drawn for.
    id: 'boutique',
    label: 'Boutique',
    description: 'Linen, sage and a deep forest band: arched portraits, film grain, a wide hairline serif and expanded caps. Linen first, with an Evening register.',
    defaultFonts: 'classic',
  },
  {
    // THE CELESTIAL THEME (id `celestial`, lib/theme/celestial.ts): the PUBLIC twin of The Celestial Table (owner 2026-12-16:
    // "duplicate themes with the full kit, available in the theme store"). The same design, with none of the program's content.
    id: 'celestial',
    label: 'Celestial',
    description: 'Candlelit parchment and gilt, with one accent that follows the season: arched windows, soft serif type and a Night register.',
    defaultFonts: 'classic',
  },
  {
    // THE ALLOY THEME (id `alloy`, lib/theme/alloy.ts): the forge at night, a public theme for people who make things by hand. Black
    // iron, candlelight and one metal per site: Gold, Silver, Black gold or Rose gold. Dark only, drawn with its own component kit
    // (components/sites/alloy-kit.tsx) from the owner's Alloy design system (LIVE-4490).
    id: 'alloy',
    label: 'Alloy',
    description: 'The forge at night: black iron, candlelight and one metal in gold, silver, black gold or rose gold. Dark only, for people who make things by hand.',
    defaultFonts: 'modern',
  },
]

/** PRIVATE THEMES (owner ask 2026-11-22: "a private / custom theme feature... themes for different sites, that won't go in the
 *  public system"). A private theme is a full theme that never appears on any public surface (/themes, a kit page, the sitemap,
 *  llms.txt, the create-a-space look step, a share card) and is offered in the editor only to the Spaces named here, plus any
 *  Space that already wears it. Every theme not named here is public. The set and map below are the ONE place a theme's audience is set:
 *  SITE_THEMES and every public list read from it, themesForSpace feeds the editor, and mayWearTheme is checked on every save
 *  (applyMegaTheme, the Identity and branding form, a page's own theme). lib/theme/private-themes.test.ts fails if a private id
 *  reaches a public surface.
 *
 *  The private ids are the set below (its name is older than this feature: probes and tests read it). Each is worn by the
 *  sites it was drawn for, listed in PRIVATE_THEME_SITES:
 *   · `frequency` ("Default", retired 2026-11-03: New World is the default, LIVE-2058). No site is assigned, so no picker
 *     offers it; it is the read fallback of every Space that never picked a theme, so a save may still return to it.
 *   · `network`, the Network theme The Group's site and its chapters wear (the Network Theme Kit took the name 2026-10-28).
 *   · `temple`, the Temple theme Royal Temple wears (the Temple Theme Kit took the name 2026-10-28).
 *   · `aiden-tyack`, drawn for aidentyack.com (owner 2026-11-22: "@aidentyack will own Vanta and Aidentyack.com").
 *   · `daniel-tyack`, drawn for the Space `danieltyack` and its website, from the owner's private design-system archive.
 *   · `copper-armory`, drawn for the Space `consciouscopperarmory` and its website (owner 2026-12-08: "Build this into the system as a theme for Conscious Copper Armory").
 *   · `meld`, drawn for the Space `meld` and meldco.work (owner 2026-12-09: "Build out every element, including the space with header and logo").
 *   · `hearts-on-fire`, drawn for the Space `heart-on-fire` (owner 2026-12-10: "Get every line of code locked in").
 *   · `celestial-table`, drawn for the Space `celestial-table` and celestialtable.com (owner 2026-12-10: "Build this into the frequency theme kits").
 *   · `jack-up-the-vibe`, drawn for the Space `jack-up-the-vibe` (Jack Glassford's practice), from the owner's Claude Design handoff.
 *   · `shear`, drawn for the Space `shearkarma` (Shear Karma, Carlsbad; owner 2026-12-14: "Create the Space and build out a theme called Shear").
 *  Craftsman (the public twin of Aiden Tyack) was held back here while its kit pages were built and joined the pickers with them (LIVE-4332).
 *  Travel was held back here while its website kit was built and joined the public pickers with it (LIVE-3245); Celestial, the
 *  public twin of The Celestial Table, the same way (LIVE-4343); Co-Work, Meld's public duplicate, too (LIVE-4286); Alloy, the forge at night (LIVE-4293, redrawn LIVE-4436); and Boutique, the public twin of Shear (LIVE-4282).
 *  Free Human and Mindless joined the public pickers on the owner's word (2026-11-18, 2026-11-19). A new private theme adds its
 *  id to the set and its sites to the map, in the same change. */
const RETIRED_FROM_PICKERS: ReadonlySet<SiteThemeId> = new Set(['frequency', 'network', 'temple', 'aiden-tyack', 'daniel-tyack', 'copper-armory', 'celestial-table', 'shear', 'hearts-on-fire', 'jack-up-the-vibe', 'meld'])

/** The Spaces (by slug) each private theme is offered to. Every private id has an entry, even an empty one. */
export const PRIVATE_THEME_SITES: Readonly<Partial<Record<SiteThemeId, readonly string[]>>> = {
  frequency: [],
  // Merged into their kits (owner card 2026-12-16 22:03Z, LIVE-4252): The Group's Spaces wear `network-kit` and Royal Temple
  // wears `temple-kit`. The old two are offered to no Space, and their stored ids were moved to the kits in production (backup ops_backup.theme_merge_20261216).
  network: [],
  temple: [],
  'aiden-tyack': ['aidentyack'],
  'daniel-tyack': ['danieltyack'],
  'copper-armory': ['consciouscopperarmory'],
  'jack-up-the-vibe': ['jack-up-the-vibe'],
  meld: ['meld'],
  'hearts-on-fire': ['heart-on-fire'],
  'celestial-table': ['celestial-table'],
  shear: ['shearkarma'],
}

/** Public themes a named Space may not wear (by slug), the reverse of PRIVATE_THEME_SITES. Owner 2026-12-29 on Royal
 *  Temple: "They haven't paid ... They also don't get a custom theme" (LIVE-4962): Temple Kit was drawn from the theme made
 *  for them, so it leaves their pickers and their saves, even the one they once wore. */
export const THEME_BARRED_SITES: Readonly<Partial<Record<SiteThemeId, readonly string[]>>> = {
  'temple-kit': ['royaltemple'],
}

function barredFrom(theme: string, slug: string | null | undefined): boolean {
  return !!slug && (THEME_BARRED_SITES[theme as SiteThemeId] ?? []).includes(slug)
}

/** Whether a theme is private: offered only to its own sites, never shown publicly. */
export function isPrivateTheme(id: string): boolean {
  return RETIRED_FROM_PICKERS.has(id as SiteThemeId)
}

/** Themes sold as exclusive licences (LIVE-4200): theme id to the id of the Space that owns it (null once that Space is gone,
 *  and the theme stays retired). Read from the database by lib/theme/exclusives.ts; a save passes it with the saving Space. */
export type SoldThemes = { themes: ReadonlyMap<string, string | null>; spaceId: string }

/** Whether the Space `slug`, which wears `current` today, may wear `theme`: any public theme, the theme it already wears, or a
 *  private theme assigned to it. An unknown id never may. A public theme sold to another Space (`sold`) is barred like a
 *  private one; every save passes `sold`, render-time checks of the house private themes need not. */
export function mayWearTheme(theme: string, slug: string | null | undefined, current?: string | null, sold?: SoldThemes): boolean {
  if (!isSiteThemeId(theme)) return false
  if (barredFrom(theme, slug)) return false
  // Default is the read fallback every Space without a saved theme already wears (DEFAULT_SITE_THEME), so a save may always
  // return to it; it is still never offered in a picker (themesForSpace).
  if (theme === current || theme === 'frequency') return true
  if (sold?.themes.has(theme)) return sold.themes.get(theme) === sold.spaceId
  if (!isPrivateTheme(theme)) return true
  return !!slug && (PRIVATE_THEME_SITES[theme] ?? []).includes(slug)
}

/** New World is the default, so it leads every picker, and Designer comes second (owner 2026-11-04); the rest keep their
 *  definition order. The create-a-space look step follows this order. */
const PICKER_LEAD: readonly SiteThemeId[] = ['new-world', 'designer']
function pickerRank(id: SiteThemeId): number {
  const at = PICKER_LEAD.indexOf(id)
  return at < 0 ? PICKER_LEAD.length : at
}
const byPicker = (a: SiteThemeDef, b: SiteThemeDef) => pickerRank(a.id) - pickerRank(b.id)

/** The PUBLIC themes: every gallery, kit page, sitemap entry and wizard reads this, so a private theme never shows. */
export const SITE_THEMES: readonly SiteThemeDef[] = SITE_THEME_DEFS.filter((t) => !isPrivateTheme(t.id)).slice().sort(byPicker)

/** The themes the editor offers one Space: the public ones, then the private ones assigned to it, so a site can always switch
 *  back to its own. Default (`frequency`) is assigned to no one, so it is never offered (owner 2026-11-03: New World is the
 *  default); a Space that wears it still keeps it, because mayWearTheme allows the theme a Space already wears. */
export function themesForSpace(slug: string | null | undefined, claimedElsewhere: readonly string[] = []): readonly SiteThemeDef[] {
  const own = slug ? SITE_THEME_DEFS.filter((t) => isPrivateTheme(t.id) && (PRIVATE_THEME_SITES[t.id] ?? []).includes(slug)) : []
  // A public theme another Space bought outright (LIVE-4201) leaves this Space's pickers; the saves refuse it anyway (LIVE-4200).
  const allowed = claimedElsewhere.length ? SITE_THEMES.filter((t) => !claimedElsewhere.includes(t.id)) : SITE_THEMES
  const open = slug && allowed.some((t) => barredFrom(t.id, slug)) ? allowed.filter((t) => !barredFrom(t.id, slug)) : allowed
  return own.length ? [...open, ...own] : open
}

const DEFAULT_SITE_THEME: SiteThemeId = 'frequency'

type SiteCorners = 'soft' | 'subtle' | 'square'
type SiteSpacing = 'airy' | 'balanced' | 'compact'
type SiteHeader = 'pill' | 'bar' | 'centered'
type SiteFooter = 'full' | 'minimal'

/** The global style choices, in the order the editors offer them, each option with its owner-facing label. */
export const SITE_LOOK_OPTIONS = {
  corners: [
    { id: 'soft', label: 'Soft' },
    { id: 'subtle', label: 'Subtle' },
    { id: 'square', label: 'Square' },
  ],
  spacing: [
    { id: 'airy', label: 'Airy' },
    { id: 'balanced', label: 'Balanced' },
    { id: 'compact', label: 'Compact' },
  ],
  header: [
    { id: 'pill', label: 'Floating pill' },
    { id: 'bar', label: 'Full-width bar' },
    { id: 'centered', label: 'Centered' },
  ],
  footer: [
    { id: 'full', label: 'Full' },
    { id: 'minimal', label: 'Minimal' },
  ],
} as const satisfies Record<string, readonly { id: string; label: string }[]>

export type SiteLookKey = keyof typeof SITE_LOOK_OPTIONS

/** What each theme looks like before the owner changes anything (today's Frequency and Bold sites). */
export const THEME_LOOK: Record<SiteThemeId, SiteLook> = {
  frequency: { corners: 'soft', spacing: 'airy', header: 'pill', footer: 'minimal' },
  bold: { corners: 'square', spacing: 'balanced', header: 'bar', footer: 'full' },
  wildheart: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  network: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  'network-kit': { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  temple: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  'temple-kit': { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  midnight: { corners: 'square', spacing: 'airy', header: 'bar', footer: 'full' },
  designer: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  'free-human': { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  services: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  'new-world': { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  cyberwitch: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  mindless: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  'aiden-tyack': { corners: 'square', spacing: 'airy', header: 'bar', footer: 'full' },
  'daniel-tyack': { corners: 'square', spacing: 'balanced', header: 'bar', footer: 'full' },
  'copper-armory': { corners: 'subtle', spacing: 'balanced', header: 'bar', footer: 'full' },
  'jack-up-the-vibe': { corners: 'soft', spacing: 'balanced', header: 'bar', footer: 'full' },
  travel: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  meld: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  cowork: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  'hearts-on-fire': { corners: 'square', spacing: 'airy', header: 'bar', footer: 'full' },
  'celestial-table': { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  shear: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  boutique: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  celestial: { corners: 'soft', spacing: 'airy', header: 'bar', footer: 'full' },
  craftsman: { corners: 'square', spacing: 'airy', header: 'bar', footer: 'full' },
  alloy: { corners: 'subtle', spacing: 'balanced', header: 'bar', footer: 'full' },
}

export interface SiteLook {
  corners: SiteCorners
  spacing: SiteSpacing
  header: SiteHeader
  footer: SiteFooter
}

/** The theme editor's dials the owner set: five enumerated ones and an accent (a theme swatch id or #rrggbb). */
type SiteDialStore = Partial<Record<SiteDialKey | 'accent', string>>

/** What the new dials resolve to before the owner changes anything. A theme's manifest default beats these. */
const THEME_DIAL_FALLBACK: Record<SiteDialKey, string> = { register: 'day', type: 'caps', motion: 'full', hero: 'glow', image: 'glow' }
/** Themes whose own register is night. */
const NIGHT_THEMES: ReadonlySet<SiteThemeId> = new Set(['midnight', 'new-world', 'services', 'cyberwitch', 'mindless', 'alloy'])

export interface SiteStyle {
  theme: SiteThemeId
  /** The website's font set. */
  fonts: SpaceThemeId
  /** The Space page follows the website's style. */
  synced: boolean
  /** The Space page's own font set, used only while `synced` is off. */
  spaceFonts: SpaceThemeId
  /** The owner's global style choices; `null` keeps the theme's own. */
  look: { [K in SiteLookKey]: SiteLook[K] | null }
  /** The theme editor's dials the owner set; absent when none are (LIVE-1997). */
  dials?: SiteDialStore
  /** Pages that wear their own theme, by slug. A page not listed wears the site's (LIVE-699). */
  pages?: Record<string, SiteThemeId>
}

/** A page slug as the website stores it; the cap keeps a hostile node from growing without bound. */
const PAGE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const MAX_PAGE_THEMES = 30

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export function isSiteThemeId(v: unknown): v is SiteThemeId {
  return v === 'frequency' || v === 'bold' || v === 'wildheart' || v === 'network' || v === 'network-kit' || v === 'temple' || v === 'temple-kit' || v === 'midnight' || v === 'designer' || v === 'free-human' || v === 'services' || v === 'new-world' || v === 'cyberwitch' || v === 'mindless' || v === 'aiden-tyack' || v === 'daniel-tyack' || v === 'copper-armory' || v === 'jack-up-the-vibe' || v === 'travel' || v === 'meld' || v === 'cowork' || v === 'hearts-on-fire' || v === 'celestial-table' || v === 'shear' || v === 'boutique' || v === 'celestial' || v === 'craftsman' || v === 'alloy'
}

export function readSiteStyle(preferences: unknown): SiteStyle {
  const fonts = parseSpaceTheme(preferences)
  const node = record(preferences) && record(preferences.siteStyle) ? preferences.siteStyle : null
  const theme: SiteThemeId = isSiteThemeId(node?.theme) ? node.theme : fonts === 'menswork' ? 'bold' : DEFAULT_SITE_THEME
  const synced = node?.synced !== false
  const spaceFonts = typeof node?.spaceFonts === 'string' && isSpaceThemeId(node.spaceFonts) ? node.spaceFonts : fonts
  const pick = <K extends SiteLookKey>(key: K): SiteLook[K] | null => {
    const v = node?.[key]
    return SITE_LOOK_OPTIONS[key].some((o) => o.id === v) ? (v as SiteLook[K]) : null
  }
  const dials = readDials(node)
  return { theme, fonts, synced, spaceFonts, look: { corners: pick('corners'), spacing: pick('spacing'), header: pick('header'), footer: pick('footer') }, ...(dials ? { dials } : {}), pages: readPageThemes(node?.pages) }
}

function readDials(node: Record<string, unknown> | null): SiteDialStore | undefined {
  if (!node) return undefined
  const out: SiteDialStore = {}
  for (const key of SITE_DIAL_KEYS) if (isSiteDialValue(key, node[key])) out[key] = node[key]
  if (isDialAccent(node.accent)) out.accent = node.accent
  return Object.keys(out).length ? out : undefined
}

/** The dial values a site wears: each owner choice, else the theme's declared default (`own`, from its manifest), else
 *  the fallback. `accent` is null until the owner picks one: the theme's own accent stands. */
export function siteDials(style: SiteStyle, own: Partial<Record<SiteDialKey, string>> = {}): Record<SiteDialKey, string> & { accent: string | null } {
  const base = { ...THEME_DIAL_FALLBACK, ...(NIGHT_THEMES.has(style.theme) ? { register: 'night' } : {}), ...own }
  return { register: style.dials?.register ?? base.register, type: style.dials?.type ?? base.type, motion: style.dials?.motion ?? base.motion, hero: style.dials?.hero ?? base.hero, image: style.dials?.image ?? base.image, accent: style.dials?.accent ?? null }
}

/** The three root switches a schema 2 theme's sheet reads (data-type, data-motion, data-image), from resolved dial values.
 *  Shared by every theme that draws them: Services (LIVE-2210) and New World (LIVE-2175). */
export const siteRootDials = (d: Record<SiteDialKey, string>): { type: string; motion: string; image: string } => ({ type: d.type, motion: d.motion, image: d.image })
/** Services' name for the same switches (LIVE-2210). */
export const servicesDials = siteRootDials

function readPageThemes(raw: unknown): Record<string, SiteThemeId> {
  if (!record(raw)) return {}
  const out: Record<string, SiteThemeId> = {}
  for (const [slug, theme] of Object.entries(raw).slice(0, MAX_PAGE_THEMES)) {
    if (slug.length <= 64 && PAGE_SLUG.test(slug) && isSiteThemeId(theme)) out[slug] = theme
  }
  return out
}

/** The style ONE PAGE wears: the site style, with the page's own theme when it has one. A page on the other
 *  theme takes that theme's own fonts; the owner's explicit corners, spacing, header and footer still hold,
 *  and anything left to "the theme's own" follows the page's theme (siteLook). */
export function readSitePageStyle(preferences: unknown, pageSlug: string): SiteStyle {
  return sitePageStyle(readSiteStyle(preferences), pageSlug)
}

/** readSitePageStyle over a style already in hand: the website editor resolves its canvas through this with
 *  its live (unsaved) style, so the preview and the published page pick the same theme and fonts. */
export function sitePageStyle(style: SiteStyle, pageSlug: string): SiteStyle {
  const theme = style.pages?.[pageSlug]
  if (!theme || theme === style.theme) return style
  return { ...style, theme, fonts: SITE_THEME_DEFS.find((t) => t.id === theme)!.defaultFonts }
}

/** Give a page its own theme, or clear it (null) so it wears the site's again. An invalid slug is ignored. */
export function withSitePageTheme(preferences: unknown, pageSlug: string, theme: SiteThemeId | null): Record<string, unknown> {
  const current = readSiteStyle(preferences)
  if (!PAGE_SLUG.test(pageSlug) || pageSlug.length > 64) return withSiteStyle(preferences, {})
  const pages = { ...current.pages }
  if (theme === null) delete pages[pageSlug]
  else pages[pageSlug] = theme
  return withSiteStyle(preferences, { pages })
}

/** Whether a value is one of a global style's options. */
export function isSiteLookValue<K extends SiteLookKey>(key: K, v: unknown): v is SiteLook[K] {
  return SITE_LOOK_OPTIONS[key].some((o) => o.id === v)
}

/** The global styles a site wears: each owner choice, else its theme's own. */
export function siteLook(style: SiteStyle): SiteLook {
  const base = THEME_LOOK[style.theme]
  return {
    corners: style.look.corners ?? base.corners,
    spacing: style.look.spacing ?? base.spacing,
    header: style.look.header ?? base.header,
    footer: style.look.footer ?? base.footer,
  }
}

/** The global styles that differ from the theme's own: the only ones the website has to restyle. */
export function siteLookOverrides(style: SiteStyle): Partial<SiteLook> {
  const look = siteLook(style)
  const base = THEME_LOOK[style.theme]
  return Object.fromEntries((Object.keys(look) as SiteLookKey[]).filter((k) => look[k] !== base[k]).map((k) => [k, look[k]]))
}

/** The theme the website wears. */
export function siteTheme(preferences: unknown): SiteThemeId {
  return readSiteStyle(preferences).theme
}

/** The website faces a Space page wears: its website's, when the page is synced to a theme with its own. */
export function spacePageSiteFaces(preferences: unknown): SiteFacesId | null {
  // A Space that chose the Midnight Mega Theme wears its faces whatever the sync switch says, as its ground does.
  if (readMegaTheme(preferences).theme === 'midnight') return 'midnight'
  const style = readSiteStyle(preferences)
  if (!style.synced) return null
  return style.theme === 'network' || style.theme === 'network-kit' || style.theme === 'designer' || style.theme === 'temple-kit' || style.theme === 'free-human' || style.theme === 'wildheart' || style.theme === 'midnight' ? style.theme : null
}

/** The font set a Space wears INSIDE Frequency (member and admin routes): its own, never the website's.
 *  A white-label website theme never styles a Frequency member or admin area (Daniel, 2026-10-27). */
export function memberSpaceFonts(preferences: unknown): SpaceThemeId {
  return readSiteStyle(preferences).spaceFonts
}

/** The font set the SPACE PAGE renders in: the website's while synced, else the Space page's own. */
export function spacePageFonts(preferences: unknown): SpaceThemeId {
  const style = readSiteStyle(preferences)
  return style.synced ? style.fonts : style.spaceFonts
}

/** Write a style change, keeping every other preferences key. The website font set stays on
 *  `preferences.theme` (sparse: the default clears it); the rest lives on `preferences.siteStyle`. */
export function withSiteStyle(preferences: unknown, patch: Partial<SiteStyle>): Record<string, unknown> {
  const next = { ...(record(preferences) ? preferences : {}) }
  const current = readSiteStyle(preferences)
  const style: SiteStyle = { ...current, ...patch }
  if (style.fonts === DEFAULT_SPACE_THEME) delete next.theme
  else next.theme = style.fonts
  const look = Object.fromEntries(Object.entries(style.look).filter(([, v]) => v !== null))
  const pages = readPageThemes(style.pages)
  const dials = Object.fromEntries(Object.entries(style.dials ?? {}).filter(([k, v]) => v != null && (k === 'accent' ? isDialAccent(v) : isSiteDialValue(k as SiteDialKey, v))))
  next.siteStyle = { theme: style.theme, synced: style.synced, spaceFonts: style.spaceFonts, ...look, ...dials, ...(Object.keys(pages).length ? { pages } : {}) }
  return next
}

/** The accent a Space page falls back to when the owner picked none. A synced Space page on a Bold
 *  website wears Bold's fonts and Bold's teal, on a Wildheart website Wildheart's violet, on a Network
 *  website Network's marigold, on a Temple website Temple's clay, but keeps the
 *  app's own surfaces and layout so member pages stay readable (ADR-1728); any other Space page keeps its
 *  type's default. */
export function spacePageDefaultAccent(preferences: unknown, typeDefault: string): string {
  const style = readSiteStyle(preferences)
  if (!style.synced) return typeDefault
  if (style.theme === 'network') return NETWORK_SCHEMES.marigold.accent
  if (style.theme === 'network-kit') return NETWORK_KIT_ACCENT.accent
  if (style.theme === 'temple') return TEMPLE_ACCENT.accent
  if (style.theme === 'temple-kit') return TEMPLE_KIT_ACCENT.accent
  if (style.theme === 'midnight') return MIDNIGHT_ACCENT.accent
  if (style.theme === 'designer') return DESIGNER_ACCENT.accent
  if (style.theme === 'free-human') return FREE_HUMAN_ACCENT.accent
  if (style.theme === 'new-world') return NEW_WORLD_ACCENTS.tide.accent
  return style.theme === 'bold' ? MENSWORK_PALETTE.teal : style.theme === 'wildheart' ? WILDHEART_PALETTE.violet : typeDefault
}
