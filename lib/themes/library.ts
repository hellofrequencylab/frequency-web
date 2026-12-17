// THE THEME LIBRARY CATALOG (ADR-1910). What each Mega Theme is, in the words a visitor reads, and the slots
// its pictures fill. The index (/themes) and every kit page (/themes/[theme]) read this one file, plus
// SITE_THEMES (label, feel) and KIT_INDEX (the niche kits), so neither page can drift from the editor.
//
// HONEST BY CONSTRUCTION. `surfaces` says what a theme dresses TODAY: 'ready' is shipped, 'soon' is not.
// Nothing on a public page may say a surface carries the theme when this file says 'soon'. The survey in
// the project folder (themes/THEME-LIBRARY-SURVEY.md) is the source for the statuses.
//
// THEME FENCE (ADR-1906): a website theme styles Spotlight, the website and email. The Space page wears the
// Space's own font set and accent only and stays the Frequency member portal; this page says so in words.
// PURE data: no React, no Supabase.

import type { MegaThemeId } from '@/lib/theme/mega-theme'
import boldManifest from './manifests/bold.manifest.json' with { type: 'json' }
import craftsmanManifest from './manifests/craftsman.manifest.json' with { type: 'json' }
import cyberwitchManifest from './manifests/cyberwitch.manifest.json' with { type: 'json' }
import mindlessManifest from './manifests/mindless.manifest.json' with { type: 'json' }
import designerManifest from './manifests/designer.manifest.json' with { type: 'json' }
import freeHumanManifest from './manifests/free-human.manifest.json' with { type: 'json' }
import frequencyManifest from './manifests/frequency.manifest.json' with { type: 'json' }
import midnightManifest from './manifests/midnight.manifest.json' with { type: 'json' }
import networkKitManifest from './manifests/network-kit.manifest.json' with { type: 'json' }
import networkManifest from './manifests/network.manifest.json' with { type: 'json' }
import newWorldManifest from './manifests/new-world.manifest.json' with { type: 'json' }
import servicesManifest from './manifests/services.manifest.json' with { type: 'json' }
import templeKitManifest from './manifests/temple-kit.manifest.json' with { type: 'json' }
import travelManifest from './manifests/travel.manifest.json' with { type: 'json' }
import coworkManifest from './manifests/cowork.manifest.json' with { type: 'json' }
import celestialManifest from './manifests/celestial.manifest.json' with { type: 'json' }
import alloyManifest from './manifests/alloy.manifest.json' with { type: 'json' }
import boutiqueManifest from './manifests/boutique.manifest.json' with { type: 'json' }
import templeManifest from './manifests/temple.manifest.json' with { type: 'json' }
import wildheartManifest from './manifests/wildheart.manifest.json' with { type: 'json' }

type SurfaceId = 'spotlight' | 'website' | 'email' | 'space'
type SurfaceStatus = 'ready' | 'soon'

interface ThemeSurface {
  id: SurfaceId
  name: string
  status: SurfaceStatus
  /** What the visitor gets, in plain words. */
  carries: string
}

interface ThemeLibraryEntry {
  id: MegaThemeId
  /** One line, 70 characters or less. */
  tagline: string
  /** Who it suits, finishing "Made for ...". */
  madeFor: string
  /** The faces and the one accent, as words. */
  signature: string
  surfaces: ThemeSurface[]
}

const SPACE_SURFACE: ThemeSurface = {
  id: 'space',
  name: 'Space page',
  status: 'ready',
  carries: 'Your fonts, your accent and your offers. It stays the Frequency page people already know.',
}

const surfaces = (spotlight: SurfaceStatus, email: SurfaceStatus): ThemeSurface[] => [
  {
    id: 'spotlight',
    name: 'Spotlight',
    status: spotlight,
    carries: 'Your link-in-bio page in the full look: ground, type, cards and one main button.',
  },
  { id: 'website', name: 'Website', status: 'ready', carries: 'Every page, header, footer and block in the full look, on your own domain.' },
  {
    id: 'email',
    name: 'Email',
    status: email,
    carries: 'Receipts, reminders and newsletters in the same ground, type and button.',
  },
  SPACE_SURFACE,
]

export const THEME_LIBRARY: readonly ThemeLibraryEntry[] = [
  {
    id: 'bold',
    tagline: 'Dark, graphic and direct. Say it loud.',
    madeFor: 'training, men’s work, fitness and anyone who runs a tough room',
    signature: 'Charcoal ground, one bright accent, angled cuts and heavy uppercase headlines.',
    // Spotlight and email shipped 2026-11-18 (LIVE-2357 whole-page layouts, LIVE-2359 kit email set); the four-part guard
    // (lib/themes/four-parts.test.ts) holds both, so the catalog says ready (LIVE-3095 re-test).
    surfaces: surfaces('ready', 'ready'),
  },
  {
    id: 'wildheart',
    tagline: 'Parchment, violet and a sky that turns with the year.',
    madeFor: 'astrology, ritual, retreats and slow, seasonal work',
    signature: 'Light parchment, violet, petal corners, and a live sky map and year journey.',
    // Same as Bold: LIVE-2357 and LIVE-2359 shipped both surfaces, held by the four-part guard (LIVE-3095 re-test).
    surfaces: surfaces('ready', 'ready'),
  },
  {
    id: 'network-kit',
    tagline: 'Paper, ink and one solid color. Thirteen ways in.',
    madeFor: 'networking groups, clubs, hosts, studios, schools and anyone who brings people together',
    signature: 'Paper, card tint and deep ink, one hero color in four schemes, pill buttons, with Bricolage Grotesque and Outfit.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    // The Temple Theme Kit, shown as Temple (code id `temple-kit`). The earlier `temple` theme is Royal Temple's: it stays
    // resolvable by id and is offered nowhere. Spotlight and email are both shipped.
    id: 'temple-kit',
    tagline: 'A lime-washed house. Warm and unhurried.',
    madeFor: 'temples, studios, retreats, clubs, markets and anyone who brings people together',
    signature: 'Plaster and umber, one clay color, arches and soft corners, with Marcellus, Jost, Branch and Cormorant.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    id: 'midnight',
    tagline: 'After dark. One violet light on true black.',
    madeFor: 'guides, teachers and healers who work in the evening',
    signature: 'Deep night grounds, bone type, square frames, with Bodoni Moda, Marcellus and Geist.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    id: 'designer',
    tagline: 'Limewash and daylight, with one ochre accent.',
    madeFor: 'designers, builders, makers and anyone selling craft',
    signature: 'Plaster grounds, charcoal type, arched photos, with Cormorant and Jost.',
    surfaces: surfaces('ready', 'ready'),
  },  // The five themes below joined the catalog 2026-11-18 (owner: "Every theme should have a full, standardized design system"
  // and "Make sure Free Human Movement is in the theme library as well as Mindless"). Each has its own feature page.
  {
    // Shown as Honey (owner 2026-11-18: "Change the theme name to honey"); the code id stays `free-human`.
    id: 'free-human',
    tagline: 'Limewash, honey light and a gilt arch.',
    madeFor: 'movement, ritual, retreats and the village that gathers around them',
    signature: 'Limewash and a candle-dark night, a gilt arch and one madder accent, with Cormorant, Marcellus and Hanken Grotesk.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    id: 'services',
    tagline: 'Prices up front, a time to book and reviews on top.',
    madeFor: 'trades, salons, studios, clinics and anyone who books, sells and shows up for clients',
    signature: 'Night first and glossy, with a day register, one accent from six, and every service with a price and a length.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    id: 'new-world',
    tagline: 'The theme every Space starts in. Night and Day in one look.',
    madeFor: 'any place that gathers people: studios, cafés, clubs, coaches, hosts, venues and non-profits',
    signature: 'Night and Day in one look, Tide teal to start, with Unbounded, Hanken Grotesk and Instrument Serif.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    id: 'cyberwitch',
    tagline: 'Concrete, chain-link and a spell book. One neon over it all.',
    madeFor: 'readers, ritual workers, bands, labels, studios and anyone who wants a room with some edge',
    signature: 'Dark only, with blackletter headlines, riveted plates and one neon accent from five.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    // Offered 2026-11-19 (owner: "use frequency pics in the mindless them."): its pictures are Frequency's own, in the paint treatment.
    id: 'mindless',
    tagline: 'Warm ink, bone and one paint. Unwind your mind.',
    madeFor: 'meditation circles, guides, programs, studios and anyone who teaches people to slow down',
    signature: 'Night first with a Day register, a drip headline, paint-sticker buttons and one accent from three.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    // Offered 2026-12-16 (LIVE-4332, owner: "duplicate themes with the full kit, available in the theme store"): the public twin of a
    // private client look, rebuilt on its own root with neutral sample copy and generic workshop photos.
    id: 'craftsman',
    tagline: 'Workshop leather under redwood shade, stitched by hand.',
    madeFor: 'leatherworkers, woodworkers, makers, small workshops and anyone who sells what they make by hand',
    signature: 'Day first with a Night register, a stitched tag mark, a redwood band and one accent from five.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    // Offered 2026-12-16 (LIVE-4293, owner: "duplicate themes with the full kit, available in the theme store"; "Alloy is not for
    // sale"), with eleven website pages on the Space's own data, six Spotlight looks and eleven emails. Free for any Space; never
    // on the Own This Theme list. Redrawn 2026-12-17 as the alchemist's study with gold, silver and black gold (LIVE-4436).
    id: 'alloy',
    tagline: 'A midnight study and one precious metal. The slow work, made visible.',
    madeFor: 'alchemists, ritual and candle makers, apothecaries, small studies and anyone whose work is a slow transformation',
    signature: 'Night first with a parchment Day, Cinzel capitals over EB Garamond, fine gilt rules and one metal from three: gold, silver or black gold.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    // Offered 2026-12-08 (LIVE-3245), from the owner's Claude Design export "Travel Design System": the website kit, six Spotlight
    // layouts and eleven emails all shipped the same day, held by the four-part guard.
    id: 'travel',
    tagline: 'Paper and sea by day, dusk at the water by night.',
    madeFor: 'trip leaders, retreat hosts, small travel agencies and anyone who takes a group somewhere',
    signature: 'Warm paper, ink and a lagoon accent, one coral button and gold stamps, with Funnel Display and Funnel Sans. Day and Night in one look.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    id: 'cowork',
    tagline: 'Cream paper, clay and sea. Work side by side, on purpose.',
    madeFor: 'coworking tables, study groups, maker meetups and anyone who brings people together to get work done',
    signature: 'Cream paper with a soft grain, arches and hand-drawn tables, clay, sea and sun, with Bricolage Grotesque and Hanken Grotesk. Day first, with a Dusk register.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    // Offered 2026-12-16 (LIVE-4282, owner: "duplicate themes with the full kit, available in the theme store"): the public twin of
    // Shear, its own tokens and classes, with a ten-page starter site, Spotlight looks and emails that wear the Space's own logo.
    id: 'boutique',
    tagline: 'Slow down, you are here. A calm home for care work.',
    madeFor: 'salons, spas, wellness studios, stylists, therapists and anyone whose work is unhurried care',
    signature: 'Linen and sage with a deep forest band, arched portraits, film grain, a wide hairline serif and expanded caps. Linen by day, Evening by night.',
    surfaces: surfaces('ready', 'ready'),
  },
  {
    // Offered 2026-12-16 (LIVE-4343, owner: "duplicate themes with the full kit, available in the theme store"): the public twin of
    // The Celestial Table, its sheet re-rooted from the private one, with its own starter site, Spotlight looks and eleven emails.
    id: 'celestial',
    tagline: 'Parchment, gilt and candlelight. A table that turns with the seasons.',
    madeFor: 'supper clubs, seasonal gatherings, hosts of long-table dinners and anyone who brings people to one table',
    signature: 'Parchment by day and a deep night register, gilt ink with four season accents, arched frames and an engraved serif.',
    surfaces: surfaces('ready', 'ready'),
  },
]

/** The path segment a theme's page lives at. Three ids are named differently from their address; each keeps its id,
 *  editor value and every saved site style, and only the address visitors see differs:
 *   · Nocturne is the Midnight theme under its new name (/themes/midnight redirects).
 *   · The Network Theme Kit (`network-kit`) takes /themes/network, the address Daniel named for it
 *     (/themes/network-kit redirects, next.config.ts). The earlier `network` theme has no page: it is not offered.
 *   · The Temple Theme Kit (`temple-kit`) takes /themes/temple (/themes/temple-kit redirects). The earlier `temple`
 *     theme (Royal Temple's) has no page of its own any more. */
const THEME_SLUGS: Readonly<Record<string, string>> = { midnight: 'nocturne', 'network-kit': 'network', 'temple-kit': 'temple' }
export const themeSlug = (id: string): string => THEME_SLUGS[id] ?? id

/** The theme id a /themes/[theme] address stands for (the inverse of themeSlug), or null. */
export function themeIdFromSlug(slug: string): string | null {
  const renamed = Object.entries(THEME_SLUGS).find(([, s]) => s === slug)
  if (renamed) return renamed[0]
  // An id that has a different address (midnight, network-kit, temple-kit) is not reachable under its id.
  return slug in THEME_SLUGS ? null : slug
}

/** The address of a theme's page. */
export const themePagePath = (id: string): string => `/themes/${themeSlug(id)}`

export function themeLibraryEntry(id: string): ThemeLibraryEntry | null {
  return THEME_LIBRARY.find((t) => t.id === id) ?? null
}

/** Tools a Space can switch on, in plain words. Tools belong to your Space, not your theme, so switching themes never turns one off; a kit starts with two or
 *  three and the owner turns on the rest. Mirrors the Page Tools switches (lib/spaces/functions.ts). */
export const THEME_TOOLS: readonly { name: string; body: string }[] = [
  { name: 'Booking', body: 'Availability, deposits and reminders from one button.' },
  { name: 'Calendar and gatherings', body: 'What is on, how to join, and who is coming.' },
  { name: 'Memberships', body: 'Plans people can join in a minute, and pause any time.' },
  { name: 'Donations', body: 'A plain way to say yes to the work.' },
  { name: 'Shop', body: 'Sell what you make, with the same look as the rest.' },
  { name: 'Journeys and practices', body: 'Guided paths and routines people come back to.' },
  { name: 'Circles', body: 'A small group that keeps meeting.' },
  { name: 'Reviews', body: 'Kind words, shown where people decide.' },
  { name: 'QR codes', body: 'A door from the real room to your page.' },
  { name: 'Email and contacts', body: 'Your list, your newsletters, your receipts.' },
]

/** The look controls an owner can change on any theme. Labels match SITE_LOOK_OPTIONS. */
export const THEME_LOOK_CONTROLS: readonly { name: string; options: string }[] = [
  { name: 'Corners', options: 'Soft, subtle or square' },
  { name: 'Spacing', options: 'Airy, balanced or compact' },
  { name: 'Header', options: 'Floating pill, full-width bar or centered' },
  { name: 'Footer', options: 'Full or minimal' },
  { name: 'Fonts', options: 'Seven font sets' },
  { name: 'Accent', options: 'Your own brand color' },
]

/** The pictures a theme needs, and their exact sizes. `slot` is the file name under public/themes/<id>/. */
export const THEME_ASSET_SLOTS = [
  { slot: 'kit', label: 'Full kit', size: '2400 x 1800', note: 'Website on a laptop, Spotlight on a phone and an email, in one frame. The index card and the kit page hero.' },
  { slot: 'website', label: 'Website', size: '2000 x 1250', note: 'Home page, desktop, no browser frame.' },
  { slot: 'spotlight', label: 'Spotlight', size: '1170 x 2532', note: 'Phone, no device frame.' },
  { slot: 'email', label: 'Email', size: '1200 x 1800', note: 'A booking confirmation, 600 wide at 2x.' },
  { slot: 'space', label: 'Space page', size: '2000 x 1250', note: 'The Frequency Space page wearing this theme’s fonts and accent.' },
  { slot: 'share', label: 'Share card', size: '1200 x 630', note: 'Link preview for this theme’s page.' },
] as const

export type ThemeAssetSlot = (typeof THEME_ASSET_SLOTS)[number]['slot']

export function themeAssetPath(id: string, slot: ThemeAssetSlot): string {
  return `/themes/${id}/${slot}.webp`
}

// ── The catalog reads the manifests (LIVE-1866, docs/THEME-COHESION.md) ──────────────────────────────────────────────────
// One record per Mega Theme in lib/themes/manifests/<id>.manifest.json (generated by lib/themes/manifests.test.ts). The /themes
// catalog filters on what a manifest says, not on a hand-written card: which surfaces are ready today (the library's surface
// statuses) and whether the theme carries both registers (a supported `register` dial means Night and Day in one look). A
// manifest that carries neither fact (a theme without a library entry yet, schema 1) answers null and the card keeps its own.

interface ThemeManifestFacts {
  offered: boolean
  library: { surfaces: { id: string; status: string }[] } | null
  editor: { dials?: { register?: { supported: boolean; default: string } | string; [k: string]: unknown }; [k: string]: unknown }
}

const THEME_MANIFESTS: Readonly<Record<string, ThemeManifestFacts>> = {
  bold: boldManifest,
  craftsman: craftsmanManifest,
  cyberwitch: cyberwitchManifest,
  designer: designerManifest,
  'free-human': freeHumanManifest,
  frequency: frequencyManifest,
  midnight: midnightManifest,
  mindless: mindlessManifest,
  'network-kit': networkKitManifest,
  network: networkManifest,
  'new-world': newWorldManifest,
  services: servicesManifest,
  'temple-kit': templeKitManifest,
  temple: templeManifest,
  travel: travelManifest,
  cowork: coworkManifest,
  celestial: celestialManifest,
  alloy: alloyManifest,
  boutique: boutiqueManifest,
  wildheart: wildheartManifest,
}

export type ThemeRegisters = 'night' | 'day' | 'both'

interface ThemeCatalogFacts {
  /** Which surfaces the manifest says are ready today, or null when the manifest has no library entry. */
  ready: Record<SurfaceId, boolean> | null
  /** 'both' when the manifest's register dial is supported (Night and Day in one look); null when it says nothing. */
  registers: ThemeRegisters | null
}

/** What the /themes catalog knows about a theme from its manifest alone; null for an id with no manifest. */
export function themeCatalogFacts(id: string): ThemeCatalogFacts | null {
  const m = THEME_MANIFESTS[id]
  if (!m) return null
  const ready = m.library
    ? (Object.fromEntries((['spotlight', 'website', 'email', 'space'] as SurfaceId[]).map((s) => [s, m.library!.surfaces.some((x) => x.id === s && x.status === 'ready')])) as Record<SurfaceId, boolean>)
    : null
  const reg = m.editor?.dials?.register
  const registers: ThemeRegisters | null = reg && typeof reg === 'object' && reg.supported ? 'both' : null
  return { ready, registers }
}

export type ThemeSurfaceKey = SurfaceId
/** One surface's status as the theme's MANIFEST says it (LIVE-3095): every theme page's badge and surface CTA reads this, so a
 *  page can never say Ready where the /themes catalog counts 'soon'. An id with no manifest or no library entry is 'soon'. */
export function themeSurfaceStatus(id: string, surface: SurfaceId): SurfaceStatus {
  return themeCatalogFacts(id)?.ready?.[surface] ? 'ready' : 'soon'
}
