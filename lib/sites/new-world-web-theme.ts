import { applyKit } from '@/lib/sites/kits/apply'
import { NEW_WORLD_KIT_NICHES, newWorldKit, type NewWorldKitNiche } from '@/lib/sites/kits/new-world-variants'
import type { SiteKit } from '@/lib/sites/kits/types'
import type { WebsiteSnapshot } from '@/lib/sites/editor/state'
import type { SiteLinkMap } from '@/lib/sites/house-theme'
import { newWorldSectionFunction } from '@/lib/sites/new-world-functions'
import { themeEditor } from '@/lib/themes/editor-dials'
import type { MensworkSeason } from '@/lib/theme/menswork'
import { THEME_LOOK, readSiteStyle, siteDials, siteLook, siteLookOverrides, siteRootDials, type SiteLook } from '@/lib/theme/site-style'

// THE NEW WORLD WEB THEME ACCEPTANCE SCREEN (BLD-214E; the owner's handoff "Web Theme.dc.html", screen 1 of 6). Staff open
// /admin/appearance/web-theme and see a whole New World website, page by page, the way a Space's website is drawn: the seven live
// kits (lib/sites/kits/new-world-variants.ts), their real pages and blocks, and every dial and Look from the manifest
// (lib/themes/manifests/new-world.manifest.json through themeEditor). Nothing here is the handoff's sample record: the words, the
// functions each kit turns on and the pages it ships are the kits' own. PURE: no React, no Next, no Supabase.
//
// The screen's state rides ONE path segment of the frame URL (`kit-hosts.look-paper.register-day`), so a link inside the framed
// site (a block's `~/booking`) keeps the kit, register and dials it was drawn with. `own` is the theme's own everything.

const WEB_THEME_PATH = '/admin/appearance/web-theme'
/** The frame: outside /admin so the website reset puts the root back on DAWN, as on every Space website (site-design-reset.tsx). */
const WEB_THEME_FRAME_PATH = '/themes/new-world/web-theme'

const EDITOR = themeEditor('new-world', 'New World')
/** The dials an owner can turn, in the editor's order. Hero and accent are fixed for New World, so they are not here. */
export const WEB_THEME_DIALS = EDITOR.dials
export const WEB_THEME_LOOKS = EDITOR.looks
type DialId = (typeof EDITOR.dials)[number]['id']

/** Every dial at the theme's own value: the manifest's defaults (Night, Display, Full, Glow) and the global look New World starts in. */
const OWN_ALL: Record<string, string | null> = { ...THEME_LOOK['new-world'], ...siteDials(readSiteStyle({ siteStyle: { theme: 'new-world' } }), EDITOR.own) }
const WEB_THEME_OWN: Readonly<Record<string, string>> = Object.fromEntries(EDITOR.dials.map((d) => [d.id, OWN_ALL[d.id] ?? d.options[0]!.id]))

export interface WebThemeState {
  kit: NewWorldKitNiche
  /** A Look id from the manifest, or 'own'. */
  look: string
  /** Dials set one by one after the Look; each beats the Look's value. */
  set: Readonly<Record<string, string>>
}

const WEB_THEME_DEFAULT: WebThemeState = { kit: 'general', look: 'own', set: {} }

const KITS = NEW_WORLD_KIT_NICHES.map((niche) => ({ id: niche, label: newWorldKit(niche).label }))
export const WEB_THEME_KITS: readonly { id: NewWorldKitNiche; label: string }[] = KITS

const isDial = (id: string): id is DialId => WEB_THEME_DIALS.some((d) => d.id === id)
const isOption = (id: string, v: string) => WEB_THEME_DIALS.some((d) => d.id === id && d.options.some((o) => o.id === v))

/** Every dial the state wears: the theme's own, then the Look, then the dials set by hand. */
export function webThemeDials(state: WebThemeState): Record<string, string> {
  const look = WEB_THEME_LOOKS.find((l) => l.id === state.look)?.dials ?? {}
  return { ...WEB_THEME_OWN, ...look, ...state.set }
}

/** A Look chosen and then a dial changed by hand: the sheet says "Edited". */
export function webThemeEdited(state: WebThemeState): boolean {
  if (state.look === 'own') return false
  const look = WEB_THEME_LOOKS.find((l) => l.id === state.look)?.dials ?? {}
  return Object.entries(state.set).some(([k, v]) => k !== 'register' && (look[k] ?? WEB_THEME_OWN[k]) !== v)
}

/** Anything in Advanced differs from the theme's own (kit and register do not count): drives the More dot and Reset. */
export function webThemeDiffers(state: WebThemeState): boolean {
  const d = webThemeDials(state)
  return Object.keys(WEB_THEME_OWN).some((k) => k !== 'register' && d[k] !== WEB_THEME_OWN[k])
}

/** The state as one path segment. Only what differs from the default is written; nothing differs reads `own`. */
export function webThemeSegment(state: WebThemeState): string {
  const parts: string[] = []
  if (state.kit !== 'general') parts.push(`kit-${state.kit}`)
  if (state.look !== 'own') parts.push(`look-${state.look}`)
  for (const d of WEB_THEME_DIALS) if (state.set[d.id]) parts.push(`${d.id}-${state.set[d.id]}`)
  return parts.length ? parts.join('.') : 'own'
}

/** The segment back as a state, or null for anything the screen never writes (the frame answers 404). */
export function readWebThemeSegment(raw: string | undefined | null): WebThemeState | null {
  const seg = (raw ?? '').trim()
  if (!seg || seg === 'own') return { ...WEB_THEME_DEFAULT, set: {} }
  if (seg.length > 200) return null
  let kit: NewWorldKitNiche = 'general'
  let look = 'own'
  const set: Record<string, string> = {}
  for (const part of seg.split('.')) {
    const cut = part.indexOf('-')
    if (cut < 1) return null
    const [key, value] = [part.slice(0, cut), part.slice(cut + 1)]
    if (key === 'kit' && (NEW_WORLD_KIT_NICHES as readonly string[]).includes(value)) kit = value as NewWorldKitNiche
    else if (key === 'look' && WEB_THEME_LOOKS.some((l) => l.id === value)) look = value
    else if (isDial(key) && isOption(key, value)) set[key] = value
    else return null
  }
  return { kit, look, set }
}

/** The state with one more choice made. A Look clears the dials set by hand (it writes every dial in the preset), and keeps the
 *  register only when the Look names none; Reset keeps the kit and the register. */
export function webThemeWith(state: WebThemeState, change: { kit?: NewWorldKitNiche; look?: string; dial?: [string, string]; reset?: true }): WebThemeState {
  if (change.reset) {
    const register = webThemeDials(state).register!
    return { kit: state.kit, look: 'own', set: register !== WEB_THEME_OWN.register ? { register } : {} }
  }
  if (change.kit) return { ...state, kit: change.kit }
  if (change.look) {
    const preset = WEB_THEME_LOOKS.find((l) => l.id === change.look)
    const keep: Record<string, string> = !preset?.dials.register && state.set.register ? { register: state.set.register } : {}
    return { ...state, look: change.look, set: keep }
  }
  if (change.dial) {
    const [id, value] = change.dial
    const set = { ...state.set }
    const look = WEB_THEME_LOOKS.find((l) => l.id === state.look)?.dials ?? {}
    if ((look[id] ?? WEB_THEME_OWN[id]) === value) delete set[id]
    else set[id] = value
    return { ...state, set }
  }
  return state
}

interface WebThemePageTab { slug: string; label: string }

/** The pages a kit ships, in its own order. */
export function webThemePages(kit: NewWorldKitNiche): WebThemePageTab[] {
  return newWorldKit(kit).pages.map((p) => ({ slug: p.slug, label: p.label }))
}

/** The frame's address for a state and a page. Home is the segment itself, the way a site's root is its Home. */
export function webThemeFrameHref(state: WebThemeState, page = 'home'): string {
  const base = `${WEB_THEME_FRAME_PATH}/${webThemeSegment(state)}`
  return page === 'home' ? base : `${base}/${page}`
}

/** The staff page's address for a state, a page and a width. */
export function webThemeHref(state: WebThemeState, page = 'home', width: 'desktop' | 'phone' = 'desktop'): string {
  const q = new URLSearchParams()
  const seg = webThemeSegment(state)
  if (seg !== 'own') q.set('s', seg)
  if (page !== 'home') q.set('page', page)
  if (width === 'phone') q.set('w', 'phone')
  const s = q.toString()
  return s ? `${WEB_THEME_PATH}?${s}` : WEB_THEME_PATH
}

type Defaults = (type: string) => Record<string, unknown> | undefined

export interface WebThemeFrame {
  name: string
  tagline: string
  page: WebsiteSnapshot['pages'][number]
  homeHref: string
  /** The header menu: every page but Book, which is the header button (the handoff's header). */
  nav: { href: string; label: string; current: boolean }[]
  cta: { href: string; label: string; external: false } | null
  links: SiteLinkMap
  /** What the site root wears: the register, the three schema 2 switches and the global looks that differ from the theme's own. */
  skin: { theme: 'new-world'; season: MensworkSeason; register: 'night' | 'day'; dials: { type: string; motion: string; image: string } }
  look: Partial<SiteLook>
  fullFooter: boolean
  accent: string | null
  /** The functions the kit turns on that this page draws, in page order. */
  functions: string[]
}

/** Everything the frame draws for one state and page, through the editor's own kit apply (lib/sites/kits/apply.ts), so every block
 *  carries its registered defaults the way a Space's draft does. Null when the kit has no such page. */
export function webThemeFrame(state: WebThemeState, pageSlug: string, defaults: Defaults, season: MensworkSeason = 'fall'): WebThemeFrame | null {
  const kit = newWorldKit(state.kit)
  const applied = applyKit({ theme: 'NewWorld', pages: [] } as unknown as WebsiteSnapshot, kit as unknown as SiteKit, 'replace', defaults)
  if (!applied.ok) return null
  const page = applied.snapshot.pages.find((p) => p.slug === pageSlug)
  if (!page) return null
  const base = `${WEB_THEME_FRAME_PATH}/${webThemeSegment(state)}`
  const href = (slug: string) => (slug === 'home' ? base : `${base}/${slug}`)
  const home = kit.pages.find((p) => p.slug === 'home')
  const hero = home?.blocks.find((b) => b.type === 'NewWorldHero')?.props ?? {}
  const book = kit.pages.find((p) => p.slug === 'booking')
  const style = readSiteStyle({ siteStyle: { theme: 'new-world', ...webThemeDials(state) } })
  const dials = siteDials(style, EDITOR.own)
  return {
    name: home?.seo.title ?? kit.label,
    tagline: home?.seo.description ?? '',
    page,
    homeHref: base,
    nav: kit.pages.filter((p) => p.slug !== 'booking').map((p) => ({ href: href(p.slug), label: p.label, current: p.slug === pageSlug })),
    cta: book && typeof hero.primaryLabel === 'string' && hero.primaryLabel ? { href: href(book.slug), label: hero.primaryLabel, external: false } : null,
    links: { origin: '', slug: 'web-theme', siteBase: base, pages: kit.pages.map((p) => p.slug).filter((s) => s !== 'home'), contactHref: null, bookHref: null, email: null },
    skin: { theme: 'new-world', season, register: dials.register === 'day' ? 'day' : 'night', dials: siteRootDials(dials) },
    look: siteLookOverrides(style),
    fullFooter: siteLook(style).footer === 'full',
    accent: kit.accent ?? null,
    functions: [...new Set(page.doc.content.map((b) => newWorldSectionFunction(b.type)).filter((f): f is string => !!f))],
  }
}
