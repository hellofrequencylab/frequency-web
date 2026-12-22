import type { Data } from '@/lib/page-editor/types'
import { isDialAccent, isSiteDialValue, SITE_DIAL_KEYS, type SiteDialKey } from '@/lib/theme/dials'
import { isSiteLookValue, SITE_LOOK_OPTIONS, siteTheme, type SiteLookKey, type SiteThemeId } from '@/lib/theme/site-style'
import { stylePickerAccent } from '@/lib/themes/style-picker-accents'
import { cleanElementAlign, cleanElementPlacement, isElementName, type ElementAlign, type ElementPlacement } from '@/lib/sites/element-layout'
import { cleanElementPins, type ElementPin } from '@/lib/sites/element-pins'

// Website-only documents. Never written to pageDocs/profileLayout; public readers
// consume only published. Bounded snapshots until E0's shared document store lands.
export type WebsiteTheme = 'Menswork' | 'DAWN' | 'Midnight' | 'Wildheart' | 'Network' | 'NetworkKit' | 'Temple' | 'TempleKit' | 'Designer' | 'FreeHuman' | 'Services' | 'NewWorld' | 'CyberWitch' | 'Mindless' | 'AidenTyack' | 'DanielTyack' | 'CopperArmory' | 'JackUpTheVibe' | 'Travel' | 'Meld' | 'CoWork' | 'HeartsOnFire' | 'CelestialTable' | 'Shear' | 'Boutique' | 'Celestial' | 'Craftsman' | 'Alloy'
export type Device = 'desktop' | 'tablet' | 'phone'
interface SiteCommentReply { id: string; body: string; author: string; createdAt: string }
export interface SiteComment { id: string; blockId: string; text: string; author: string; createdAt: string; resolved: boolean; x?: number; y?: number; replies?: SiteCommentReply[] }
interface WebsitePage {
  slug: string; label: string; doc: Data
  seo: { title: string; description: string }
  comments: SiteComment[]
}
interface WebsiteBrand { logo?: string | null; accent?: string | null }
export interface WebsiteChrome { name?: string; tagline?: string | null; cta?: { label: string; href: string } | null }
/** The global styles a theme draft holds (corners, spacing, header, footer, and the theme editor's dials: register,
 *  type, motion, hero, image, accent); a key left out is the theme's own. */
export type WebsiteLook = Partial<Record<SiteLookKey | SiteDialKey | 'accent', string>>
/** A THEME DRAFT: one saved way the same website could look. The pages, words, photos and menu are shared by every
 *  draft; a draft holds only the theme and its per-theme settings. The snapshot's own `theme`, `brand` and `look`
 *  are the ACTIVE draft's working values (lib/sites/editor/theme-drafts.ts settles them back into this list). */
export interface WebsiteThemeDraft { id: string; label: string; theme: WebsiteTheme; brand?: WebsiteBrand; look?: WebsiteLook }
export interface WebsiteSnapshot {
  theme: WebsiteTheme; brand?: WebsiteBrand; chrome?: WebsiteChrome; pages: WebsitePage[]
  /** The global styles the active draft wears; absent on a website that never used drafts (its live style stands). */
  look?: WebsiteLook
  /** The owner's theme drafts, only when there is more than one. Private: never on a published snapshot. */
  themes?: WebsiteThemeDraft[]
  /** The draft the editor is showing. */
  activeTheme?: string
  /** On a published snapshot: the draft that is live, so the editor can mark it. */
  liveTheme?: string
}
interface WebsiteVersion { id: string; createdAt: string; author: string; snapshot: WebsiteSnapshot }
export interface WebsiteEditorState {
  v: 1; revision: number; draft: WebsiteSnapshot
  published: WebsiteSnapshot | null; scheduled?: { at: string; author: string; snapshot: WebsiteSnapshot } | null; versions: WebsiteVersion[]
}
export const RESERVED_WEBSITE_SLUGS = new Set(['account', 'admin', 'book', 'contact', 'spotlight', 'api', 'opengraph-image', 'robots', 'sitemap'])
export const WEBSITE_THEMES: WebsiteTheme[] = ['Menswork', 'DAWN', 'Midnight', 'Wildheart', 'Network', 'NetworkKit', 'Temple', 'TempleKit', 'Designer', 'FreeHuman', 'Services', 'NewWorld', 'CyberWitch', 'Mindless', 'AidenTyack', 'DanielTyack', 'CopperArmory', 'JackUpTheVibe', 'Travel', 'Meld', 'CoWork', 'HeartsOnFire', 'CelestialTable', 'Shear', 'Boutique', 'Celestial', 'Craftsman', 'Alloy']
const MAX_WEBSITE_BYTES = 700_000
const MAX_VERSIONS = 8
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max

function validWebsiteLogo(value: string): boolean {
  if (/^\/(?!\/)[^\\\s]*$/.test(value)) return true
  try { return new URL(value).protocol === 'https:' } catch { return false }
}

/** Undefined inherits the original website; explicit null clears its override. */
export function resolveWebsiteBrand(snapshot: WebsiteSnapshot | null, original: { logo?: string | null; accent?: string | null }): { logo: string | null; accent: string | null } {
  const brand = snapshot?.brand
  const picked = snapshot ? stylePickerAccent(snapshot.theme, snapshot.look?.accent) : null
  const inherited = brand && Object.prototype.hasOwnProperty.call(brand, 'accent') ? brand.accent ?? null : original.accent ?? null
  return {
    logo: brand && Object.prototype.hasOwnProperty.call(brand, 'logo') ? brand.logo ?? null : original.logo ?? null,
    accent: picked ?? inherited,
  }
}

/** Website overrides inherit Space data until explicitly changed in the website draft. */
export function resolveWebsiteChrome(snapshot: Pick<WebsiteSnapshot, 'chrome'> | null, original: { name: string; tagline: string | null; cta: { label: string; href: string; external?: boolean } | null }) {
  const chrome = snapshot?.chrome
  return {
    name: chrome?.name ?? original.name,
    tagline: chrome && Object.prototype.hasOwnProperty.call(chrome, 'tagline') ? chrome.tagline ?? null : original.tagline,
    cta: chrome && Object.prototype.hasOwnProperty.call(chrome, 'cta') ? chrome.cta ?? null : original.cta,
  }
}

/** Only authored local links need the hosted-site prefix; inherited links are already resolved. */
export function resolveWebsiteChromeCta(chrome: WebsiteChrome | undefined, original: { label: string; href: string; external?: boolean } | null, siteBase: string, doors?: { bookHref: string | null; contactHref: string | null; formHref?: string | null }) {
  if (!chrome || !Object.prototype.hasOwnProperty.call(chrome, 'cta')) return original ? { ...original, external: original.external ?? /^https:\/\//i.test(original.href) } : null
  if (!chrome.cta) return null
  const { label, href } = chrome.cta
  // An authored Book button (LIVE-3884): `/book` is served only once the Space takes bookings, so until then the button opens
  // the site's contact form instead of a missing page. With neither door there is no button.
  if (doors && href === '/book' && !doors.bookHref) {
    const form = doors.contactHref ?? doors.formHref ?? null
    return form ? { label, href: form, external: false } : null
  }
  return { label, href: href.startsWith('/') ? (href === '/' ? siteBase || '/' : `${siteBase}${href}`) : href, external: /^https:\/\//i.test(href) }
}

function validWebsiteHref(value: string): boolean {
  if (/^\/(?!\/)[^\\\s]*$/.test(value) || /^#[a-z0-9_-]+$/i.test(value)) return true
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password } catch { return false }
}

export function validWebsiteChrome(chrome: unknown): chrome is WebsiteChrome {
    if (!record(chrome) || Object.keys(chrome).some((key) => !['name', 'tagline', 'cta'].includes(key))) return false
    if (chrome.name !== undefined && (!text(chrome.name, 100) || !chrome.name.trim())) return false
    if (chrome.tagline != null && !text(chrome.tagline, 500)) return false
    if (chrome.cta != null && (!record(chrome.cta) || Object.keys(chrome.cta).some((key) => !['label', 'href'].includes(key)) || !text(chrome.cta.label, 80) || !chrome.cta.label.trim() || !text(chrome.cta.href, 2000) || !validWebsiteHref(chrome.cta.href))) return false
  return true
}

function validCommentPosition(comment: Record<string, unknown>): boolean {
  if (comment.x === undefined && comment.y === undefined) return true
  return [comment.x, comment.y].every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)
}
function validCommentReplies(replies: unknown): boolean {
  if (replies === undefined) return true
  const ids = new Set<string>()
  return Array.isArray(replies) && replies.length <= 100 && replies.every((reply) => {
    if (!record(reply) || !text(reply.id, 100) || !reply.id.trim() || ids.has(reply.id) || !text(reply.body, 2000) || !reply.body.trim() || !text(reply.author, 100) || !text(reply.createdAt, 40) || !Number.isFinite(Date.parse(reply.createdAt))) return false
    ids.add(reply.id)
    return true
  })
}

export const MAX_THEME_DRAFTS = 6
const DRAFT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function validWebsiteBrand(brand: unknown): boolean {
  if (!record(brand) || Object.keys(brand).some((key) => !['logo', 'accent'].includes(key))) return false
  if (brand.accent != null && (typeof brand.accent !== 'string' || !/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(brand.accent))) return false
  return brand.logo == null || (text(brand.logo, 2000) && validWebsiteLogo(brand.logo))
}

function validWebsiteLook(look: unknown): boolean {
  return record(look) && Object.entries(look).every(([key, value]) =>
    key in SITE_LOOK_OPTIONS ? isSiteLookValue(key as SiteLookKey, value)
    : key === 'accent' ? isDialAccent(value)
    : (SITE_DIAL_KEYS as readonly string[]).includes(key) && isSiteDialValue(key as SiteDialKey, value))
}

function validThemeDrafts(snapshot: Record<string, unknown>): boolean {
  const { themes, activeTheme, liveTheme, look } = snapshot
  if (look !== undefined && !validWebsiteLook(look)) return false
  if (activeTheme !== undefined && (!text(activeTheme, 40) || !DRAFT_ID.test(activeTheme))) return false
  if (liveTheme !== undefined && (!text(liveTheme, 40) || !DRAFT_ID.test(liveTheme))) return false
  if (themes === undefined) return true
  if (!Array.isArray(themes) || themes.length < 2 || themes.length > MAX_THEME_DRAFTS) return false
  const ids = new Set<string>()
  for (const t of themes) {
    if (!record(t) || !text(t.id, 40) || !DRAFT_ID.test(t.id) || ids.has(t.id) || !text(t.label, 60) || !t.label.trim() || !WEBSITE_THEMES.includes(t.theme as WebsiteTheme)) return false
    if ((t.brand !== undefined && !validWebsiteBrand(t.brand)) || (t.look !== undefined && !validWebsiteLook(t.look))) return false
    ids.add(t.id)
  }
  return activeTheme !== undefined && ids.has(activeTheme as string)
}

export function validWebsiteSnapshot(v: unknown): v is WebsiteSnapshot {
  if (!record(v) || !WEBSITE_THEMES.includes(v.theme as WebsiteTheme) || !Array.isArray(v.pages) || !v.pages.length || v.pages.length > 30) return false
  if (v.brand !== undefined && !validWebsiteBrand(v.brand)) return false
  if (!validThemeDrafts(v)) return false
  if (v.chrome !== undefined && !validWebsiteChrome(v.chrome)) return false
  const slugs = new Set<string>()
  for (const p of v.pages) {
    if (!record(p) || !text(p.slug, 64) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug) || RESERVED_WEBSITE_SLUGS.has(p.slug) || slugs.has(p.slug)) return false
    slugs.add(p.slug)
    if (!text(p.label, 80) || !p.label.trim() || !record(p.doc) || !record(p.doc.root) || !Array.isArray(p.doc.content) || p.doc.content.length > 200) return false
    if (p.doc.root.props !== undefined && !record(p.doc.root.props)) return false
    const layout = record(p.doc.root.props) ? p.doc.root.props.websiteLayout : undefined
    if (layout !== undefined && (!record(layout) || Object.keys(layout).length > 200)) return false
    if (record(layout) && Object.values(layout).some((entry) => record(entry) && Object.values(entry).some((device) => record(device) && record(device.placements) && Object.values(device.placements).some((placement) => record(placement) && placement.height !== undefined && (typeof placement.height !== 'number' || !Number.isFinite(placement.height) || placement.height < 40 || placement.height > 1600))))) return false
    const ids = new Set<string>()
    let visited = 0
    function visit(value: unknown, depth = 0): boolean {
      if (++visited > 20_000 || depth > 30) return false
      if (Array.isArray(value)) return value.every((child) => visit(child, depth + 1))
      if (!record(value)) return true
      if ('type' in value && 'props' in value) {
        if (!text(value.type, 100) || !record(value.props) || !text(value.props.id, 160) || !value.props.id.trim() || ids.has(value.props.id)) return false
        ids.add(value.props.id)
      }
      return Object.values(value).every((child) => visit(child, depth + 1))
    }
    if (!p.doc.content.every((b: unknown) => record(b) && 'type' in b && 'props' in b && visit(b))) return false
    if (!record(p.seo) || !text(p.seo.title, 200) || !text(p.seo.description, 500)) return false
    const commentIds = new Set<string>()
    if (!Array.isArray(p.comments) || p.comments.length > 100 || !p.comments.every((c: unknown) => record(c) && text(c.id, 100) && !!c.id.trim() && !commentIds.has(c.id) && !!commentIds.add(c.id) && text(c.blockId, 160) && ids.has(c.blockId) && text(c.text, 2000) && text(c.author, 100) && text(c.createdAt, 40) && Number.isFinite(Date.parse(c.createdAt)) && typeof c.resolved === 'boolean' && validCommentPosition(c) && validCommentReplies(c.replies))) return false
  }
  return slugs.has('home') && new TextEncoder().encode(JSON.stringify(v)).length <= MAX_WEBSITE_BYTES
}

/** Overlay the service-role editor row onto a Space's public preferences (SCAN-827). The public
 *  stub has no draft; editors must read through this so review comments stay off the anon-readable row. */
export function overlayWebsiteEditor(preferences: unknown, websiteEditor: unknown): unknown {
  if (websiteEditor == null) return preferences
  const rec = record(preferences) ? { ...preferences } : {}
  rec.websiteEditor = websiteEditor
  return rec
}

export function readWebsiteEditor(preferences: unknown): WebsiteEditorState | null {
  const s = record(preferences) ? preferences.websiteEditor : null
  if (!record(s) || s.v !== 1 || !Number.isSafeInteger(s.revision) || (s.revision as number) < 0 || !validWebsiteSnapshot(s.draft)) return null
  if (s.published !== null && !validWebsiteSnapshot(s.published)) return null
  if (!Array.isArray(s.versions) || s.versions.length > MAX_VERSIONS || !s.versions.every((v) => record(v) && text(v.id, 100) && text(v.author, 100) && text(v.createdAt, 40) && Number.isFinite(Date.parse(v.createdAt)) && validWebsiteSnapshot(v.snapshot))) return null
  if (s.scheduled != null && (!record(s.scheduled) || !text(s.scheduled.at, 40) || !Number.isFinite(Date.parse(s.scheduled.at)) || !text(s.scheduled.author, 100) || !validWebsiteSnapshot(s.scheduled.snapshot))) return null
  return s as unknown as WebsiteEditorState
}

/** The editor's stored theme id for each site theme (ADR-1726); the same table as EDITOR_THEME_OF in
 *  lib/sites/site-render-style.ts, restated here because that module pulls the render styles into every reader of this file. */
const WORN_EDITOR_THEME: Record<SiteThemeId, WebsiteTheme> = { frequency: 'DAWN', bold: 'Menswork', wildheart: 'Wildheart', network: 'Network', 'network-kit': 'NetworkKit', temple: 'Temple', 'temple-kit': 'TempleKit', midnight: 'Midnight', designer: 'Designer', 'free-human': 'FreeHuman', services: 'Services', 'new-world': 'NewWorld', cyberwitch: 'CyberWitch', mindless: 'Mindless', 'aiden-tyack': 'AidenTyack', 'daniel-tyack': 'DanielTyack', 'copper-armory': 'CopperArmory', 'jack-up-the-vibe': 'JackUpTheVibe', travel: 'Travel', meld: 'Meld', cowork: 'CoWork', 'hearts-on-fire': 'HeartsOnFire', 'celestial-table': 'CelestialTable', shear: 'Shear', boutique: 'Boutique', celestial: 'Celestial', craftsman: 'Craftsman', alloy: 'Alloy' }

export function publishedWebsitePage(preferences: unknown, slug: string): WebsitePage | null {
  return publishedWebsiteSnapshot(preferences)?.pages.find((p) => p.slug === slug) ?? null
}

/** Website editor themes whose published render is ready to replace a live site. A theme not listed here
 *  can be edited and published, but the public site keeps its house look (owner ask 2026-10-11, after a
 *  DAWN publish swapped danieltyack.com for an unfinished render: "can we not break the site when
 *  somebody edits?"). Add a theme only once its render matches the look it replaces. */
export const WEBSITE_THEMES_LIVE: ReadonlySet<WebsiteTheme> = new Set<WebsiteTheme>(['Menswork', 'Wildheart', 'Network', 'NetworkKit', 'Temple', 'TempleKit', 'Midnight', 'Designer', 'Services', 'NewWorld', 'CyberWitch', 'Mindless', 'AidenTyack', 'JackUpTheVibe', 'Travel', 'CoWork', 'Shear', 'Boutique', 'Celestial', 'Alloy', 'Craftsman', 'FreeHuman'])

/** The published website the PUBLIC site draws, or null to keep the house look: nothing published, a
 *  published theme not yet in WEBSITE_THEMES_LIVE, or a snapshot written in a theme other than the one the
 *  site wears now (SCAN-831: the Theme tab saves the site style live, so a Bold site that switches to
 *  Frequency must not serve its Menswork document through the Frequency render, and the share card follows
 *  the theme worn, not the snapshot's). The one gate every public reader goes through (the
 *  site, its share image, the crawler). The public preferences stub carries only this snapshot plus
 *  revision (SCAN-827); the editor reads the full state through overlayWebsiteEditor + readWebsiteEditor. */
export function publishedWebsiteSnapshot(preferences: unknown): WebsiteSnapshot | null {
  const editor = record(preferences) ? preferences.websiteEditor : null
  const published = record(editor) ? editor.published : null
  if (validWebsiteSnapshot(published) && published.theme === 'DAWN' && WORN_EDITOR_THEME[siteTheme(preferences)] === 'DAWN' && choseDefaultTheme(preferences)) return published
  return validWebsiteSnapshot(published) && WEBSITE_THEMES_LIVE.has(published.theme) && published.theme === WORN_EDITOR_THEME[siteTheme(preferences)] ? published : null
}

/** A Space that chose the Default (Frequency) theme in its Mega Theme choice (ADR-1881) has published pages on
 *  purpose, from a Default starter kit, so its DAWN document is served. A Space that never chose keeps the house
 *  look exactly as before. Inline so this module takes no import for it. */
function choseDefaultTheme(preferences: unknown): boolean {
  const mega = record(preferences) ? preferences.megaTheme : null
  return record(mega) && mega.theme === 'frequency'
}

export function withoutWebsiteDrafts<T>(preferences: T): T {
  if (!record(preferences) || !('websiteEditor' in preferences)) return preferences
  const { websiteEditor: _private, ...rest } = preferences
  void _private
  return rest as T
}

export function nextWebsiteState(current: WebsiteEditorState, draft: WebsiteSnapshot, publish: boolean, author: string, now = new Date().toISOString(), scheduledAt?: string | null): WebsiteEditorState {
  if (!validWebsiteSnapshot(draft)) throw new Error('Invalid website draft')
  const snapshot = structuredClone(draft)
  // Comments stay in the private draft; even a direct public row projection cannot
  // carry a private review thread in its published document.
  const publicSnapshot = structuredClone(snapshot)
  publicSnapshot.pages.forEach((page) => { page.comments = [] })
  // Theme drafts are the owner's private workbench: what the public site reads is the one that went live.
  delete publicSnapshot.themes
  delete publicSnapshot.activeTheme
  if (snapshot.themes && snapshot.activeTheme) publicSnapshot.liveTheme = snapshot.activeTheme
  return {
    v: 1, revision: current.revision + 1, draft: snapshot,
    published: publish ? publicSnapshot : structuredClone(current.published),
    scheduled: publish || scheduledAt === null ? null : scheduledAt ? { at: scheduledAt, author, snapshot: publicSnapshot } : structuredClone(current.scheduled ?? null),
    versions: publish ? [{ id: String(current.revision + 1), createdAt: now, author, snapshot: structuredClone(publicSnapshot) }, ...structuredClone(current.versions)].slice(0, MAX_VERSIONS) : structuredClone(current.versions),
  }
}

/** A section's background tone, content width and link anchor (the Frequency page editor's Design and Advanced
 *  tabs, design_handoff/frequency/templates/admin/editor/HANDOFF-PAGE-EDITOR.md §6). All three are OPTIONAL and
 *  read from the desktop entry only: absent, the section renders exactly as it always has. */
const SECTION_TONES = ['white', 'sand', 'pastel', 'ink'] as const
export type SectionTone = (typeof SECTION_TONES)[number]
/** What a person reads for each stored tone (LIVE-2574). The stored ids are the day theme's colour words and stay
 *  as they are; the names say what the tone DOES, so they hold on a night theme too, where "white" is a dark
 *  raised surface and "ink" is near white: Raised is the theme's raised surface, Soft its plain surface, Tinted a
 *  wash of its accent, Contrast its text colour as the ground with the words flipped. One list, read by the
 *  inspector's Background control and by the line Vera shows before a change. */
export const SECTION_TONE_LABELS: Record<SectionTone, string> = { white: 'Raised', sand: 'Soft', pastel: 'Tinted', ink: 'Contrast' }
const SECTION_WIDTHS = ['narrow', 'default', 'wide', 'full'] as const
export type SectionWidth = (typeof SECTION_WIDTHS)[number]
/** An anchor is a lowercase slug: the section's `id` on the live page, so `#visit` links to it. */
export function cleanSectionAnchor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const slug = value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
  return slug ? slug : undefined
}
export interface SectionDisplay { tone?: SectionTone; width?: SectionWidth; anchor?: string; padding?: number; hidden?: boolean; gap?: number; columns?: number; textSize?: number; bodySize?: number; bodyFont?: 'display' | 'body' | 'mono'; textFont?: 'display' | 'body' | 'mono'; align?: 'left' | 'center' | 'right'; animation?: 'none' | 'fade' | 'rise'; className?: string; attributes?: string; placements?: Record<string, ElementPlacement>; elementAlign?: ElementAlign; pins?: Record<string, ElementPin> }
export function sectionDisplay(doc: Data, id: string, device: Device): SectionDisplay {
  const layout = doc.root.props?.websiteLayout ?? {}
  const entry = layout[id] ?? {}
  const clean = (x: SectionDisplay): SectionDisplay => ({
    ...((SECTION_TONES as readonly string[]).includes(x.tone ?? '') ? { tone: x.tone } : {}),
    ...((SECTION_WIDTHS as readonly string[]).includes(x.width ?? '') ? { width: x.width } : {}),
    ...(cleanSectionAnchor(x.anchor) ? { anchor: cleanSectionAnchor(x.anchor) } : {}),
    ...(typeof x.padding === 'number' && Number.isFinite(x.padding) ? { padding: Math.min(160, Math.max(0, x.padding)) } : {}),
    ...(typeof x.hidden === 'boolean' ? { hidden: x.hidden } : {}),
    ...(typeof x.gap === 'number' && Number.isFinite(x.gap) ? { gap: Math.min(160, Math.max(0, x.gap)) } : {}),
    ...(typeof x.columns === 'number' && Number.isFinite(x.columns) ? { columns: Math.min(4, Math.max(1, Math.round(x.columns))) } : {}),
    ...(typeof x.textSize === 'number' && Number.isFinite(x.textSize) ? { textSize: Math.min(120, Math.max(0, x.textSize)) } : {}),
    ...(typeof x.bodySize === 'number' && Number.isFinite(x.bodySize) ? { bodySize: Math.min(120, Math.max(0, x.bodySize)) } : {}),
    ...(['display', 'body', 'mono'].includes(x.bodyFont ?? '') ? { bodyFont: x.bodyFont } : {}),
    ...(['display', 'body', 'mono'].includes(x.textFont ?? '') ? { textFont: x.textFont } : {}),
    ...(['left', 'center', 'right'].includes(x.align ?? '') ? { align: x.align } : {}),
    ...(['none', 'fade', 'rise'].includes(x.animation ?? '') ? { animation: x.animation } : {}),
    ...(typeof x.className === 'string' ? { className: x.className.slice(0, 200) } : {}),
    ...(typeof x.attributes === 'string' ? { attributes: x.attributes.slice(0, 1000) } : {}),
    ...(cleanElementAlign(x.elementAlign) ? { elementAlign: cleanElementAlign(x.elementAlign) } : {}),
    ...(cleanElementPins(x.pins) ? { pins: cleanElementPins(x.pins) } : {}),
    ...(record(x.placements) ? { placements: Object.fromEntries(Object.entries(x.placements).slice(0, 100).filter(([key, p]) => /^\d+(?:\.\d+){0,10}$/.test(key) && record(p) && (['column', 'span', 'row'] as const).every((k) => typeof p[k] === 'number' && Number.isFinite(p[k]))).map(([key, p]) => [key, { column: Math.min(12, Math.max(1, Math.round(p.column))), span: Math.min(12, Math.max(1, Math.round(p.span))), row: Math.min(100, Math.max(1, Math.round(p.row))), ...(typeof p.height === 'number' && Number.isFinite(p.height) ? { height: Math.min(1600, Math.max(40, Math.round(p.height))) } : {}) }]).concat(Object.entries(x.placements).slice(0, 100).filter(([key]) => isElementName(key)).flatMap(([key, p]) => { const placement = cleanElementPlacement(p); return placement ? [[key, placement] as [string, ElementPlacement]] : [] }))) } : {}),
  })
  return clean({ ...entry.desktop, ...(device !== 'desktop' ? entry[device] : {}) })
}

export function updateSectionDisplay(doc: Data, id: string, device: Device, value: SectionDisplay | null): Data {
  const props = doc.root.props ?? {}
  const layout = props.websiteLayout ?? {}
  const entry = { ...layout[id] }
  if (value === null) delete entry[device]
  else entry[device] = device === 'desktop' ? value : Object.fromEntries(Object.entries(value).filter(([key, setting]) => JSON.stringify(setting) !== JSON.stringify(entry.desktop?.[key as keyof SectionDisplay])))
  return { ...doc, root: { ...doc.root, props: { ...props, websiteLayout: { ...layout, [id]: entry } } } }
}

/** Set or clear (undefined) section settings that live on the desktop BASE entry for every device: the tone,
 *  width and anchor. Other devices' entries are left as they are. */
export function patchSectionBase(doc: Data, id: string, patch: Pick<SectionDisplay, 'tone' | 'width' | 'anchor'>): Data {
  const props = doc.root.props ?? {}
  const layout = props.websiteLayout ?? {}
  const entry: Partial<Record<Device, SectionDisplay>> = { ...layout[id] }
  const desktop: SectionDisplay = { ...entry.desktop }
  for (const [key, value] of Object.entries(patch) as [keyof SectionDisplay, unknown][]) {
    if (value === undefined) delete desktop[key]
    else (desktop as Record<string, unknown>)[key] = value
  }
  entry.desktop = desktop
  return { ...doc, root: { ...doc.root, props: { ...props, websiteLayout: { ...layout, [id]: entry } } } }
}

/** Show or hide a section on ONE device (the design's rule: "Hide applies to the current device only").
 *  Desktop is the base the other devices inherit, so hiding on desktop first pins tablet and phone to what
 *  they show now; showing or hiding on tablet or phone writes that device alone. */
export function setSectionVisibility(doc: Data, id: string, device: Device, visible: boolean): Data {
  const props = doc.root.props ?? {}
  const layout = props.websiteLayout ?? {}
  const entry: Partial<Record<Device, SectionDisplay>> = { ...layout[id] }
  if (device === 'desktop') {
    for (const other of ['tablet', 'phone'] as const) {
      if (typeof entry[other]?.hidden === 'boolean') continue
      entry[other] = { ...entry[other], hidden: entry.desktop?.hidden === true }
    }
  }
  entry[device] = { ...entry[device], hidden: !visible }
  return { ...doc, root: { ...doc.root, props: { ...props, websiteLayout: { ...layout, [id]: entry } } } }
}

/** Whether a section shows on each device, as the renderer resolves it. */
export function sectionVisibility(doc: Data, id: string): Record<Device, boolean> {
  const entry = doc.root.props?.websiteLayout?.[id] ?? {}
  const hidden = (device: Device) => (device === 'desktop' ? entry.desktop?.hidden : entry[device]?.hidden ?? entry.desktop?.hidden) === true
  return { desktop: !hidden('desktop'), tablet: !hidden('tablet'), phone: !hidden('phone') }
}

export interface WebsitePresence {
  profileId: string
  name: string
  cursor: { pageSlug: string; blockId: string; x: number; y: number } | null
}
