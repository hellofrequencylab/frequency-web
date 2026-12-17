// WHAT THE CREATE A SPACE PREVIEW SHOWS. PURE: builder state in, the words and pictures of the preview out.
//
// The goals come from WIZARD_INTENTS (lib/spaces/create-wizard.ts), the one list the signed-in builder also
// reads; this file adds only what the preview needs per goal (its noun, the offer card, the button verb and the
// italic second line). The kit list, labels and one-line pitches come from WIZARD_THEMES. Nothing here is a
// second copy of a theme: colors and shape come from lib/theme/preview-tokens.ts.

import { WIZARD_INTENTS, WIZARD_THEMES } from '@/lib/spaces/create-wizard'
import type { MegaThemeId } from '@/lib/theme/mega-theme'
import { MEGA_SURFACES } from '@/lib/theme/mega-surfaces'
import { NETWORK_KIT_SCHEMES, NETWORK_KIT_SCHEME_ORDER } from '@/lib/theme/network-kit'
import { TEMPLE_KIT_PROFILES } from '@/lib/theme/temple-kit'
import { FREE_HUMAN_PROFILES } from '@/lib/theme/free-human'
import { SERVICES_ACCENTS } from '@/lib/theme/services'
import { NEW_WORLD_ACCENTS } from '@/lib/theme/new-world'
import { CYBERWITCH_ACCENTS } from '@/lib/theme/cyberwitch'
import { MINDLESS_ACCENTS } from '@/lib/theme/mindless'
import { AIDEN_TYACK_ACCENTS } from '@/lib/theme/aiden-tyack'
import { CRAFTSMAN_ACCENTS } from '@/lib/theme/craftsman'
import { JUV_ACCENTS } from '@/lib/theme/jack-up-the-vibe'
import { WILDHEART_PALETTE, WILDHEART_SEASONS } from '@/lib/theme/wildheart'
import { MENSWORK_PALETTE, MENSWORK_SEASONS, MENSWORK_SEASON_INFO } from '@/lib/theme/menswork'
import { DANIEL_TYACK_INKS } from '@/lib/theme/daniel-tyack'
import { COPPER_ARMORY_ACCENTS } from '@/lib/theme/copper-armory'
import { ALLOY_METALS } from '@/lib/theme/alloy'
import { MELD_ACCENTS } from '@/lib/theme/meld'
import { COWORK_ACCENT_LIST } from '@/lib/theme/cowork'
import { HOF_ACCENTS } from '@/lib/theme/hearts-on-fire'
import { CT_ACCENTS } from '@/lib/theme/celestial-table'
import { CELESTIAL_ACCENTS } from '@/lib/theme/celestial'
import { SHEAR_ACCENTS } from '@/lib/theme/shear'
import { BOUTIQUE_ACCENTS } from '@/lib/theme/boutique'
import { TRAVEL_ACCENTS } from '@/lib/theme/travel'
import { PREVIEW_KIT_ORDER } from '@/lib/theme/preview-tokens'
import { SITE_THEME_DEFS } from '@/lib/theme/site-style'
import { THEME_LIBRARY } from '@/lib/themes/library'

// Honey's library path (lib/sites/free-human-photos.ts freeHumanPhotoSrc), kept here so the preview never loads the photo table JSON.
const freeHumanPhotoSrc = (name: string): string => (name.startsWith('fq-') ? `/brand/frequency/photos/${name.slice(3)}.jpg` : `/sites/free-human/photos/${name}.webp`)

type IntentId = (typeof WIZARD_INTENTS)[number]['id']

interface IntentLook {
  icon: string
  noun: string
  offer: { t: string; s: string }
  cta: string
  em: string
}

/** The preview's side of each goal. Keyed by the wizard's own ids, so a new goal there fails typecheck here. */
export const INTENT_LOOK: Record<IntentId, IntentLook> = {
  bookings: { icon: 'clock', noun: 'sessions', offer: { t: 'Book a session', s: '1:1 · 60 min' }, cta: 'Book', em: 'by appointment.' },
  classes: { icon: 'membership', noun: 'classes', offer: { t: 'Weekly class', s: 'Members and drop-ins' }, cta: 'Join', em: 'every week.' },
  programs: { icon: 'program', noun: 'programs', offer: { t: 'Six-week program', s: 'Next round soon' }, cta: 'Enroll', em: 'start to finish.' },
  events: { icon: 'event', noun: 'gatherings', offer: { t: 'Next gathering', s: 'Tickets · RSVP' }, cta: 'RSVP', em: 'together.' },
  products: { icon: 'tag', noun: 'a shop', offer: { t: 'Shop', s: 'New this season' }, cta: 'Shop', em: 'made by hand.' },
  community: { icon: 'circle', noun: 'circles', offer: { t: 'Join the Circle', s: 'A small group that meets' }, cta: 'Join', em: 'with your people.' },
  email: { icon: 'message', noun: 'a newsletter', offer: { t: 'Newsletter', s: 'Once a month' }, cta: 'Subscribe', em: 'in your inbox.' },
  donations: { icon: 'giveback', noun: 'giving', offer: { t: 'Give', s: 'Support the work' }, cta: 'Give', em: 'for the work.' },
}

const FALLBACK_OFFERS: readonly IntentId[] = ['events', 'bookings', 'community']
/** The handle the builder shows before there is a name (lib/create-space/builder.ts handleOf). The address bar reads it as "businessname". */
const SAMPLE_HANDLE = 'yourspace'
const FALLBACK_EM = 'start to finish.'
const FALLBACK_EYEBROW = 'A Space on Frequency'
const FALLBACK_TAGLINE = 'Gatherings, sessions and your people, all in one place.'

export interface KitImagery {
  hero: string
  heroPos: string
  portrait: string
  portraitPos: string
  strip: readonly [string, string, string]
  nav1: string
  cta2: string
  /** Cover pictures the Photos step offers (slot s0 is the hero). A kit without its own library offers the gathering photos. */
  covers: readonly string[]
  /** Host portraits the Photos step offers (slot s0 is the portrait). */
  portraits: readonly string[]
}

const DESIGNER_PHOTO = (name: string) => `/sites/designer/photos/${name}.webp`
const FREQUENCY_PHOTO = (n: 1 | 2 | 3) => `/create-a-space/photos/pain-${n}.jpg`
const NETWORK_PHOTO = (n: string) => `/sites/network-kit/photos/photo-${n}.jpg`
const TEMPLE_KIT_PHOTO = (n: string) => `/sites/temple-kit/photos/photo-${n}.jpg`
const NOCTURNE_PHOTO = (name: string) => `/sites/midnight/photos/${name}.jpg`
const NEW_WORLD_PHOTO = (name: string) => `/sites/new-world/photos/${name}.webp`
const CYBERWITCH_PHOTO = (name: string) => `/sites/cyberwitch/photos/${name}.jpg`
const MINDLESS_PHOTO = (name: string) => `/sites/mindless/photos/${name}.jpg`
const AIDEN_TYACK_PHOTO = (name: string) => `/sites/aiden-tyack/photos/${name}.webp`
const CRAFTSMAN_PHOTO = (name: string) => `/sites/craftsman/photos/${name}.webp`
const JUV_PHOTO = (name: string) => `/sites/jack-up-the-vibe/photos/${name}.webp`
const TRAVEL_PHOTO = (name: string) => `/sites/travel/photos/${name}.webp`
const FREE_HUMAN_PHOTO = (name: string) => freeHumanPhotoSrc(name)
const WILDHEART_PHOTO = (name: string) => `/brand/wildheart/photos/${name}.jpg`

const FREQUENCY_IMAGERY: KitImagery = {
  hero: FREQUENCY_PHOTO(2), heroPos: 'center', portrait: FREQUENCY_PHOTO(1), portraitPos: 'center',
  strip: [FREQUENCY_PHOTO(1), FREQUENCY_PHOTO(3), FREQUENCY_PHOTO(2)], nav1: 'Offerings', cta2: 'Learn more',
  covers: [FREQUENCY_PHOTO(2), FREQUENCY_PHOTO(1), FREQUENCY_PHOTO(3)], portraits: [FREQUENCY_PHOTO(1)],
}

/** Each kit's sample pictures. A kit with a library of its own wears it; the rest wear the gathering photography
 *  until theirs arrives. A Space's uploads replace these in the setup walk. */
const KIT_IMAGERY: Record<MegaThemeId, KitImagery> = {
  // New World's own gathering library (lib/sites/new-world-photos.json, LIVE-2060): the beach is its hero.
  'new-world': {
    hero: NEW_WORLD_PHOTO('beach-joy'), heroPos: 'center 40%', portrait: NEW_WORLD_PHOTO('group-hug'), portraitPos: 'center 30%',
    strip: [NEW_WORLD_PHOTO('circle-sunrise'), NEW_WORLD_PHOTO('hands-up'), NEW_WORLD_PHOTO('fire-circle')], nav1: "What's happening", cta2: 'Come along',
    covers: [NEW_WORLD_PHOTO('beach-joy'), NEW_WORLD_PHOTO('circle-sunrise'), NEW_WORLD_PHOTO('hands-up'), NEW_WORLD_PHOTO('fire-circle'), NEW_WORLD_PHOTO('garden-picnic')],
    portraits: [NEW_WORLD_PHOTO('group-hug'), NEW_WORLD_PHOTO('cafe-table')],
  },
  // Services wears its own hero (the window washer, the theme's hero everywhere), and New World people-at-work pictures for the rest.
  services: {
    hero: '/sites/services/hero-squeegee.webp', heroPos: 'center 45%', portrait: NEW_WORLD_PHOTO('workshop-table'), portraitPos: 'center 30%',
    strip: [NEW_WORLD_PHOTO('cafe-table'), NEW_WORLD_PHOTO('backyard-class'), NEW_WORLD_PHOTO('beach-gong')], nav1: 'Services', cta2: 'See prices',
    covers: [NEW_WORLD_PHOTO('backyard-class'), NEW_WORLD_PHOTO('beach-gong'), NEW_WORLD_PHOTO('cafe-table'), NEW_WORLD_PHOTO('workshop-table')],
    portraits: [NEW_WORLD_PHOTO('workshop-table'), NEW_WORLD_PHOTO('cafe-table')],
  },
  // Free Human's own library (lib/sites/free-human-home.ts wears the same files): the walking virgin is its hero, the
  // founder its portrait.
  'free-human': {
    hero: FREE_HUMAN_PHOTO('fq-boc-circle-sunset'), heroPos: 'center 20%', portrait: FREE_HUMAN_PHOTO('fq-day-meditation-circle'), portraitPos: 'center 30%',
    strip: [FREE_HUMAN_PHOTO('fq-day-park-yoga'), FREE_HUMAN_PHOTO('light-sun'), FREE_HUMAN_PHOTO('light-floating-candles')], nav1: 'Program', cta2: 'See the program',
    covers: [FREE_HUMAN_PHOTO('fq-boc-circle-sunset'), FREE_HUMAN_PHOTO('fq-day-park-yoga'), FREE_HUMAN_PHOTO('light-sun'), FREE_HUMAN_PHOTO('light-floating-candles'), FREE_HUMAN_PHOTO('light-lanterns')],
    portraits: [FREE_HUMAN_PHOTO('fq-day-meditation-circle'), FREE_HUMAN_PHOTO('light-honey-dipper')],
  },
  // CyberWitch's own pictures (the zip's assets/imagery): the sprayed hero is its hero, the founder its portrait. The Hex pair is the
  // default; kitImagery(kit, accentAt) swaps in the picked neon's pair.
  cyberwitch: {
    hero: CYBERWITCH_PHOTO('hero-hex'), heroPos: 'center 40%', portrait: CYBERWITCH_PHOTO('founder-hex'), portraitPos: 'center 30%',
    strip: [CYBERWITCH_PHOTO('story'), CYBERWITCH_PHOTO('hero-ice'), CYBERWITCH_PHOTO('hero-absinthe')], nav1: 'Work with me', cta2: 'See the work',
    covers: [CYBERWITCH_PHOTO('hero-hex'), CYBERWITCH_PHOTO('story'), CYBERWITCH_PHOTO('hero-ice'), CYBERWITCH_PHOTO('hero-blood')],
    portraits: [CYBERWITCH_PHOTO('founder-hex'), CYBERWITCH_PHOTO('founder-ice')],
  },
  // Mindless's own pictures (the design system's Imagery): the yellow arms-up circle is its hero, a guide on the cushion its portrait.
  // The paint photos follow the accent; the rest are ink mono.
  mindless: {
    hero: '/sites/mindless/blob.jpg', heroPos: '50% 50%', portrait: MINDLESS_PHOTO('guide-mono'), portraitPos: '50% 22%',
    strip: [MINDLESS_PHOTO('circle-mono'), MINDLESS_PHOTO('firepit-mono'), MINDLESS_PHOTO('rooftop-mono')], nav1: 'Circles', cta2: 'Start the program',
    covers: [MINDLESS_PHOTO('hero-yellow'), MINDLESS_PHOTO('circle-mono'), MINDLESS_PHOTO('sunset-mono'), MINDLESS_PHOTO('beach-mono')],
    portraits: [MINDLESS_PHOTO('guide-mono'), MINDLESS_PHOTO('small-mono')],
  },
  // Aiden Tyack's stand-ins (the handoff's assets/photos), private to aidentyack.com: never on the public builder (PREVIEW_KIT_ORDER).
  'aiden-tyack': {
    hero: AIDEN_TYACK_PHOTO('riders-on-coast-road'), heroPos: 'center 55%', portrait: AIDEN_TYACK_PHOTO('rider-portrait'), portraitPos: 'center 25%',
    strip: [AIDEN_TYACK_PHOTO('belt-tan-brass-buckle'), AIDEN_TYACK_PHOTO('cuff-tan-brass-stud'), AIDEN_TYACK_PHOTO('bracelet-double-wrap-tan')], nav1: 'Shop', cta2: 'See the work',
    covers: [AIDEN_TYACK_PHOTO('belt-tan-coiled-studs'), AIDEN_TYACK_PHOTO('motorcycles-at-sunset'), AIDEN_TYACK_PHOTO('friends-at-sunset'), AIDEN_TYACK_PHOTO('rider-on-beach')],
    portraits: [AIDEN_TYACK_PHOTO('rider-portrait'), AIDEN_TYACK_PHOTO('rider-on-beach')],
  },
  // Craftsman's generic workshop pictures (public/sites/craftsman, generated for the theme): no client's photos or products.
  craftsman: {
    hero: CRAFTSMAN_PHOTO('workshop-bench'), heroPos: 'center', portrait: CRAFTSMAN_PHOTO('maker-in-the-forest'), portraitPos: 'center 30%',
    strip: [CRAFTSMAN_PHOTO('belt-tan-brass-buckle'), CRAFTSMAN_PHOTO('cuffs-tan-and-brown'), CRAFTSMAN_PHOTO('wallet-chestnut-bifold')], nav1: 'Shop', cta2: 'See the work',
    covers: [CRAFTSMAN_PHOTO('hands-stitching-a-strap'), CRAFTSMAN_PHOTO('tote-waxed-canvas'), CRAFTSMAN_PHOTO('journal-and-walnut-bowl'), CRAFTSMAN_PHOTO('walk-through-the-redwoods')],
    portraits: [CRAFTSMAN_PHOTO('maker-in-the-forest'), CRAFTSMAN_PHOTO('walk-through-the-redwoods')],
  },
  // Travel's starter pictures (the design export's assets/photos, the owner's own generated set): a cove, the long table, the fire,
  // a room and the host.
  travel: {
    hero: TRAVEL_PHOTO('cove'), heroPos: 'center', portrait: TRAVEL_PHOTO('host'), portraitPos: 'center 30%',
    strip: [TRAVEL_PHOTO('table'), TRAVEL_PHOTO('fire'), TRAVEL_PHOTO('room')], nav1: 'Trips', cta2: 'Talk first',
    covers: [TRAVEL_PHOTO('cove'), TRAVEL_PHOTO('table'), TRAVEL_PHOTO('fire'), TRAVEL_PHOTO('room')],
    portraits: [TRAVEL_PHOTO('host')],
  },
  // Jack Up the Vibe's own pictures (the handoff's assets), private to its Space: never on the public builder (PREVIEW_KIT_ORDER).
  'jack-up-the-vibe': {
    hero: JUV_PHOTO('jack-at-his-table-with-forks'), heroPos: 'center 30%', portrait: JUV_PHOTO('jack-portrait'), portraitPos: 'center 25%',
    strip: [JUV_PHOTO('tuning-forks-in-canvas-roll'), JUV_PHOTO('frozen-water-apparatus'), JUV_PHOTO('frozen-water-after-session')], nav1: 'Sessions', cta2: 'How it works',
    covers: [JUV_PHOTO('tuning-forks-in-canvas-roll-wide'), JUV_PHOTO('jack-at-his-table-with-forks'), JUV_PHOTO('frozen-water-apparatus'), JUV_PHOTO('frozen-water-before-session')],
    portraits: [JUV_PHOTO('jack-portrait'), JUV_PHOTO('jack-portrait-round')],
  },
  designer: {
    hero: DESIGNER_PHOTO('dz-designer-kitchen-hero'), heroPos: '38% center',
    portrait: DESIGNER_PHOTO('dz-portrait-01'), portraitPos: '48% 30%',
    strip: [DESIGNER_PHOTO('dz-house-front'), DESIGNER_PHOTO('dz-kitchen-island'), DESIGNER_PHOTO('dz-designer-sofa')],
    nav1: 'Portfolio', cta2: 'View work',
    covers: [DESIGNER_PHOTO('dz-designer-kitchen-hero'), DESIGNER_PHOTO('dz-courtyard-arch'), DESIGNER_PHOTO('dz-house-front'), DESIGNER_PHOTO('dz-kitchen-island'), DESIGNER_PHOTO('dz-designer-sofa')],
    portraits: [DESIGNER_PHOTO('dz-portrait-01'), DESIGNER_PHOTO('dz-portrait-02')],
  },
  // Nocturne's own seven monochrome pictures (lib/sites/midnight-home.ts wears the same files): the ribs are its hero. It has no
  // portrait photography, so the host portrait stays the gathering photo.
  midnight: {
    hero: NOCTURNE_PHOTO('industrial-ribs'), heroPos: 'center', portrait: FREQUENCY_PHOTO(1), portraitPos: 'center',
    strip: [NOCTURNE_PHOTO('nature-dunes'), NOCTURNE_PHOTO('nature-fern'), NOCTURNE_PHOTO('industrial-blades')], nav1: 'Offerings', cta2: 'Learn more',
    covers: [NOCTURNE_PHOTO('industrial-ribs'), NOCTURNE_PHOTO('industrial-panel'), NOCTURNE_PHOTO('industrial-blades'), NOCTURNE_PHOTO('nature-dunes'), NOCTURNE_PHOTO('nature-fern'), NOCTURNE_PHOTO('nature-grain'), NOCTURNE_PHOTO('nature-palm')],
    portraits: [FREQUENCY_PHOTO(1)],
  },
  // The Network kit's own library (lib/sites/network-kit-home.ts wears the same photos): the huddle is its hero.
  'network-kit': {
    hero: NETWORK_PHOTO('03'), heroPos: 'center 30%', portrait: NETWORK_PHOTO('04'), portraitPos: '60% 20%',
    strip: [NETWORK_PHOTO('01'), NETWORK_PHOTO('06'), NETWORK_PHOTO('11')], nav1: 'Meetups', cta2: 'How it works',
    covers: [NETWORK_PHOTO('03'), NETWORK_PHOTO('01'), NETWORK_PHOTO('06'), NETWORK_PHOTO('11'), NETWORK_PHOTO('10')],
    portraits: [NETWORK_PHOTO('04'), NETWORK_PHOTO('09')],
  },
  network: FREQUENCY_IMAGERY,
  temple: FREQUENCY_IMAGERY,
  // The Temple kit's own library (lib/sites/temple-kit-home.ts wears the same photos): the pool temple is its hero.
  'temple-kit': {
    hero: TEMPLE_KIT_PHOTO('02'), heroPos: 'center 60%', portrait: TEMPLE_KIT_PHOTO('11'), portraitPos: 'center 40%',
    strip: [TEMPLE_KIT_PHOTO('10'), TEMPLE_KIT_PHOTO('05'), TEMPLE_KIT_PHOTO('13')], nav1: 'Retreats', cta2: 'See the space',
    covers: [TEMPLE_KIT_PHOTO('02'), TEMPLE_KIT_PHOTO('10'), TEMPLE_KIT_PHOTO('11'), TEMPLE_KIT_PHOTO('05'), TEMPLE_KIT_PHOTO('13')],
    portraits: [TEMPLE_KIT_PHOTO('11'), TEMPLE_KIT_PHOTO('13')],
  },
  // Bold has no library of its own yet (the Hearts on Fire photos belong to that program), so it wears the gathering photos.
  // Bold has no library of its own yet; it wears New World's outdoor groups until the owner supplies one (the design page's beach group).
  bold: {
    hero: NEW_WORLD_PHOTO('beach-joy'), heroPos: 'center 40%', portrait: NEW_WORLD_PHOTO('hands-up'), portraitPos: 'center 30%',
    strip: [NEW_WORLD_PHOTO('circle-sunrise'), NEW_WORLD_PHOTO('hands-up'), NEW_WORLD_PHOTO('fire-circle')], nav1: 'Offerings', cta2: 'Learn more',
    covers: [NEW_WORLD_PHOTO('beach-joy'), NEW_WORLD_PHOTO('circle-sunrise'), NEW_WORLD_PHOTO('hands-up'), NEW_WORLD_PHOTO('fire-circle')],
    portraits: [NEW_WORLD_PHOTO('hands-up'), NEW_WORLD_PHOTO('group-hug')],
  },
  // Wildheart's own five pictures from the revised design system (the theme's blocks wear the same files). It has no
  // portrait photography, so the host portrait stays the gathering photo, as Nocturne's does.
  wildheart: {
    hero: WILDHEART_PHOTO('sisters-shore'), heroPos: 'center 30%', portrait: WILDHEART_PHOTO('huddle'), portraitPos: 'center 30%',
    strip: [WILDHEART_PHOTO('cacao-circle'), WILDHEART_PHOTO('hands-together'), WILDHEART_PHOTO('huddle')], nav1: 'Gatherings', cta2: 'Come along',
    covers: [WILDHEART_PHOTO('sisters-shore'), WILDHEART_PHOTO('huddle'), WILDHEART_PHOTO('cacao-circle'), WILDHEART_PHOTO('hands-together'), WILDHEART_PHOTO('forest-witch')],
    portraits: [WILDHEART_PHOTO('huddle'), WILDHEART_PHOTO('forest-witch')],
  },
  frequency: FREQUENCY_IMAGERY,
  // Private owner preview uses Frequency's approved Daniel portrait until the design archive's photo library is integrated.
  'daniel-tyack': {
    hero: '/brand/frequency/photos/daniel-tyack.jpg', heroPos: 'center 30%', portrait: '/brand/frequency/photos/guide-daniel-tyack.jpg', portraitPos: 'center 25%',
    strip: ['/brand/frequency/photos/daniel-tyack.jpg', '/brand/frequency/photos/guide-daniel-tyack.jpg', '/brand/frequency/photos/daniel-tyack.jpg'], nav1: 'Work', cta2: 'Explore',
    covers: ['/brand/frequency/photos/daniel-tyack.jpg', '/brand/frequency/photos/guide-daniel-tyack.jpg'], portraits: ['/brand/frequency/photos/guide-daniel-tyack.jpg'],
  },
  // Private: the Hearts on Fire export's own photographs (public/sites/hearts-on-fire/photos).
  'hearts-on-fire': {
    hero: '/sites/hearts-on-fire/photos/circle-fire-night.jpg', heroPos: 'center', portrait: '/sites/hearts-on-fire/photos/daniel-tyack.jpg', portraitPos: 'center 30%',
    strip: ['/sites/hearts-on-fire/photos/circle-fire-day.jpg', '/sites/hearts-on-fire/photos/conversation-bw.jpg', '/sites/hearts-on-fire/photos/ridgeline-dusk.jpg'], nav1: 'The program', cta2: 'Find a circle',
    covers: ['/sites/hearts-on-fire/photos/circle-fire-night.jpg', '/sites/hearts-on-fire/photos/desert-retreat.jpg'], portraits: ['/sites/hearts-on-fire/photos/daniel-tyack.jpg'],
  },
  // Private: The Celestial Table export's own photographs (public/sites/celestial-table/photos).
  'celestial-table': {
    hero: '/sites/celestial-table/photos/solstice-table.jpg', heroPos: 'center', portrait: '/sites/celestial-table/photos/conversation-table.jpg', portraitPos: 'center 35%',
    strip: ['/sites/celestial-table/photos/bread-pass.jpg', '/sites/celestial-table/photos/candles-table.jpg', '/sites/celestial-table/photos/conversation-table.jpg'], nav1: 'The feasts', cta2: 'Save a seat',
    covers: ['/sites/celestial-table/photos/solstice-table.jpg', '/sites/celestial-table/photos/bread-pass.jpg'], portraits: ['/sites/celestial-table/photos/conversation-table.jpg'],
  },
  // Celestial (public twin of The Celestial Table): the same ten generated table photographs (owner 2026-12-16 card: reuse them),
  // with neutral labels.
  celestial: {
    hero: '/sites/celestial-table/photos/solstice-table.jpg', heroPos: 'center', portrait: '/sites/celestial-table/photos/conversation-table.jpg', portraitPos: 'center 35%',
    strip: ['/sites/celestial-table/photos/bread-pass.jpg', '/sites/celestial-table/photos/candles-table.jpg', '/sites/celestial-table/photos/conversation-table.jpg'], nav1: 'Gatherings', cta2: 'Save a seat',
    covers: ['/sites/celestial-table/photos/spring-garden.jpg', '/sites/celestial-table/photos/summer-sunset.jpg'], portraits: ['/sites/celestial-table/photos/conversation-table.jpg'],
  },
  // Private: the Shear Karma design system's own photographs (public/sites/shear/photos), never on the public builder.
  shear: {
    hero: '/sites/shear/photos/hero-knit-portrait.webp', heroPos: '30% 30%', portrait: '/sites/shear/photos/golden-hour-profile.webp', portraitPos: 'center 30%',
    strip: ['/sites/shear/photos/golden-hour-profile.webp', '/sites/shear/photos/leaf-blades.webp', '/sites/shear/photos/hero-knit-portrait.webp'], nav1: 'Services', cta2: 'Our story',
    covers: ['/sites/shear/photos/hero-knit-portrait.webp', '/sites/shear/photos/leaf-blades.webp'], portraits: ['/sites/shear/photos/golden-hour-profile.webp'],
  },
  // Boutique (public): its own free-licence photographs (a quiet spa bath, massage hands, fern leaves; see lib/sites/kits/boutique-site.ts), never Shear Karma's photographs (owner 2026-12-17).
  boutique: {
    hero: '/sites/boutique/photos/linen-arch-light.webp', heroPos: '50% 45%', portrait: '/sites/boutique/photos/sage-sprig.webp', portraitPos: 'center 40%',
    strip: ['/sites/boutique/photos/sage-sprig.webp', '/sites/boutique/photos/leaf-blades.webp', '/sites/boutique/photos/linen-arch-light.webp'], nav1: 'Services', cta2: 'Our story',
    covers: ['/sites/boutique/photos/linen-arch-light.webp', '/sites/boutique/photos/leaf-blades.webp'], portraits: ['/sites/boutique/photos/sage-sprig.webp'],
  },
  // Co-Work (public): the five drawings it shares with Meld (public/sites/cowork/illustrations, from the Meld export), and no
  // logo or photograph of any real group: a Space's own pictures replace them.
  cowork: {
    hero: '/sites/cowork/illustrations/circle-table.svg', heroPos: 'center', portrait: '/sites/cowork/illustrations/lesson.svg', portraitPos: 'center',
    strip: ['/sites/cowork/illustrations/focus.svg', '/sites/cowork/illustrations/lesson.svg', '/sites/cowork/illustrations/ask-round.svg'], nav1: 'Ways to meet', cta2: 'Find a table',
    covers: ['/sites/cowork/illustrations/circle-table.svg', '/sites/cowork/illustrations/venue.svg'], portraits: ['/sites/cowork/illustrations/lesson.svg'],
  },
  // Private: Meld's own drawings (public/sites/meld/illustrations, the design export). Meld draws no photographs of people.
  meld: {
    hero: '/sites/meld/illustrations/circle-table.svg', heroPos: 'center', portrait: '/sites/meld/logos/meld-avatar-sand.svg', portraitPos: 'center',
    strip: ['/sites/meld/illustrations/focus.svg', '/sites/meld/illustrations/lesson.svg', '/sites/meld/illustrations/ask-round.svg'], nav1: 'Ways to meet', cta2: 'Find a Circle',
    covers: ['/sites/meld/illustrations/circle-table.svg', '/sites/meld/illustrations/venue.svg'], portraits: ['/sites/meld/logos/meld-avatar-sand.svg'],
  },
  // Alloy's own sample pictures (public/sites/alloy/samples), drawn for the theme, never a real maker's photographs.
  alloy: {
    hero: '/sites/alloy/samples/candles.webp', heroPos: 'center', portrait: '/sites/alloy/samples/engraving-silver.webp', portraitPos: 'center 40%',
    strip: ['/sites/alloy/samples/knife.webp', '/sites/alloy/samples/grimoire.webp', '/sites/alloy/samples/bottle.webp'], nav1: 'Shop', cta2: 'See the pieces',
    covers: ['/sites/alloy/samples/candles.webp', '/sites/alloy/samples/bench.webp', '/sites/alloy/samples/knife.webp', '/sites/alloy/samples/grimoire.webp', '/sites/alloy/samples/bottle.webp', '/sites/alloy/samples/gilding-ceramic.webp'], portraits: ['/sites/alloy/samples/engraving-silver.webp'],
  },
  // Private: the Armory's own photographs of its work (public/sites/copper-armory/products), from the design export.
  'copper-armory': {
    hero: '/sites/copper-armory/products/twin-spiral-table.webp', heroPos: 'center', portrait: '/sites/copper-armory/products/hand-spiral-worn.webp', portraitPos: 'center 40%',
    strip: ['/sites/copper-armory/products/triple-spiral-ring-table.webp', '/sites/copper-armory/products/infinity-ring-worn.webp', '/sites/copper-armory/products/spiral-pendant-grass.webp'], nav1: 'Shop', cta2: 'Explore',
    covers: ['/sites/copper-armory/products/twin-spiral-table.webp', '/sites/copper-armory/products/spiral-pendant-grass.webp'], portraits: ['/sites/copper-armory/products/hand-spiral-worn.webp'],
  },
}

/** Every kit's pictures: a kit with its own library never borrows another's. */
export function kitImagery(kit: MegaThemeId, accentAt?: number): KitImagery {
  const base = KIT_IMAGERY[kit]
  if (kit === 'mindless' && accentAt !== undefined) {
    // Mindless's paint photos are treated in each accent: the picked accent's hero leads.
    const id = (Object.keys(MINDLESS_ACCENTS) as (keyof typeof MINDLESS_ACCENTS)[])[accentAt]
    if (!id) return base
    const hero = MINDLESS_PHOTO(`hero-${id}`)
    return { ...base, hero, covers: [hero, ...base.covers.slice(1)] }
  }
  if (kit !== 'cyberwitch' || accentAt === undefined) return base
  // CyberWitch's hero and founder are shot in each neon: the picked accent's pair leads, the rest of the library follows.
  const id = (Object.keys(CYBERWITCH_ACCENTS) as (keyof typeof CYBERWITCH_ACCENTS)[])[accentAt]
  if (!id) return base
  const hero = CYBERWITCH_PHOTO(`hero-${id}`)
  const portrait = CYBERWITCH_PHOTO(`founder-${id}`)
  return {
    ...base, hero, portrait,
    // The offer strip in the same neon: the story, the founder, the wall.
    strip: [CYBERWITCH_PHOTO('story'), portrait, hero],
    covers: [hero, ...base.covers.filter((c) => c !== hero && c !== base.hero)],
    portraits: [portrait, ...base.portraits.filter((c) => c !== portrait && c !== base.portrait)],
  }
}
/** Every kit's accents are its own: no kit falls back to another kit's family (Daniel, 2026-11-03). */
export const kitAccents = (kit: MegaThemeId): readonly PreviewAccent[] => KIT_ACCENT_LISTS[kit]

/** The hex a kit's accent choice stands for, as the launch hold carries it (lib/launch/carry.ts `accent`, the place in the
 *  kit's list as digits). Null when the kit or the place is not one of ours, so a hand-edited hold writes no colour. */
export function kitAccentFill(kit: unknown, at: unknown): string | null {
  if (typeof kit !== 'string' || !isPreviewKit(kit)) return null
  const n = typeof at === 'string' && /^\d{1,2}$/.test(at) ? Number(at) : typeof at === 'number' ? at : NaN
  const fill = Number.isInteger(n) ? kitAccents(kit)[n]?.fill : undefined
  return fill && /^#[0-9a-fA-F]{6}$/.test(fill) ? fill : null
}

/** The place in a kit's accent list an address names (`?accent=` from a Theme Kit page's Use button): the accent's name
 *  (`absinthe`) or its hex, any case. Null when the kit or the accent is not one of ours, so the builder keeps its default. */
export function kitAccentIndex(kit: unknown, accent: unknown): number | null {
  if (typeof kit !== 'string' || !isPreviewKit(kit) || typeof accent !== 'string') return null
  const want = accent.trim().toLowerCase().replace(/^%23/, '#')
  if (!want || want.length > 40) return null
  const at = kitAccents(kit).findIndex((a) => a.name.toLowerCase() === want || a.fill.toLowerCase() === want || a.fill.toLowerCase() === `#${want}`)
  return at >= 0 ? at : null
}

interface PreviewAccent {
  name: string
  fill: string
  /** The 4.5:1 step for accent used as text on a light ground; null when the fill already reads. */
  text: string | null
}

/** The accents each kit offers, first = the kit's own. The violets of Nocturne and Wildheart are read from their palettes, never restated here (LIVE-962). Designer's six are verified against the Designer
 *  handoff; the others are the kit's family as the prototype listed it. */
/** The audience profiles whose accents differ, in the kit's order; the ones that only repeat an earlier hex are left out. */
const distinctProfiles = <K extends string>(profiles: Record<K, { label: string; accent: string; text: string }>, order: readonly K[]): PreviewAccent[] => {
  const seen = new Set<string>()
  return order.flatMap((k) => {
    const p = profiles[k]
    if (seen.has(p.accent.toUpperCase())) return []
    seen.add(p.accent.toUpperCase())
    return [{ name: p.label, fill: p.accent, text: p.text === p.accent ? null : p.text }]
  })
}

const KIT_ACCENTS: Record<MegaThemeId, readonly PreviewAccent[]> = {
  meld: MELD_ACCENTS.map((a) => ({ name: a.label, fill: a.accent, text: a.text })),
  cowork: COWORK_ACCENT_LIST.map((a) => ({ name: a.label, fill: a.accent, text: a.on === '#FFFFFF' ? null : '#2A1F1A' })),
  'hearts-on-fire': HOF_ACCENTS.map((a) => ({ name: a.label, fill: a.accent, text: a.text })),
  'celestial-table': CT_ACCENTS.map((a) => ({ name: a.label, fill: a.accent, text: a.text })),
  celestial: CELESTIAL_ACCENTS.map((a) => ({ name: a.label, fill: a.accent, text: a.text })),
  // Shear's three families (lib/theme/shear.ts), Sage first, on the Linen register.
  shear: (Object.keys(SHEAR_ACCENTS) as (keyof typeof SHEAR_ACCENTS)[]).map((id) => ({ name: SHEAR_ACCENTS[id].label, fill: SHEAR_ACCENTS[id].day.accent, text: SHEAR_ACCENTS[id].day.text === SHEAR_ACCENTS[id].day.accent ? null : SHEAR_ACCENTS[id].day.text })),
  boutique: (Object.keys(BOUTIQUE_ACCENTS) as (keyof typeof BOUTIQUE_ACCENTS)[]).map((id) => ({ name: BOUTIQUE_ACCENTS[id].label, fill: BOUTIQUE_ACCENTS[id].day.accent, text: BOUTIQUE_ACCENTS[id].day.text === BOUTIQUE_ACCENTS[id].day.accent ? null : BOUTIQUE_ACCENTS[id].day.text })),
  'copper-armory': COPPER_ARMORY_ACCENTS.map((a) => ({ name: a.label, fill: a.accent, text: a.text })),
  travel: TRAVEL_ACCENTS.map((a) => ({ name: a.label, fill: a.accent, text: a.text })),
  // Alloy's four metals (lib/theme/alloy.ts), Gold first.
  alloy: ALLOY_METALS.map((m) => ({ name: m.label, fill: m.accent, text: m.text })),
  'daniel-tyack': [
    { name: DANIEL_TYACK_INKS.hibiscus.label, fill: DANIEL_TYACK_INKS.hibiscus.accent, text: null },
    { name: DANIEL_TYACK_INKS.lagoon.label, fill: DANIEL_TYACK_INKS.lagoon.accent, text: DANIEL_TYACK_INKS.lagoon.text },
    { name: DANIEL_TYACK_INKS.plumeria.label, fill: DANIEL_TYACK_INKS.plumeria.accent, text: DANIEL_TYACK_INKS.plumeria.text },
  ],
  designer: [
    { name: 'Ochre', fill: '#D3A03F', text: '#9A6C1C' }, { name: 'Terracotta', fill: '#A65A3A', text: '#874429' },
    { name: 'Sage', fill: '#4E6E71', text: '#4E6E71' }, { name: 'Walnut', fill: '#5A4533', text: '#5A4533' },
    { name: 'Olive', fill: '#6F7A3E', text: '#58622F' }, { name: 'Zellige teal', fill: '#2F7F7A', text: '#25655F' },
  ],
  midnight: [
    { name: 'Violet', fill: MEGA_SURFACES.midnight?.accent.accent ?? '#8FB8FF', text: null }, { name: 'Moon blue', fill: '#8FB8FF', text: null },
    { name: 'Candle', fill: '#E8C27A', text: null }, { name: 'Rose', fill: '#F2A0B8', text: null },
  ],
  // The kit's four schemes, Marigold (its default) first, read from the one token module so the preview, the website
  // and the Space agree on the hex (Daniel, 2026-11-03: the preview showed generic accents, not the Network kit's).
  'network-kit': NETWORK_KIT_SCHEME_ORDER.map((id) => ({ name: NETWORK_KIT_SCHEMES[id].label, fill: NETWORK_KIT_SCHEMES[id].accent, text: NETWORK_KIT_SCHEMES[id].accentText })),
  network: [],
  temple: [
    { name: 'Clay', fill: '#B5643C', text: null }, { name: 'Ochre', fill: '#9C7130', text: null },
    { name: 'Sage', fill: '#6F7D5A', text: null }, { name: 'Madder', fill: '#9C4F4F', text: null },
  ],
  // The Temple kit's audience profiles (lib/theme/temple-kit.ts), Temple's clay first: six families, the repeats dropped.
  'temple-kit': distinctProfiles(TEMPLE_KIT_PROFILES, ['general', 'coaches', 'studios', 'hosts', 'markets', 'faith']),
  // Free Human's profiles (lib/theme/free-human.ts), the madder first.
  'free-human': distinctProfiles(FREE_HUMAN_PROFILES, ['general', 'coaches', 'creators', 'studios', 'hosts']),
  // Services' six presets (lib/theme/services.ts), Tide first. Night register: the fill reads as text, so no text step.
  services: (['tide', 'signal', 'bloom', 'ember', 'fern', 'iris'] as const).map((id) => ({ name: SERVICES_ACCENTS[id].label, fill: SERVICES_ACCENTS[id].accent, text: null })),
  // New World's presets (lib/theme/new-world.ts): Tide, until the owner adds more.
  'new-world': (Object.keys(NEW_WORLD_ACCENTS) as (keyof typeof NEW_WORLD_ACCENTS)[]).map((id) => ({ name: NEW_WORLD_ACCENTS[id].label, fill: NEW_WORLD_ACCENTS[id].accent, text: null })),
  // CyberWitch's five presets (lib/theme/cyberwitch.ts), Hex first. Dark only: the fill reads as text, so no text step.
  cyberwitch: (Object.keys(CYBERWITCH_ACCENTS) as (keyof typeof CYBERWITCH_ACCENTS)[]).map((id) => ({ name: CYBERWITCH_ACCENTS[id].label, fill: CYBERWITCH_ACCENTS[id].accent, text: null })),
  // Mindless's three presets (lib/theme/mindless.ts), Yellow first. Night first: the fill reads as text on ink.
  mindless: (Object.keys(MINDLESS_ACCENTS) as (keyof typeof MINDLESS_ACCENTS)[]).map((id) => ({ name: MINDLESS_ACCENTS[id].label, fill: MINDLESS_ACCENTS[id].accent, text: null })),
  // Aiden Tyack's five families (lib/theme/aiden-tyack.ts), Walnut first, on the Day register.
  'aiden-tyack': (Object.keys(AIDEN_TYACK_ACCENTS) as (keyof typeof AIDEN_TYACK_ACCENTS)[]).map((id) => ({ name: AIDEN_TYACK_ACCENTS[id].label, fill: AIDEN_TYACK_ACCENTS[id].day.accent, text: AIDEN_TYACK_ACCENTS[id].day.text === AIDEN_TYACK_ACCENTS[id].day.accent ? null : AIDEN_TYACK_ACCENTS[id].day.text })),
  // Craftsman's five families (lib/theme/craftsman.ts, Aiden Tyack's own), Walnut first, on the Day register.
  craftsman: (Object.keys(CRAFTSMAN_ACCENTS) as (keyof typeof CRAFTSMAN_ACCENTS)[]).map((id) => ({ name: CRAFTSMAN_ACCENTS[id].label, fill: CRAFTSMAN_ACCENTS[id].day.accent, text: CRAFTSMAN_ACCENTS[id].day.text === CRAFTSMAN_ACCENTS[id].day.accent ? null : CRAFTSMAN_ACCENTS[id].day.text })),
  // Jack Up the Vibe's five families (lib/theme/jack-up-the-vibe.ts), the fork yellow first, on the Day register.
  'jack-up-the-vibe': (Object.keys(JUV_ACCENTS) as (keyof typeof JUV_ACCENTS)[]).map((id) => ({ name: JUV_ACCENTS[id].label, fill: JUV_ACCENTS[id].day.accent, text: JUV_ACCENTS[id].day.text === JUV_ACCENTS[id].day.accent ? null : JUV_ACCENTS[id].day.text })),
  // Bold's own inks (lib/theme/menswork.ts): the cyan it wears with no pick, then the four seasons (LIVE-3571).
  bold: [
    { name: 'Cyan', fill: MENSWORK_PALETTE.teal, text: null },
    ...(['fall', 'spring', 'summer', 'winter'] as const).map((s) => ({ name: MENSWORK_SEASON_INFO[s].name, fill: MENSWORK_SEASONS[s], text: null })),
  ],
  // Wildheart's own inks (lib/theme/wildheart.ts): violet, madder, then the season inks a light page reads (LIVE-3571).
  wildheart: [
    { name: 'Violet', fill: WILDHEART_PALETTE.violet, text: WILDHEART_PALETTE.violetText },
    { name: 'Madder', fill: WILDHEART_PALETTE.madder, text: null },
    ...(['winter', 'spring', 'summer'] as const).map((s) => ({ name: WILDHEART_SEASONS[s].name, fill: WILDHEART_SEASONS[s].ink, text: null })),
  ],
  frequency: [
    { name: 'Sea glass', fill: '#3A8C99', text: null }, { name: 'Sky', fill: '#4F8FC0', text: null },
    { name: 'Fern', fill: '#3C8C7C', text: null }, { name: 'Sun', fill: '#9A6200', text: null },
  ],
}

/** The accents the kit's /themes page offers that the builder's own list lacks (the Theme Kits design's swatches), added
 *  after the kit's own so its default stays first. Picking one on /themes and pressing Use lands on that colour. */
const THEMES_PAGE_ACCENTS: Partial<Record<MegaThemeId, readonly PreviewAccent[]>> = {
  'network-kit': [{ name: 'Lagoon', fill: '#22796E', text: null }, { name: 'Ink', fill: '#22303A', text: null }],
  designer: [{ name: 'Moss', fill: '#6F7A3E', text: '#5A6332' }, { name: 'Slate', fill: '#4E6E71', text: null }, { name: 'Denim', fill: '#4F6A8A', text: null }],
  'temple-kit': [{ name: 'Olive', fill: '#565C33', text: null }, { name: 'Aegean', fill: '#2F6E80', text: null }, { name: 'Plum', fill: '#7A4257', text: null }, { name: 'Saffron', fill: '#B2792A', text: '#8A5A16' }],
  midnight: [{ name: 'Mint', fill: '#86D99A', text: null }, { name: 'Amber', fill: '#FFB04A', text: null }, { name: 'Sea', fill: '#5FD3C1', text: null }, { name: 'Orchid', fill: '#FF8FD2', text: null }],
}
const KIT_ACCENT_LISTS = Object.fromEntries(
  (Object.keys(KIT_ACCENTS) as MegaThemeId[]).map((k) => {
    const have = new Set(KIT_ACCENTS[k].map((a) => a.fill.toLowerCase()))
    return [k, [...KIT_ACCENTS[k], ...(THEMES_PAGE_ACCENTS[k] ?? []).filter((a) => !have.has(a.fill.toLowerCase()))]]
  }),
) as unknown as Record<MegaThemeId, readonly PreviewAccent[]>

/** The kits the page offers, in the page's order, with the wizard's labels and pitches. */
export const PREVIEW_KITS = PREVIEW_KIT_ORDER.map((id) => {
  const t = WIZARD_THEMES.find((w) => w.id === id)
  // LIVE-3081: Free Human is left out of WIZARD_THEMES (private in the pickers) but offered here, so its label comes from
  // the site theme defs ("Honey"), never the raw id.
  return { id, label: t?.label ?? SITE_THEME_DEFS.find((d) => d.id === id)?.label ?? id, hint: t?.hint ?? THEME_LIBRARY.find((l) => l.id === id)?.tagline ?? SITE_THEME_DEFS.find((d) => d.id === id)?.description ?? '' }
})

export function isPreviewKit(v: unknown): v is MegaThemeId {
  return typeof v === 'string' && (PREVIEW_KIT_ORDER as readonly string[]).includes(v)
}

interface SiteInput {
  name: string
  handle: string
  hostName: string
  intents: readonly string[]
  kit: MegaThemeId
  /** The accent's place in the kit's list, for a kit whose pictures follow it (kitImagery). */
  accentAt?: number
  /** Their one sentence about what they offer (v3 step 2). When given, it is the tagline, as they wrote it. */
  offer?: string
  /** How clients reach them (v3 step 3): the contact strip and the Spotlight read these. */
  reach?: { email?: string; phone?: string; where?: string }
  /** Before step 2 is done the preview is a ghost (README section 4): placeholder lines that say what the mock-up
   *  will fill, at half opacity, instead of a sample Space that could be mistaken for theirs. */
  ghost?: boolean
}

/** The ghost preview's lines, as the handoff words them. */
const GHOST = {
  eyebrow: 'A Space on Frequency',
  tagline: 'Your one-line description goes here, mocked up from what you offer.',
  offers: [{ t: 'Your first offering', s: 'Mocked up for you' }, { t: 'What people book', s: 'From one sentence' }, { t: 'A way to stay close', s: 'Edit any time' }],
} as const

/** The preview's clipping limits (README section 4): short lines stay on one line in the browser window. */
export const PREVIEW_CLIP = { em: 28, tagline: 110, eyebrow: 32, offerTitle: 26, offerDetail: 30 } as const

/** Text as the preview shows it: markdown-ish characters stripped, dashes read as commas, spaces folded, cut to n. */
export function clipPreview(v: string, n: number): string {
  return v.replace(/[*_`#\\]+/g, '').replace(/[\u2014\u2013]/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n)
}

/** A sentence from what they typed: first letter up, one full stop at the end, nothing when empty. */
export function asSentence(v: string): string {
  const t = v.replace(/\s+/g, ' ').trim()
  if (!t) return ''
  const up = t[0].toUpperCase() + t.slice(1)
  return /[.!?]$/.test(up) ? up : `${up}.`
}

/** The words each theme's own design page uses for its hero (docs/design-systems/<theme>, the Web Theme / Website pages), shown
 *  while the preview is a ghost so a visitor sees the theme as designed. Their own copy replaces it once step 2 is done.
 *  CyberWitch has none: its preview is the benchmark and keeps the business name as its headline. */
interface KitSample { nav?: string; links?: readonly string[]; next?: { kicker: string; title: string; date: string; img: string }; eyebrow: string; headline: string; em: string; lead: string; cta: string; cta2: string }
const KIT_SAMPLE: Partial<Record<MegaThemeId, KitSample>> = {
  'new-world': { links: ['Events','About','Contact'], nav: 'Book', eyebrow: 'Your street · your city', headline: 'Say what happens here', em: 'and who it is for.', lead: 'Say what you do, who shows up and how someone new gets started. Keep it to two sentences.', cta: 'Book your first visit', cta2: 'See the calendar' },
  services: { links: ['Offerings','Events','About','Contact'], eyebrow: 'Booking now · your city', headline: 'Good work,', em: 'done right.', lead: 'Clear prices, on-time arrivals and work finished properly the first time. Book online in about a minute.', cta: 'Book a visit', cta2: 'See what we do' },
  designer: { links: ['Portfolio','Services','Book','Events'], eyebrow: 'Design studio · your city', headline: 'We make spaces that balance beauty, structure,', em: 'and soul.', lead: 'One team from the first sketch to the final styling. Tell us what you are dreaming up and we will take it from there.', cta: 'Start a project', cta2: 'View portfolio' },
  midnight: { links: ['Offerings','Events','About','Contact'], nav: 'This week', eyebrow: 'Welcome', headline: 'Good things happen', em: 'when people show up.', lead: 'A local place with its own rhythm. Come by, see what is happening this week, and say hello.', cta: "See what's happening", cta2: 'Get in touch' },
  'network-kit': { links: ['Come to a meetup','Join','Shop'], eyebrow: 'When and where you meet', headline: 'Your people', em: 'are already here.', lead: 'A morning meetup for business owners, professionals and creatives. Grab a coffee, meet a few people, leave with one useful introduction.', cta: 'Come to a meetup', cta2: 'How it works' },
  'temple-kit': { next: { kicker: 'Next gathering', title: 'New moon sound bath', date: 'Thu 20 Nov', img: TEMPLE_KIT_PHOTO('05') }, links: ['Programs','Gatherings','Membership','About'], eyebrow: 'Your town', headline: 'A house', em: 'for gathering.', lead: 'Small numbers, slow hours, nothing rushed. Rooms for ceremony, practice and long tables.', cta: "See what's open", cta2: 'Visit the space' },
  bold: { links: ['Offerings','Events','About','Contact'], eyebrow: 'Coaching and care', headline: 'Stuck on the same thing for', em: 'too long?', lead: 'Sessions and small groups for people who are ready for the next step. Say hello and we will find a time.', cta: 'Book a visit', cta2: 'Learn more' },
  wildheart: { links: ['Offerings','Events','About','Contact'], eyebrow: 'Coaching and healing', headline: 'You do not have to carry it', em: 'alone.', lead: 'Sessions and small groups for people who are ready for the next step. Say hello and we will find a time.', cta: 'Book a visit', cta2: 'Come along' },
  // LIVE-3097: Honey and Mindless had none. Their approved hero words (FREE_HUMAN_HERO in lib/sites/free-human-home.ts and
  // MINDLESS_HERO in lib/sites/mindless-home.ts, the owner's coaching copy of 2026-11-18), copied rather than imported so the
  // preview never loads a photo table; preview-site.test.ts holds them equal.
  'free-human': { links: ['Program','Calendar','About','Contact'], eyebrow: 'Name what is opening next', headline: 'Say what you help people', em: 'feel or do.', lead: 'Name who this is for and the thing they are missing, then what changes when they join you. Two sentences is plenty.', cta: 'Name the first step', cta2: 'See what is on' },
  mindless: { links: ['Circles','Ways in','About','Contact'], eyebrow: 'What you run · Where you meet', headline: 'Say what you', em: 'help people do.', lead: 'Say who this is for and what changes for them. Two plain sentences. Then one easy way to start.', cta: 'Find a circle', cta2: 'See the ways in' },
  // Travel (LIVE-3245): the same fill-me-in voice as every public kit, in the shape of the kit's own hero.
  celestial: { links: ['Gatherings','The evening','Join','Questions'], nav: 'Save a seat', eyebrow: 'Seasonal gatherings · your town', headline: 'Say what you gather people for', em: 'and when the next one is.', lead: 'Name the night, how often you meet and who it is for. Two plain sentences, then one easy way to save a seat.', cta: 'Save a seat', cta2: 'How an evening goes' },
  // Boutique (LIVE-4282): the salon, spa and wellness boutique, in the kit's own hero shape and the same fill-me-in voice.
  boutique: { links: ['Salon','Spa','Wellness','Visit'], nav: 'Book', eyebrow: 'Salon · Spa · Wellness', headline: 'Say what you offer', em: 'and how it feels.', lead: 'Name the care you give, who gives it and where you are. Two plain sentences, then one easy way to book.', cta: 'Book a visit', cta2: 'See the services' },
  // Craftsman: the shop, the work and the custom order, in the kit's own hero shape. Title Case display (the blackletter is never caps).
  craftsman: { links: ['Shop','Custom','The Maker','Care'], eyebrow: 'Made by hand · your town', headline: 'Say What You Make,', em: 'Built to Last', lead: 'Name what you make, what it is made from and who makes it. Two plain sentences, then one easy way to order.', cta: 'Shop the work', cta2: 'Order custom' },
  // Alloy (LIVE-4293, the forge at night since LIVE-4490): the shop and the maker, in the kit's own hero shape.
  alloy: { links: ['Shop','About','Questions'], nav: 'Shop', eyebrow: 'Made by hand · your town', headline: 'Say what you make', em: 'and who it is for.', lead: 'Name the pieces, what they are made of and whose hands make them. Two plain sentences, then one easy way into the shop.', cta: 'Explore the shop', cta2: 'Meet the maker' },
  travel: { links: ['Trips','About','Journal','Ask'], nav: 'Book', eyebrow: 'Small groups · your coast', headline: 'Say where you take people', em: 'and what a day there looks like.', lead: 'Name the place, the size of the group and who you are. Two plain sentences, then one easy way to start.', cta: 'See the trips', cta2: 'Talk first' },
  // Co-Work (LIVE-4286): the same fill-me-in voice, in the shape of the kit's own home hero.
  cowork: { links: ['Ways to meet','Find a table','About','Host'], nav: 'Join free', eyebrow: 'Free to join · your town', headline: 'Say where your people', em: 'work side by side.', lead: 'Name the place, the day you meet and who it is for. Two plain sentences, then one easy way to start.', cta: 'Find a table', cta2: 'Ways to meet' },
}

/** The public kits that show their business name, not a theme sample, as the ghost headline, by design (CyberWitch: its
 *  preview is the benchmark). Every other public kit must have a KIT_SAMPLE (LIVE-3097). */
export const KIT_SAMPLE_EXEMPT: ReadonlySet<MegaThemeId> = new Set(['cyberwitch'])

/** What a kit's builder preview lacks, as words; empty when it has every treatment (LIVE-3097). Read by the tests for every
 *  public kit, so a theme cannot go public without its tokens, pictures, accents, name, pitch and sample hero. */
export function previewCoverageGaps(kit: MegaThemeId): string[] {
  const gaps: string[] = []
  const k = PREVIEW_KITS.find((p) => p.id === kit)
  if (!k) gaps.push('not offered')
  else {
    if (!k.label || k.label === kit) gaps.push('name')
    if (!k.hint) gaps.push('pitch')
  }
  const img = KIT_IMAGERY[kit]
  if (!img?.hero || !img.portrait || !img.strip?.length || !img.covers?.length) gaps.push('pictures')
  if (!kitAccents(kit)?.length) gaps.push('accents')
  if (!KIT_SAMPLE[kit] && !KIT_SAMPLE_EXEMPT.has(kit)) gaps.push('sample hero')
  return gaps
}

export interface PreviewSite {
  /** The theme's own sample hero, while the preview is a ghost; undefined once their words land or for a kit with none. */
  sample?: KitSample

  name: string
  em: string
  nav1: string
  cta: string
  ctaLong: string
  cta2: string
  eyebrow: string
  tagline: string
  handle: string
  domain: string
  host: string
  offers: readonly { t: string; s: string; img: string; n: string }[]
  links: readonly [string, string, string]
  /** The contact strip: Visit, Write and Call, each empty until step 3 fills it. */
  contact: { visit: string; write: string; call: string }
  /** True once their own sentence drives the tagline; false in the ghost state before step 2. */
  fromOffer: boolean
}

/** "a, b and c". Shared with the hero's toast, which names the tools a mock-up switched on. */
export const joinList = (a: readonly string[]) => (a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase())
const isIntent = (id: string): id is IntentId => id in INTENT_LOOK

/** The words and pictures of the preview for the current state. Total: empty state reads as a sample Space. */
export function deriveSite(input: SiteInput): PreviewSite {
  const imagery = kitImagery(input.kit, input.accentAt)
  const picks = WIZARD_INTENTS.filter((i) => input.intents.includes(i.id))
  const first = picks[0] ? INTENT_LOOK[picks[0].id] : null
  const offerIds: IntentId[] = (picks.length ? picks.map((p) => p.id) : [...FALLBACK_OFFERS]).slice(0, 3)
  for (const id of ['community', 'email', 'events', 'bookings', 'classes'] as const) {
    if (offerIds.length >= 3) break
    if (!offerIds.includes(id) && isIntent(id)) offerIds.push(id)
  }
  const offers = offerIds.map((id, i) => ({ ...INTENT_LOOK[id].offer, img: imagery.strip[i], n: ['I', 'II', 'III'][i] }))
  const name = input.name.trim() || 'Business Name'
  const handle = input.handle || 'yourspace'
  const host = input.hostName.trim()
  const nouns = picks.map((p) => INTENT_LOOK[p.id].noun)
  const sentence = input.offer ? clipPreview(asSentence(input.offer), PREVIEW_CLIP.tagline) : ''
  const ghost = input.ghost === true
  return {
    name,
    em: ghost ? '' : clipPreview(first?.em ?? FALLBACK_EM, PREVIEW_CLIP.em),
    nav1: imagery.nav1,
    cta: ghost ? 'Join' : (first?.cta ?? 'Join'),
    ctaLong: ghost ? 'Join now' : first ? `${first.cta} now` : 'Join us',
    cta2: imagery.cta2,
    eyebrow: ghost ? GHOST.eyebrow : clipPreview(picks.length ? picks.slice(0, 2).map((p) => cap(p.label.split(' ').slice(-1)[0])).join(' · ') : FALLBACK_EYEBROW, PREVIEW_CLIP.eyebrow),
    tagline: ghost ? GHOST.tagline : sentence || (nouns.length ? `${cap(joinList(nouns))}, all in one place.` : FALLBACK_TAGLINE),
    handle,
    domain: `${handle === SAMPLE_HANDLE ? 'businessname' : handle}.frequencylocal.com`,
    host: host || 'you',
    offers: offers.map((o, i) => ({ ...o, ...(ghost ? GHOST.offers[i] : { t: clipPreview(o.t, PREVIEW_CLIP.offerTitle), s: clipPreview(o.s, PREVIEW_CLIP.offerDetail) }) })),
    links: [offers[1].t, 'Join the list', `About ${host ? host.split(' ')[0] : 'the host'}`],
    contact: {
      visit: clipPreview(input.reach?.where ?? '', 80),
      write: clipPreview(input.reach?.email ?? '', 254),
      call: clipPreview(input.reach?.phone ?? '', 30),
    },
    sample: ghost ? KIT_SAMPLE[input.kit] : undefined,
    fromOffer: sentence.length > 0,
  }
}
